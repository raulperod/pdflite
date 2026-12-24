import { useEffect, useRef, useState } from 'react'
import SubirArchivos from '../componentes/SubirArchivos'
import ArchivoElegido from '../componentes/ArchivoElegido'
import AperturaPdf from '../componentes/AperturaPdf'
import { Alerta, Boton, BotonIcono, Cargando, Interruptor } from '../ui'
import CrearFirma from '../componentes/CrearFirma'
import HojaGrande from '../componentes/HojaGrande'
import HojaRellenable from '../componentes/HojaRellenable'
import type { Cambios, Cosa, Dibujo, Texto, ValorCampo } from '../componentes/HojaRellenable'
import ResultadoDescarga from '../componentes/ResultadoDescarga'
import { insistir } from '../logica/cola'
import { usePaginas } from '../logica/usePaginas'
import { encajar, enOtraHoja, entre } from '../logica/zonas'
import { enviarJSON, enviarYDescargar } from '../api'
import type { Resultado } from '../api'
import { comoError } from '../logica/errores'
import type { Firma as Imagen } from '../logica/firma'
import type { Punto, Zona } from '../logica/zonas'
import type { RespuestaCampos } from '../tipos/servidor'

const LETRA = 12 // puntos
const PALOMA = 18
const FIRMA = 170 // ancho
const NOMBRES = { texto: 'Texto', fecha: 'Fecha', paloma: '✓', firma: 'Firma' }
const SIN_DATOS: RespuestaCampos = { campos: [], hojas: [], firmado: false, xfa: false }
let siguienteId = 0

type Firma = Imagen & { id: number }
type Poner = { tipo: 'texto' | 'fecha' | 'paloma'; firma?: undefined } | { tipo: 'firma'; firma: Firma }
type SinSitio<T> = T extends Cosa ? Omit<T, 'id' | 'pagina'> : never

