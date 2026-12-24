import { StrictMode } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, fireEvent, screen, act } from '@testing-library/react'
import type { RenderOptions } from '@testing-library/react'

vi.mock('./api', () => ({
  obtenerLimites: vi.fn(() => Promise.resolve(null)),
  enviarJSON: vi.fn(),
  enviarYDescargar: vi.fn(),
  descargarBlob: vi.fn(),
}))
import * as api from './api'
import App from './App'
import { archivoDe } from './test/util'

const enviarJSON = vi.mocked(api.enviarJSON)
const enviarYDescargar = vi.mocked(api.enviarYDescargar)

const pdf = new Blob(['%PDF'], { type: 'application/pdf' })

// Comprime un archivo y deja su resultado en pantalla.
async function conResultado(resultado: Partial<api.Resultado> = {}, opciones?: RenderOptions) {
  enviarJSON.mockReset().mockResolvedValue({ numero_paginas: 3, cifrado: false, miniaturas: [] })
  enviarYDescargar.mockReset().mockResolvedValue({ blob: pdf, nombre: 'a_comprimido.pdf', tipo: 'application/pdf', ...resultado })
  window.location.hash = '#comprimir'
  const { container } = render(<App />, opciones)
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [new File(['x'], 'a.pdf')] } })
  await screen.findByText(/3 páginas/)
  fireEvent.click(screen.getByRole('button', { name: 'Comprimir PDF' }))
  await screen.findByText(/^Listo/)
  enviarJSON.mockClear()
}

