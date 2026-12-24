import { useRef } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { FLECHAS, PASO, entre, escalar, estilo, mover } from '../logica/zonas'
import type { Punto, Zona } from '../logica/zonas'
import type { CampoPDF, PaginaGrande, ParteCampo } from '../tipos/servidor'
import { Icono } from '../ui'

// Una pagina en grande con sus campos rellenables y lo que se le ponga encima.
// - medida: [ancho, alto] de la hoja en puntos.
// - campos, valores: los del PDF y lo que se haya cambiado.
const NOMBRES = { texto: 'Texto', paloma: '✓', firma: 'Firma' }

interface Comun {
  id: number
  pagina: number
  grupo?: number // copias de lo mismo en todas las paginas
}
export type Texto = Comun & Punto & { tipo: 'texto'; texto: string; tamano: number; w?: undefined; firma?: undefined }
export type Dibujo = Comun & Zona & ({ tipo: 'paloma'; firma?: undefined } | { tipo: 'firma'; firma: number; url: string })
export type Cosa = Texto | Dibujo
export type Cambios = Partial<Zona & Pick<Texto, 'texto' | 'tamano'>>
export type ValorCampo = string | string[]

interface Props {
  pagina: PaginaGrande
  medida: [ancho: number, alto: number]
  campos: CampoPDF[]
  valores: Record<string, ValorCampo>
  onValor: (nombre: string, valor: ValorCampo) => void
  onFirmarAqui: (hueco: Zona) => void
  cosas: Cosa[]
  elegida: number | null
  onElegir: (id: number) => void
  onCambiar: (id: number, cambios: Cambios) => void
  onQuitar: (id: number, enfocar?: boolean) => void
  poniendo: boolean
  onPoner: (punto: Punto) => void
}

type Tipo = 'mover' | 'tamano'

