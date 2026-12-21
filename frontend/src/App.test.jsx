import { describe, it, expect, vi } from 'vitest'
import { render, fireEvent, screen, act } from '@testing-library/react'

vi.mock('./api', () => ({
  obtenerLimites: vi.fn(() => Promise.resolve(null)),
  enviarJSON: vi.fn(),
  enviarYDescargar: vi.fn(),
  descargarBlob: vi.fn(),
}))
import App from './App.jsx'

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
