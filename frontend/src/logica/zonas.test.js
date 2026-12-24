import { describe, it, expect } from 'vitest'
import { encajar, escalar } from './zonas.js'

describe('zonas', () => {
  it('escalar no deforma ni se sale de la hoja', () => {
    const z = { x: 0.5, y: 0.5, w: 0.2, h: 0.05 }
    const g = escalar(z, 5, 5)
    expect(g.w).toBeCloseTo(0.5)
    expect(g.w / g.h).toBeCloseTo(4)
    const p = escalar(z, -5, -5)
    expect(p.w).toBeGreaterThan(0)
    expect(p.w / p.h).toBeCloseTo(4)
  })
  it('encajar centra lo más grande que cabe', () => {
    const z = encajar({ x: 0.1, y: 0.2, w: 0.4, h: 0.1 }, 2)
    expect(z.w).toBeCloseTo(0.2)
    expect(z.x).toBeCloseTo(0.2)
    expect(z.y).toBeCloseTo(0.2)
  })
})
