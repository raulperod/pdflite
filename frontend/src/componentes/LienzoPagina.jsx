import { useRef, useState } from 'react'

// Una pagina en grande sobre la que se dibujan zonas. Las medidas van en partes
// de la hoja (0 a 1): valen igual con cualquier tamaño de pantalla.
// zona: { id, x, y, w, h, fija? }. `fija` es el texto buscado: esa zona la puso
// una busqueda y no se mueve, solo se quita.
const MINIMO = 0.006
const PASO = 0.01
const FLECHAS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

const entre = (v, min, max) => Math.min(Math.max(v, min), max)
const mover = (z, dx, dy) => ({ x: entre(z.x + dx, 0, 1 - z.w), y: entre(z.y + dy, 0, 1 - z.h), w: z.w, h: z.h })
const estirar = (z, dx, dy) => ({ x: z.x, y: z.y, w: entre(z.w + dx, MINIMO, 1 - z.x), h: entre(z.h + dy, MINIMO, 1 - z.y) })
const desdeEsquinas = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) })
const estilo = (z) => ({ left: `${z.x * 100}%`, top: `${z.y * 100}%`, width: `${z.w * 100}%`, height: `${z.h * 100}%` })

export default function LienzoPagina({ pagina, zonas, onCrear, onCambiar, onQuitar, primerNumero = 1 }) {
  const lienzo = useRef(null)
  const gesto = useRef(null) // { tipo, desde, zona }
  const [borrador, setBorrador] = useState(null)

  function punto(e) {
    const r = lienzo.current.getBoundingClientRect()
    return { x: entre((e.clientX - r.left) / r.width, 0, 1), y: entre((e.clientY - r.top) / r.height, 0, 1) }
  }

  function empezar(e, tipo, zona) {
    if (e.button !== 0) return
    // Un segundo dedo es para ampliar o desplazar la pantalla: anula el trazo.
    if (gesto.current) {
      gesto.current = null
      setBorrador(null)
      return
    }
    e.stopPropagation()
    if (zona?.fija) return
    gesto.current = { tipo, zona, desde: punto(e), puntero: e.pointerId }
    lienzo.current.setPointerCapture?.(e.pointerId)
  }

  function seguir(e) {
    const g = gesto.current
    if (!g || g.puntero !== e.pointerId) return
    const p = punto(e)
    if (g.tipo === 'crear') setBorrador(desdeEsquinas(g.desde, p))
    else onCambiar(g.zona.id, (g.tipo === 'mover' ? mover : estirar)(g.zona, p.x - g.desde.x, p.y - g.desde.y))
  }

  function soltar(e) {
    const g = gesto.current
    if (!g || g.puntero !== e.pointerId) return
    gesto.current = null
    setBorrador(null)
    if (g.tipo !== 'crear') return
    const z = desdeEsquinas(g.desde, punto(e))
    if (z.w >= MINIMO && z.h >= MINIMO) onCrear(z)
  }

  function cancelar(e) {
    if (gesto.current?.puntero !== e.pointerId) return
    gesto.current = null
    setBorrador(null)
  }

  function teclear(e, zona) {
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      return onQuitar(zona.id)
    }
    const flecha = FLECHAS[e.key]
    if (!flecha) return
    e.preventDefault()
    if (zona.fija) return
    onCambiar(zona.id, (e.shiftKey ? estirar : mover)(zona, flecha[0] * PASO, flecha[1] * PASO))
  }

  return (
    <div
      ref={lienzo}
      className="lienzo"
      style={{ aspectRatio: `${pagina.ancho} / ${pagina.alto}` }}
      onPointerDown={(e) => empezar(e, 'crear')}
      onPointerMove={seguir}
      onPointerUp={soltar}
      onPointerCancel={cancelar}
    >
      <img src={pagina.imagen} alt={`Página ${pagina.pagina}`} draggable={false} />
      {zonas.map((z, i) => (
        <button
          key={z.id}
          type="button"
          id={`zona-${z.id}`}
          className={`zona ${z.fija ? 'zona--fija' : ''}`}
          style={estilo(z)}
          aria-label={
            `Zona ${primerNumero + i} de la página ${pagina.pagina}` +
            (z.fija ? `, «${z.fija}». Suprimir la quita` : '. Flechas para moverla, mayúsculas y flechas para el tamaño, Suprimir para quitarla')
          }
          onPointerDown={(e) => empezar(e, 'mover', z)}
          onKeyDown={(e) => teclear(e, z)}
        >
          {!z.fija && <span className="zona__esquina" onPointerDown={(e) => empezar(e, 'tamano', z)} />}
        </button>
      ))}
      {borrador && <span className="zona zona--borrador" style={estilo(borrador)} />}
    </div>
  )
}
