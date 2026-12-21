import { describe, it, expect, vi } from 'vitest'
import { render, fireEvent, screen } from '@testing-library/react'
import Tablero from './Tablero.jsx'
import { HERRAMIENTAS } from '../herramientas.js'

describe('Tablero', () => {
  it('cuelga una silueta numerada por cada herramienta', () => {
    const { container } = render(<Tablero onTomar={() => {}} />)
    expect(container.querySelectorAll('.herr')).toHaveLength(HERRAMIENTAS.length)
    expect(screen.getByText('01')).toBeInTheDocument()
    expect(screen.getByText('16')).toBeInTheDocument()
  })

  it('la herramienta en el banco deja su hueco marcado', () => {
    const { container } = render(<Tablero activa="dividir" onTomar={() => {}} />)
    const fuera = container.querySelectorAll('.herr--fuera')
    expect(fuera).toHaveLength(1)
    expect(fuera[0]).toHaveAttribute('aria-current', 'true')
    expect(fuera[0].textContent).toContain('Abierta')
  })

  it('la busqueda entiende sinonimos y tildes', () => {
    const { container } = render(<Tablero filtro="juntar" onTomar={() => {}} />)
    const visibles = container.querySelectorAll('.herr:not(.herr--atenuada)')
    expect(visibles).toHaveLength(1)
    expect(visibles[0].textContent).toContain('Unir')
    render(<Tablero filtro="contrasena" onTomar={() => {}} />)
  })

  it('el filtro atenua las que no coinciden', () => {
    const { container } = render(<Tablero filtro="unir" onTomar={() => {}} />)
    expect(container.querySelectorAll('.herr:not(.herr--atenuada)')).toHaveLength(1)
  })

  it('llama a onTomar con el id al hacer clic', () => {
    const tomar = vi.fn()
    render(<Tablero onTomar={tomar} />)
    fireEvent.click(screen.getByRole('button', { name: /unir/i }))
    expect(tomar).toHaveBeenCalledWith('unir')
  })

  it('resumido: solo "Lo más usado" y un boton para ver el resto', () => {
    const cambiar = vi.fn()
    const { container } = render(<Tablero onTomar={() => {}} todas={false} onTodas={cambiar} />)
    expect(container.querySelectorAll('.herr')).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: /ver las otras 13 herramientas/i }))
    expect(cambiar).toHaveBeenCalledWith(true)
  })

  it('resumido: al buscar se ven todas', () => {
    const { container } = render(<Tablero onTomar={() => {}} todas={false} onTodas={() => {}} filtro="girar" />)
    expect(container.querySelectorAll('.herr')).toHaveLength(16)
  })
})
