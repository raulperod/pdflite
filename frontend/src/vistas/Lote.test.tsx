import { StrictMode } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import type { RenderOptions } from '@testing-library/react'

vi.mock('../api', () => ({ enviarJSON: vi.fn(), enviarYDescargar: vi.fn(), descargarBlob: vi.fn() }))
import * as api from '../api'
import FormularioGenerico from './FormularioGenerico'
import Albaranes from '../componentes/Albaranes'
import { TrabajosProvider } from '../trabajos'
import { HERRAMIENTAS, buscarHerramienta } from '../herramientas'
import type { InfoPDF } from '../tipos/servidor'
import { archivoDe } from '../test/util'

const descargarBlob = vi.mocked(api.descargarBlob)
const enviarJSON = vi.mocked(api.enviarJSON)
const enviarYDescargar = vi.mocked(api.enviarYDescargar)

const pdf = (nombre: string) => new File(['%PDF'], nombre, { type: 'application/pdf' })
const elegir = (container: ParentNode, nombres: string[]) =>
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: nombres.map(pdf) } })
const fila = (container: ParentNode, nombre: string) => [...container.querySelectorAll('.ficha-archivo')].find((f) => f.textContent!.includes(nombre))!
const boton = (name: string | RegExp) => screen.getByRole('button', { name })
const error = (mensaje: string, extra = {}) => Object.assign(new Error(mensaje), { estado: 422 }, extra)
const enviados = () => enviarYDescargar.mock.calls.map(([, fd]) => fd)

// info(nombre, clave) y proceso(nombre, fd) dan la respuesta, o un Error.
interface Respuestas {
  info?: (nombre: string, clave: FormDataEntryValue | null) => Partial<InfoPDF> | Error
  proceso?: (nombre: string, fd: FormData) => Partial<api.Resultado> | Error | Promise<api.Resultado>
}
function servidor({ info = () => ({}), proceso = () => ({}) }: Respuestas = {}) {
  enviarJSON.mockImplementation((ep, fd) => {
    const r = info(archivoDe(fd).name, fd.get('contrasena'))
    if (r instanceof Error) return Promise.reject(r)
    const base: object = { numero_paginas: 3, cifrado: false, ...r }
    if (ep === 'miniaturas') return Promise.resolve({ ...base, miniaturas: [{ pagina: 1, ancho: 10, alto: 14, ancho_pt: 595, alto_pt: 842, imagen: 'data:image/png;base64,AA' }] })
    return Promise.resolve(base)
  })
  enviarYDescargar.mockImplementation((_, fd) => {
    const nombre = archivoDe(fd).name
    const r = proceso(nombre, fd)
    if (r instanceof Promise) return r
    if (r instanceof Error) return Promise.reject(r)
    return Promise.resolve({ blob: new Blob([nombre]), nombre: `listo_${nombre}`, tipo: 'application/pdf', origenBytes: 100, ...r })
  })
}

async function abrir(id: string, nombres: string[], opciones?: RenderOptions) {
  const herramienta = buscarHerramienta(id)!
  const { container, unmount } = render(
    <TrabajosProvider herramientaActual={herramienta}><FormularioGenerico herramienta={herramienta} /><Albaranes /></TrabajosProvider>,
    opciones
  )
  elegir(container, nombres)
  await waitFor(() => expect(container.querySelectorAll('.ficha-archivo')).toHaveLength(nombres.length))
  await waitFor(() => expect(container.querySelectorAll('.ficha-archivo--revisando')).toHaveLength(0))
  return { container, unmount }
}

