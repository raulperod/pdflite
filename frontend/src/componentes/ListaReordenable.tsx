import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { BotonIcono } from '../ui'

// Lista reordenable por arrastrar y soltar (HTML5 nativo) y tambien por teclado:
// cada elemento lleva botones para moverlo antes o despues (WCAG: sin depender
// del arrastre). Al mover, se anuncia la nueva posicion y el foco sigue al elemento.
// Props: items (con `clave` estable), onReordenar(nuevo), render(item, i),
// clase (CSS del contenedor), etiqueta(item) para los nombres accesibles,
// eje: 'vertical' (lista, flechas arriba/abajo) u 'horizontal' (rejilla, izquierda/derecha).
interface Props<T> {
  items: T[]
  onReordenar: (nuevo: T[]) => void
  render: (item: T, i: number) => ReactNode
  clase?: string
  etiqueta?: (item: T) => string
  eje?: 'vertical' | 'horizontal'
}

export default function ListaReordenable<T extends { clave: string | number }>({ items, onReordenar, render, clase = '', etiqueta = () => 'elemento', eje = 'vertical' }: Props<T>) {
  const [antes, despues] = eje === 'horizontal' ? ['ui-izquierda', 'ui-derecha'] as const : ['ui-arriba', 'ui-abajo'] as const
  const [origen, setOrigen] = useState<number | null>(null)
  const [sobre, setSobre] = useState<number | null>(null)
  const [anuncio, setAnuncio] = useState('')
  const lista = useRef<HTMLOListElement>(null)
  const pendiente = useRef<{ clave: string | number; direccion: 'antes' | 'despues' } | null>(null) // ultimo movimiento por teclado

  function mover(desde: number, hasta: number, porTeclado = false) {
    if (hasta < 0 || hasta >= items.length || desde === hasta) return
    const copia = [...items]
    const movido = copia.splice(desde, 1)[0]!
    copia.splice(hasta, 0, movido)
    onReordenar(copia)
    setAnuncio(`${etiqueta(movido)}, posición ${hasta + 1} de ${copia.length}`)
    if (porTeclado) pendiente.current = { clave: movido.clave, direccion: hasta < desde ? 'antes' : 'despues' }
  }

  // Tras mover con los botones, el foco vuelve al mismo boton del elemento movido;
  // si ese boton queda desactivado (llego al extremo), pasa al contrario.
  useEffect(() => {
    const p = pendiente.current
    if (!p || !lista.current) return
    pendiente.current = null
    const li = lista.current.querySelector(`[data-clave="${CSS.escape(String(p.clave))}"]`)
    if (!li) return
    const mismo = li.querySelector<HTMLButtonElement>(`[data-mover="${p.direccion}"]`)
    const otro = li.querySelector<HTMLButtonElement>(`[data-mover="${p.direccion === 'antes' ? 'despues' : 'antes'}"]`)
    ;(mismo && !mismo.disabled ? mismo : otro)?.focus()
  }, [items])

  function soltar(destino: number) {
    if (origen !== null) mover(origen, destino)
    setOrigen(null)
    setSobre(null)
  }

  return (
    <>
      <p className="sr" aria-live="polite">{anuncio}</p>
      <ol className={`reordenable ${clase}`} ref={lista}>
        {items.map((item, i) => (
          <li
            key={item.clave}
            data-clave={item.clave}
            className={`reordenable__item ${sobre === i ? 'reordenable__item--sobre' : ''} ${
              origen === i ? 'reordenable__item--arrastrando' : ''
            }`}
            draggable
            onDragStart={() => setOrigen(i)}
            onDragOver={(e) => {
              e.preventDefault()
              if (sobre !== i) setSobre(i)
            }}
            onDragEnd={() => {
              setOrigen(null)
              setSobre(null)
            }}
            onDrop={() => soltar(i)}
          >
            {render(item, i)}
            <span className="mover">
              <BotonIcono
                icono={antes} variante="borde"
                data-mover="antes"
                onClick={() => mover(i, i - 1, true)}
                disabled={i === 0}
                etiqueta={`Mover ${etiqueta(item)} antes`}
              />
              <BotonIcono
                icono={despues} variante="borde"
                data-mover="despues"
                onClick={() => mover(i, i + 1, true)}
                disabled={i === items.length - 1}
                etiqueta={`Mover ${etiqueta(item)} después`}
              />
            </span>
          </li>
        ))}
      </ol>
    </>
  )
}
