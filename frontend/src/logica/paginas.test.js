import { describe, it, expect } from 'vitest'
import { compactar, cortesDesdeGrupos, parsearGrupos, parsearSeleccion, rangosDesdeCortes } from './paginas.js'

describe('rangos de paginas', () => {
  it('parsea grupos y ordena rangos invertidos', () => {
    expect(parsearGrupos('1-3,5', 6)).toEqual([[1, 2, 3], [5]])
    expect(parsearGrupos('3-1', 6)).toEqual([[1, 2, 3]])
  })

  it('rechaza formato invalido o fuera de rango', () => {
    expect(parsearGrupos('1-9', 6)).toBeNull()
    expect(parsearGrupos('a', 6)).toBeNull()
    expect(parsearGrupos('', 6)).toBeNull()
  })

  it('seleccion sin duplicados y compactado', () => {
    expect([...parsearSeleccion('2-4,3', 8)]).toEqual([2, 3, 4])
    expect(compactar([7, 1, 2, 3, 5, 8])).toBe('1-3,5,7-8')
  })

  it('cortes <-> rangos son reversibles', () => {
    expect(rangosDesdeCortes(6, new Set([3, 4]))).toBe('1-3,4,5-6')
    expect([...cortesDesdeGrupos(parsearGrupos('1-3,4,5-6', 6), 6)]).toEqual([3, 4])
    expect(cortesDesdeGrupos(parsearGrupos('1,5', 6), 6)).toBeNull()
  })
})
