import { describe, it, expect, vi, afterEach } from 'vitest'
import type { Mock } from 'vitest'
import { compartir, sePuedeCompartir } from './compartir'

const resultado = { blob: new Blob(['x']), nombre: 'a.pdf', tipo: 'application/pdf' }
type Datos = { files: File[] }
function telefono({ tactil = true, canShare = () => true, share = vi.fn(() => Promise.resolve()) }: { tactil?: boolean; canShare?: () => boolean; share?: (d: Datos) => Promise<void> } = {}) {
  vi.stubGlobal('matchMedia', () => ({ matches: tactil }))
  vi.stubGlobal('navigator', { canShare, share })
  return share as Mock<(d: Datos) => Promise<void>>
}
afterEach(() => vi.unstubAllGlobals())

describe('compartir', () => {
  it('solo se ofrece en pantallas tactiles que aceptan ese archivo', () => {
    telefono()
    expect(sePuedeCompartir(resultado)).toBe(true)
    telefono({ tactil: false })
    expect(sePuedeCompartir(resultado)).toBe(false)
    telefono({ canShare: () => false }) // p. ej. un ZIP en Android
    expect(sePuedeCompartir(resultado)).toBe(false)
    vi.stubGlobal('navigator', {})
    expect(sePuedeCompartir(resultado)).toBe(false)
  })

  it('comparte el archivo con su nombre y su tipo', async () => {
    const share = telefono()
    expect(await compartir(resultado)).toBe(true)
    const [archivo] = share.mock.calls[0]![0].files
    expect(archivo!.name).toBe('a.pdf')
    expect(archivo!.type).toBe('application/pdf')
  })

  it('cancelar no es un fallo, y no cuenta como guardado', async () => {
    telefono({ share: () => Promise.reject(new DOMException('', 'AbortError')) })
    expect(await compartir(resultado)).toBe(false)
  })

  it('si el telefono no lo permite, avisa a quien llama', async () => {
    telefono({ share: () => Promise.reject(new DOMException('', 'NotAllowedError')) })
    await expect(compartir(resultado)).rejects.toThrow()
  })
})
