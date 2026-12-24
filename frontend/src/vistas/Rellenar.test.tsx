import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react'

vi.mock('../api', () => ({ enviarJSON: vi.fn(), enviarYDescargar: vi.fn(), descargarBlob: vi.fn() }))
vi.mock('../logica/firma', async (original) => ({ ...(await original()), firmaDeTexto: vi.fn(), firmaDeTrazos: vi.fn(), firmaDeFoto: vi.fn() }))
import * as api from '../api'
import { firmaDeFoto, firmaDeTexto, firmaDeTrazos } from '../logica/firma'
import type { Firma } from '../logica/firma'
import type { CampoPDF, RespuestaCampos } from '../tipos/servidor'
import Rellenar from './Rellenar'
import { medida, textoDe } from '../test/util'

const enviarJSON = vi.mocked(api.enviarJSON)
const enviarYDescargar = vi.mocked(api.enviarYDescargar)

const boton = (name: string | RegExp) => screen.getByRole('button', { name })
interface Caja { pagina: number; x: number; y: number; w: number; h: number }
interface Cambios { campos: Record<string, unknown>; textos: object[]; palomas: Caja[]; firmas: (Caja & { imagen: number })[] }
const mandado = () => {
  const fd = enviarYDescargar.mock.lastCall![1]
  return { cambios: JSON.parse(textoDe(fd, 'cambios')) as Cambios, fijar: fd.get('fijar'), imagenes: fd.getAll('imagenes') }
}
const parte = (mas = {}) => ({ pagina: 1, x: 0.1, y: 0.1, w: 0.4, h: 0.03, estado: null, ...mas })
const campo = (nombre: string, tipo: CampoPDF['tipo'], mas: Partial<CampoPDF> = {}): CampoPDF => ({
  nombre, tipo, etiqueta: nombre, valor: tipo === 'lista' ? [] : '', opciones: [], multilinea: false, varias: false, editable: false,
  solo_lectura: false, maximo: null, partes: [parte()], ...mas,
})
const CAMPOS = [
  campo('Nombre', 'texto', { valor: 'viejo', maximo: 30 }),
  campo('Notas', 'texto', { multilinea: true }),
  campo('Total', 'texto', { valor: '10', solo_lectura: true }),
  campo('Acepto', 'casilla', { partes: [parte({ estado: '0' })] }),
  campo('Pago', 'opcion', { partes: [parte({ estado: '0' }), parte({ estado: '1' })] }),
  campo('Estado', 'lista', { opciones: [['1', 'Uno'], ['2', 'Dos']], valor: ['1'] }),
  campo('Página dos', 'texto', { partes: [parte({ pagina: 2 })] }),
]

async function abrir({ campos = [], total = 3, hojas, ...mas }: Partial<RespuestaCampos> & { total?: number } = {}) {
  enviarJSON.mockImplementation(async (ruta) => {
    if (ruta === 'campos') return { campos, hojas: hojas ?? Array.from({ length: total }, () => [600, 800]), firmado: false, xfa: false, ...mas }
    return { numero_paginas: total, restringido: false, paginas: [1, 2, 3].slice(0, total).map((n) => ({ pagina: n, ancho: 600, alto: 800, imagen: `data:,${n}` })) }
  })
  const r = render(<Rellenar />)
  fireEvent.change(r.container.querySelector('input[type="file"]')!, { target: { files: [new File(['%PDF'], 'hoja.pdf', { type: 'application/pdf' })] } })
  await screen.findByAltText('Página 1')
  return r
}
const tocar = (container: ParentNode, x = 50, y = 50) => fireEvent.click(container.querySelector('.lienzo')!, { clientX: x, clientY: y, detail: 1 })
async function crearFirma() {
  fireEvent.click(boton('Firma'))
  fireEvent.click(await screen.findByRole('radio', { name: 'Escribirla' }))
  fireEvent.change(screen.getByLabelText('Tu nombre'), { target: { value: 'Ana' } })
  fireEvent.click(boton('Usar esta firma'))
  await waitFor(() => expect(screen.queryByLabelText('Tu nombre')).toBeNull())
}

