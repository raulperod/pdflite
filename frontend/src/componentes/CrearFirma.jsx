import { useEffect, useRef, useState } from 'react'
import Alerta from './Alerta.jsx'
import Icono from './Icono.jsx'
import Segmentos from './Segmentos.jsx'
import { TINTAS, firmaDeFoto, firmaDeTexto, firmaDeTrazos, pintarTrazos } from '../logica/firma.js'

const MODOS = [
  { valor: 'dibujar', etiqueta: 'Dibujarla' },
  { valor: 'escribir', etiqueta: 'Escribirla' },
  { valor: 'foto', etiqueta: 'Subir una foto' },
]

// Ventana para hacer la firma. Llama a onLista({ blob, url, forma }).
export default function CrearFirma({ onLista, onCerrar }) {
  const ventana = useRef(null)
  const lienzo = useRef(null)
  const cerrada = useRef(false) // lo que se estuviera preparando ya no vale
  const trazo = useRef(null) // { puntero, puntos }
  const [modo, setModo] = useState('dibujar')
  const [tinta, setTinta] = useState(TINTAS[0].valor)
  const [trazos, setTrazos] = useState([])
  const [nombre, setNombre] = useState('')
  const [foto, setFoto] = useState(null) // { archivo, firma }
  const [error, setError] = useState(null)
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    if (ventana.current && !ventana.current.open) ventana.current.showModal?.()
  }, [])

  function pintar(lista) {
    const c = lienzo.current
    const g = c?.getContext?.('2d')
    if (!g) return
    const r = c.getBoundingClientRect()
    const f = window.devicePixelRatio || 1
    c.width = r.width * f
    c.height = r.height * f
    g.scale(f, f)
    pintarTrazos(g, lista, tinta, 3)
  }
  useEffect(() => { if (modo === 'dibujar') pintar(trazos) }, [modo, tinta, trazos]) // eslint-disable-line react-hooks/exhaustive-deps

  const punto = (e) => {
    const r = lienzo.current.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  function empezar(e) {
    if (e.button !== 0 || trazo.current) return
    setError(null)
    lienzo.current.setPointerCapture?.(e.pointerId)
    trazo.current = { puntero: e.pointerId, puntos: [punto(e)] }
  }
  function seguir(e) {
    const t = trazo.current
    if (t?.puntero !== e.pointerId) return
    const eventos = e.nativeEvent.getCoalescedEvents?.() ?? []
    t.puntos.push(...(eventos.length ? eventos : [e]).map(punto))
    pintar([...trazos, t.puntos])
  }
  function soltar(e) {
    const t = trazo.current
    if (t?.puntero !== e.pointerId) return
    trazo.current = null
    setTrazos([...trazos, t.puntos])
  }

  async function elegirFoto(e) {
    const archivo = e.target.files[0]
    if (!archivo) return
    setError(null)
    setOcupado(true)
    try {
      setFoto({ archivo, firma: await firmaDeFoto(archivo) })
    } catch (err) {
      setFoto(null)
      setError(err.message)
    } finally {
      setOcupado(false)
    }
  }

  async function usar(e) {
    e.preventDefault()
    setError(null)
    setOcupado(true)
    try {
      let firma = foto?.firma
      if (modo === 'dibujar') {
        const r = lienzo.current.getBoundingClientRect()
        firma = await firmaDeTrazos(trazos, r.width, r.height, tinta)
      } else if (modo === 'escribir') firma = await firmaDeTexto(nombre.trim(), tinta)
      if (!cerrada.current) onLista(firma)
    } catch (err) {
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
            <button type="button" className="boton boton--texto" disabled={!trazos.length} onClick={() => setTrazos([])}>Borrar y empezar otra vez</button>
          </div>
        )}
        {modo === 'escribir' && (
          <div className="campo">
            <label className="campo__etiqueta" htmlFor="firma-nombre">Tu nombre</label>
            <input id="firma-nombre" className="control crear-firma__nombre" style={{ color: tinta }} type="text" maxLength={60} autoComplete="off" value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </div>
        )}
        {modo === 'foto' && (
          <div className="campo">
            <label className="control-archivo">
              <input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Foto de la firma" onChange={elegirFoto} />
              <span className="boton boton--secundario" aria-hidden="true">{foto ? 'Cambiar foto' : 'Elegir foto'}</span>
              <span className="control-archivo__nombre">{foto ? foto.archivo.name : 'Sobre papel blanco. Se le quita el fondo.'}</span>
            </label>
            {foto && <img className="crear-firma__foto" src={foto.firma.url} alt="Tu firma, sin el fondo" />}
          </div>
        )}
        {modo !== 'foto' && <Segmentos etiqueta="Tinta" nombre="tinta-firma" opciones={TINTAS} valor={tinta} onCambio={setTinta} />}

        <Alerta tipo="error" onCerrar={() => setError(null)}>{error}</Alerta>
        <p className="campo__ayuda">Es la imagen de tu firma, no una firma electrónica con certificado. No se guarda en ningún sitio: se pierde al cerrar esta página.</p>
        <div className="crear-firma__pie">
          <button type="submit" className="boton boton--primario" disabled={!lista || ocupado}>{ocupado ? 'Preparando…' : 'Usar esta firma'}</button>
          <button type="button" className="boton boton--secundario" onClick={() => ventana.current.close()}><Icono nombre="ui-cerrar" /> Cancelar</button>
        </div>
      </form>
    </dialog>
  )
}
