import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, act, fireEvent } from '@testing-library/react'

vi.mock('../api', () => ({ descargarBlob: vi.fn() }))
import * as api from '../api'
import ResultadoDescarga from './ResultadoDescarga'
import Albaranes from './Albaranes'
import { TrabajosProvider } from '../trabajos'

const descargarBlob = vi.mocked(api.descargarBlob)

const resultado = { blob: new Blob(['x']), nombre: 'a.pdf', tipo: 'application/pdf' }
const pintar = () => render(<TrabajosProvider herramientaActual={null}><ResultadoDescarga resultado={resultado} /><Albaranes /></TrabajosProvider>)
beforeEach(() => descargarBlob.mockClear())
afterEach(() => vi.unstubAllGlobals())

describe('Compartir un resultado', () => {
  it('en un ordenador no aparece', () => {
    pintar()
    expect(screen.queryByRole('button', { name: /compartir/i })).not.toBeInTheDocument()
  })

  it('en el movil se comparte desde el resultado y desde la lista', async () => {
    const share = vi.fn(() => Promise.resolve())
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    vi.stubGlobal('navigator', { canShare: () => true, share })
    pintar()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Compartir' })) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Compartir a.pdf' })) })
    expect(share).toHaveBeenCalledTimes(2)
    expect(descargarBlob).not.toHaveBeenCalled()
  })

  it('si el telefono lo rechaza, lo descarga', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    vi.stubGlobal('navigator', { canShare: () => true, share: () => Promise.reject(new DOMException('', 'NotAllowedError')) })
    pintar()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Compartir' })) })
    expect(descargarBlob).toHaveBeenCalledWith(resultado.blob, 'a.pdf')
  })
})
