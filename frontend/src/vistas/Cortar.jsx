import { useEffect, useMemo, useState } from 'react'
import SubirArchivos from '../componentes/SubirArchivos.jsx'
import ArchivoElegido from '../componentes/ArchivoElegido.jsx'
import AperturaPdf from '../componentes/AperturaPdf.jsx'
import Cargando from '../componentes/Cargando.jsx'
import Alerta from '../componentes/Alerta.jsx'
import Icono from '../componentes/Icono.jsx'
import Segmentos from '../componentes/Segmentos.jsx'
import ResultadoDescarga from '../componentes/ResultadoDescarga.jsx'
import NotaOriginal from '../componentes/NotaOriginal.jsx'
import VisorGrande from '../componentes/VisorGrande.jsx'
import { compactar, cortesDesdeGrupos, parsearGrupos, parsearSeleccion, rangosDesdeCortes } from '../logica/paginas.js'
import { enviarJSON, enviarYDescargar } from '../api'

// Dividir, Extraer y Eliminar paginas sobre las hojas reales del documento.
// - dividir: se marcan cortes entre hojas (o se escriben rangos).
// - extraer / eliminar: se marcan hojas (o se escriben paginas).
// Todo se puede hacer con teclado: cada hoja y cada hueco entre hojas es un boton.
const MODOS = [
  { valor: 'rangos', etiqueta: 'Por cortes' },
  { valor: 'individual', etiqueta: 'Una por archivo' },
  { valor: 'cada_n', etiqueta: 'En partes iguales' },
]