describe('App · seguir con el resultado', () => {
  it('abre otra herramienta con el resultado ya cargado, una sola vez', async () => {
    await conResultado()
    fireEvent.click(screen.getByRole('button', { name: 'Seguir con este PDF' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Seguir en Proteger' })) })
    expect(screen.getByRole('heading', { level: 1, name: /proteger/i })).toBeInTheDocument()
    const enviado = archivoDe(enviarJSON.mock.calls[0]![1])
    expect([enviado.name, enviado.type, enviado.size]).toEqual(['a_comprimido.pdf', 'application/pdf', pdf.size])
    // "Cambiar archivo" lo suelta: no vuelve a cargarse solo.
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cambiar archivo' })) })
    expect(screen.queryByRole('button', { name: 'Cambiar archivo' })).not.toBeInTheDocument()
    expect(enviarJSON).toHaveBeenCalledTimes(1)
  })

  it('también desde «Tus resultados», incluso en la misma herramienta', async () => {
    await conResultado()
    fireEvent.click(screen.getByRole('button', { name: 'Seguir con a_comprimido.pdf' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Seguir en Comprimir' })) })
    expect(archivoDe(enviarJSON.mock.calls[0]![1]).name).toBe('a_comprimido.pdf')
    expect(screen.queryByText(/^Listo/)).not.toBeInTheDocument()
  })

  it('una herramienta apartada con otro archivo también empieza con el nuevo', async () => {
    await conResultado()
    fireEvent.keyDown(window, { key: '1' })
    fireEvent.keyDown(window, { key: '5' })
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: 'Seguir con a_comprimido.pdf' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Seguir en Comprimir' })) })
    expect(archivoDe(enviarJSON.mock.calls.at(-1)![1]).name).toBe('a_comprimido.pdf')
  })

  const seguirEnUnir = async (boton: string) => {
    fireEvent.click(screen.getByRole('button', { name: boton }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Seguir en Unir' })) })
  }

  it('en Unir se añade a lo que ya había en la lista', async () => {
    await conResultado()
    await seguirEnUnir('Seguir con este PDF')
    expect(screen.getAllByRole('button', { name: /^Quitar a_/ })).toHaveLength(1)
    await seguirEnUnir('Seguir con a_comprimido.pdf') // ya abierta
    expect(await screen.findAllByRole('button', { name: /^Quitar a_/ })).toHaveLength(2)
    // Apartada, y en el paso de girar páginas.
    enviarJSON.mockImplementation((ep) => Promise.resolve({ numero_paginas: 1, miniaturas: ep === 'miniaturas' ? [{ pagina: 1, imagen: 'x' }] : [] }))
    await act(async () => { fireEvent.click(await screen.findByRole('button', { name: 'Girar páginas antes de unir' })) })
    expect(await screen.findByRole('button', { name: /Volver a los archivos/ })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: '3' })
    await seguirEnUnir('Seguir con a_comprimido.pdf')
    expect(await screen.findAllByRole('button', { name: /^Quitar a_/ })).toHaveLength(3)
  })

  it('en Unir termina de revisarlo también en desarrollo (StrictMode)', async () => {
    await conResultado({}, { wrapper: StrictMode })
    await seguirEnUnir('Seguir con este PDF')
    expect(await screen.findByText('3 páginas')).toBeInTheDocument()
  })

  it('en Insertar solo ocupa el documento principal', async () => {
    await conResultado()
    fireEvent.click(screen.getByRole('button', { name: 'Seguir con este PDF' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Seguir en Insertar PDF' })) })
    expect(enviarJSON).toHaveBeenCalledTimes(1)
  })

  it('Esc cierra la lista sin cerrar la herramienta; Imágenes a PDF no se ofrece', async () => {
    await conResultado()
    const boton = screen.getByRole('button', { name: 'Seguir con este PDF' })
    fireEvent.click(boton)
    expect(boton).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByRole('button', { name: 'Seguir en Imágenes a PDF' })).not.toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('button', { name: 'Seguir en Proteger' }), { key: 'Escape' })
    expect(screen.queryByRole('button', { name: 'Seguir en Proteger' })).not.toBeInTheDocument()
    expect(boton).toHaveFocus()
    expect(screen.getByRole('heading', { level: 1, name: 'Comprimir PDF' })).toBeInTheDocument()
  })

  it.each([['un ZIP', 'application/zip'], ['una imagen', 'image/png']])('con %s no aparece', async (_, tipo) => {
    await conResultado({ tipo })
    expect(screen.queryByRole('button', { name: /^Seguir con/ })).not.toBeInTheDocument()
  })
})

describe('App · atajos de teclado', () => {
  it('Esc dentro de un campo solo sale del campo y no cierra la herramienta', async () => {
    render(<App />)
    await act(async () => {})
    fireEvent.keyDown(window, { key: '1' })
    fireEvent.keyDown(window, { key: '5' })
    const titulo = screen.getByRole('heading', { level: 1, name: 'Información del PDF' })
    const buscar = screen.getByRole('searchbox')
    buscar.focus()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(titulo).toBeInTheDocument()
  })

  it('el numero toma la herramienta y Esc la vuelve a colgar', async () => {
    render(<App />)
    await act(async () => {})
    fireEvent.keyDown(window, { key: '2' })
    expect(screen.getByRole('heading', { level: 1, name: 'Dividir PDF' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getByRole('heading', { level: 1, name: /qué quieres hacer con tu pdf/i })).toBeInTheDocument()
    // Lo que estaba abierto queda apartado y se puede recuperar
    expect(screen.getByRole('button', { name: 'Volver a abrirla' })).toHaveFocus()
  })

  it('el "1" espera por si llega un segundo digito (14 = Numerar)', async () => {
    vi.useFakeTimers()
    render(<App />)
    fireEvent.keyDown(window, { key: '1' })
    fireEvent.keyDown(window, { key: '4' })
    expect(screen.getByRole('heading', { level: 1, name: /números de página/i })).toBeInTheDocument()
    vi.useRealTimers()
  })
})

describe('App · un lote en marcha', () => {
  const empezarLote = async () => {
    const soltar: (() => void)[] = []
    enviarJSON.mockReset().mockResolvedValue({ numero_paginas: 1, cifrado: false })
    enviarYDescargar.mockReset().mockImplementation((_, fd) => new Promise((r) => {
      soltar.push(() => r({ blob: pdf, nombre: archivoDe(fd).name, tipo: 'application/pdf' }))
    }))
    window.location.hash = '#comprimir'
    const { container } = render(<App />)
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [1, 2, 3].map((n) => new File(['x'], `${n}.pdf`)) } })
    fireEvent.click(await screen.findByRole('button', { name: 'Comprimir 3 PDF' }))
    await vi.waitFor(() => expect(soltar).toHaveLength(1))
    return { container, soltar }
  }
  const abrirCon = (key: string) => {
    (document.activeElement as HTMLElement).blur() // con el foco en un boton del trabajo, los numeros no cambian de herramienta
    fireEvent.keyDown(window, { key })
  }
  const terminar = async (soltar: (() => void)[], desde: number, hasta: number) => {
    for (let i = desde; i < hasta; i++) {
      await vi.waitFor(() => expect(soltar).toHaveLength(i + 1))
      await act(async () => soltar[i]!())
    }
  }

  it('sigue aunque se abran otras herramientas, y no se puede pisar', async () => {
    const { container, soltar } = await empezarLote()
    abrirCon('2')
    expect(screen.getByRole('heading', { level: 1, name: 'Dividir PDF' })).toBeInTheDocument()
    abrirCon('3')
    expect(screen.getByRole('heading', { level: 1, name: /extraer/i })).toBeInTheDocument()
    await terminar(soltar, 0, 3)
    await vi.waitFor(() => expect(container.querySelector('.albaran')!).toHaveTextContent('3 archivos en un ZIP'))
  })

  it('«Seguir en» no ofrece la herramienta ocupada', async () => {
    await conResultado()
    const { soltar } = await (async () => {
      const soltar: (() => void)[] = []
      enviarYDescargar.mockImplementation((_, fd) => new Promise((r) => {
        soltar.push(() => r({ blob: pdf, nombre: archivoDe(fd).name, tipo: 'application/pdf' }))
      }))
      fireEvent.click(screen.getByRole('button', { name: 'Empezar de cero' }))
      fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [1, 2].map((n) => new File(['x'], `${n}.pdf`)) } })
      fireEvent.click(await screen.findByRole('button', { name: 'Comprimir 2 PDF' }))
      await vi.waitFor(() => expect(soltar).toHaveLength(1))
      return { soltar }
    })()
    fireEvent.click(screen.getByRole('button', { name: 'Seguir con a_comprimido.pdf' }))
    expect(screen.getByRole('button', { name: /^Seguir en Comprimir/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Seguir en Proteger' })).toBeEnabled()
    await terminar(soltar, 0, 2)
  })

  it('«Descartar» sí lo detiene', async () => {
    const { container, soltar } = await empezarLote()
    abrirCon('2')
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    await act(async () => soltar[0]!())
    await vi.waitFor(() => expect(container.querySelector('.albaran')!).toBeInTheDocument())
    expect(soltar).toHaveLength(1)
  })
})

describe('App · sesion caducada', () => {
  it('avisa una sola vez y ofrece volver a entrar', async () => {
    render(<App />)
    await act(async () => {})
    expect(screen.queryByRole('button', { name: 'Volver a entrar' })).not.toBeInTheDocument()
    act(() => { window.dispatchEvent(new Event('pdflite:sesion')) })
    act(() => { window.dispatchEvent(new Event('pdflite:sesion')) })
    expect(screen.getAllByRole('button', { name: 'Volver a entrar' })).toHaveLength(1)
    // Recargar vacia la lista de resultados: se dice antes.
    expect(screen.getByText(/descarga antes/i)).toBeInTheDocument()
  })
})