export default function Rellenar() {
  const doc = usePaginas<'creando'>({ alLimpiar: limpiar, alAbrir })
  const { file, total, actual, hoja, estado, setEstado, error, setError, turno, reiniciar, datos } = doc
  const [formulario, setFormulario] = useState(SIN_DATOS)
  const [valores, setValores] = useState<Record<string, ValorCampo>>({}) // solo lo que se cambio
  const [cosas, setCosas] = useState<Cosa[]>([]) // lo puesto encima; ver HojaRellenable
  const [firmas, setFirmas] = useState<Firma[]>([])
  const [poniendo, setPoniendo] = useState<Poner | null>(null) // lo siguiente que se toque
  const [elegida, setElegida] = useState<number | null>(null)
  const [creando, setCreando] = useState<{ hueco?: Zona } | null>(null) // ventana de la firma abierta
  const [fijar, setFijar] = useState(true)
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const porEnfocar = useRef<string | null>(null)

  useEffect(() => {
    if (!porEnfocar.current) return
    document.getElementById(porEnfocar.current)?.focus()
    porEnfocar.current = null
  }, [cosas])

  useEffect(() => {
    if (!poniendo) return
    // Antes que el Esc que cierra la herramienta.
    const dejar = (e: KeyboardEvent) => {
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

  async function alAbrir(fd: FormData, seguir: () => boolean) {
    const r = await insistir(() => enviarJSON<RespuestaCampos>('campos', fd), { seguir })
    if (r && seguir()) setFormulario(r)
  }

  const medida: [number, number] = formulario.hojas[actual - 1] ?? [hoja?.ancho ?? 1, hoja?.alto ?? 1]

  // ------------------------------------------------------------------ cambios
  function tocado() {
    setResultado(null)
    setError(null)
  }
  function ponerValor(nombre: string, valor: ValorCampo) {
    setValores((prev) => ({ ...prev, [nombre]: valor }))
    tocado()
  }
  function anadir(cosa: SinSitio<Cosa>) {
    const id = ++siguienteId
    porEnfocar.current = `puesto-${id}`
    setCosas((prev) => [...prev, { ...cosa, id, pagina: actual } as Cosa])
    setElegida(id)
    tocado()
  }
  function cambiar(id: number, cambios: Cambios) {
    setCosas((prev) => prev.map((c) => (c.id === id ? { ...c, ...cambios } as Cosa : c)))
    tocado()
  }
  function quitar(id: number, enfocar = true) {
    if (enfocar) porEnfocar.current = 'rellenar-texto'
    setCosas((prev) => prev.filter((c) => c.id !== id))
    if (elegida === id) setElegida(null)
    tocado()
  }

  // Dejar algo centrado en ese punto de la hoja.
  function poner({ x, y }: Punto) {
    const que = poniendo
    setPoniendo(null)
    if (!que) return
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
  function ponerEn(caja: Zona, que: Poner) {
    if (que.tipo !== 'firma') return anadir({ tipo: 'paloma', ...caja })
    anadir({ tipo: 'firma', ...encajar(caja, (que.firma.forma * medida[1]) / medida[0]), firma: que.firma.id, url: que.firma.url })
  }

  function pedirPoner(que: Poner) {
    const mismo = poniendo?.tipo === que.tipo && poniendo.firma?.id === que.firma?.id
    // La segunda vez, al centro: asi tambien se puede con el teclado.
    if (mismo) poner({ x: 0.5, y: 0.5 })
    else setPoniendo(que)
  }
  function firmarAqui(hueco: Zona) {
    const ultima = firmas[firmas.length - 1]
    if (ultima) ponerEn(hueco, { tipo: 'firma', firma: ultima })
    else setCreando({ hueco })
  }
  function firmaLista(datosFirma: Imagen) {
    const firma = { ...datosFirma, id: ++siguienteId }
    setFirmas((prev) => [...prev, firma])
    const hueco = creando?.hueco
    setCreando(null)
    if (hueco) ponerEn(hueco, { tipo: 'firma', firma })
    else setPoniendo({ tipo: 'firma', firma })
  }
  function olvidarFirma(id: number) {
    setFirmas((prev) => prev.filter((f) => f.id !== id))
    setCosas((prev) => prev.filter((c) => c.firma !== id))
    setPoniendo(null)
    tocado()
  }
  function repetir(cosa: Cosa) {
    // Las copias forman un grupo: repetir otra vez las cambia por otras nuevas.
    const grupo = cosa.grupo ?? cosa.id
    const copias = Array.from({ length: total }, (_, i) => i + 1)
      .filter((n) => n !== cosa.pagina)
      .map((pagina) => ({ ...cosa, ...enOtraHoja(cosa, formulario.hojas[cosa.pagina - 1]!, formulario.hojas[pagina - 1]!), id: ++siguienteId, pagina, grupo }) as Cosa)
    setCosas((prev) => [...prev.filter((c) => c.id !== cosa.id && c.grupo !== grupo), { ...cosa, grupo }, ...copias])
    tocado()
  }

  // ------------------------------------------------------------------- mandar
  const puestas = cosas.filter((c) => c.tipo !== 'texto' || c.texto.trim())
  const hayCampos = formulario.campos.some((c) => c.tipo !== 'firma')
  const hayAlgo = puestas.length > 0 || Object.keys(valores).length > 0

  async function crear() {
    const mio = turno.current
    const dibujos = (tipo: Dibujo['tipo']) => puestas.filter((c): c is Dibujo => c.tipo === tipo)
    const usadas = firmas.filter((f) => puestas.some((c) => c.firma === f.id))
    const caja = ({ pagina, x, y, w, h }: Dibujo) => ({ pagina, x, y, w, h })
    const fd = datos()
    fd.append('cambios', JSON.stringify({
      campos: valores,
      textos: puestas.filter((c): c is Texto => c.tipo === 'texto').map(({ pagina, x, y, tamano, texto }) => ({ pagina, x, y, tamano, texto })),
      palomas: dibujos('paloma').map(caja),
      firmas: dibujos('firma').map((c) => ({ ...caja(c), imagen: usadas.findIndex((f) => f.id === c.firma) })),
    }))
    fd.append('fijar', String(fijar))
    usadas.forEach((f, i) => fd.append('imagenes', f.blob, `firma-${i + 1}.png`))
    setPoniendo(null)
    setError(null)
    setEstado('creando')
    try {
      const r = await enviarYDescargar('rellenar', fd, 'rellenado.pdf')
      if (mio === turno.current) setResultado(r)
    } catch (e) {
      const err = comoError(e)
      if (mio === turno.current) setError(err.message)
    } finally {
      if (mio === turno.current) setEstado('listo')
    }
  }

  // ----------------------------------------------------------------- pantalla
  const ocupado = estado === 'creando'
  const deEsta = cosas.filter((c) => c.pagina === actual)
  const seleccion = deEsta.find((c) => c.id === elegida)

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
                  pagina={hoja!}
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
                  poniendo={Boolean(poniendo) && !ocupado}
                  onPoner={poner}
                />
              </HojaGrande>
            </div>

            <div className="tachar__marcas">
              {hayCampos && <p className="campo__ayuda">Rellena los campos en la propia hoja. Los que se calculan solos, como un total, hay que escribirlos.</p>}
              <div className="campo" role="group" aria-labelledby="rellenar-poner">
                <span className="campo__etiqueta" id="rellenar-poner">{hayCampos ? 'También puedes poner encima' : 'Qué quieres poner'}</span>
                <div className="rellenar__botones">
                  {(['texto', 'fecha', 'paloma'] as const).map((t) => (
                    <Boton key={t} id={`rellenar-${t}`} aria-pressed={poniendo?.tipo === t} disabled={!hoja} onClick={() => pedirPoner({ tipo: t })}>{NOMBRES[t]}</Boton>
                  ))}
                  <Boton disabled={!hoja} onClick={() => setCreando({})}>{firmas.length ? 'Otra firma' : 'Firma'}</Boton>
                </div>
                <p className="campo__ayuda" aria-live="polite">
                  {poniendo ? 'Toca la hoja donde quieras ponerlo. Si pulsas otra vez el mismo botón, va al centro.' : ''}
                </p>
              </div>

              {firmas.length > 0 && (
                <ul className="rellenar__firmas" aria-label="Tus firmas">
                  {firmas.map((f, i) => (
                    <li key={f.id}>
                      <button type="button" className="rellenar__firma" aria-pressed={poniendo?.firma?.id === f.id} aria-label={`Poner la firma ${i + 1}`} disabled={!hoja} onClick={() => pedirPoner({ tipo: 'firma', firma: f })}><img src={f.url} alt="" /></button>
                      <BotonIcono icono="ui-cerrar" className="ficha-archivo__quitar" etiqueta={`Olvidar la firma ${i + 1}`} onClick={() => olvidarFirma(f.id)} />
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
                        <Boton aria-label="Letra más pequeña" onClick={() => cambiar(seleccion.id, { tamano: Math.max(seleccion.tamano - 1 / medida[1], 4 / medida[1]) })}>A−</Boton>
                        <Boton aria-label="Letra más grande" onClick={() => cambiar(seleccion.id, { tamano: Math.min(seleccion.tamano + 1 / medida[1], 72 / medida[1]) })}>A+</Boton>
                      </>
                    )}
                    <Boton onClick={() => quitar(seleccion.id)}>Quitar</Boton>
                    {total > 1 && <Boton variante="texto" onClick={() => repetir(seleccion)}>Repetir en todas las páginas</Boton>}
                  </div>
                </div>
              )}

              {hayCampos && (
                <Interruptor marcado={fijar} onCambio={(marcado) => { setFijar(marcado); tocado() }}>Que ya no se pueda cambiar lo rellenado. Quítalo si alguien tiene que seguir rellenándolo.</Interruptor>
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
              <Boton variante="primario" ancho onClick={crear} disabled={!hayAlgo}>Crear el PDF</Boton>
              <p className="campo__ayuda">Tu PDF original no cambia.</p>
            </div>
          )}
        </>
      )}
      {creando && <CrearFirma onLista={firmaLista} onCerrar={() => setCreando(null)} />}
    </div>
  )
}