export default function HojaRellenable({
  pagina, medida, campos, valores, onValor, onFirmarAqui, cosas, elegida, onElegir, onCambiar, onQuitar, poniendo, onPoner,
}: Props) {
  const lienzo = useRef<HTMLDivElement>(null)
  const gesto = useRef<{ puntero: number; tipo: Tipo; cosa: Cosa; desde: Punto } | null>(null)
  const letra = (puntos: number) => ({ fontSize: `${(puntos / medida[0]) * 100}cqw` })

  function punto(e: { clientX: number; clientY: number }) {
    const r = lienzo.current!.getBoundingClientRect()
    return { x: entre((e.clientX - r.left) / r.width, 0, 1), y: entre((e.clientY - r.top) / r.height, 0, 1) }
  }
  function empezar(e: PointerEvent, tipo: Tipo, cosa: Cosa) {
    if (e.button !== 0 || gesto.current) return
    e.stopPropagation()
    onElegir(cosa.id)
    gesto.current = { puntero: e.pointerId, tipo, cosa, desde: punto(e) }
    lienzo.current!.setPointerCapture?.(e.pointerId)
  }
  function seguir(e: PointerEvent) {
    const g = gesto.current
    if (!g || g.puntero !== e.pointerId) return
    const p = punto(e)
    aplicar(g.cosa, g.tipo, p.x - g.desde.x, p.y - g.desde.y)
  }
  function soltar(e: PointerEvent) {
    if (gesto.current?.puntero === e.pointerId) gesto.current = null
  }
  // De un texto se guarda la letra, no el hueco: ocupa lo que ocupe.
  function aplicar(cosa: Cosa, tipo: Tipo, dx: number, dy: number) {
    if (cosa.tipo === 'texto') {
      if (tipo === 'mover') onCambiar(cosa.id, { x: entre(cosa.x + dx, 0, 0.98), y: entre(cosa.y + dy, 0, 0.99) })
      else onCambiar(cosa.id, { tamano: entre(cosa.tamano + dx * 0.1 + dy * 0.1, 4 / medida[1], 72 / medida[1]) })
    } else onCambiar(cosa.id, (tipo === 'mover' ? mover : escalar)(cosa, dx, dy))
  }
  function teclear(e: KeyboardEvent, cosa: Cosa) {
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      return onQuitar(cosa.id)
    }
    const f = FLECHAS[e.key]
    if (!f) return
    e.preventDefault()
    aplicar(cosa, e.shiftKey ? 'tamano' : 'mover', f[0] * PASO, f[1] * PASO)
  }

  function control(campo: CampoPDF, parte: ParteCampo, i: number) {
    const valor = valores[campo.nombre] ?? campo.valor
    const alto = parte.h * medida[1]
    const clave = `${campo.nombre}-${i}`
    const comun = { style: { ...estilo(parte), ...letra(entre(alto * 0.68, 5, 12)) }, 'aria-label': campo.etiqueta, title: campo.etiqueta }
    const cambiar = (v: ValorCampo) => onValor(campo.nombre, v)
    if (campo.tipo === 'firma') {
      return <button key={clave} type="button" className="campo-hoja campo-hoja--firma" {...comun} aria-label={`Firmar aquí: ${campo.etiqueta}`} onClick={(e) => { e.stopPropagation(); onFirmarAqui(parte) }}>Firmar aquí</button>
    }
    if (campo.tipo === 'casilla' || campo.tipo === 'opcion') {
      const puesta = valor === parte.estado
      const varias = campo.partes.length > 1
      return (
        <input
          key={clave}
          className="campo-hoja campo-hoja--casilla"
          type={campo.tipo === 'opcion' ? 'radio' : 'checkbox'}
          name={campo.tipo === 'opcion' ? `campo-${campo.nombre}` : undefined}
          {...comun}
          aria-label={varias ? `${campo.etiqueta}, opción ${campo.partes.indexOf(parte) + 1}` : campo.etiqueta}
          checked={puesta}
          disabled={campo.solo_lectura}
          onChange={(e) => cambiar(e.target.checked ? parte.estado ?? '' : '')}
        />
      )
    }
    if (campo.tipo === 'lista' && !campo.editable) {
      return (
        <select
          key={clave}
          className="campo-hoja"
          {...comun}
          multiple={campo.varias}
          size={!campo.varias && alto > 40 ? Math.max(2, Math.floor(alto / 14)) : undefined}
          disabled={campo.solo_lectura}
          value={campo.varias ? valor : (valor[0] ?? '')}
          onChange={(e) => cambiar(campo.varias ? [...e.target.selectedOptions].map((o) => o.value) : e.target.value === '' ? [] : [e.target.value])}
        >
          {!campo.varias && !campo.opciones.some(([v]) => v === '') && <option value="" />}
          {campo.opciones.map(([v, ensena], n) => <option key={n} value={v}>{ensena}</option>)}
        </select>
      )
    }
    if (campo.tipo === 'lista') {
      const lista = `opciones-${campo.nombre}`
      const aTexto = (v?: string) => campo.opciones.find((o) => o[0] === v)?.[1] ?? v ?? ''
      const aValor = (t: string) => campo.opciones.find((o) => o[1] === t)?.[0] ?? t
      return (
        <span key={clave}>
          <input className="campo-hoja" type="text" {...comun} list={lista} readOnly={campo.solo_lectura} value={aTexto(valor[0])} onChange={(e) => cambiar(e.target.value ? [aValor(e.target.value)] : [])} />
          <datalist id={lista}>{campo.opciones.map(([v, t]) => <option key={v} value={t} />)}</datalist>
        </span>
      )
    }
    const Caja = campo.multilinea ? 'textarea' : 'input'
    return <Caja key={clave} className="campo-hoja" {...(campo.multilinea ? {} : { type: 'text' })} {...comun} autoComplete="off" maxLength={campo.maximo ?? undefined} readOnly={campo.solo_lectura} value={valor} onChange={(e) => cambiar(e.target.value)} />
  }

  const cuenta = { texto: 0, paloma: 0, firma: 0 }
  return (
    <div className="rellenar__marco">
      <div
        ref={lienzo}
        className={`lienzo lienzo--rellenable ${poniendo ? 'lienzo--poniendo' : ''}`}
        style={{ aspectRatio: `${pagina.ancho} / ${pagina.alto}` }}
        onClickCapture={(e) => {
          if (!poniendo) return
          e.preventDefault()
          e.stopPropagation()
          onPoner(punto(e))
        }}
        onPointerMove={seguir}
        onPointerUp={soltar}
        onPointerCancel={soltar}
      >
        <img src={pagina.imagen} alt={`Página ${pagina.pagina}`} draggable={false} />
        {campos.flatMap((c) => c.partes.map((p, i) => (p.pagina === pagina.pagina ? control(c, p, i) : null)))}
        {cosas.map((c) => {
          const nombre = `${NOMBRES[c.tipo]} ${++cuenta[c.tipo]}`
          const ayuda = 'Flechas para mover, mayúsculas y flechas para el tamaño, Suprimir para quitar'
          if (c.tipo === 'texto') {
            return (
              <div key={c.id} className={`puesto puesto--texto ${elegida === c.id ? 'puesto--elegido' : ''}`} style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%`, ...letra(c.tamano * medida[1]) }}>
                <span className="puesto__medida" aria-hidden="true">{`${c.texto}\u200b`}</span>
                <textarea
                  id={`puesto-${c.id}`}
                  rows={1}
                  aria-label={nombre}
                  value={c.texto}
                  maxLength={2000}
                  spellCheck={false}
                  onFocus={() => onElegir(c.id)}
                  onBlur={() => !c.texto.trim() && onQuitar(c.id, false)}
                  onChange={(e) => onCambiar(c.id, { texto: e.target.value })}
                />
                <button type="button" className="puesto__asa" aria-label={`Mover ${nombre.toLowerCase()}. ${ayuda}`} onPointerDown={(e) => empezar(e, 'mover', c)} onFocus={() => onElegir(c.id)} onKeyDown={(e) => teclear(e, c)}>
                  <Icono nombre="ui-mover" />
                </button>
              </div>
            )
          }
          return (
            <button
              key={c.id}
              type="button"
              id={`puesto-${c.id}`}
              className={`puesto ${elegida === c.id ? 'puesto--elegido' : ''}`}
              style={estilo(c)}
              aria-label={`${nombre}. ${ayuda}`}
              onPointerDown={(e) => empezar(e, 'mover', c)}
              onFocus={() => onElegir(c.id)}
              onKeyDown={(e) => teclear(e, c)}
            >
              {c.tipo === 'firma' ? <img src={c.url} alt="" draggable={false} /> : <svg viewBox="0 0 100 100" aria-hidden="true"><path d="M18 50 40 75 82 22" /></svg>}
              <span className="zona__esquina" onPointerDown={(e) => empezar(e, 'tamano', c)} />
            </button>
          )
        })}
      </div>
    </div>
  )
}
