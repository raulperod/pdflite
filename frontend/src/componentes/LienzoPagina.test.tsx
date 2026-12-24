import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import LienzoPagina from './LienzoPagina'
import type { ZonaMarcada } from './LienzoPagina'
import { medida } from '../test/util'

const pagina = { pagina: 2, ancho: 1000, alto: 1000, imagen: 'data:image/jpeg;base64,AA' }

function montar(zonas: ZonaMarcada[] = []) {
  const f = { onCrear: vi.fn(), onCambiar: vi.fn(), onQuitar: vi.fn() }
  const r = render(<LienzoPagina pagina={pagina} zonas={zonas} {...f} />)
  return { ...r, ...f, lienzo: r.container.querySelector('.lienzo')! }
}
const arrastrar = (el: Element, de: [number, number], a: [number, number]) => {
  fireEvent.pointerDown(el, { clientX: de[0], clientY: de[1], button: 0, pointerId: 1 })
  fireEvent.pointerMove(el, { clientX: a[0], clientY: a[1], pointerId: 1 })
  fireEvent.pointerUp(el, { clientX: a[0], clientY: a[1], pointerId: 1 })
}
const cerca = (z: object) => Object.fromEntries(Object.entries(z).map(([k, v]) => [k, expect.closeTo(v, 5)]))

describe('LienzoPagina', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(medida(100, 100, 200, 400))
  })
  afterEach(() => vi.restoreAllMocks())

  it('dibujar en cualquier sentido crea una zona en partes de la hoja', () => {
    const { lienzo, onCrear } = montar()
    arrastrar(lienzo, [200, 300], [120, 140])
    expect(onCrear).toHaveBeenCalledWith(cerca({ x: 0.1, y: 0.1, w: 0.4, h: 0.4 }))
  })

  it('lo que se sale de la hoja se recorta', () => {
    const { lienzo, onCrear } = montar()
    arrastrar(lienzo, [200, 300], [900, 900])
    expect(onCrear).toHaveBeenCalledWith(cerca({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 }))
  })

  it('un toque sin arrastrar no crea nada', () => {
    const { lienzo, onCrear } = montar()
    arrastrar(lienzo, [200, 300], [201, 300])
    expect(onCrear).not.toHaveBeenCalled()
  })

  it('si el navegador cancela el gesto no queda una zona a medias', () => {
    const { lienzo, onCrear, container } = montar()
    fireEvent.pointerDown(lienzo, { clientX: 120, clientY: 140, button: 0, pointerId: 1 })
    fireEvent.pointerMove(lienzo, { clientX: 200, clientY: 300, pointerId: 1 })
    fireEvent.pointerCancel(lienzo, { pointerId: 1 })
    expect(onCrear).not.toHaveBeenCalled()
    expect(container.querySelector('.zona--borrador')).toBeNull()
  })

  it('un segundo dedo (para ampliar o desplazar) anula el trazo', () => {
    const { lienzo, onCrear } = montar()
    fireEvent.pointerDown(lienzo, { clientX: 120, clientY: 140, button: 0, pointerId: 1 })
    fireEvent.pointerDown(lienzo, { clientX: 220, clientY: 340, button: 0, pointerId: 2 })
    fireEvent.pointerUp(lienzo, { clientX: 200, clientY: 300, pointerId: 1 })
    expect(onCrear).not.toHaveBeenCalled()
  })

  it('una zona se mueve arrastrándola, sin salirse', () => {
    const { container, onCambiar, onCrear } = montar([{ id: 7, x: 0.1, y: 0.1, w: 0.2, h: 0.2 }])
    arrastrar(container.querySelector('.zona')!, [130, 160], [930, 200])
    expect(onCambiar).toHaveBeenLastCalledWith(7, cerca({ x: 0.8, y: 0.2, w: 0.2, h: 0.2 }))
    expect(onCrear).not.toHaveBeenCalled()
  })

  it('la esquina cambia el tamaño', () => {
    const { container, onCambiar } = montar([{ id: 7, x: 0.1, y: 0.1, w: 0.2, h: 0.2 }])
    arrastrar(container.querySelector('.zona__esquina')!, [160, 220], [180, 260])
    expect(onCambiar).toHaveBeenLastCalledWith(7, cerca({ x: 0.1, y: 0.1, w: 0.3, h: 0.3 }))
  })

  it('con teclado: flechas mueven, mayúsculas cambia el tamaño y Supr quita', () => {
    const { onCambiar, onQuitar } = montar([{ id: 7, x: 0.1, y: 0.1, w: 0.2, h: 0.2 }])
    const zona = screen.getByRole('button', { name: /^Zona 1 de la página 2/ })
    fireEvent.keyDown(zona, { key: 'ArrowRight' })
    expect(onCambiar).toHaveBeenLastCalledWith(7, cerca({ x: 0.11, y: 0.1, w: 0.2, h: 0.2 }))
    fireEvent.keyDown(zona, { key: 'ArrowDown', shiftKey: true })
    expect(onCambiar).toHaveBeenLastCalledWith(7, cerca({ x: 0.1, y: 0.1, w: 0.2, h: 0.21 }))
    fireEvent.keyDown(zona, { key: 'Delete' })
    expect(onQuitar).toHaveBeenCalledWith(7)
  })

  it('una zona fija (de una búsqueda) no se mueve, solo se quita', () => {
    const { container, onCambiar, onQuitar } = montar([{ id: 7, x: 0.1, y: 0.1, w: 0.2, h: 0.2, fija: 'Ana' }])
    arrastrar(container.querySelector('.zona')!, [130, 160], [150, 200])
    const zona = screen.getByRole('button', { name: /«Ana»/ })
    fireEvent.keyDown(zona, { key: 'ArrowRight' })
    expect(onCambiar).not.toHaveBeenCalled()
    fireEvent.keyDown(zona, { key: 'Delete' })
    expect(onQuitar).toHaveBeenCalledWith(7)
  })
})
