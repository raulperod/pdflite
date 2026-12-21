import { describe, it, expect } from 'vitest'
import {
  agruparRotaciones,
  aplanarRotaciones,
  hayRotaciones,
  describirGiro,
  normalizarAngulo,
} from './rotaciones.js'

describe('normalizarAngulo', () => {
  it('suma y mantiene en [0,360)', () => {
    expect(normalizarAngulo(0, 90)).toBe(90)
    expect(normalizarAngulo(270, 90)).toBe(0)
    expect(normalizarAngulo(90, -90)).toBe(0)
    expect(normalizarAngulo(0, -90)).toBe(270)
  })

  it('trata el valor inicial indefinido como 0', () => {
    expect(normalizarAngulo(undefined, 90)).toBe(90)
  })
})

describe('agruparRotaciones', () => {
  const paginas = [{ pagina: 1 }, { pagina: 2 }, { pagina: 3 }, { pagina: 4 }]

  it('agrupa por angulo neto', () => {
    const grupos = agruparRotaciones(paginas, { 1: 90, 2: 90, 3: 180 })
    expect(grupos).toEqual({ 90: [1, 2], 180: [3], 270: [] })
  })

  it('ignora paginas sin rotacion (0)', () => {
    const grupos = agruparRotaciones(paginas, { 1: 0, 4: 270 })
    expect(grupos).toEqual({ 90: [], 180: [], 270: [4] })
  })

  it('sin rotaciones devuelve grupos vacios', () => {
    expect(agruparRotaciones(paginas, {})).toEqual({ 90: [], 180: [], 270: [] })
  })
})

describe('hayRotaciones', () => {
  it('detecta si hay alguna rotacion', () => {
    expect(hayRotaciones({ 90: [], 180: [], 270: [] })).toBe(false)
    expect(hayRotaciones({ 90: [2], 180: [], 270: [] })).toBe(true)
  })
})

describe('aplanarRotaciones', () => {
  const paginas = [{ clave: 'a' }, { clave: 'b' }, { clave: 'c' }]

  it('devuelve null si no hay ninguna rotacion', () => {
    expect(aplanarRotaciones(paginas, {})).toBeNull()
    expect(aplanarRotaciones(paginas, { a: 0, b: 0 })).toBeNull()
  })

  it('respeta el orden de las paginas', () => {
    expect(aplanarRotaciones(paginas, { b: 90, c: 180 })).toEqual([0, 90, 180])
  })
})

describe('describirGiro', () => {
  it('dice el giro en palabras, sin grados', () => {
    expect(describirGiro(0, 'corto')).toBe('Sin girar')
    expect(describirGiro(90)).toBe('girada a la derecha')
    expect(describirGiro(180, 'plural')).toBe('puestas del revés')
    expect(describirGiro(-90, 'corto')).toBe('Girada a la izquierda')
  })
})
