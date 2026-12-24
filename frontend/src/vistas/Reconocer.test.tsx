import { StrictMode } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('../api', () => ({ enviarJSON: vi.fn(), enviarYDescargar: vi.fn(), descargarBlob: vi.fn() }))
import * as api from '../api'
import { TrabajosProvider } from '../trabajos'
import Reconocer from './Reconocer'
import type { PaginaLeida, RespuestaEscaneadas, RespuestaLectura } from '../tipos/servidor'
import { archivoDe, textoDe } from '../test/util'

const enviarJSON = vi.mocked(api.enviarJSON)
const enviarYDescargar = vi.mocked(api.enviarYDescargar)

const pdf = (peso = 4) => {
  const f = new File(['%PDF'], 'acta.pdf', { type: 'application/pdf' })
  Object.defineProperty(f, 'size', { value: peso })
  return f
}
const falla = (mensaje: string, extra?: object) => Object.assign(new Error(mensaje), extra)
const boton = (name: string) => screen.getByRole('button', { name })
const leida = (pagina: number, texto = 'hola'): PaginaLeida => ({ pagina, angulo: 0, lineas: texto ? [[[1, 2, 3, 4, texto]]] : [], fallo: false })
const pedidas = () => enviarJSON.mock.calls.filter(([r]) => r === 'reconocer').map(([, fd]) => fd.get('paginas'))
const enviado = async () => {
  const blob = archivoDe(enviarYDescargar.mock.lastCall![1], 'texto')
  const texto = await new Promise<string>((r) => { const l = new FileReader(); l.onload = () => r(l.result as string); l.readAsText(blob) })
  return JSON.parse(texto).paginas as PaginaLeida[]
}

let revision: RespuestaEscaneadas
let alLeer: (paginas: number[], opciones: { signal?: AbortSignal }) => RespuestaLectura | Promise<RespuestaLectura> // (paginas pedidas, opciones) => respuesta
const marcar = vi.fn()

async function abrir({ escaneadas = [1, 2, 3], total = 5, peso, extra }: { escaneadas?: number[]; total?: number; peso?: number; extra?: Partial<RespuestaEscaneadas> } = {}) {
  revision = { numero_paginas: total, escaneadas, firmado: false, restringido: false, ...extra }
  const r = render(<TrabajosProvider marcarEnMarcha={marcar}><Reconocer /></TrabajosProvider>)
  fireEvent.change(r.container.querySelector('input[type="file"]')!, { target: { files: [pdf(peso)] } })
  await screen.findByText(/páginas ·|página ·/)
  return r
}

