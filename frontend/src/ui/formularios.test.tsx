import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Clave, Color, Deslizador, ElegirArchivo, Entrada, Interruptor, Lista, Segmentos } from '.'

const nada = () => {}

describe('Entrada', () => {
  it('la etiqueta lleva al control, y dice si es obligatorio', () => {
    render(<Entrada id="p" etiqueta="Páginas" requerido valor="1-3" onCambio={nada} />)
    expect(screen.getByLabelText(/Páginas/)).toHaveValue('1-3')
    expect(screen.getByText('*')).toBeInTheDocument()
  })
  it('con ayuda y error se leen los dos', () => {
    render(<Entrada id="p" etiqueta="Páginas" ayuda="Ejemplo: 1-3" error="Esa página no existe" valor="9" onCambio={nada} />)
    const control = screen.getByLabelText('Páginas')
    expect(control).toHaveAccessibleDescription('Ejemplo: 1-3 Esa página no existe')
    expect(control).toHaveAttribute('aria-invalid', 'true')
  })
  it('sin ayuda ni error no hay descripción', () => {
    render(<Entrada id="p" etiqueta="Páginas" valor="" onCambio={nada} />)
    expect(screen.getByLabelText('Páginas')).not.toHaveAttribute('aria-describedby')
    expect(screen.getByLabelText('Páginas')).not.toHaveAttribute('aria-invalid')
  })
  it('una cifra borrada llega vacía', () => {
    const alCambiar = vi.fn()
    render(<Entrada id="n" etiqueta="Cada" type="number" valor={5} onCambio={alCambiar} />)
    fireEvent.change(screen.getByLabelText('Cada'), { target: { value: '' } })
    expect(alCambiar).toHaveBeenCalledWith('')
  })
  it('un valor habitual se pone con un toque', () => {
    const alCambiar = vi.fn()
    render(<Entrada id="t" etiqueta="Tamaño" type="number" valor={10} unidad="MB" habituales={[5, 25]} onCambio={alCambiar} />)
    fireEvent.click(screen.getByRole('button', { name: '25 MB' }))
    expect(alCambiar).toHaveBeenCalledWith('25')
  })
  it('suelta, sin etiqueta a la vista, se nombra con aria-label', () => {
    render(<Entrada aria-label="Ir a la página" valor="" onCambio={nada} />)
    expect(screen.getByRole('textbox', { name: 'Ir a la página' })).toHaveClass('control')
  })
})

describe('las demás', () => {
  it('Clave: Mostrar enseña la contraseña', () => {
    render(<Clave id="c" etiqueta="Contraseña" valor="abc" onCambio={nada} />)
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('type', 'password')
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar' }))
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('type', 'text')
    expect(screen.getByRole('button', { name: 'Ocultar' })).toHaveAttribute('aria-pressed', 'true')
  })
  it('Lista y Segmentos devuelven el valor con su tipo', () => {
    const lista = vi.fn<(v: number) => void>()
    const segmentos = vi.fn<(v: number) => void>()
    const opciones = [{ valor: 0, etiqueta: 'Recta' }, { valor: 90, etiqueta: 'Vertical' }]
    render(<><Lista id="l" etiqueta="Giro" opciones={opciones} valor={0} onCambio={lista} /><Segmentos etiqueta="Inclinación" nombre="s" opciones={opciones} valor={0} onCambio={segmentos} /></>)
    fireEvent.change(screen.getByLabelText('Giro'), { target: { value: '90' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Vertical' }))
    expect(lista).toHaveBeenCalledWith(90)
    expect(segmentos).toHaveBeenCalledWith(90)
  })
  it('Segmentos deshabilitado no se puede cambiar', () => {
    render(<Segmentos etiqueta="Modo" nombre="m" deshabilitado opciones={[{ valor: 'a', etiqueta: 'A' }]} valor="a" onCambio={nada} />)
    expect(screen.getByRole('group', { name: 'Modo' })).toBeDisabled()
  })
  it('ElegirArchivo enseña el nombre, y al cancelar avisa', () => {
    const alCambiar = vi.fn()
    const logo = new File(['x'], 'logo.png', { type: 'image/png' })
    const { rerender } = render(<ElegirArchivo id="i" etiqueta="Logo" cosa="imagen" acepta="image/png" vacio="Ninguna elegida" archivo={null} onCambio={alCambiar} />)
    expect(screen.getByText('Ninguna elegida')).toBeInTheDocument()
    expect(screen.getByText('Elegir imagen')).toBeInTheDocument()
    rerender(<ElegirArchivo id="i" etiqueta="Logo" cosa="imagen" acepta="image/png" vacio="Ninguna elegida" archivo={logo} onCambio={alCambiar} />)
    expect(screen.getByText('logo.png')).toBeInTheDocument()
    fireEvent.change(document.getElementById('i')!, { target: { files: [] } })
    expect(alCambiar).toHaveBeenCalledWith(null)
  })
  it('Interruptor entrega si queda marcado', () => {
    const alCambiar = vi.fn()
    render(<Interruptor marcado={false} onCambio={alCambiar}>Atajos</Interruptor>)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Atajos' }))
    expect(alCambiar).toHaveBeenCalledWith(true)
  })
  it('Deslizador y Color son controles nativos con su etiqueta', () => {
    render(<><Deslizador id="d" etiqueta="Fuerza" valor={3} min={1} max={5} lectura="3" onCambio={nada} /><Color id="k" etiqueta="Color" valor="#ff0000" onCambio={nada} /></>)
    expect(screen.getByRole('slider', { name: 'Fuerza' })).toHaveValue('3')
    expect(screen.getByLabelText('Color')).toHaveValue('#ff0000')
  })
})
