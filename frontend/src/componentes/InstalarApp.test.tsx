import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, act, fireEvent } from '@testing-library/react'
import InstalarApp from './InstalarApp'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15'
function navegador({ userAgent = 'Chrome', maxTouchPoints = 0, instalada = false } = {}) {
  vi.stubGlobal('navigator', { userAgent, maxTouchPoints })
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: instalada && q.includes('standalone') }))
}
function ofrecer(outcome = 'accepted') {
  const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn(() => Promise.resolve()),
    userChoice: Promise.resolve({ outcome }),
  })
  act(() => { window.dispatchEvent(e) })
  return e
}
afterEach(() => {
  act(() => { window.dispatchEvent(new Event('appinstalled')) }) // olvida la oferta anterior
  vi.unstubAllGlobals()
})

describe('InstalarApp', () => {
  it('no muestra nada si el navegador no ofrece instalar', () => {
    navegador()
    const { container } = render(<InstalarApp />)
    expect(container).toBeEmptyDOMElement()
  })

  it('el boton abre la instalacion y despues desaparece', async () => {
    navegador()
    render(<InstalarApp />)
    const e = ofrecer()
    expect(e.defaultPrevented).toBe(true)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Instalar PDFLITE' })) })
    expect(e.prompt).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('recuerda la oferta que llego antes de mostrarse', () => {
    navegador()
    ofrecer()
    render(<InstalarApp />)
    expect(screen.getByRole('button', { name: 'Instalar PDFLITE' })).toBeInTheDocument()
  })

  it('en iPhone y iPad explica como agregarla', () => {
    navegador({ userAgent: IPHONE, maxTouchPoints: 5 })
    const { unmount } = render(<InstalarApp />)
    expect(screen.getByText(/Agregar a inicio/)).toBeInTheDocument()
    unmount()
    navegador({ userAgent: MAC, maxTouchPoints: 5 }) // el iPad se presenta como Mac
    render(<InstalarApp />)
    expect(screen.getByText(/Agregar a inicio/)).toBeInTheDocument()
  })

  it('no confunde un Mac con un iPad', () => {
    navegador({ userAgent: MAC })
    const { container } = render(<InstalarApp />)
    expect(container).toBeEmptyDOMElement()
  })

  it('no aparece si ya esta instalada', () => {
    navegador({ userAgent: IPHONE, maxTouchPoints: 5, instalada: true })
    const { container } = render(<InstalarApp />)
    expect(container).toBeEmptyDOMElement()
  })
})