describe('Rellenar', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    enviarYDescargar.mockResolvedValue({ blob: new Blob(['x']), nombre: 'hoja_rellenado.pdf', tipo: 'application/pdf' })
    const firma = async () => ({ blob: new Blob(['png'], { type: 'image/png' }), url: 'data:,firma', forma: 3 })
    for (const f of [firmaDeTexto, firmaDeTrazos, firmaDeFoto]) vi.mocked(f as () => Promise<Firma>).mockImplementation(firma)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(medida(0, 0, 100, 100))
    HTMLDialogElement.prototype.showModal ??= function () { this.open = true }
    HTMLDialogElement.prototype.close ??= function () { this.open = false; this.dispatchEvent(new Event('close')) }
  })
  afterEach(() => vi.restoreAllMocks())

  it('rellena cada tipo de campo y solo manda lo que cambió', async () => {
    await abrir({ campos: CAMPOS })
    expect(screen.getByLabelText('Nombre')).toHaveValue('viejo')
    expect(screen.getByLabelText('Nombre')).toHaveAttribute('maxlength', '30')
    expect(screen.getByLabelText('Total')).toHaveAttribute('readonly')
    expect(screen.queryByLabelText('Página dos')).toBeNull()
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Ana' } })
    fireEvent.click(screen.getByLabelText('Acepto'))
    fireEvent.click(screen.getAllByRole('radio', { name: /Pago/ })[1]!)
    fireEvent.change(screen.getByLabelText('Estado'), { target: { value: '2' } })
    fireEvent.click(boton('Página siguiente'))
    fireEvent.change(screen.getByLabelText('Página dos'), { target: { value: 'sí' } })
    fireEvent.click(boton('Página anterior'))
    expect(screen.getByLabelText('Nombre')).toHaveValue('Ana')
    fireEvent.click(boton('Crear el PDF'))
    await screen.findByText(/hoja_rellenado/)
    expect(enviarYDescargar.mock.lastCall![0]).toBe('rellenar')
    expect(mandado()).toEqual({
      cambios: { campos: { Nombre: 'Ana', Acepto: '0', Pago: '1', Estado: ['2'], 'Página dos': 'sí' }, textos: [], palomas: [], firmas: [] },
      fijar: 'true', imagenes: [],
    })
  })

  it('una casilla se puede desmarcar, y se puede dejar editable', async () => {
    await abrir({ campos: [campo('Acepto', 'casilla', { valor: '0', partes: [parte({ estado: '0' })] })] })
    fireEvent.click(screen.getByLabelText('Acepto'))
    fireEvent.click(screen.getByLabelText(/Que ya no se pueda cambiar/))
    fireEvent.click(boton('Crear el PDF'))
    await waitFor(() => expect(enviarYDescargar).toHaveBeenCalled())
    expect(mandado()).toMatchObject({ cambios: { campos: { Acepto: '' } }, fijar: 'false' })
  })

  it('sin campos se escribe encima: texto, fecha y ✓ donde se toque', async () => {
    const { container } = await abrir()
    expect(screen.queryByLabelText(/Que ya no se pueda cambiar/)).toBeNull()
    expect(boton('Crear el PDF')).toBeDisabled()
    fireEvent.click(boton('Texto'))
    tocar(container, 20, 40)
    fireEvent.change(screen.getByLabelText('Texto 1'), { target: { value: 'Hola' } })
    fireEvent.click(boton('✓'))
    tocar(container, 50, 50)
    fireEvent.click(boton('Página siguiente'))
    fireEvent.click(boton('Fecha'))
    tocar(container, 10, 10)
    fireEvent.click(boton('Crear el PDF'))
    await waitFor(() => expect(enviarYDescargar).toHaveBeenCalled())
    const { textos, palomas } = mandado().cambios
    expect(textos).toHaveLength(2)
    expect(textos[0]).toEqual({ pagina: 1, x: 0.2, y: expect.closeTo(0.391, 3), tamano: expect.closeTo(12 / 800, 5), texto: 'Hola' })
    expect(textos[1]).toMatchObject({ pagina: 2, texto: expect.stringMatching(/\d{1,2}\/\d{1,2}\/20\d\d/) })
    expect(palomas).toHaveLength(1)
    expect(palomas[0]!.x + palomas[0]!.w / 2).toBeCloseTo(0.5)
  })

  it('un texto vacío no cuenta', async () => {
    const { container } = await abrir()
    fireEvent.click(boton('Texto'))
    tocar(container)
    expect(boton('Crear el PDF')).toBeDisabled()
    fireEvent.blur(screen.getByLabelText('Texto 1'))
    expect(screen.queryByLabelText('Texto 1')).toBeNull()
  })

  it('con el teclado se pone en el centro, y se mueve, crece y se quita', async () => {
    await abrir()
    fireEvent.click(boton('✓'), { detail: 0 })
    fireEvent.click(boton('✓'), { detail: 0 })
    const paloma = await screen.findByRole('button', { name: /^✓ 1/ })
    const antes = paloma.style.left
    fireEvent.keyDown(paloma, { key: 'ArrowRight' })
    expect(parseFloat(paloma.style.left)).toBeGreaterThan(parseFloat(antes))
    const ancho = parseFloat(paloma.style.width)
    fireEvent.keyDown(paloma, { key: 'ArrowRight', shiftKey: true })
    expect(parseFloat(paloma.style.width)).toBeGreaterThan(ancho)
    fireEvent.keyDown(paloma, { key: 'Delete' })
    expect(screen.queryByRole('button', { name: /^✓ 1/ })).toBeNull()
  })

  it('la firma se crea una vez, se pone y se repite en todas las páginas', async () => {
    const { container } = await abrir()
    await crearFirma()
    expect(firmaDeTexto).toHaveBeenCalledWith('Ana', expect.any(String))
    tocar(container, 50, 80)
    const puesta = screen.getByRole('button', { name: /^Firma 1/ })
    fireEvent.focus(puesta)
    fireEvent.click(boton('Repetir en todas las páginas'))
    fireEvent.click(boton('Página siguiente'))
    expect(screen.getByRole('button', { name: /^Firma 1/ })).toBeInTheDocument()
    fireEvent.click(boton('Crear el PDF'))
    await waitFor(() => expect(enviarYDescargar).toHaveBeenCalled())
    const { cambios, imagenes } = mandado()
    expect(cambios.firmas.map((f) => [f.pagina, f.imagen])).toEqual([[1, 0], [2, 0], [3, 0]])
    // forma 3 en una hoja de 600 x 800
    expect((cambios.firmas[0]!.w * 600) / (cambios.firmas[0]!.h * 800)).toBeCloseTo(3)
    expect(imagenes).toHaveLength(1)
    expect(screen.getAllByText(/no una firma electrónica/i).length).toBeGreaterThan(0)
  })

  it('al repetir, la firma no se deforma en hojas de otra medida ni se sale', async () => {
    const { container } = await abrir({ hojas: [[600, 800], [800, 600], [200, 100]] })
    await crearFirma()
    tocar(container, 90, 95)
    fireEvent.click(boton('Repetir en todas las páginas'))
    fireEvent.click(boton('Crear el PDF'))
    await waitFor(() => expect(enviarYDescargar).toHaveBeenCalled())
    const { firmas } = mandado().cambios
    const hojas: [number, number][] = [[600, 800], [800, 600], [200, 100]]
    for (const f of firmas) {
      const [ancho, alto] = hojas[f.pagina - 1]!
      expect((f.w * ancho) / (f.h * alto)).toBeCloseTo(3)
      expect(f!.x + f!.w).toBeLessThanOrEqual(1.0001)
      expect(f!.y + f!.h).toBeLessThanOrEqual(1.0001)
    }
    expect(firmas[0]!.w * 600).toBeCloseTo(firmas[1]!.w * 800)
  })

  it('repetir otra vez, desde cualquier copia, las coloca de nuevo sin duplicarlas', async () => {
    const { container } = await abrir()
    await crearFirma()
    tocar(container, 50, 80)
    fireEvent.click(boton('Repetir en todas las páginas'))
    fireEvent.click(boton('Página siguiente'))
    const copia = screen.getByRole('button', { name: /^Firma 1/ })
    fireEvent.focus(copia)
    fireEvent.keyDown(copia, { key: 'ArrowLeft' })
    fireEvent.click(boton('Repetir en todas las páginas'))
    fireEvent.click(boton('Crear el PDF'))
    await waitFor(() => expect(enviarYDescargar).toHaveBeenCalled())
    const { firmas } = mandado().cambios
    expect(firmas.map((f) => f.pagina).sort()).toEqual([1, 2, 3])
    expect(new Set(firmas.map((f) => f.x.toFixed(4))).size).toBe(1)
  })

  it('si se cancela mientras se prepara, la firma no aparece', async () => {
    let terminar: (firma: Firma) => void
    vi.mocked(firmaDeTexto).mockImplementation(() => new Promise((r) => { terminar = r }))
    await abrir()
    fireEvent.click(boton('Firma'))
    fireEvent.click(await screen.findByRole('radio', { name: 'Escribirla' }))
    fireEvent.change(screen.getByLabelText('Tu nombre'), { target: { value: 'Ana' } })
    fireEvent.click(boton('Usar esta firma'))
    fireEvent.click(boton('Cancelar'))
    await act(async () => terminar({ blob: new Blob(['x']), url: 'data:,', forma: 3 }))
    expect(screen.queryByRole('list', { name: 'Tus firmas' })).toBeNull()
  })

  it('en un hueco de firma del formulario, la firma cae justo ahí', async () => {
    await abrir({ campos: [campo('Firma del cliente', 'firma', { partes: [parte({ x: 0.5, y: 0.8, w: 0.4, h: 0.05 })] })] })
    fireEvent.click(boton(/Firmar aquí/))
    fireEvent.click(await screen.findByRole('radio', { name: 'Escribirla' }))
    fireEvent.change(screen.getByLabelText('Tu nombre'), { target: { value: 'Ana' } })
    fireEvent.click(boton('Usar esta firma'))
    await screen.findByRole('button', { name: /^Firma 1/ })
    fireEvent.click(boton('Crear el PDF'))
    await waitFor(() => expect(enviarYDescargar).toHaveBeenCalled())
    const f = mandado().cambios.firmas[0]
    expect(f!.x).toBeGreaterThanOrEqual(0.5)
    expect(f!.x + f!.w).toBeLessThanOrEqual(0.9001)
    expect(f!.y + f!.h).toBeLessThanOrEqual(0.8501)
  })

  it('quitar una firma de la lista la quita de las hojas', async () => {
    const { container } = await abrir()
    await crearFirma()
    tocar(container)
    fireEvent.click(boton('Olvidar la firma 1'))
    expect(screen.queryByRole('button', { name: /^Firma 1/ })).toBeNull()
    expect(boton('Crear el PDF')).toBeDisabled()
  })

  it('avisa de una firma electrónica y de un formulario de Adobe', async () => {
    await abrir({ firmado: true, xfa: true })
    expect(screen.getByText(/dejará de ser válida/)).toBeInTheDocument()
    expect(screen.getByText(/Adobe Reader/)).toBeInTheDocument()
  })

  it('si algo no cabe, enseña el aviso y no se pierde lo escrito', async () => {
    enviarYDescargar.mockRejectedValue(new Error('Lo que has escrito en «Nombre» no cabe en su hueco. Acórtalo.'))
    await abrir({ campos: CAMPOS })
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'larguísimo' } })
    fireEvent.click(boton('Crear el PDF'))
    expect(await screen.findByText(/no cabe en su hueco/)).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre')).toHaveValue('larguísimo')
    expect(within(screen.getByRole('group', { name: 'Rellenar la hoja' })).getByLabelText('Nombre')).toBeEnabled()
  })
})
