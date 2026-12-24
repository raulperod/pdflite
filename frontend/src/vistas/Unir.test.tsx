import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'

// Mock de la capa de API: evita peticiones reales y permite inspeccionar el FormData.
vi.mock('../api', () => ({
  enviarJSON: vi.fn(),
  enviarYDescargar: vi.fn(),
  descargarBlob: vi.fn(),
}))
import * as api from '../api'
import Unir from './Unir'
import type { InfoPDF } from '../tipos/servidor'
import { archivoDe, textoDe } from '../test/util'

const enviarJSON = vi.mocked(api.enviarJSON)
const enviarYDescargar = vi.mocked(api.enviarYDescargar)

function pdfFalso(nombre: string) {
  return new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], nombre, {
    type: 'application/pdf',
  })
}

function miniaturas(n: number) {
  return {
    numero_paginas: n,
    miniaturas: Array.from({ length: n }, (_, i) => ({
      pagina: i + 1,
      ancho: 10,
      alto: 10,
      rotacion: 0,
      imagen: 'data:image/png;base64,AA',
    })),
  }
}

const blobOk = { blob: new Blob(['x']), nombre: 'unido.pdf', tipo: 'application/pdf' }

// enviarJSON responde segun el endpoint: 'info' al anadir cada archivo y
// 'miniaturas' (en el orden dado) al pasar a girar paginas.
interface Respuestas {
  info?: (nombre: string, clave: FormDataEntryValue | null) => Partial<InfoPDF> | Error
  minis?: object[]
}
function servidor({ info = () => ({ numero_paginas: 2, cifrado: false }), minis = [] }: Respuestas = {}) {
  const cola = [...minis]
  enviarJSON.mockImplementation((ep, fd) => {
    if (ep === 'info') {
      const r = info(archivoDe(fd).name, fd.get('contrasena'))
      return r instanceof Error ? Promise.reject(r) : Promise.resolve(r)
    }
    return Promise.resolve(cola.shift())
  })
}

async function anadir(container: ParentNode, nombres: string[]) {
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: nombres.map(pdfFalso) } })
  await waitFor(() => expect(container.querySelectorAll('.ficha-archivo--revisando')).toHaveLength(0))
}

describe('Unir — flujo con rotacion de paginas', () => {
  beforeEach(() => vi.clearAllMocks())

  it('carga miniaturas, gira una pagina y une enviando las rotaciones en orden', async () => {
    servidor({ minis: [miniaturas(2), miniaturas(1)] })
    enviarYDescargar.mockResolvedValue(blobOk)

    const { container } = render(<Unir />)
    await anadir(container, ['a.pdf', 'b.pdf'])

    fireEvent.click(screen.getByText(/Girar páginas antes/i))

    // 2 + 1 = 3 miniaturas tras pedirlas por archivo.
    await waitFor(() => expect(container.querySelectorAll('.ficha-pagina')).toHaveLength(3))

    // Gira la segunda pagina (doc1.pag2) 90 grados a la derecha.
    const segunda = container.querySelectorAll('.ficha-pagina')[1]
    fireEvent.click(segunda!.querySelector('button[aria-label="Girar página 2 del PDF 1 a la derecha"]')!)

    fireEvent.click(screen.getByText(/Unir 2 PDFs/i))
    await waitFor(() => expect(enviarYDescargar).toHaveBeenCalled())

    const fd = enviarYDescargar.mock.calls[0]![1]
    expect(fd.get('rotaciones')).toBe('0,90,0')
    expect(fd.getAll('archivos')).toHaveLength(2)
  })

  it('unir directamente (accion principal) no envia el campo rotaciones', async () => {
    servidor()
    enviarYDescargar.mockResolvedValue(blobOk)

    const { container } = render(<Unir />)
    await anadir(container, ['a.pdf', 'b.pdf'])

    fireEvent.click(screen.getByRole('button', { name: 'Unir 2 PDFs' }))
    await waitFor(() => expect(enviarYDescargar).toHaveBeenCalled())

    const fd = enviarYDescargar.mock.calls[0]![1]
    expect(fd.get('rotaciones')).toBeNull()
    expect(fd.getAll('archivos')).toHaveLength(2)
  })
})

