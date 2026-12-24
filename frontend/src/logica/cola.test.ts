import { describe, it, expect } from 'vitest'
import { crearCola } from './cola'

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('crearCola', () => {
  it('nunca pasa del máximo y acaba todas en su sitio', async () => {
    const enCola = crearCola(2)
    let activas = 0
    let pico = 0
    const resultados = await Promise.all([1, 2, 3, 4, 5].map((n) => enCola(async () => {
      pico = Math.max(pico, ++activas)
      await pausa(5)
      activas--
      return n
    })))
    expect(resultados).toEqual([1, 2, 3, 4, 5])
    expect(pico).toBe(2)
  })

  it('un fallo llega a quien lo pidió y no detiene a los demás', async () => {
    const enCola = crearCola(1)
    const mala = enCola(async () => { throw new Error('no') })
    const buena = enCola(async () => 'sí')
    await expect(mala).rejects.toThrow('no')
    await expect(buena).resolves.toBe('sí')
  })
})
