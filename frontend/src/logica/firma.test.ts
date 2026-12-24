import { describe, it, expect } from 'vitest'
import { quitarFondo } from './firma'

// Una foto de papel con un trazo: `papel(x, y)` da la luz de cada punto.
function foto(ancho: number, alto: number, papel: (x: number, y: number) => number, tinta = [30, 40, 120]) {
  const d = new Uint8ClampedArray(ancho * alto * 4)
  for (let y = 0; y < alto; y++) {
    for (let x = 0; x < ancho; x++) {
      const trazo = x >= 40 && x < 100 && y >= 50 && y < 54
      const luz = papel(x, y)
      const c = trazo ? tinta.map((v) => (v * luz) / 255) : [luz, luz, luz]
      d.set([...c, 255], (y * ancho + x) * 4)
    }
  }
  return d
}
const alfa = (d: Uint8ClampedArray, ancho: number, x: number, y: number) => d[(y * ancho + x) * 4 + 3]

describe('quitarFondo', () => {
  it('deja el trazo y quita el papel, aunque tenga sombra', () => {
    const d = foto(160, 120, (x) => 250 - x) // de 250 a 90
    const caja = quitarFondo(d, 160, 120)!
    expect(alfa(d, 160, 60, 52)).toBeGreaterThan(200)
    for (const [x, y] of [[5, 5], [155, 5], [80, 100], [155, 115]] as const) expect(alfa(d, 160, x, y)).toBe(0)
    expect(caja.x).toBeGreaterThanOrEqual(34)
    expect(caja.x + caja.w).toBeLessThanOrEqual(106)
    expect(caja.y).toBeGreaterThanOrEqual(44)
    expect(caja.y + caja.h).toBeLessThanOrEqual(60)
  })
  it('conserva el color de la tinta', () => {
    const d = foto(160, 120, () => 240)
    quitarFondo(d, 160, 120)
    const i = (52 * 160 + 60) * 4
    expect(d[i + 2]).toBeGreaterThan(d[i]! + 40)
  })
  it('una hoja en blanco no es una firma', () => {
    expect(quitarFondo(foto(160, 120, () => 240, [255, 255, 255]), 160, 120)).toBeNull()
  })
  it('respeta una imagen que ya venía sin fondo', () => {
    const d = new Uint8ClampedArray(20 * 20 * 4)
    d.set([200, 200, 200, 255], (10 * 20 + 10) * 4)
    expect(quitarFondo(d, 20, 20)).toEqual({ x: 10, y: 10, w: 1, h: 1 })
    expect(alfa(d, 20, 10, 10)).toBe(255)
  })
})
