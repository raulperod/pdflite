import { useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import type { PaginaGrande } from '../tipos/servidor'
import { FLECHAS, MINIMO, PASO, desdeEsquinas, entre, estilo, estirar, mover } from '../logica/zonas'
import type { Punto, Zona } from '../logica/zonas'

// Una pagina en grande sobre la que se dibujan zonas. Las medidas van en partes
// de la hoja (0 a 1): valen igual con cualquier tamaño de pantalla.
export interface ZonaMarcada extends Zona {
  id: number
  fija?: string // el texto buscado: la puso una busqueda y no se mueve, solo se quita
}

type Gesto = { desde: Punto; puntero: number } & ({ tipo: 'crear' } | { tipo: 'mover' | 'tamano'; zona: ZonaMarcada })

interface Props {
  pagina: PaginaGrande
  zonas: ZonaMarcada[]
  onCrear: (zona: Zona) => void
  onCambiar: (id: number, zona: Zona) => void
  onQuitar: (id: number) => void
  primerNumero?: number
}

export default function LienzoPagina({ pagina, zonas, onCrear, onCambiar, onQuitar, primerNumero = 1 }: Props) {
  const lienzo = useRef<HTMLDivElement>(null)
  const gesto = useRef<Gesto | null>(null)
  const [borrador, setBorrador] = useState<Zona | null>(null)

  function punto(e: PointerEvent) {
    const r = lienzo.current!.getBoundingClientRect()
    return { x: entre((e.clientX - r.left) / r.width, 0, 1), y: entre((e.clientY - r.top) / r.height, 0, 1) }
  }

  function empezar(e: PointerEvent, tipo: 'crear' | 'mover' | 'tamano', zona?: ZonaMarcada) {
    if (e.button !== 0) return
    // Un segundo dedo es para ampliar o desplazar la pantalla: anula el trazo.
    if (gesto.current) {
      gesto.current = null
      setBorrador(null)
      return
    }
    e.stopPropagation()
    if (zona?.fija) return
    const comun = { desde: punto(e), puntero: e.pointerId }
    gesto.current = tipo === 'crear' || !zona ? { tipo: 'crear', ...comun } : { tipo, zona, ...comun }
    lienzo.current!.setPointerCapture?.(e.pointerId)
  }

  function seguir(e: PointerEvent) {
    const g = gesto.current
    if (!g || g.puntero !== e.pointerId) return
    const p = punto(e)
    if (g.tipo === 'crear') setBorrador(desdeEsquinas(g.desde, p))
    else onCambiar(g.zona.id, (g.tipo === 'mover' ? mover : estirar)(g.zona, p.x - g.desde.x, p.y - g.desde.y))
  }

  function soltar(e: PointerEvent) {
    const g = gesto.current
    if (!g || g.puntero !== e.pointerId) return
    gesto.current = null
    setBorrador(null)
    if (g.tipo !== 'crear') return
    const z = desdeEsquinas(g.desde, punto(e))
    if (z.w >= MINIMO && z.h >= MINIMO) onCrear(z)
  }

  function cancelar(e: PointerEvent) {
    if (gesto.current?.puntero !== e.pointerId) return
    gesto.current = null
    setBorrador(null)
  }

  function teclear(e: KeyboardEvent, zona: ZonaMarcada) {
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
