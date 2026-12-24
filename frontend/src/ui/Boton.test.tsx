import { createRef } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Boton, BotonIcono, Icono } from '.'

const enFormulario = (boton: React.ReactNode) => {
  const enviar = vi.fn((e: React.FormEvent) => e.preventDefault())
  render(<form onSubmit={enviar}>{boton}</form>)
  fireEvent.click(screen.getByRole('button'))
  return enviar
}

describe('Boton', () => {
  it('no envía el formulario si no se pide', () => {
    expect(enFormulario(<Boton>Ver</Boton>)).not.toHaveBeenCalled()
  })
  it('con type="submit" sí lo envía', () => {
    expect(enFormulario(<Boton type="submit">Unir</Boton>)).toHaveBeenCalledTimes(1)
  })
  it('entrega el botón nativo por ref: así recibe el foco', () => {
    const ref = createRef<HTMLButtonElement>()
    render(<Boton ref={ref}>Descargar</Boton>)
    ref.current?.focus()
    expect(screen.getByRole('button', { name: 'Descargar' })).toHaveFocus()
  })
  it('lleva las clases de su variante y las que se le añadan', () => {
    render(<><Boton variante="primario" ancho className="otra">A</Boton><Boton>B</Boton><Boton variante="tablero">C</Boton></>)
    expect(screen.getByRole('button', { name: 'A' })).toHaveClass('boton boton--primario boton--ancho otra', { exact: true })
    expect(screen.getByRole('button', { name: 'B' })).toHaveClass('boton boton--secundario', { exact: true })
    expect(screen.getByRole('button', { name: 'C' })).toHaveClass('boton-tablero', { exact: true })
  })
  it('deshabilitado no responde', () => {
    const alPulsar = vi.fn()
    render(<Boton disabled onClick={alPulsar}>Unir</Boton>)
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByRole('button')).toBeDisabled()
    expect(alPulsar).not.toHaveBeenCalled()
  })
  it('con icono, el nombre sigue siendo el texto', () => {
    const { container } = render(<Boton icono="ui-descargar">Descargar</Boton>)
    expect(screen.getByRole('button', { name: 'Descargar' })).toBeInTheDocument()
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })
})

describe('BotonIcono', () => {
  it('se anuncia por su etiqueta', () => {
    render(<BotonIcono icono="ui-cerrar" etiqueta="Cerrar aviso" />)
    expect(screen.getByRole('button', { name: 'Cerrar aviso' })).toHaveAttribute('type', 'button')
  })
  it('sin etiqueta, o con un icono que no existe, no compila', () => {
    // @ts-expect-error falta la etiqueta
    const sinEtiqueta = <BotonIcono icono="ui-cerrar" />
    // @ts-expect-error ese icono no existe
    const sinIcono = <Icono nombre="no-existe" />
    // @ts-expect-error el aspecto va por variantes, no por style
    const conEstilo = <Boton style={{ color: 'red' }}>No</Boton>
    expect([sinEtiqueta, sinIcono, conEstilo]).toHaveLength(3)
  })
})
