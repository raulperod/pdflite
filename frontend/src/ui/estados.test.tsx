import { describe, it, expect, vi } from 'vitest'
import { createEvent, fireEvent, render, screen } from '@testing-library/react'
import { Alerta, Cargando, Ficha, Progreso, ZonaSubida } from '.'

const pdf = (nombre = 'a.pdf') => new File(['x'], nombre, { type: 'application/pdf' })

describe('Alerta', () => {
  it('un error nuevo recibe el foco; un aviso no', () => {
    const { rerender } = render(<Alerta>Hecho</Alerta>)
    expect(screen.getByRole('status')).not.toHaveFocus()
    rerender(<Alerta tipo="error">Falló</Alerta>)
    expect(screen.getByRole('alert')).toHaveFocus()
  })
  it('sin mensaje no ocupa sitio', () => {
    const { container } = render(<Alerta tipo="error">{null}</Alerta>)
    expect(container).toBeEmptyDOMElement()
  })
  it('se puede cerrar y ofrece una salida', () => {
    const cerrar = vi.fn()
    const otra = vi.fn()
    render(<Alerta tipo="error" onCerrar={cerrar} accion={{ texto: 'Elegir otro archivo', onClick: otra }}>Falló</Alerta>)
    fireEvent.click(screen.getByRole('button', { name: 'Elegir otro archivo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar aviso' }))
    expect([otra, cerrar].map((f) => f.mock.calls.length)).toEqual([1, 1])
  })
})

describe('ZonaSubida', () => {
  const montar = (multiple = false) => {
    const alElegir = vi.fn()
    const { container } = render(<ZonaSubida acepta=".pdf" titulo="Suelta el archivo" multiple={multiple} onArchivos={alElegir} />)
    return { alElegir, zona: screen.getByRole('button'), entrada: container.querySelector('input')! }
  }
  it('elegir dos veces el mismo archivo avisa dos veces', () => {
    const { alElegir, entrada } = montar()
    const vaciar = vi.spyOn(entrada, 'value', 'set')
    fireEvent.change(entrada, { target: { files: [pdf()] } })
    fireEvent.change(entrada, { target: { files: [pdf()] } })
    expect(alElegir).toHaveBeenCalledTimes(2)
    expect(vaciar).toHaveBeenCalledWith('') // si no, el navegador no avisa la segunda vez
  })
  it('Espacio abre el selector y no desplaza la página', () => {
    const { zona, entrada } = montar()
    const abrir = vi.spyOn(entrada, 'click').mockImplementation(() => {})
    const tecla = createEvent.keyDown(zona, { key: ' ' })
    fireEvent(zona, tecla)
    expect(tecla.defaultPrevented).toBe(true)
    expect(abrir).toHaveBeenCalledTimes(1)
  })
  it('sin multiple entrega solo el primero', () => {
    const uno = montar()
    fireEvent.drop(uno.zona, { dataTransfer: { files: [pdf('a.pdf'), pdf('b.pdf')] } })
    expect(uno.alElegir.mock.calls[0]![0].map((f: File) => f.name)).toEqual(['a.pdf'])
  })
  it('se resalta al arrastrar encima y deja de hacerlo al soltar', () => {
    const { zona, alElegir } = montar(true)
    fireEvent.dragOver(zona)
    expect(zona).toHaveClass('dropzone--activa')
    fireEvent.drop(zona, { dataTransfer: { files: [pdf('a.pdf'), pdf('b.pdf')] } })
    expect(zona).not.toHaveClass('dropzone--activa')
    expect(alElegir.mock.calls[0]![0]).toHaveLength(2)
  })
})

describe('carga y fichas', () => {
  it('Progreso dice cuánto va', () => {
    render(<Progreso valor={4} maximo={6} etiqueta="Páginas leídas" />)
    const barra = screen.getByRole('progressbar', { name: 'Páginas leídas' })
    expect(barra).toHaveAttribute('value', '4')
    expect(barra).toHaveAttribute('max', '6')
  })
  it('Cargando se anuncia', () => {
    render(<Cargando mensaje="Uniendo…" />)
    expect(screen.getByRole('status')).toHaveTextContent('Uniendo…')
  })
  it('Ficha lleva su variante y su estado', () => {
    render(<><Ficha variante="fila" estado="danado">a</Ficha><Ficha variante="resultado" role="status">b</Ficha></>)
    expect(screen.getByText('a')).toHaveClass('ficha-archivo ficha-archivo--danado', { exact: true })
    expect(screen.getByRole('status')).toHaveClass('resultado', { exact: true })
  })
})