describe('Reconocer texto', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    alLeer = (n) => ({ paginas: n.map((p) => leida(p)) })
    enviarJSON.mockImplementation(async (ruta, fd, opciones = {}) =>
      ruta === 'escaneadas' ? revision : alLeer(textoDe(fd, 'paginas').split(',').map(Number), opciones))
    enviarYDescargar.mockImplementation(async () => ({ blob: new Blob(['x']), nombre: 'acta_con_texto.pdf', tipo: 'application/pdf', origenBytes: 99 }))
  })
  afterEach(() => vi.restoreAllMocks())

  it('lee solo las escaneadas y entrega el PDF con todo el texto', async () => {
    await abrir({ escaneadas: [2, 4], total: 5 })
    expect(screen.getByText(/2 de las 5 páginas son imagen/)).toBeInTheDocument()
    fireEvent.click(boton('Reconocer el texto'))
    await screen.findByText(/una palabra mal leída/i)
    expect(pedidas()).toEqual(['2,4'])
    expect((await enviado()).map((p) => p.pagina)).toEqual([2, 4])
    expect(enviarYDescargar.mock.lastCall![0]).toBe('anadir-texto')
  })

  it('va por tandas: vuelve a pedir lo que no dio tiempo y enseña el avance', async () => {
    let seguir = () => {}
    alLeer = async (n) => {
      if (n[0] === 3) await new Promise<void>((r) => { seguir = r })
      return { paginas: n.slice(0, 2).map((p) => leida(p)) }
    }
    await abrir({ escaneadas: [1, 2, 3, 4, 5], total: 5, peso: 40_000_000 })
    fireEvent.click(boton('Reconocer el texto'))
    await screen.findByText('Leídas 2 de 5 páginas…')
    expect(screen.getByRole('progressbar')).toHaveAttribute('value', '2')
    expect(marcar).toHaveBeenCalledWith('reconocer', true)
    seguir()
    await screen.findByText(/una palabra mal leída/i)
    expect(pedidas()).toEqual(['1,2,3,4,5', '3,4,5', '5'])
    expect(marcar).toHaveBeenLastCalledWith('reconocer', false)
  })

  it('con un archivo ligero pide pocas a la vez, para ver el avance', async () => {
    await abrir({ escaneadas: [1, 2, 3, 4, 5, 6], total: 6 })
    fireEvent.click(boton('Reconocer el texto'))
    await screen.findByText(/una palabra mal leída/i)
    expect(pedidas()).toEqual(['1,2,3,4', '5,6'])
  })

  it('se puede parar y seguir sin repetir lo leído', async () => {
    let senal: AbortSignal | undefined
    alLeer = (n, opciones) => {
      if (n[0] === 1) return { paginas: [leida(1)] }
      if (senal) return { paginas: n.map((p) => leida(p)) }
      senal = opciones.signal
      return new Promise((_, no) => senal!.addEventListener('abort', () => no(falla('cortada'))))
    }
    await abrir()
    fireEvent.click(boton('Reconocer el texto'))
    fireEvent.click(await screen.findByRole('button', { name: 'Parar' }))
    expect(senal!.aborted).toBe(true)
    fireEvent.click(await screen.findByRole('button', { name: 'Seguir con las 2 que faltan' }))
    await screen.findByText(/una palabra mal leída/i)
    expect(pedidas()).toEqual(['1,2,3', '2,3', '2,3'])
    expect(screen.queryByText('cortada')).toBeNull()
  })

  it('si falla la conexión conserva lo leído', async () => {
    let falladas = 0
    alLeer = (n) => {
      if (n[0] === 1) return { paginas: [leida(1)] }
      if (!falladas++) throw falla('No hay conexión')
      return { paginas: n.map((p) => leida(p)) }
    }
    await abrir()
    fireEvent.click(boton('Reconocer el texto'))
    await screen.findByText('No hay conexión')
    fireEvent.click(boton('Seguir con las 2 que faltan'))
    await screen.findByText(/una palabra mal leída/i)
    expect((await enviado()).map((p) => p.pagina)).toEqual([1, 2, 3])
  })

  it('una hoja que tumba el trabajo se salta y se dice', async () => {
    alLeer = (n) => {
      if (n[0] === 2) throw falla('El archivo tardó demasiado', { estado: 503, delTrabajo: true })
      return { paginas: [leida(n[0]!)] }
    }
    await abrir()
    fireEvent.click(boton('Reconocer el texto'))
    expect(await screen.findByText(/No se pudo leer la página 2/)).toBeInTheDocument()
    expect(screen.queryByText(/no se encontró texto/)).toBeNull()
    expect((await enviado()).map((p) => p.pagina)).toEqual([1, 3])

    // Se puede volver a intentar solo con ella.
    alLeer = (n) => ({ paginas: n.map((p) => leida(p)) })
    fireEvent.click(boton('Volver a intentarlo'))
    await waitFor(() => expect(enviarYDescargar).toHaveBeenCalledTimes(2))
    expect(pedidas().at(-1)).toBe('2')
    expect((await enviado()).map((p) => p.pagina).sort()).toEqual([1, 2, 3])
    await waitFor(() => expect(screen.queryByText(/No se pudo leer/)).toBeNull())
  })

  it('una hoja que el servidor da por ilegible también se dice y se puede repetir', async () => {
    alLeer = (n) => ({ paginas: n.map((p) => (p === 2 ? { ...leida(p, ''), fallo: true } : leida(p, p === 3 ? '' : 'hola'))) })
    await abrir()
    fireEvent.click(boton('Reconocer el texto'))
    expect(await screen.findByText(/No se pudo leer la página 2/)).toBeInTheDocument()
    expect(screen.getByText(/En la página 3 no se encontró texto/)).toBeInTheDocument()
  })

  it('si todas fallan no insiste hasta el final', async () => {
    alLeer = () => { throw falla('El archivo tardó demasiado', { estado: 503, delTrabajo: true }) }
    await abrir({ escaneadas: [1, 2, 3, 4, 5, 6, 7, 8], total: 8 })
    fireEvent.click(boton('Reconocer el texto'))
    await screen.findByText('El archivo tardó demasiado')
    expect(pedidas()).toHaveLength(3)

    alLeer = (n) => ({ paginas: n.map((p) => leida(p)) })
    fireEvent.click(boton('Seguir con las 8 que faltan'))
    await screen.findByText(/una palabra mal leída/i)
    expect((await enviado())).toHaveLength(8)
  })

  it('lo leído y sin entregar no se pierde al abrir otras herramientas', async () => {
    alLeer = (n) => {
      if (n[0] === 1) return { paginas: [leida(1)] }
      throw falla('No hay conexión')
    }
    await abrir()
    fireEvent.click(boton('Reconocer el texto'))
    await screen.findByText('No hay conexión')
    expect(marcar).toHaveBeenLastCalledWith('reconocer', true) // sigue montada
    fireEvent.click(boton('Cambiar archivo'))
    await waitFor(() => expect(marcar).toHaveBeenLastCalledWith('reconocer', false))
  })

  it('si no hay nada que leer en las imágenes lo dice', async () => {
    alLeer = (n) => ({ paginas: n.map((p) => leida(p, '')) })
    await abrir()
    fireEvent.click(boton('Reconocer el texto'))
    await screen.findByText(/No se encontró texto en este PDF/)
    expect(enviarYDescargar).not.toHaveBeenCalled()
  })

  it('con todo el texto puesto no hay nada que hacer', async () => {
    await abrir({ escaneadas: [] })
    expect(screen.getByText(/ya tiene texto/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reconocer el texto' })).toBeNull()
  })

  it('avisa de la firma electrónica', async () => {
    await abrir({ extra: { firmado: true } })
    expect(screen.getByText(/firma electrónica/)).toBeInTheDocument()
  })

  it('pide la contraseña si hace falta', async () => {
    enviarJSON.mockRejectedValueOnce(falla('El PDF está protegido con contraseña.', { pideContrasena: true }))
    revision = { numero_paginas: 1, escaneadas: [1], firmado: false, restringido: false }
    const { container } = render(<Reconocer />)
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [pdf()] } })
    fireEvent.change(await screen.findByLabelText('Contraseña de este PDF'), { target: { value: 'abc' } })
    fireEvent.click(boton('Abrir el documento'))
    fireEvent.click(await screen.findByRole('button', { name: 'Reconocer el texto' }))
    await screen.findByText(/una palabra mal leída/i)
    expect(enviarYDescargar.mock.lastCall![1].get('contrasena')).toBe('abc')
  })

  it('abre el PDF que llega de Tachar aunque se monte dos veces', async () => {
    revision = { numero_paginas: 1, escaneadas: [1], firmado: false, restringido: false }
    let pendiente: File | null = pdf()
    const tomarPendiente = () => { const p = pendiente; pendiente = null; return p }
    render(<StrictMode><TrabajosProvider tomarPendiente={tomarPendiente}><Reconocer /></TrabajosProvider></StrictMode>)
    expect(await screen.findByRole('button', { name: 'Reconocer el texto' })).toBeInTheDocument()
  })

  it('al salir corta la petición', async () => {
    let senal: AbortSignal | undefined
    alLeer = (_, opciones) => { senal = opciones.signal; return new Promise(() => {}) }
    const { unmount } = await abrir()
    fireEvent.click(boton('Reconocer el texto'))
    await waitFor(() => expect(senal).toBeTruthy())
    unmount()
    await waitFor(() => expect(senal!.aborted).toBe(true))
  })
})
