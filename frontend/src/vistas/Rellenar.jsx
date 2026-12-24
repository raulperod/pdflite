import { useEffect, useRef, useState } from 'react'
import SubirArchivos from '../componentes/SubirArchivos.jsx'
import ArchivoElegido from '../componentes/ArchivoElegido.jsx'
import AperturaPdf from '../componentes/AperturaPdf.jsx'
import Cargando from '../componentes/Cargando.jsx'
import Alerta from '../componentes/Alerta.jsx'
import CrearFirma from '../componentes/CrearFirma.jsx'
import HojaGrande from '../componentes/HojaGrande.jsx'
import HojaRellenable from '../componentes/HojaRellenable.jsx'
import Icono from '../componentes/Icono.jsx'
import ResultadoDescarga from '../componentes/ResultadoDescarga.jsx'
import { insistir } from '../logica/cola.js'
import { usePaginas } from '../logica/usePaginas.js'
import { encajar, enOtraHoja, entre } from '../logica/zonas.js'
import { enviarJSON, enviarYDescargar } from '../api'

const LETRA = 12 // puntos
const PALOMA = 18
const FIRMA = 170 // ancho
const NOMBRES = { texto: 'Texto', fecha: 'Fecha', paloma: '✓', firma: 'Firma' }
const SIN_DATOS = { campos: [], hojas: [], firmado: false, xfa: false }
let siguienteId = 0

