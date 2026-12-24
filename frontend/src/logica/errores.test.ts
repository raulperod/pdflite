import { describe, it, expect } from 'vitest'
import { comoError } from './errores'

describe('comoError', () => {
  it('deja igual lo que ya es un error, con sus datos', () => {
    const e = Object.assign(new Error('protegido'), { pideContrasena: true })
    expect(comoError(e)).toBe(e)
  })
  it('convierte cualquier otra cosa', () => {
    expect(comoError('x')).toBeInstanceOf(Error)
    expect(comoError('x').message).toBe('x')
  })
})
