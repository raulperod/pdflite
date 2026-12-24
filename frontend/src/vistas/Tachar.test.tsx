import { StrictMode } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('../api', () => ({ enviarJSON: vi.fn(), enviarYDescargar: vi.fn(), descargarBlob: vi.fn() }))
import * as api from '../api'
import { TrabajosProvider } from '../trabajos'
import Tachar from './Tachar'
import type { PaginaGrande, RespuestaBusqueda } from '../tipos/servidor'
import { medida, textoDe } from '../test/util'

const enviarJSON = vi.mocked(api.enviarJSON)
const enviarYDescargar = vi.mocked(api.enviarYDescargar)

const pdf = () => new File(['%PDF'], 'caso.pdf', { type: 'application/pdf' })
const falla = (mensaje: string, extra?: object) => Object.assign(new Error(mensaje), { estado: 422 }, extra)
const boton = (name: string | RegExp) => screen.getByRole('button', { name })
const marcas = () => JSON.parse(textoDe(enviarYDescargar.mock.lastCall![1], 'marcas'))

let hallazgos: Record<string, RespuestaBusqueda>
function servidor(total: number, extra = {}) {
  enviarJSON.mockImplementation(async (ruta, fd) => {
    if (ruta === 'buscar-texto') return hallazgos[textoDe(fd, 'texto')] ?? { veces: 0, dentro: 0, zonas: [], sin_texto: [] }
    const desde = Number(fd.get('desde'))
    const paginas: PaginaGrande[] = []
    for (let n = desde; n < desde + 5 && n <= total; n++) paginas.push({ pagina: n, ancho: 100, alto: 140, imagen: `data:image/jpeg;base64,${n}` })
    return { numero_paginas: total, paginas, restringido: false, ...extra }
  })
}

async function abrir(total = 7) {
  servidor(total)
  const r = render(<Tachar />)
  fireEvent.change(r.container.querySelector('input[type="file"]')!, { target: { files: [pdf()] } })
  await screen.findByAltText('Página 1')
  return r
}
function dibujar(container: ParentNode, de: [number, number] = [10, 10], a: [number, number] = [50, 50]) {
  const el = container.querySelector('.lienzo')!
  fireEvent.pointerDown(el, { clientX: de[0], clientY: de[1], button: 0, pointerId: 1 })
  fireEvent.pointerMove(el, { clientX: a[0], clientY: a[1], pointerId: 1 })
  fireEvent.pointerUp(el, { clientX: a[0], clientY: a[1], pointerId: 1 })
}
async function buscar(texto: string) {
  fireEvent.change(screen.getByLabelText('Buscar un texto'), { target: { value: texto } })
  fireEvent.click(boton('Marcar todas'))
  await screen.findByText(`«${texto}»`)
}

