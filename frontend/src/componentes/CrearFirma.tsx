import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, PointerEvent } from 'react'
import { Alerta, Boton, ElegirArchivo, Entrada, Segmentos } from '../ui'
import { TINTAS, firmaDeFoto, firmaDeTexto, firmaDeTrazos, pintarTrazos } from '../logica/firma'
import type { Firma } from '../logica/firma'
import { comoError } from '../logica/errores'
import type { Punto } from '../logica/zonas'

type Modo = 'dibujar' | 'escribir' | 'foto'
const MODOS: { valor: Modo; etiqueta: string }[] = [
  { valor: 'dibujar', etiqueta: 'Dibujarla' },
  { valor: 'escribir', etiqueta: 'Escribirla' },
  { valor: 'foto', etiqueta: 'Subir una foto' },
]

// Ventana para hacer la firma. Llama a onLista con ella.
export default function CrearFirma({ onLista, onCerrar }: { onLista: (firma: Firma) => void; onCerrar: () => void }) {
  const ventana = useRef<HTMLDialogElement>(null)
  const lienzo = useRef<HTMLCanvasElement>(null)
  const cerrada = useRef(false) // lo que se estuviera preparando ya no vale
  const trazo = useRef<{ puntero: number; puntos: Punto[] } | null>(null)
  const [modo, setModo] = useState<Modo>('dibujar')
  const [tinta, setTinta] = useState(TINTAS[0]!.valor)
  const [trazos, setTrazos] = useState<Punto[][]>([])
  const [nombre, setNombre] = useState('')
  const [foto, setFoto] = useState<{ archivo: File; firma: Firma } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    if (ventana.current && !ventana.current.open) ventana.current.showModal?.()
  }, [])

  function pintar(lista: Punto[][]) {
    const c = lienzo.current
    const g = c?.getContext?.('2d')
    if (!c || !g) return
    const r = c.getBoundingClientRect()
    const f = window.devicePixelRatio || 1
    c.width = r.width * f
    c.height = r.height * f
    g.scale(f, f)
    pintarTrazos(g, lista, tinta, 3)
  }
  useEffect(() => { if (modo === 'dibujar') pintar(trazos) }, [modo, tinta, trazos]) // eslint-disable-line react-hooks/exhaustive-deps

  const punto = (e: { clientX: number; clientY: number }) => {
    const r = lienzo.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  function empezar(e: PointerEvent) {
    if (e.button !== 0 || trazo.current) return
    setError(null)
    lienzo.current!.setPointerCapture?.(e.pointerId)
    trazo.current = { puntero: e.pointerId, puntos: [punto(e)] }
  }
  function seguir(e: PointerEvent) {
    const t = trazo.current
    if (!t || t.puntero !== e.pointerId) return
    const eventos = e.nativeEvent.getCoalescedEvents?.() ?? []
    t.puntos.push(...(eventos.length ? eventos : [e]).map(punto))
    pintar([...trazos, t.puntos])
  }
  function soltar(e: PointerEvent) {
    const t = trazo.current
    if (!t || t.puntero !== e.pointerId) return
    trazo.current = null
    setTrazos([...trazos, t.puntos])
  }

  async function elegirFoto(archivo: File | null) {
    if (!archivo) return
    setError(null)
    setOcupado(true)
    try {
      setFoto({ archivo, firma: await firmaDeFoto(archivo) })
    } catch (e) {
      const err = comoError(e)
      setFoto(null)
      setError(err.message)
    } finally {
      setOcupado(false)
    }
  }

  async function usar(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setOcupado(true)
    try {
      let firma: Firma | undefined = foto?.firma
      if (modo === 'dibujar') {
        const r = lienzo.current!.getBoundingClientRect()
        firma = await firmaDeTrazos(trazos, r.width, r.height, tinta)
      } else if (modo === 'escribir') firma = await firmaDeTexto(nombre.trim(), tinta)
      if (firma && !cerrada.current) onLista(firma)
    } catch (e) {
      const err = comoError(e)
      if (cerrada.current) return
      setError(err.message)
      setOcupado(false)
    }
  }

  const lista = { dibujar: trazos.length > 0, escribir: Boolean(nombre.trim()), foto: Boolean(foto) }[modo]
  return (
    <dialog ref={ventana} className="crear-firma" aria-labelledby="crear-firma-titulo" onClose={() => { cerrada.current = true; onCerrar() }}>
      <form onSubmit={usar}>
        <h2 id="crear-firma-titulo">Tu firma</h2>
        <Segmentos etiqueta="Cómo hacerla" nombre="modo-firma" opciones={MODOS} valor={modo} onCambio={(v) => { setModo(v); setError(null) }} />

        {modo === 'dibujar' && (
          <div className="campo">
            <span className="campo__etiqueta">Dibújala con el dedo o el ratón</span>
            <canvas
              ref={lienzo}
              className="crear-firma__lienzo"
              role="img"
              aria-label="Recuadro para dibujar la firma. Con teclado, usa «Escribirla»."
              onPointerDown={empezar}
              onPointerMove={seguir}
              onPointerUp={soltar}
              onPointerCancel={soltar}
            />
            <Boton variante="texto" disabled={!trazos.length} onClick={() => setTrazos([])}>Borrar y empezar otra vez</Boton>
          </div>
        )}
        {modo === 'escribir' && (
          <div style={{ '--tinta-firma': tinta } as CSSProperties}>
            <Entrada id="firma-nombre" etiqueta="Tu nombre" className="crear-firma__nombre" type="text" maxLength={60} autoComplete="off" valor={nombre} onCambio={setNombre} />
          </div>
        )}
        {modo === 'foto' && (
          <div>
            <ElegirArchivo id="firma-foto" etiqueta="Foto de la firma" cosa="foto" acepta="image/png,image/jpeg,image/webp" vacio="Sobre papel blanco. Se le quita el fondo." archivo={foto?.archivo ?? null} onCambio={elegirFoto} />
            {foto && <img className="crear-firma__foto" src={foto.firma.url} alt="Tu firma, sin el fondo" />}
          </div>
        )}
        {modo !== 'foto' && <Segmentos etiqueta="Tinta" nombre="tinta-firma" opciones={TINTAS} valor={tinta} onCambio={setTinta} />}

        <Alerta tipo="error" onCerrar={() => setError(null)}>{error}</Alerta>
        <p className="campo__ayuda">Es la imagen de tu firma, no una firma electrónica con certificado. No se guarda en ningún sitio: se pierde al cerrar esta página.</p>
        <div className="crear-firma__pie">
          <Boton type="submit" variante="primario" disabled={!lista || ocupado}>{ocupado ? 'Preparando…' : 'Usar esta firma'}</Boton>
          <Boton icono="ui-cerrar" onClick={() => ventana.current?.close()}>Cancelar</Boton>
        </div>
      </form>
    </dialog>
  )
}