describe('Unir — anuncio al girar todas', () => {
  beforeEach(() => vi.clearAllMocks())

  it('cada pulsación de "Todas" cambia el anuncio (el lector lo repite)', async () => {
    servidor({ minis: [miniaturas(2), miniaturas(1)] })
    const { container } = render(<Unir />)
    await anadir(container, ['a.pdf', 'b.pdf'])
    fireEvent.click(screen.getByText(/Girar páginas antes/i))
    await waitFor(() => expect(container.querySelectorAll('.ficha-pagina')).toHaveLength(3))

    const region = container.querySelector('[aria-live="polite"]')
    const derecha = () => screen.getByRole('button', { name: 'Girar todas a la derecha' })
    fireEvent.click(derecha())
    expect(region!.textContent).toBe('Todas las páginas giradas a la derecha')
    fireEvent.click(derecha())
    expect(region!.textContent).toBe('Todas las páginas puestas del revés')

    // Con angulos distintos, el contador mantiene el texto cambiante.
    fireEvent.click(container.querySelectorAll('.ficha-pagina')[0]!.querySelector('[aria-label$="a la derecha"]')!)
    fireEvent.click(derecha())
    const primero = region!.textContent
    fireEvent.click(derecha())
    expect(region!.textContent).not.toBe(primero)
  })
})

