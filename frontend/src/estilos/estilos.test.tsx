import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ponerEstilos } from '../test/estilos'
import { Boton } from '../ui'

let quitar: () => void
beforeEach(() => { quitar = ponerEstilos() })
afterEach(() => quitar())

describe('estilos', () => {
  it('un botón que no se puede pulsar se ve apagado, sea cual sea', () => {
    render(<><Boton variante="primario" disabled>A</Boton><Boton disabled>B</Boton><Boton>C</Boton></>)
    const [primario, secundario, activo] = ['A', 'B', 'C'].map((name) => getComputedStyle(screen.getByRole('button', { name })))
    expect(secundario!.color).toBe(primario!.color)
    expect(secundario!.backgroundColor).toBe(primario!.backgroundColor)
    expect(secundario!.color).not.toBe(activo!.color)
  })

  it('la franja de herramientas salta de línea antes que salirse', () => {
    render(<nav className="tablero tablero--compacto" />)
    const franja = getComputedStyle(screen.getByRole('navigation'))
    expect([franja.display, franja.flexWrap]).toEqual(['flex', 'wrap'])
  })
})
