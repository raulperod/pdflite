import { describe, it, expect } from 'vitest'
import type { Campo } from '../tipos/herramientas'
import { camposVisibles, esVisible, valoresIniciales } from './campos'

const CAMPOS: Pick<Campo, 'nombre' | 'tipo' | 'defecto' | 'mostrarSi'>[] = [
  { nombre: 'modo', tipo: 'select', defecto: 'rangos' },
  { nombre: 'rangos', tipo: 'text', mostrarSi: { campo: 'modo', valor: 'rangos' } },
  { nombre: 'cada_n', tipo: 'number', defecto: 2, mostrarSi: { campo: 'modo', valor: 'cada_n' } },
  { nombre: 'logo', tipo: 'archivo-imagen' },
  { nombre: 'titulo', tipo: 'text' },
]

describe('valoresIniciales', () => {
  it('usa defecto, vacio para texto y null para archivo', () => {
    expect(valoresIniciales(CAMPOS)).toEqual({
      modo: 'rangos',
      rangos: '',
      cada_n: 2,
      logo: null,
      titulo: '',
    })
  })
})

describe('esVisible / camposVisibles', () => {
  it('campos sin condicion siempre visibles', () => {
    expect(esVisible(CAMPOS[4]!, {})).toBe(true)
  })

  it('respeta la condicion mostrarSi', () => {
    expect(esVisible(CAMPOS[1]!, { modo: 'rangos' })).toBe(true)
    expect(esVisible(CAMPOS[1]!, { modo: 'cada_n' })).toBe(false)
  })

  it('filtra el conjunto segun los valores', () => {
    const visibles = camposVisibles(CAMPOS, { modo: 'cada_n' }).map((c) => c.nombre)
    expect(visibles).toEqual(['modo', 'cada_n', 'logo', 'titulo'])
  })
})