describe('Lote', () => {
  beforeEach(() => { vi.clearAllMocks(); servidor() })

  it('solo lo ofrecen las cinco herramientas acordadas', () => {
    expect(HERRAMIENTAS.filter((h) => h.lote).map((h) => h.id).sort()).toEqual(['comprimir', 'desproteger', 'marca-agua', 'numeros-pagina', 'proteger'])
    const { container } = render(<FormularioGenerico herramienta={buscarHerramienta('metadatos')!} />)
    expect(container.querySelector('input[type="file"]')).not.toHaveAttribute('multiple')
  })

  it('las opciones valen para todos, van de uno en uno y el ZIP los junta', async () => {
    let activas = 0, pico = 0
    servidor({
      proceso: async () => {
        pico = Math.max(pico, ++activas)
        await new Promise((r) => setTimeout(r, 5))
        activas--
        return { blob: new Blob(['x'.repeat(40)]), nombre: 'igual.pdf', tipo: 'application/pdf', origenBytes: 100 }
      },
    })
    const { container } = await abrir('comprimir', ['a.pdf', 'b.pdf', 'c.pdf'], { wrapper: StrictMode })
    fireEvent.click(screen.getByLabelText('Mucho: fotos menos nítidas'))
    fireEvent.click(boton('Comprimir 3 PDF'))
    const todo = await screen.findByRole('button', { name: 'Descargar todo (ZIP)' })
    await waitFor(() => expect(todo).toHaveFocus())
    expect(pico).toBe(1)
    expect(enviados().map((fd) => [archivoDe(fd).name, fd.get('nivel')])).toEqual([['a.pdf', 'alta'], ['b.pdf', 'alta'], ['c.pdf', 'alta']])
    expect(fila(container, 'a.pdf')).toHaveTextContent('−60 %')
    fireEvent.click(todo)
    await waitFor(() => expect(descargarBlob).toHaveBeenCalled())
    expect(descargarBlob.mock.calls[0]![0].type).toBe('application/zip')
    fireEvent.click(boton('Descargar igual.pdf (b.pdf)'))
    expect(descargarBlob.mock.calls[1]![1]).toBe('igual.pdf')
    // Un solo apunte en «Tus resultados», no uno por archivo.
    expect(container.querySelectorAll('.albaran')).toHaveLength(1)
    expect(container.querySelector('.albaran')!).toHaveTextContent('3 archivos en un ZIP')
  })

  it('un archivo dañado o que falla no detiene a los demás, y se puede reintentar', async () => {
    let fallar = true
    servidor({
      info: (n) => (n === 'roto.pdf' ? error('El PDF está dañado.') : {}),
      proceso: (n) => (n === 'b.pdf' && fallar ? error('Tardó demasiado.', { estado: 503 }) : {}),
    })
    const { container } = await abrir('comprimir', ['a.pdf', 'b.pdf', 'roto.pdf', 'c.pdf'])
    expect(fila(container, 'roto.pdf')).toHaveTextContent('dañado')
    fireEvent.click(boton('Comprimir 3 PDF'))
    await screen.findByRole('button', { name: 'Descargar todo (ZIP)' })
    expect(fila(container, 'b.pdf')).toHaveTextContent('Tardó demasiado.')
    expect(enviados()).toHaveLength(3)
    fallar = false
    fireEvent.click(boton('Reintentar 1 PDF'))
    await waitFor(() => expect(container.querySelectorAll('.ficha-archivo--listo')).toHaveLength(3))
    expect(enviados()).toHaveLength(4)
  })

  it('«Detener» acaba el que está en curso y conserva lo hecho', async () => {
    const soltar: (() => void)[] = []
    servidor({ proceso: (n) => new Promise((r) => soltar.push(() => r({ blob: new Blob([n]), nombre: n, tipo: 'application/pdf' }))) })
    const { container } = await abrir('comprimir', ['a.pdf', 'b.pdf', 'c.pdf'])
    fireEvent.click(boton('Comprimir 3 PDF'))
    await waitFor(() => expect(soltar).toHaveLength(1))
    expect(screen.getByText(/No cierres esta página/)).toBeInTheDocument()
    const salir = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(salir)
    expect(salir.defaultPrevented).toBe(true)
    fireEvent.click(boton('Detener'))
    await act(async () => soltar[0]!())
    expect(await screen.findByRole('button', { name: 'Comprimir los 2 que faltan' })).toBeEnabled()
    expect(soltar).toHaveLength(1)
    expect(container.querySelectorAll('.ficha-archivo--listo')).toHaveLength(1)
    const luego = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(luego)
    expect(luego.defaultPrevented).toBe(false)
  })

  it('si se pierde la conexión para, sin marcar todos como fallidos', async () => {
    servidor({ proceso: () => new Error('No hay conexión con el servidor.') })
    const { container } = await abrir('comprimir', ['a.pdf', 'b.pdf', 'c.pdf'])
    fireEvent.click(boton('Comprimir 3 PDF'))
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión')
    expect(enviados()).toHaveLength(1)
    expect(container.querySelectorAll('.ficha-archivo--error')).toHaveLength(0)
    expect(boton('Comprimir 3 PDF')).toBeEnabled()
  })

  it('una opción que no vale se dice una vez, no en cada archivo', async () => {
    servidor({ proceso: () => error('No se puede escribir «№» en el PDF.', { estado: 400 }) })
    await abrir('marca-agua', ['a.pdf', 'b.pdf'])
    fireEvent.click(boton('Añadir marca de agua a 2 PDF'))
    expect(await screen.findByRole('alert')).toHaveTextContent('№')
    expect(enviados()).toHaveLength(1)
  })

  it('si el servidor está ocupado, espera y sigue', async () => {
    let veces = 0
    servidor({ proceso: () => (++veces < 3 ? error('Hay muchas tareas.', { estado: 503, ocupado: true }) : {}) })
    const { container } = await abrir('comprimir', ['a.pdf', 'b.pdf'])
    vi.useFakeTimers()
    fireEvent.click(boton('Comprimir 2 PDF'))
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(fila(container, 'a.pdf')).toHaveTextContent(/turno/)
    await act(() => vi.advanceTimersByTimeAsync(10000))
    vi.useRealTimers()
    await waitFor(() => expect(container.querySelectorAll('.ficha-archivo--listo')).toHaveLength(2))
  })
  afterEach(() => vi.useRealTimers())

  it('cambiar una opción descarta los resultados anteriores', async () => {
    const { container } = await abrir('comprimir', ['a.pdf', 'b.pdf'])
    fireEvent.click(boton('Comprimir 2 PDF'))
    await screen.findByRole('button', { name: 'Descargar todo (ZIP)' })
    fireEvent.click(screen.getByLabelText('Poco: se ve igual'))
    expect(container.querySelectorAll('.ficha-archivo--listo')).toHaveLength(0)
    expect(boton('Comprimir 2 PDF')).toBeEnabled()
  })

  it('comprimir a un tamaño dice en su fila el que no llega', async () => {
    servidor({ proceso: (n) => ({ blob: { size: (n === 'a.pdf' ? 4 : 7) * 1024 * 1024, arrayBuffer: async () => new ArrayBuffer(0) } as Blob }) })
    const { container } = await abrir('comprimir', ['a.pdf', 'b.pdf'])
    fireEvent.click(screen.getByLabelText('Que pese menos de…'))
    fireEvent.click(boton('5 MB'))
    fireEvent.click(boton('Comprimir 2 PDF'))
    await waitFor(() => expect(fila(container, 'b.pdf')).toHaveTextContent('No se pudo bajar de 5 MB'))
    expect(fila(container, 'a.pdf')).not.toHaveTextContent('No se pudo bajar')
  })

  describe('contraseñas', () => {
    const cifrado = { cifrado: true, pide_contrasena: true, numero_paginas: null }

    it('se pide en la fila del protegido y los demás pueden avanzar', async () => {
      servidor({ info: (n, clave) => (n === 'b.pdf' && clave !== 'secreta' ? cifrado : {}) })
      const { container } = await abrir('comprimir', ['a.pdf', 'b.pdf'])
      expect(boton('Comprimir 1 PDF')).toBeEnabled()
      fireEvent.change(screen.getByLabelText('Contraseña de b.pdf'), { target: { value: 'secreta' } })
      fireEvent.click(boton('Comprobar'))
      fireEvent.click(await screen.findByRole('button', { name: 'Comprimir 2 PDF' }))
      await waitFor(() => expect(container.querySelectorAll('.ficha-archivo--listo')).toHaveLength(2))
      expect(enviados().map((fd) => fd.get('contrasena'))).toEqual([null, 'secreta'])
    })

    it('quitar contraseña: la misma para todos, y otra en la fila del que no la acepta', async () => {
      servidor({
        info: (n) => (n === 'libre.pdf' ? {} : n === 'restringido.pdf' ? { cifrado: true, restringido: true } : cifrado),
        proceso: (n, fd) => (n === 'b.pdf' && fd.get('contrasena') !== 'otra' ? error('La contraseña del PDF es incorrecta.', { pideContrasena: true }) : {}),
      })
      const { container } = await abrir('desproteger', ['a.pdf', 'b.pdf', 'libre.pdf', 'restringido.pdf'])
      expect(fila(container, 'libre.pdf')).toHaveTextContent(/no tiene contraseña/i)
      fireEvent.change(screen.getByLabelText(/^Contraseña actual/), { target: { value: 'comun' } })
      fireEvent.click(boton('Quitar contraseña a 3 PDF'))
      const suya = await screen.findByLabelText('Contraseña de b.pdf')
      expect(enviados().map((fd) => fd.getAll('contrasena'))).toEqual([['comun'], ['comun'], []])
      fireEvent.change(suya, { target: { value: 'otra' } })
      fireEvent.click(boton('Reintentar 1 PDF'))
      await waitFor(() => expect(container.querySelectorAll('.ficha-archivo--listo')).toHaveLength(3))
      expect(enviados().at(-1)!.getAll('contrasena')).toEqual(['otra'])
    })

    it('proteger: el que ya tiene contraseña se aparta', async () => {
      servidor({ info: (n) => (n === 'b.pdf' ? cifrado : {}) })
      const { container } = await abrir('proteger', ['a.pdf', 'b.pdf'])
      expect(fila(container, 'b.pdf')).toHaveTextContent(/Ya tiene contraseña/)
      fireEvent.change(screen.getByLabelText(/^Nueva contraseña/), { target: { value: 'x' } })
      fireEvent.click(boton('Proteger 1 PDF'))
      expect(await screen.findByRole('alert')).toHaveTextContent(/Repite la contraseña/)
      expect(enviados()).toHaveLength(0)
    })
  })

  describe('numeración seguida', () => {
    const paginas: Record<string, number> = { 'a.pdf': 12, 'b.pdf': 3, 'c.pdf': 5 }
    const info = (n: string) => ({ numero_paginas: paginas[n]! })
    const numeros = () => enviados().map((fd) => [archivoDe(fd).name, fd.get('inicio'), fd.get('total')])
    const seguir = () => screen.getByLabelText('Seguir la numeración entre archivos')

    it('cada archivo empieza donde acabó el anterior, en el orden elegido', async () => {
      servidor({ info })
      const { container } = await abrir('numeros-pagina', ['a.pdf', 'b.pdf', 'c.pdf'])
      expect(seguir()).not.toBeChecked()
      fireEvent.click(seguir())
      fireEvent.click(boton('Mover a.pdf después'))
      expect(fila(container, 'a.pdf')).toHaveTextContent('del 4 al 15')
      fireEvent.click(boton('Numerar 3 PDF'))
      await screen.findByRole('button', { name: 'Descargar todo (ZIP)' })
      expect(numeros()).toEqual([['b.pdf', '1', '20'], ['a.pdf', '4', '20'], ['c.pdf', '16', '20']])
      // Otro orden son otros números: lo hecho ya no vale.
      fireEvent.click(boton('Mover a.pdf después'))
      expect(container.querySelectorAll('.ficha-archivo--listo')).toHaveLength(0)
    })

    it('sin seguirla, todos empiezan igual', async () => {
      servidor({ info })
      await abrir('numeros-pagina', ['a.pdf', 'b.pdf'])
      fireEvent.click(boton('Numerar 2 PDF'))
      await screen.findByRole('button', { name: 'Descargar todo (ZIP)' })
      expect(numeros()).toEqual([['a.pdf', '1', null], ['b.pdf', '1', null]])
    })

    it('se detiene en el que falla y continúa desde ahí', async () => {
      let fallar = true
      servidor({ info, proceso: (n) => (n === 'b.pdf' && fallar ? error('Tardó demasiado.') : {}) })
      await abrir('numeros-pagina', ['a.pdf', 'b.pdf', 'c.pdf'])
      fireEvent.click(seguir())
      fireEvent.click(boton('Numerar 3 PDF'))
      const faltan = await screen.findByRole('button', { name: 'Numerar los 2 que faltan' })
      expect(enviados()).toHaveLength(2)
      expect(screen.getByRole('alert')).toHaveTextContent(/se detuvo en b\.pdf/)
      fallar = false
      fireEvent.click(faltan)
      await waitFor(() => expect(enviados()).toHaveLength(4))
      expect(numeros().slice(2)).toEqual([['b.pdf', '13', '20'], ['c.pdf', '16', '20']])
    })

    it('no empieza si hay uno que no se puede leer', async () => {
      servidor({ info: (n) => (n === 'b.pdf' ? error('Dañado.') : info(n)) })
      await abrir('numeros-pagina', ['a.pdf', 'b.pdf'])
      fireEvent.click(seguir())
      expect(boton(/Quita el archivo que no se puede leer/)).toBeDisabled()
      fireEvent.click(boton('Quitar b.pdf'))
      expect(boton('Numerar 1 PDF')).toBeEnabled()
    })
  })

  it('un archivo que cambió en el disco se marca y no detiene a los demás', async () => {
    const { container } = await abrir('comprimir', ['a.pdf', 'b.pdf'])
    // El navegador ya no deja leerlo.
    const leer = vi.spyOn(Blob.prototype, 'arrayBuffer').mockRejectedValueOnce(new DOMException('', 'NotReadableError'))
    fireEvent.click(boton('Comprimir 2 PDF'))
    await waitFor(() => expect(container.querySelectorAll('.ficha-archivo--listo')).toHaveLength(1))
    expect(fila(container, 'a.pdf')).toHaveTextContent(/cambió o ya no está/)
    expect(enviados().map((fd) => archivoDe(fd).name)).toEqual(['b.pdf'])
    leer.mockRestore()
  })

  it('Intro en la contraseña de una fila la comprueba, sin empezar el lote', async () => {
    servidor({ info: (n, clave) => (n === 'b.pdf' && clave !== 'x' ? { cifrado: true, pide_contrasena: true, numero_paginas: null } : {}) })
    await abrir('comprimir', ['a.pdf', 'b.pdf'])
    const campo = screen.getByLabelText('Contraseña de b.pdf')
    fireEvent.change(campo, { target: { value: 'x' } })
    expect(fireEvent.keyDown(campo, { key: 'Enter' })).toBe(false) // no envía el formulario
    expect(await screen.findByRole('button', { name: 'Comprimir 2 PDF' })).toBeEnabled()
    expect(enviados()).toHaveLength(0)
  })

  it('un reintento sin nada nuevo no repite el apunte en «Tus resultados»', async () => {
    servidor({ proceso: (n) => (n === 'c.pdf' ? error('No se pudo.') : {}) })
    const { container } = await abrir('comprimir', ['a.pdf', 'b.pdf', 'c.pdf'])
    fireEvent.click(boton('Comprimir 3 PDF'))
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar 1 PDF' }))
    await waitFor(() => expect(enviados()).toHaveLength(4))
    await screen.findByRole('button', { name: 'Reintentar 1 PDF' })
    expect(container.querySelectorAll('.albaran')).toHaveLength(1)
  })

  it('quitar uno mientras se arma el ZIP no deja guardado el ZIP viejo', async () => {
    const { container } = await abrir('comprimir', ['a.pdf', 'b.pdf', 'c.pdf', 'd.pdf'])
    fireEvent.click(boton('Comprimir 4 PDF'))
    await screen.findByRole('button', { name: 'Descargar todo (ZIP)' })
    fireEvent.click(boton('Quitar a.pdf'))
    let soltar = () => {}
    vi.spyOn(Blob.prototype, 'arrayBuffer').mockImplementationOnce(() => new Promise((r) => { soltar = () => r(new ArrayBuffer(0)) }))
    fireEvent.click(boton('Descargar todo (ZIP)'))
    fireEvent.click(boton('Quitar b.pdf'))
    await act(async () => soltar())
    await waitFor(() => expect(descargarBlob).toHaveBeenCalledTimes(1))
    fireEvent.click(boton('Descargar todo (ZIP)'))
    await waitFor(() => expect(descargarBlob).toHaveBeenCalledTimes(2))
    expect(descargarBlob.mock.calls[1]![1]).toBe('comprimir_2_archivos.zip')
    expect(container.querySelectorAll('.ficha-archivo')).toHaveLength(2)
    vi.restoreAllMocks()
  })

  it('el foco va a «Detener» y no se lo quita a quien ya está en otro sitio', async () => {
    const soltar: (() => void)[] = []
    servidor({ proceso: (n) => new Promise((r) => soltar.push(() => r({ blob: new Blob([n]), nombre: n, tipo: 'application/pdf' }))) })
    await abrir('comprimir', ['a.pdf', 'b.pdf'])
    fireEvent.click(boton('Comprimir 2 PDF'))
    expect(boton('Detener')).toHaveFocus()
    const fuera = document.body.appendChild(document.createElement('input'))
    fuera.focus()
    for (const i of [0, 1]) {
      await waitFor(() => expect(soltar).toHaveLength(i + 1))
      await act(async () => soltar[i]!())
    }
    await screen.findByRole('button', { name: 'Descargar todo (ZIP)' })
    expect(fuera).toHaveFocus()
    fuera.remove()
  })

  it('más de 30 archivos: se quedan los primeros y se avisa', async () => {
    const nombres = Array.from({ length: 32 }, (_, i) => `${i}.pdf`)
    const herramienta = buscarHerramienta('comprimir')!
    const { container } = render(<FormularioGenerico herramienta={herramienta} />)
    elegir(container, nombres)
    expect(await screen.findByRole('alert')).toHaveTextContent(/máximo 30/)
    expect(container.querySelectorAll('.ficha-archivo')).toHaveLength(30)
  })

  it('si se descarta a medias, lo terminado queda en «Tus resultados»', async () => {
    const soltar: (() => void)[] = []
    servidor({ proceso: (n) => new Promise((r) => soltar.push(() => r({ blob: new Blob([n]), nombre: n, tipo: 'application/pdf' }))) })
    const herramienta = buscarHerramienta('comprimir')!
    const vista = (con: boolean) => (
      <TrabajosProvider herramientaActual={herramienta}>{con && <FormularioGenerico herramienta={herramienta} />}<Albaranes /></TrabajosProvider>
    )
    const { container, rerender } = render(vista(true))
    elegir(container, ['a.pdf', 'b.pdf', 'c.pdf'])
    fireEvent.click(await screen.findByRole('button', { name: 'Comprimir 3 PDF' }))
    await waitFor(() => expect(soltar).toHaveLength(1))
    await act(async () => soltar[0]!())
    await waitFor(() => expect(soltar).toHaveLength(2))
    rerender(vista(false))
    await act(async () => soltar[1]!())
    await waitFor(() => expect(container.querySelector('.albaran')!).toHaveTextContent('2 archivos en un ZIP'))
    expect(soltar).toHaveLength(2)
  })
})
