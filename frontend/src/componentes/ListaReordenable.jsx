import { useEffect, useRef, useState } from 'react'
import Icono from './Icono.jsx'

// Lista reordenable por arrastrar y soltar (HTML5 nativo) y tambien por teclado:
// cada elemento lleva botones para moverlo antes o despues (WCAG: sin depender
// del arrastre). Al mover, se anuncia la nueva posicion y el foco sigue al elemento.
// Props: items (con `clave` estable), onReordenar(nuevo), render(item, i),
// clase (CSS del contenedor), etiqueta(item) para los nombres accesibles,
// eje: 'vertical' (lista, flechas arriba/abajo) u 'horizontal' (rejilla, izquierda/derecha).
export default function ListaReordenable({ items, onReordenar, render, clase = '', etiqueta = () => 'elemento', eje = 'vertical' }) {
  const [antes, despues] = eje === 'horizontal' ? ['ui-izquierda', 'ui-derecha'] : ['ui-arriba', 'ui-abajo']
  const [origen, setOrigen] = useState(null)
  const [sobre, setSobre] = useState(null)
  const [anuncio, setAnuncio] = useState('')
  const lista = useRef(null)
  const pendiente = useRef(null) // { clave, direccion } del ultimo movimiento por teclado

  function mover(desde, hasta, porTeclado = false) {
    if (hasta < 0 || hasta >= items.length || desde === hasta) return
    const copia = [...items]
    const [movido] = copia.splice(desde, 1)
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
    const mismo = li.querySelector(`[data-mover="${p.direccion}"]`)
    const otro = li.querySelector(`[data-mover="${p.direccion === 'antes' ? 'despues' : 'antes'}"]`)
    ;(mismo && !mismo.disabled ? mismo : otro)?.focus()
  }, [items])

  function soltar(destino) {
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
            key={item.clave ?? i}
            data-clave={item.clave ?? i}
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
              <button
                type="button"
                data-mover="antes"
                onClick={() => mover(i, i - 1, true)}
                disabled={i === 0}
                aria-label={`Mover ${etiqueta(item)} antes`}
              >
                <Icono nombre={antes} />
              </button>
              <button
                type="button"
                data-mover="despues"
                onClick={() => mover(i, i + 1, true)}
                disabled={i === items.length - 1}
                aria-label={`Mover ${etiqueta(item)} después`}
              >
                <Icono nombre={despues} />
              </button>
            </span>
          </li>
        ))}
      </ol>
    </>
  )
}
