import { useEffect, useMemo, useState } from 'react'
import SubirArchivos from '../componentes/SubirArchivos'
import ArchivoElegido from '../componentes/ArchivoElegido'
import AperturaPdf from '../componentes/AperturaPdf'
import { Alerta, Boton, BotonIcono, Cargando, Entrada, Icono, Segmentos } from '../ui'
import ResultadoDescarga from '../componentes/ResultadoDescarga'
import NotaOriginal from '../componentes/NotaOriginal'
import VisorGrande from '../componentes/VisorGrande'
import { compactar, cortesDesdeGrupos, parsearGrupos, parsearSeleccion, rangosDesdeCortes } from '../logica/paginas'
import { enviarJSON, enviarYDescargar } from '../api'
import type { Resultado } from '../api'
import { comoError } from '../logica/errores'
import type { Herramienta } from '../tipos/herramientas'
import type { PaginaVista } from '../tipos/paginas'
import type { RespuestaMiniaturas } from '../tipos/servidor'

// Dividir, Extraer y Eliminar paginas sobre las hojas reales del documento.
// - dividir: se marcan cortes entre hojas (o se escriben rangos).
// - extraer / eliminar: se marcan hojas (o se escriben paginas).
// Todo se puede hacer con teclado: cada hoja y cada hueco entre hojas es un boton.
type Modo = 'rangos' | 'individual' | 'cada_n'
const MODOS: { valor: Modo; etiqueta: string }[] = [
  { valor: 'rangos', etiqueta: 'Por cortes' },
  { valor: 'individual', etiqueta: 'Una por archivo' },
  { valor: 'cada_n', etiqueta: 'En partes iguales' },
]

export default function Cortar({ herramienta }: { herramienta: Herramienta }) {
  const tipo = herramienta.id // 'dividir' | 'extraer-paginas' | 'eliminar-paginas'
  const esDividir = tipo === 'dividir'

  const [file, setFile] = useState<File | null>(null)
  const [contrasena, setContrasena] = useState('')
  const [paginas, setPaginas] = useState<PaginaVista[]>([])
  const [estado, setEstado] = useState<'inicio' | 'cargando' | 'listo' | 'procesando'>('inicio')
  const [error, setError] = useState<string | null>(null)
  const [resultado, setResultado] = useState<Resultado | null>(null)

  const [pideClave, setPideClave] = useState(false)
  const [restringido, setRestringido] = useState(false)
  const [modo, setModo] = useState<Modo>('rangos')
  const [cadaN, setCadaN] = useState(2)
  const [texto, setTexto] = useState('') // rangos (dividir) o paginas (extraer/eliminar)
  const [ampliada, setAmpliada] = useState<PaginaVista | null>(null) // pagina vista en grande
  const [enfocarSubida, setEnfocarSubida] = useState(false)

  const total = paginas.length

  async function cargar(archivo: File, clave: string) {
    setError(null)
    setEstado('cargando')
    const fd = new FormData()
    fd.append('archivo', archivo)
    if (clave) fd.append('contrasena', clave)
    try {
      const datos = await enviarJSON<RespuestaMiniaturas>('miniaturas', fd)
      setPaginas(datos.miniaturas.map((m) => ({ pagina: m.pagina, imagen: m.imagen })))
      setRestringido(Boolean(datos.restringido))
      setTexto('')
      setEstado('listo')
    } catch (e) {
      const err = comoError(e)
      if (err.pideContrasena) setPideClave(true)
      setError(err.message)
      setEstado('inicio')
    }
  }

  function seleccionar(archivos: File[]) {
    setEnfocarSubida(false)
    setFile(archivos[0]!)
    setPaginas([])
    setResultado(null)
    setTexto('')
    setPideClave(false)
    setContrasena('')
    cargar(archivos[0]!, '')
  }

  // --- Dividir: grupos y cortes derivados del texto ---
  const grupos = useMemo(() => (total ? parsearGrupos(texto, total) : null), [texto, total])
  const cortes = useMemo(() => cortesDesdeGrupos(grupos, total) ?? new Set<number>(), [grupos, total])

  // Actualizaciones funcionales: dos clics seguidos nunca se pisan.
  function alternarCorte(p: number) {
    setTexto((prev) => {
      const nuevos = new Set(cortesDesdeGrupos(parsearGrupos(prev, total), total) ?? [])
      if (!nuevos.delete(p)) nuevos.add(p)
      return nuevos.size ? rangosDesdeCortes(total, nuevos) : ''
    })
  }

  // --- Extraer / Eliminar: seleccion derivada del texto ---
  const seleccion = useMemo(() => (total ? parsearSeleccion(texto, total) ?? new Set<number>() : new Set<number>()), [texto, total])

  function alternarHoja(p: number) {
    setTexto((prev) => {
      const nueva = new Set(parsearSeleccion(prev, total) ?? [])
      if (!nueva.delete(p)) nueva.add(p)
      return compactar([...nueva])
    })
  }

  // Grupo (1..n) al que pertenece cada pagina al dividir por rangos.
  const parteDe = useMemo(() => {
    const m = new Map<number, number>()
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

  const textoInvalido = Boolean(texto.trim()) && (esDividir ? !grupos : !parsearSeleccion(texto, total))
  const listoParaEnviar =
    total > 0 && !textoInvalido && (esDividir ? salidas > 0 : n > 0 && !(tipo === 'eliminar-paginas' && n >= total))

  async function enviar() {
    setError(null)
    setResultado(null)
    const fd = new FormData()
    fd.append('archivo', file!)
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
    } catch (e) {
      const err = comoError(e)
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
      <ArchivoElegido archivo={file!} paginas={total} restringido={restringido} onCambiar={resultado || error ? null : reiniciar} />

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
                  {parte && (i === 0 || parteDe.get(paginas[i - 1]!.pagina) !== parte) && <span className="hoja__parte">Parte {parte}</span>}
                  <img src={p.imagen} alt={`Página ${p.pagina}`} draggable={false} />
                  <span className="hoja__num">{p.pagina}</span>
                  <BotonIcono icono="ui-lupa" variante="redondo" onClick={() => setAmpliada(p)} etiqueta={`Ver la página ${p.pagina} en grande`} />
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
                <BotonIcono icono="ui-lupa" variante="redondo" className="ampliar--fuera" onClick={() => setAmpliada(p)} etiqueta={`Ver la página ${p.pagina} en grande`} />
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
          <Entrada id="cortar-n" etiqueta="Páginas en cada archivo" type="number" min={1} max={total} valor={cadaN} onCambio={(v) => setCadaN(Math.max(1, Number(v) || 1))} />
        ) : (
          (!esDividir || modo === 'rangos') && (
            <Entrada
              id="cortar-texto"
              etiqueta={esDividir ? 'Páginas de cada parte (opcional)' : 'Páginas (opcional)'}
              placeholder={esDividir ? '1-3,4,5-6' : '2-4,7'}
              error={textoInvalido && `No entiendo ese texto. Escribe números de página separados por comas, con guion para un tramo (el documento tiene ${total} páginas).`}
              valor={texto}
              onCambio={setTexto}
            />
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
          <Boton variante="primario" ancho onClick={enviar} disabled={!listoParaEnviar}>
            {accion}
          </Boton>
          <NotaOriginal />
        </div>
      )}
    </div>
  )
}