export default function Rellenar() {
  const doc = usePaginas({ alLimpiar: limpiar, alAbrir })
  const { file, total, actual, hoja, estado, setEstado, error, setError, turno, reiniciar, datos } = doc
  const [formulario, setFormulario] = useState(SIN_DATOS)
  const [valores, setValores] = useState({}) // solo lo que se cambio
  const [cosas, setCosas] = useState([]) // lo puesto encima; ver HojaRellenable
  const [firmas, setFirmas] = useState([]) // { id, blob, url, forma }
  const [poniendo, setPoniendo] = useState(null) // { tipo, firma? }: lo siguiente que se toque
  const [elegida, setElegida] = useState(null)
  const [creando, setCreando] = useState(null) // { hueco? }: ventana de la firma abierta
  const [fijar, setFijar] = useState(true)
  const [resultado, setResultado] = useState(null)
  const porEnfocar = useRef(null)

  useEffect(() => {
    if (!porEnfocar.current) return
    document.getElementById(porEnfocar.current)?.focus()
    porEnfocar.current = null
  }, [cosas])

  useEffect(() => {
    if (!poniendo) return
    // Antes que el Esc que cierra la herramienta.
    const dejar = (e) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      setPoniendo(null)
    }
    window.addEventListener('keydown', dejar, true)
    return () => window.removeEventListener('keydown', dejar, true)
  }, [poniendo])

  function limpiar() {
    setFormulario(SIN_DATOS)
    setValores({})
    setCosas([])
    setFirmas([])
    setPoniendo(null)
    setElegida(null)
    setCreando(null)
    setFijar(true)
    setResultado(null)
  }

  async function alAbrir(fd, seguir) {
    const r = await insistir(() => enviarJSON('campos', fd), { seguir })
    if (r && seguir()) setFormulario(r)
  }

  const medida = formulario.hojas[actual - 1] ?? [hoja?.ancho ?? 1, hoja?.alto ?? 1]

  // ------------------------------------------------------------------ cambios
  function tocado() {
    setResultado(null)
    setError(null)
  }
  function ponerValor(nombre, valor) {
    setValores((prev) => ({ ...prev, [nombre]: valor }))
    tocado()
  }
  function anadir(cosa) {
    const id = ++siguienteId
    porEnfocar.current = `puesto-${id}`
    setCosas((prev) => [...prev, { ...cosa, id, pagina: actual }])
    setElegida(id)
    tocado()
  }
  function cambiar(id, cambios) {
    setCosas((prev) => prev.map((c) => (c.id === id ? { ...c, ...cambios } : c)))
    tocado()
  }
  function quitar(id, enfocar = true) {
    if (enfocar) porEnfocar.current = 'rellenar-texto'
    setCosas((prev) => prev.filter((c) => c.id !== id))
    if (elegida === id) setElegida(null)
    tocado()
  }

  // Dejar algo centrado en ese punto de la hoja.
  function poner({ x, y }, que = poniendo) {
    setPoniendo(null)
    const [ancho, alto] = medida
    if (que.tipo === 'texto' || que.tipo === 'fecha') {
      const tamano = LETRA / alto
      const texto = que.tipo === 'fecha' ? new Date().toLocaleDateString('es-MX') : ''
      return anadir({ tipo: 'texto', texto, tamano, x: entre(x, 0, 0.98), y: entre(y - tamano * 0.6, 0, 0.98) })
    }
    const w = que.tipo === 'firma' ? Math.min(FIRMA / ancho, 0.8) : PALOMA / ancho
    const h = que.tipo === 'firma' ? (w * ancho) / que.firma.forma / alto : PALOMA / alto
    ponerEn({ x: entre(x - w / 2, 0, 1 - w), y: entre(y - h / 2, 0, 1 - h), w, h: Math.min(h, 1) }, que)
  }
  function ponerEn(caja, que) {
    if (que.tipo !== 'firma') return anadir({ tipo: 'paloma', ...caja })
    anadir({ tipo: 'firma', ...encajar(caja, (que.firma.forma * medida[1]) / medida[0]), firma: que.firma.id, url: que.firma.url })
  }

  function pedirPoner(tipo, firma) {
    if (tipo === 'firma' && !firma) return setCreando({})
    const mismo = poniendo?.tipo === tipo && poniendo?.firma?.id === firma?.id
    // La segunda vez, al centro: asi tambien se puede con el teclado.
    if (mismo) poner({ x: 0.5, y: 0.5 })
    else setPoniendo({ tipo, firma })
  }
  function firmarAqui(hueco) {
    const ultima = firmas[firmas.length - 1]
    if (ultima) ponerEn(hueco, { tipo: 'firma', firma: ultima })
    else setCreando({ hueco })
  }
  function firmaLista(datosFirma) {
    const firma = { ...datosFirma, id: ++siguienteId }
    setFirmas((prev) => [...prev, firma])
    const { hueco } = creando
    setCreando(null)
    if (hueco) ponerEn(hueco, { tipo: 'firma', firma })
    else setPoniendo({ tipo: 'firma', firma })
  }
  function olvidarFirma(id) {
    setFirmas((prev) => prev.filter((f) => f.id !== id))
    setCosas((prev) => prev.filter((c) => c.firma !== id))
    setPoniendo(null)
    tocado()
  }
  function repetir(cosa) {
    // Las copias forman un grupo: repetir otra vez las cambia por otras nuevas.
    const grupo = cosa.grupo ?? cosa.id
    const copias = Array.from({ length: total }, (_, i) => i + 1)
      .filter((n) => n !== cosa.pagina)
      .map((pagina) => ({ ...cosa, ...enOtraHoja(cosa, formulario.hojas[cosa.pagina - 1], formulario.hojas[pagina - 1]), id: ++siguienteId, pagina, grupo }))
    setCosas((prev) => [...prev.filter((c) => c.id !== cosa.id && c.grupo !== grupo), { ...cosa, grupo }, ...copias])
    tocado()
  }

  // ------------------------------------------------------------------- mandar
  const puestas = cosas.filter((c) => c.tipo !== 'texto' || c.texto.trim())
  const hayCampos = formulario.campos.some((c) => c.tipo !== 'firma')
  const hayAlgo = puestas.length > 0 || Object.keys(valores).length > 0

  async function crear() {
    const mio = turno.current
    const de = (tipo) => puestas.filter((c) => c.tipo === tipo)
    const usadas = firmas.filter((f) => puestas.some((c) => c.firma === f.id))
    const caja = ({ pagina, x, y, w, h }) => ({ pagina, x, y, w, h })
    const fd = datos()
    fd.append('cambios', JSON.stringify({
      campos: valores,
      textos: de('texto').map(({ pagina, x, y, tamano, texto }) => ({ pagina, x, y, tamano, texto })),
      palomas: de('paloma').map(caja),
      firmas: de('firma').map((c) => ({ ...caja(c), imagen: usadas.findIndex((f) => f.id === c.firma) })),
    }))
    fd.append('fijar', String(fijar))
    usadas.forEach((f, i) => fd.append('imagenes', f.blob, `firma-${i + 1}.png`))
    setPoniendo(null)
    setError(null)
    setEstado('creando')
    try {
      const r = await enviarYDescargar('rellenar', fd, 'rellenado.pdf')
      if (mio === turno.current) setResultado(r)
    } catch (err) {
      if (mio === turno.current) setError(err.message)
    } finally {
      if (mio === turno.current) setEstado('listo')
    }
  }

  // ----------------------------------------------------------------- pantalla
  const ocupado = estado === 'creando'
  const deEsta = cosas.filter((c) => c.pagina === actual)
  const seleccion = deEsta.find((c) => c.id === elegida)
  const activo = (tipo, firma) => poniendo?.tipo === tipo && poniendo?.firma?.id === firma?.id

  return (
    <div className="formulario">
      {file ? (
        <ArchivoElegido archivo={file} paginas={total || null} restringido={doc.restringido} onCambiar={resultado || ocupado || (error && !total) ? null : reiniciar} />
      ) : (
        <SubirArchivos acepta="pdf" onSeleccion={doc.seleccionar} enfocar={doc.enfocarSubida} />
      )}

      {file && !total && (
        <AperturaPdf
          cargando={estado === 'cargando'}
          pideClave={doc.pideClave}
          clave={doc.contrasena}
          onClave={doc.setContrasena}
          error={error}
          onCerrarError={() => setError(null)}
          onReintentar={() => doc.abrir()}
          onOtroArchivo={reiniciar}
          idClave="rellenar-clave"
        />
      )}

      {total > 0 && (
        <>
          {formulario.firmado && <Alerta tipo="info">Este PDF ya lleva una firma electrónica. Si lo cambias, dejará de ser válida.</Alerta>}
          {formulario.xfa && (
            <Alerta tipo="info">
              {hayCampos
                ? 'Este formulario está hecho para Adobe Reader: aquí puede faltarle alguna parte. Revísalo al terminar.'
                : 'Los campos de este formulario solo funcionan en Adobe Reader. Aquí puedes escribir encima de la hoja.'}
            </Alerta>
          )}
          <fieldset className="tachar" disabled={ocupado}>
            <legend className="sr">Rellenar la hoja</legend>
            <div className="tachar__hoja">
              <HojaGrande doc={doc}>
                <HojaRellenable
                  key={actual}
                  pagina={hoja}
                  medida={medida}
                  campos={formulario.campos}
                  valores={valores}
                  onValor={ponerValor}
                  onFirmarAqui={firmarAqui}
                  cosas={deEsta}
                  elegida={elegida}
                  onElegir={setElegida}
                  onCambiar={cambiar}
                  onQuitar={quitar}
                  poniendo={poniendo && !ocupado}
                  onPoner={poner}
                />
              </HojaGrande>
            </div>

            <div className="tachar__marcas">
              {hayCampos && <p className="campo__ayuda">Rellena los campos en la propia hoja. Los que se calculan solos, como un total, hay que escribirlos.</p>}
              <div className="campo" role="group" aria-labelledby="rellenar-poner">
                <span className="campo__etiqueta" id="rellenar-poner">{hayCampos ? 'También puedes poner encima' : 'Qué quieres poner'}</span>
                <div className="rellenar__botones">
                  {['texto', 'fecha', 'paloma'].map((t) => (
                    <button key={t} id={`rellenar-${t}`} type="button" className="boton boton--secundario" aria-pressed={activo(t)} disabled={!hoja} onClick={() => pedirPoner(t)}>{NOMBRES[t]}</button>
                  ))}
                  <button type="button" className="boton boton--secundario" disabled={!hoja} onClick={() => pedirPoner('firma')}>{firmas.length ? 'Otra firma' : 'Firma'}</button>
                </div>
                <p className="campo__ayuda" aria-live="polite">
                  {poniendo ? 'Toca la hoja donde quieras ponerlo. Si pulsas otra vez el mismo botón, va al centro.' : ''}
                </p>
              </div>

              {firmas.length > 0 && (
                <ul className="rellenar__firmas" aria-label="Tus firmas">
                  {firmas.map((f, i) => (
                    <li key={f.id}>
                      <button type="button" className="rellenar__firma" aria-pressed={activo('firma', f)} aria-label={`Poner la firma ${i + 1}`} disabled={!hoja} onClick={() => pedirPoner('firma', f)}><img src={f.url} alt="" /></button>
                      <button type="button" className="ficha-archivo__quitar" aria-label={`Olvidar la firma ${i + 1}`} onClick={() => olvidarFirma(f.id)}><Icono nombre="ui-cerrar" /></button>
                    </li>
                  ))}
                </ul>
              )}
              {firmas.length > 0 && <p className="campo__ayuda">Es la imagen de tu firma, no una firma electrónica con certificado. No se guarda en ningún sitio: se pierde al cerrar esta página.</p>}

              {seleccion && (
                <div className="campo" role="group" aria-label="Lo que has elegido">
                  <span className="campo__etiqueta">{NOMBRES[seleccion.tipo]} de esta página</span>
                  <div className="rellenar__botones">
                    {seleccion.tipo === 'texto' && (
                      <>
                        <button type="button" className="boton boton--secundario" aria-label="Letra más pequeña" onClick={() => cambiar(seleccion.id, { tamano: Math.max(seleccion.tamano - 1 / medida[1], 4 / medida[1]) })}>A−</button>
                        <button type="button" className="boton boton--secundario" aria-label="Letra más grande" onClick={() => cambiar(seleccion.id, { tamano: Math.min(seleccion.tamano + 1 / medida[1], 72 / medida[1]) })}>A+</button>
                      </>
                    )}
                    <button type="button" className="boton boton--secundario" onClick={() => quitar(seleccion.id)}>Quitar</button>
                    {total > 1 && <button type="button" className="boton boton--texto" onClick={() => repetir(seleccion)}>Repetir en todas las páginas</button>}
                  </div>
                </div>
              )}

              {hayCampos && (
                <label className="interruptor">
                  <input type="checkbox" checked={fijar} onChange={(e) => { setFijar(e.target.checked); tocado() }} />
                  <span>Que ya no se pueda cambiar lo rellenado. Quítalo si alguien tiene que seguir rellenándolo.</span>
                </label>
              )}
            </div>
          </fieldset>

          <Alerta tipo="error" onCerrar={() => setError(null)}>{error}</Alerta>

          {ocupado ? (
            <Cargando mensaje="Escribiendo en el PDF…" />
          ) : resultado ? (
            <ResultadoDescarga resultado={resultado} onOtroArchivo={reiniciar} textoOtro="Rellenar otro PDF" />
          ) : (
            <div className="envio">
              <button type="button" className="boton boton--primario boton--ancho" onClick={crear} disabled={!hayAlgo}>Crear el PDF</button>
              <p className="campo__ayuda">Tu PDF original no cambia.</p>
            </div>
          )}
        </>
      )}
      {creando && <CrearFirma onLista={firmaLista} onCerrar={() => setCreando(null)} />}
    </div>
  )
}
