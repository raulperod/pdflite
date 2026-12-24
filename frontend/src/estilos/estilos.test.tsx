import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { leerEstilos, ponerEstilos } from '../test/estilos'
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

  it('en pantallas táctiles solo se oculta la casilla de los atajos de teclado', () => {
    // Escondia tambien «Seguir la numeración entre archivos». jsdom no aplica @media: se lee la regla.
    const tactil = [...leerEstilos().matchAll(/@media \(pointer: coarse\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join('')
    const ocultas = [...tactil.matchAll(/^\s*(.+?) \{[^}]*display: none/gm)].map((m) => m[1])
    expect(ocultas).toEqual(['.banco__vacio .interruptor'])
  })

  it('la franja de herramientas salta de línea antes que salirse', () => {
    render(<nav className="tablero tablero--compacto" />)
    const franja = getComputedStyle(screen.getByRole('navigation'))
    expect([franja.display, franja.flexWrap]).toEqual(['flex', 'wrap'])
  })
})