describe('Unir — cada archivo se revisa al añadirlo', () => {
  beforeEach(() => vi.clearAllMocks())

  it('un PDF protegido pide su contraseña en su fila y se envía al unir', async () => {
    servidor({
      info: (nombre, clave) =>
        nombre === 'b.pdf' && clave !== 'secreta' ? { numero_paginas: null, cifrado: true } : { numero_paginas: 3, cifrado: nombre === 'b.pdf' },
    })
    enviarYDescargar.mockResolvedValue(blobOk)
    const { container } = render(<Unir />)
    await anadir(container, ['a.pdf', 'b.pdf'])
    expect(screen.getByRole('button', { name: 'Escribe la contraseña de los PDF protegidos' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Contraseña de b.pdf'), { target: { value: 'secreta' } })
    fireEvent.click(screen.getByRole('button', { name: 'Comprobar' }))
    const unirBoton = await screen.findByRole('button', { name: 'Unir 2 PDFs' })
    fireEvent.click(unirBoton)
    await waitFor(() => expect(enviarYDescargar).toHaveBeenCalled())
    expect(JSON.parse(textoDe(enviarYDescargar.mock.calls[0]![1], 'contrasenas'))).toEqual(['', 'secreta'])
  })

  it('avisa en la fila del PDF que tiene restricciones, sin pedir nada', async () => {
    servidor({ info: (nombre) => ({ numero_paginas: 1, cifrado: nombre === 'b.pdf', pide_contrasena: false, restringido: nombre === 'b.pdf' }) })
    const { container } = render(<Unir />)
    await anadir(container, ['a.pdf', 'b.pdf'])
    const filas = container.querySelectorAll('.ficha-archivo')
    expect(filas[0]).not.toHaveTextContent(/restricciones/)
    expect(filas[1]).toHaveTextContent(/restricciones/)
    expect(screen.getByRole('button', { name: 'Unir 2 PDFs' })).toBeEnabled()
  })

  it('un archivo dañado se marca en su fila y bloquea la unión hasta quitarlo', async () => {
    servidor({ info: (nombre) => (nombre === 'roto.pdf' ? new Error('El PDF está dañado o no se puede leer.') : { numero_paginas: 1, cifrado: false }) })
    const { container } = render(<Unir />)
    await anadir(container, ['a.pdf', 'b.pdf', 'roto.pdf'])
    expect(container.querySelector('.ficha-archivo--danado')!).toHaveTextContent('dañado')
    expect(screen.getByRole('button', { name: 'Quita el archivo que no se puede leer' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Quitar roto.pdf' }))
    expect(screen.getByRole('button', { name: 'Unir 2 PDFs' })).toBeEnabled()
  })

  it('cambiar el orden retira el resultado anterior', async () => {
    servidor()
    enviarYDescargar.mockResolvedValue(blobOk)
    const { container } = render(<Unir />)
    await anadir(container, ['a.pdf', 'b.pdf'])
    fireEvent.click(screen.getByRole('button', { name: 'Unir 2 PDFs' }))
    await screen.findByRole('button', { name: 'Descargar' })
    fireEvent.click(screen.getByRole('button', { name: 'Mover a.pdf después' }))
    expect(screen.queryByRole('button', { name: 'Descargar' })).not.toBeInTheDocument()
  })
})

describe('Unir — servidor ocupado', () => {
  const ocupado = () => Object.assign(new Error('Hay muchas tareas en marcha.'), { estado: 503, ocupado: true })
  const elegir = (container: ParentNode, nombres: string[]) =>
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: nombres.map(pdfFalso) } })
  const avanzar = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
  })
  afterEach(() => vi.useRealTimers())

  it('revisa los PDF de dos en dos', async () => {
    let activas = 0
    let pico = 0
    enviarJSON.mockImplementation(async () => {
      pico = Math.max(pico, ++activas)
      await new Promise((r) => setTimeout(r, 10))
      activas--
      return { numero_paginas: 1, cifrado: false }
    })
    const { container } = render(<Unir />)
    elegir(container, Array.from({ length: 10 }, (_, i) => `${i}.pdf`))
    await avanzar(200)
    expect(enviarJSON).toHaveBeenCalledTimes(10)
    expect(pico).toBe(2)
    expect(container.querySelectorAll('.ficha-archivo--revisando')).toHaveLength(0)
  })

  it('reintenta y no marca el PDF como dañado', async () => {
    enviarJSON.mockRejectedValueOnce(ocupado()).mockResolvedValue({ numero_paginas: 7, cifrado: false })
    const { container } = render(<Unir />)
    elegir(container, ['a.pdf'])
    await avanzar(100)
    expect(container.querySelector('.ficha-archivo--revisando')!).toBeInTheDocument()
    await avanzar(3000)
    expect(enviarJSON).toHaveBeenCalledTimes(2)
    expect(container.querySelector('.ficha-archivo--danado')).not.toBeInTheDocument()
    expect(container.querySelector('.ficha-archivo')!).toHaveTextContent('7 páginas')
  })

  it('aguanta un rato ocupado, espaciando los intentos, y luego lo explica', async () => {
    enviarJSON.mockImplementation(() => Promise.reject(ocupado()))
    const { container } = render(<Unir />)
    elegir(container, ['a.pdf'])
    await avanzar(60000)
    expect(container.querySelector('.ficha-archivo--revisando')!).toBeInTheDocument()
    expect(enviarJSON.mock.calls.length).toBeLessThanOrEqual(6)
    await avanzar(90000)
    expect(enviarJSON).toHaveBeenCalledTimes(6)
    const fila = container.querySelector('.ficha-archivo--danado')
    expect(fila).toHaveTextContent('No se pudo revisar: el servidor está ocupado. Quita el archivo y vuelve a añadirlo.')
    expect(fila).not.toHaveTextContent('Quítalo de la lista')
    expect(screen.queryByText(/no se puede leer/i)).not.toBeInTheDocument()
  })

  it('deja de reintentar un archivo quitado', async () => {
    enviarJSON.mockImplementation(() => Promise.reject(ocupado()))
    const { container } = render(<Unir />)
    elegir(container, ['a.pdf'])
    await avanzar(100)
    fireEvent.click(screen.getByRole('button', { name: 'Quitar a.pdf' }))
    await avanzar(20000)
    expect(enviarJSON).toHaveBeenCalledTimes(1)
  })
})