describe('Tachar', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    hallazgos = { Ana: { veces: 2, dentro: 3, zonas: [[1, 0.1, 0.1, 0.2, 0.02], [6, 0.1, 0.5, 0.2, 0.02]], sin_texto: [4] } }
    enviarYDescargar.mockResolvedValue({ blob: new Blob(['x']), nombre: 'caso_tachado.pdf', tipo: 'application/pdf' })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(medida(0, 0, 100, 100))
  })
  afterEach(() => vi.restoreAllMocks())

  it('marca una zona a mano y la manda con su página', async () => {
    const { container } = await abrir()
    expect(boton('Marca algo para tachar')).toBeDisabled()
    fireEvent.click(boton('Página siguiente'))
    dibujar(container)
    fireEvent.click(boton('Tachar 1 zona'))
    await screen.findByText(/Revísalo antes de enviarlo/)
    expect(enviarYDescargar.mock.lastCall![0]).toBe('tachar')
    const { zonas, palabras } = marcas()
    expect(palabras).toEqual([])
    expect(zonas).toEqual([[2, 0.1, 0.1, expect.closeTo(0.4, 5), expect.closeTo(0.4, 5)]])
  })

  it('abre el PDF que llega de otra herramienta aunque se monte dos veces', async () => {
    servidor(4)
    let pendiente: File | null = pdf()
    const tomarPendiente = () => { const p = pendiente; pendiente = null; return p }
    render(<StrictMode><TrabajosProvider tomarPendiente={tomarPendiente}><Tachar /></TrabajosProvider></StrictMode>)
    expect(await screen.findByAltText('Página 1')).toBeInTheDocument()
  })

  it('ofrece reconocer el texto de las páginas que son imagen', async () => {
    servidor(4)
    const seguirCon = vi.fn()
    const { container } = render(<TrabajosProvider seguirCon={seguirCon}><Tachar /></TrabajosProvider>)
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [pdf()] } })
    await screen.findByAltText('Página 1')
    await buscar('Ana')
    expect(screen.queryByText(/marcas hechas a mano/)).toBeNull()
    fireEvent.click(boton('Añadir una zona en el centro'))
    expect(screen.getByText(/marcas hechas a mano no pasan al PDF reconocido/)).toBeInTheDocument()
    fireEvent.click(boton('Reconocer su texto'))
    expect(seguirCon).toHaveBeenCalledWith('reconocer', expect.objectContaining({ nombre: 'caso.pdf', blob: expect.any(File) }))
  })

  it('las páginas llegan de cinco en cinco y no se vuelven a pedir', async () => {
    await abrir(7)
    for (let n = 2; n <= 6; n++) {
      fireEvent.click(boton('Página siguiente'))
      await screen.findByAltText(`Página ${n}`)
    }
    fireEvent.click(boton('Página anterior'))
    await screen.findByAltText('Página 5')
    expect(enviarJSON.mock.calls.map(([, fd]) => fd.get('desde'))).toEqual(['1', '6'])
  })

  it('una palabra se manda entera: el servidor la quita también de lo que no se ve', async () => {
    await abrir()
    await buscar('Ana')
    expect(screen.getByText(/2 veces en 2 páginas/)).toBeInTheDocument()
    expect(screen.getByText(/3 más dentro de otras palabras/)).toBeInTheDocument()
    expect(screen.getByText(/página 4 es un escaneo/i)).toBeInTheDocument()
    fireEvent.click(boton('Tachar 2 zonas'))
    await waitFor(() => expect(enviarYDescargar).toHaveBeenCalled())
    expect(marcas()).toEqual({ zonas: [], palabras: [{ texto: 'Ana', dentro: false }] })
  })

  it('si se quita una de sus marcas, solo se tachan las otras y se avisa', async () => {
    await abrir()
    await buscar('Ana')
    fireEvent.click(boton('Quitar la zona 1'))
    expect(screen.getByText(/seguirá en el documento/)).toBeInTheDocument()
    fireEvent.click(boton('Tachar 1 zona'))
    await waitFor(() => expect(enviarYDescargar).toHaveBeenCalled())
    expect(marcas()).toEqual({ zonas: [[6, 0.1, 0.5, 0.2, 0.02]], palabras: [] })
  })

  it('quitar la palabra quita todas sus marcas', async () => {
    await abrir()
    await buscar('Ana')
    fireEvent.click(boton('Quitar «Ana»'))
    expect(boton('Marca algo para tachar')).toBeDisabled()
  })

  it('una palabra que no se ve puede estar en el título: se puede quitar igual', async () => {
    await abrir()
    await buscar('Zoe')
    expect(screen.getByText(/No aparece en las páginas/)).toBeInTheDocument()
    fireEvent.click(boton('Quitar de los datos ocultos'))
    await waitFor(() => expect(enviarYDescargar).toHaveBeenCalled())
    expect(marcas().palabras).toEqual([{ texto: 'Zoe', dentro: false }])
  })

  it('«también dentro de otras palabras» viaja en la búsqueda y en el tachado', async () => {
    await abrir()
    fireEvent.click(screen.getByLabelText('También dentro de otras palabras'))
    await buscar('Ana')
    expect(enviarJSON.mock.lastCall![1].get('dentro')).toBe('true')
    fireEvent.click(boton('Tachar 2 zonas'))
    await waitFor(() => expect(marcas().palabras).toEqual([{ texto: 'Ana', dentro: true }]))
  })

  it('se puede marcar sin ratón', async () => {
    await abrir()
    fireEvent.click(boton('Añadir una zona en el centro'))
    expect(boton(/^Zona 1 de la página 1/)).toHaveFocus()
    expect(boton('Tachar 1 zona')).toBeEnabled()
  })

  it('cambiar de página a mitad de un trazo no deja la zona en la página nueva', async () => {
    const { container } = await abrir()
    const lienzo = container.querySelector('.lienzo')!
    fireEvent.pointerDown(lienzo, { clientX: 10, clientY: 10, button: 0, pointerId: 1 })
    fireEvent.pointerMove(lienzo, { clientX: 40, clientY: 40, pointerId: 1 })
    fireEvent.click(boton('Página siguiente'))
    fireEvent.pointerUp(container.querySelector('.lienzo')!, { clientX: 60, clientY: 60, pointerId: 1 })
    expect(boton('Marca algo para tachar')).toBeDisabled()
  })

  it('la misma palabra escrita de otra forma no se añade dos veces', async () => {
    hallazgos['  ana'] = hallazgos.ANÁ = hallazgos.Ana!
    await abrir()
    await buscar('Ana')
    await buscar('ANÁ')
    expect(screen.queryByText('«Ana»')).toBeNull()
    expect(boton('Tachar 2 zonas')).toBeEnabled()
  })

  it('al quitar con el teclado, el foco pasa a otra zona o al botón de añadir', async () => {
    await abrir()
    fireEvent.click(boton('Añadir una zona en el centro'))
    fireEvent.click(boton('Añadir una zona en el centro'))
    fireEvent.keyDown(boton(/^Zona 2 de la página 1/), { key: 'Delete' })
    expect(boton(/^Zona 1 de la página 1/)).toHaveFocus()
    fireEvent.keyDown(boton(/^Zona 1 de la página 1/), { key: 'Delete' })
    expect(boton('Añadir una zona en el centro')).toHaveFocus()
  })

  it('la lista lleva a la página de cada zona', async () => {
    await abrir()
    await buscar('Ana')
    fireEvent.click(boton(/^Ver la zona 2/))
    expect(await screen.findByAltText('Página 6')).toBeInTheDocument()
  })

  it('un cambio después de tachar descarta el resultado', async () => {
    const { container } = await abrir()
    dibujar(container)
    fireEvent.click(boton('Tachar 1 zona'))
    await screen.findByText(/Revísalo antes de enviarlo/)
    fireEvent.click(boton('Quitar la zona 1'))
    expect(screen.queryByText(/Revísalo antes de enviarlo/)).toBeNull()
  })

  it('si el servidor no lo garantiza, se dice y se conservan las marcas', async () => {
    const { container } = await abrir()
    enviarYDescargar.mockRejectedValueOnce(falla('No se pudo borrar del todo lo marcado.'))
    dibujar(container)
    fireEvent.click(boton('Tachar 1 zona'))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo borrar del todo')
    expect(boton('Tachar 1 zona')).toBeEnabled()
  })

  it('pide la contraseña y la usa en todo', async () => {
    enviarJSON.mockRejectedValueOnce(falla('El PDF está protegido con contraseña.', { pideContrasena: true }))
    const { container } = render(<Tachar />)
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [pdf()] } })
    fireEvent.change(await screen.findByLabelText('Contraseña de este PDF'), { target: { value: 'abc' } })
    servidor(2)
    fireEvent.click(boton('Abrir el documento'))
    await screen.findByAltText('Página 1')
    await buscar('Ana')
    expect(enviarJSON.mock.lastCall![1].get('contrasena')).toBe('abc')
    fireEvent.click(boton('Tachar 2 zonas'))
    await waitFor(() => expect(enviarYDescargar.mock.lastCall![1].get('contrasena')).toBe('abc'))
  })

  it('si falla un grupo de páginas se puede reintentar sin perder las marcas', async () => {
    const { container } = await abrir(7)
    dibujar(container)
    fireEvent.change(screen.getByLabelText('Ir a la página'), { target: { value: '6' } })
    enviarJSON.mockRejectedValueOnce(new Error('No hay conexión'))
    fireEvent.submit(screen.getByLabelText('Ir a la página').closest('form')!)
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))
    await screen.findByAltText('Página 6')
    expect(boton('Tachar 1 zona')).toBeEnabled()
  })
})