export default function Cortar({ herramienta }) {
  const tipo = herramienta.id // 'dividir' | 'extraer-paginas' | 'eliminar-paginas'
  const esDividir = tipo === 'dividir'

  const [file, setFile] = useState(null)
  const [contrasena, setContrasena] = useState('')
  const [paginas, setPaginas] = useState([]) // {pagina, imagen}
  const [estado, setEstado] = useState('inicio') // inicio | cargando | listo | procesando
  const [error, setError] = useState(null)
  const [resultado, setResultado] = useState(null)

  const [pideClave, setPideClave] = useState(false)
  const [restringido, setRestringido] = useState(false)
  const [modo, setModo] = useState('rangos')
  const [cadaN, setCadaN] = useState(2)
  const [texto, setTexto] = useState('') // rangos (dividir) o paginas (extraer/eliminar)
  const [ampliada, setAmpliada] = useState(null) // pagina vista en grande
  const [enfocarSubida, setEnfocarSubida] = useState(false)

  const total = paginas.length

  async function cargar(archivo, clave) {
    setError(null)
    setEstado('cargando')
    const fd = new FormData()
    fd.append('archivo', archivo)
    if (clave) fd.append('contrasena', clave)
    try {
      const datos = await enviarJSON('miniaturas', fd)
      setPaginas(datos.miniaturas.map((m) => ({ pagina: m.pagina, imagen: m.imagen })))
      setRestringido(Boolean(datos.restringido))
      setTexto(esDividir ? '' : '')
      setEstado('listo')
    } catch (err) {
      if (err.pideContrasena) setPideClave(true)
      setError(err.message)
      setEstado('inicio')
    }
  }

  function seleccionar(archivos) {
    setEnfocarSubida(false)
    setFile(archivos[0])
    setPaginas([])
    setResultado(null)
    setTexto('')
    setPideClave(false)
    setContrasena('')
    cargar(archivos[0], '')
  }

  // --- Dividir: grupos y cortes derivados del texto ---
  const grupos = useMemo(() => (total ? parsearGrupos(texto, total) : null), [texto, total])
  const cortes = useMemo(() => cortesDesdeGrupos(grupos, total) ?? new Set(), [grupos, total])

  // Actualizaciones funcionales: dos clics seguidos nunca se pisan.
  function alternarCorte(p) {
    setTexto((prev) => {
      const nuevos = new Set(cortesDesdeGrupos(parsearGrupos(prev, total), total) ?? [])
      nuevos.has(p) ? nuevos.delete(p) : nuevos.add(p)
      return nuevos.size ? rangosDesdeCortes(total, nuevos) : ''
    })
  }

  // --- Extraer / Eliminar: seleccion derivada del texto ---
  const seleccion = useMemo(() => (total ? parsearSeleccion(texto, total) ?? new Set() : new Set()), [texto, total])

  function alternarHoja(p) {
    setTexto((prev) => {
      const nueva = new Set(parsearSeleccion(prev, total) ?? [])
      nueva.has(p) ? nueva.delete(p) : nueva.add(p)
      return compactar([...nueva])
    })
  }

  // Grupo (1..n) al que pertenece cada pagina al dividir por rangos.
  const parteDe = useMemo(() => {
    const m = new Map()
    if (esDividir && modo === 'rangos' && grupos) grupos.forEach((g, i) => g.forEach((p) => m.set(p, i + 1)))
    return m
  }, [esDividir, modo, grupos])

  // --- Texto del boton: dice exactamente lo que va a pasar ---
  let salidas = 0
  if (esDividir) {
    if (modo === 'individual') salidas = total
    else if (modo === 'cada_n') salidas = cadaN >= 1 ? Math.ceil(total / cadaN) : 0
    else salidas = grupos ? grupos.length : 0
  }
  const n = seleccion.size
  let accion = ''
  if (esDividir) accion = salidas ? `Cortar en ${salidas} archivo${salidas === 1 ? '' : 's'}` : 'Marca al menos un corte'
  else if (tipo === 'extraer-paginas') accion = n ? `Extraer ${n} página${n === 1 ? '' : 's'}` : 'Marca las páginas a extraer'
  else accion = n ? (n >= total ? 'No puedes eliminar todas' : `Eliminar ${n} página${n === 1 ? '' : 's'}`) : 'Marca las páginas a eliminar'

  const textoInvalido = texto.trim() && (esDividir ? !grupos : !parsearSeleccion(texto, total))
  const listoParaEnviar =
    total > 0 && !textoInvalido && (esDividir ? salidas > 0 : n > 0 && !(tipo === 'eliminar-paginas' && n >= total))

  async function enviar() {
    setError(null)
    setResultado(null)
    const fd = new FormData()
    fd.append('archivo', file)
    if (contrasena) fd.append('contrasena', contrasena)
    if (esDividir) {
      fd.append('modo', modo)
      if (modo === 'rangos') fd.append('rangos', texto)
      if (modo === 'cada_n') fd.append('cada_n', String(cadaN))
    } else {
      fd.append('paginas', texto)
    }
    setEstado('procesando')
    try {
      setResultado(await enviarYDescargar(herramienta.endpoint, fd, 'resultado.pdf'))
    } catch (err) {
      setError(err.message)
    } finally {
      setEstado('listo')
    }
  }

  function reiniciar() {
    setFile(null)
    setPideClave(false)
    setContrasena('')
    setPaginas([])
    setTexto('')
    setResultado(null)
    setError(null)
    setEstado('inicio')
    setEnfocarSubida(true)
  }

  // Otro documento con la misma forma de dividir (los cortes dependen de cada documento).
  function otroArchivo() {
    reiniciar()
  }

  function empezarDeCero() {
    reiniciar()
    setModo('rangos')
    setCadaN(2)
  }

  useEffect(() => setResultado(null), [texto, modo, cadaN])

  // ------------------------------------------------------------------ render
  if (!total) {
    return (
      <div className="formulario">
        {file ? (
          <ArchivoElegido archivo={file} onCambiar={error ? null : reiniciar} />
        ) : (
          <SubirArchivos acepta="pdf" onSeleccion={seleccionar} enfocar={enfocarSubida} />
        )}
        {file && (
          <AperturaPdf
            cargando={estado === 'cargando'}
            pideClave={pideClave}
            clave={contrasena}
            onClave={setContrasena}
            error={error}
            onCerrarError={() => setError(null)}
            onReintentar={() => cargar(file, contrasena)}
            onOtroArchivo={reiniciar}
            idClave="cortar-clave"
          />
        )}
      </div>
    )
  }

  const usaHojas = !esDividir || modo === 'rangos'

  return (
    <div className="formulario">
      <ArchivoElegido archivo={file} paginas={total} restringido={restringido} onCambiar={resultado || error ? null : reiniciar} />

      {esDividir && (
        <Segmentos etiqueta="Cómo dividir" nombre="modo-division" opciones={MODOS} valor={modo} onCambio={setModo} />
      )}

      <p className="ayuda-reordenar">
        {esDividir && modo === 'rangos' && 'Pulsa las tijeras entre dos páginas para cortar ahí. También puedes escribir las páginas de cada parte, p. ej. 1-3, 4.'}
        {esDividir && modo === 'individual' && `Cada una de las ${total} páginas saldrá en su propio archivo (en un ZIP).`}
        {esDividir && modo === 'cada_n' && `Cada archivo tendrá ${cadaN} página${cadaN === 1 ? '' : 's'} seguidas (el último, las que sobren).`}
        {tipo === 'extraer-paginas' && 'Pulsa las páginas que quieres sacar a un PDF nuevo. También puedes escribirlas, p. ej. 2-4, 7.'}
        {tipo === 'eliminar-paginas' && 'Pulsa las páginas que quieres quitar. También puedes escribirlas, p. ej. 2, 5.'}
      </p>

      <ol className={`hojas hojas--${tipo} ${usaHojas ? '' : 'hojas--quietas'}`}>
        {paginas.map((p, i) => {
          const marcada = seleccion.has(p.pagina)
          const parte = parteDe.get(p.pagina)
          const ultima = i === total - 1
          const cortaAqui =
            esDividir &&
            ((modo === 'rangos' && cortes.has(p.pagina)) ||
              (modo === 'individual' && !ultima) ||
              (modo === 'cada_n' && cadaN >= 1 && p.pagina % cadaN === 0 && !ultima))
          return (
            <li key={p.pagina} className="hojas__item">
              {esDividir ? (
                <div className={`hoja ${modo === 'rangos' && grupos && !parte ? 'hoja--fuera' : ''}`}>
                  {parte && (i === 0 || parteDe.get(paginas[i - 1].pagina) !== parte) && <span className="hoja__parte">Parte {parte}</span>}
                  <img src={p.imagen} alt={`Página ${p.pagina}`} draggable={false} />
                  <span className="hoja__num">{p.pagina}</span>
                  <button type="button" className="ampliar" onClick={() => setAmpliada(p)} aria-label={`Ver la página ${p.pagina} en grande`}><Icono nombre="ui-lupa" /></button>
                </div>
              ) : (
                <button
                  type="button"
                  className={`hoja hoja--boton ${marcada ? 'hoja--marcada' : ''}`}
                  aria-pressed={marcada}
                  aria-label={`Página ${p.pagina}`}
                  onClick={() => alternarHoja(p.pagina)}
                >
                  <img src={p.imagen} alt="" draggable={false} />
                  <span className="hoja__num">{p.pagina}</span>
                  {marcada && <Icono nombre={tipo === 'eliminar-paginas' ? 'ui-cerrar' : 'ui-hecho'} className="hoja__marca" />}
                </button>
              )}
              {!esDividir && (
                <button type="button" className="ampliar ampliar--fuera" onClick={() => setAmpliada(p)} aria-label={`Ver la página ${p.pagina} en grande`}><Icono nombre="ui-lupa" /></button>
              )}
              {esDividir && !ultima && (
                <button
                  type="button"
                  className={`hueco ${cortaAqui ? 'hueco--corte' : ''}`}
                  disabled={modo !== 'rangos'}
                  aria-pressed={cortaAqui}
                  aria-label={`${cortaAqui ? 'Quitar corte' : 'Cortar'} entre la página ${p.pagina} y la ${p.pagina + 1}`}
                  onClick={() => alternarCorte(p.pagina)}
                >
                  <Icono nombre="dividir" />
                </button>
              )}
            </li>
          )
        })}
      </ol>

      <div className="campos campos--cortar">
        {esDividir && modo === 'cada_n' ? (
          <div className="campo">
            <label className="campo__etiqueta" htmlFor="cortar-n">Páginas en cada archivo</label>
            <input id="cortar-n" className="control" type="number" min={1} max={total} value={cadaN} onChange={(e) => setCadaN(Math.max(1, Number(e.target.value) || 1))} />
          </div>
        ) : (
          (!esDividir || modo === 'rangos') && (
            <div className="campo">
              <label className="campo__etiqueta" htmlFor="cortar-texto">{esDividir ? 'Páginas de cada parte (opcional)' : 'Páginas (opcional)'}</label>
              <input
                id="cortar-texto"
                className="control"
                placeholder={esDividir ? '1-3,4,5-6' : '2-4,7'}
                value={texto}
                aria-invalid={Boolean(textoInvalido)}
                aria-describedby={textoInvalido ? 'cortar-error' : undefined}
                onChange={(e) => setTexto(e.target.value)}
              />
              {textoInvalido && (
                <p className="campo__error" id="cortar-error">No entiendo ese texto. Escribe números de página separados por comas, con guion para un tramo (el documento tiene {total} páginas).</p>
              )}
            </div>
          )
        )}
      </div>

      <Alerta tipo="error" onCerrar={() => setError(null)}>{error}</Alerta>
      <VisorGrande pagina={ampliada} onCerrar={() => setAmpliada(null)} />

      {estado === 'procesando' ? (
        <Cargando />
      ) : resultado ? (
        <ResultadoDescarga resultado={resultado} onOtroArchivo={otroArchivo} onReiniciar={empezarDeCero} />
      ) : (
        <div className="envio">
          <button type="button" className="boton boton--primario boton--ancho" onClick={enviar} disabled={!listoParaEnviar}>
            {accion}
          </button>
          <NotaOriginal />
        </div>
      )}
    </div>
  )
}
