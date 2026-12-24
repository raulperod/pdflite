import { useEffect, useMemo, useRef, useState } from 'react'
import SubirArchivos from '../componentes/SubirArchivos.jsx'
import ListaReordenable from '../componentes/ListaReordenable.jsx'
import OpcionesHerramienta from '../componentes/OpcionesHerramienta.jsx'
import CampoClave from '../componentes/CampoClave.jsx'
import Cargando from '../componentes/Cargando.jsx'
import Alerta from '../componentes/Alerta.jsx'
import Icono from '../componentes/Icono.jsx'
import NombreArchivo from '../componentes/NombreArchivo.jsx'
import NotaOriginal from '../componentes/NotaOriginal.jsx'
import { anexarCampos, camposVisibles, faltaEnCampos } from '../logica/campos.js'
import { enColaDeRevision, insistir } from '../logica/cola.js'
import { avisoTope, resumenResultado } from '../logica/formato.js'
import { crearZip, nombresUnicos } from '../logica/zip.js'
import { useTrabajos } from '../trabajos.jsx'
import { descargarBlob, enviarJSON, enviarYDescargar } from '../api'

let contador = 0
const paginasTexto = (n) => `${n} página${n === 1 ? '' : 's'}`

// La misma operacion sobre varios PDF. Cada archivo es un trabajo aparte, con su
// propio plazo, y van de uno en uno: el servidor hace dos a la vez y el otro
// sitio queda para los demas.
// estado: revisando | ok | protegido | danado | omitido | procesando | listo | error
const PENDIENTES = ['ok', 'error']
const NO_ENTRAN = ['danado', 'protegido', 'omitido']

export default function Lote({ herramienta, archivos, valores, onCambio, onSalir }) {
  const [items, setItems] = useState([]) // {clave, file, estado, paginas, cifrado, restringido, contrasena, pideClave, aviso, resultado}
  const [seguir, setSeguir] = useState(false) // numeracion de corrido entre archivos
  const [corriendo, setCorriendo] = useState(false)
  const [parando, setParando] = useState(false)
  const [error, setError] = useState(null)
  const [primera, setPrimera] = useState(null) // primera pagina, para la vista previa
  const { registrar, maxArchivos, marcarEnMarcha } = useTrabajos()

  const quitaClave = herramienta.id === 'desproteger'
  const poneClave = herramienta.id === 'proteger'
  const numera = herramienta.id === 'numeros-pagina'
  const { verbo } = herramienta.lote

  const vigentes = useRef(new Set())
  const montada = useRef(true)
  const parar = useRef(false)
  const zip = useRef(null) // el de los archivos listos; se rehace si cambian
  const version = useRef(0) // cambia cada vez que el ZIP deja de valer
  const formulario = useRef(null)
  const detener = useRef(null)
  const descargarTodo = useRef(null)
  const [terminado, setTerminado] = useState(0)

  useEffect(() => {
    montada.current = true
    return () => { montada.current = false }
  }, [])

  // Los archivos con los que se abrio (una sola vez, tambien en StrictMode).
  const recibidos = useRef(false)
  useEffect(() => {
    if (recibidos.current) return
    recibidos.current = true
    agregar(archivos)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // En marcha, la herramienta no se cierra aunque se abran otras.
  useEffect(() => {
    if (!corriendo) return
    marcarEnMarcha(herramienta.id, true)
    detener.current?.focus() // el boton pulsado ha desaparecido
    return () => marcarEnMarcha(herramienta.id, false)
  }, [corriendo, herramienta.id, marcarEnMarcha])

  // Cerrar la pestaña a medias pierde el trabajo: el navegador pregunta antes.
  useEffect(() => {
    if (!corriendo) return
    const avisar = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', avisar)
    return () => window.removeEventListener('beforeunload', avisar)
  }, [corriendo])

  // Al acabar, a la descarga; salvo que se este escribiendo en otro sitio.
  useEffect(() => {
    const foco = document.activeElement
    if (terminado && (!foco || foco === document.body || formulario.current?.contains(foco))) {
      ;(descargarTodo.current ?? formulario.current)?.focus()
    }
  }, [terminado])

  function invalidarZip() {
    zip.current = null
    version.current += 1
  }

  const actualizar = (clave, cambios) =>
    setItems((prev) => prev.map((it) => (it.clave === clave ? { ...it, ...cambios } : it)))

  // Lo hecho con otros ajustes u otro orden ya no vale.
  function descartarHechos() {
    invalidarZip()
    setItems((prev) => prev.map((it) => (['listo', 'error'].includes(it.estado) ? { ...it, estado: 'ok', resultado: null, aviso: null } : it)))
  }

  async function revisar(clave, file, contrasena = '') {
    const fd = new FormData()
    fd.append('archivo', file)
    if (contrasena) fd.append('contrasena', contrasena)
    try {
      const info = await insistir(() =>
        enColaDeRevision(() => (montada.current && vigentes.current.has(clave) ? enviarJSON('info', fd) : null))
      )
      if (!info) return
      const cerrado = info.cifrado && !info.numero_paginas
      const datos = { paginas: info.numero_paginas, restringido: info.restringido, cifrado: cerrado, aviso: null }
      if (quitaClave) {
        if (info.cifrado) actualizar(clave, { ...datos, estado: 'ok' })
        else actualizar(clave, { ...datos, estado: 'omitido', aviso: 'No tiene contraseña: no hay nada que quitar.' })
      } else if (!cerrado) actualizar(clave, { ...datos, estado: 'ok' })
      else if (poneClave) actualizar(clave, { ...datos, estado: 'omitido', aviso: 'Ya tiene contraseña. Quítasela antes con «Quitar contraseña».' })
      else actualizar(clave, { ...datos, estado: 'protegido', aviso: contrasena ? 'Esa contraseña no abre este PDF.' : null })
    } catch (err) {
      actualizar(clave, {
        estado: 'danado',
        aviso: err.ocupado ? 'No se pudo revisar: el servidor está ocupado. Quítalo y vuelve a añadirlo.' : err.message,
      })
    }
  }

  function comprobar(it) {
    if (!it.contrasena) return
    actualizar(it.clave, { estado: 'revisando' })
    revisar(it.clave, it.file, it.contrasena)
  }

  function agregar(lista) {
    const caben = lista.slice(0, Math.max(0, maxArchivos - items.length))
    setError(
      caben.length < lista.length
        ? `Son demasiados archivos: máximo ${maxArchivos} a la vez. ${lista.length - caben.length === 1 ? 'Se quedó fuera uno' : `Se quedaron fuera ${lista.length - caben.length}`}.`
        : null
    )
    const nuevos = caben.map((file) => ({ clave: ++contador, file, estado: 'revisando', paginas: null, contrasena: '', aviso: null }))
    invalidarZip()
    if (seguir) descartarHechos()
    setItems((prev) => [...prev, ...nuevos])
    nuevos.forEach((it) => vigentes.current.add(it.clave))
    nuevos.forEach((it) => revisar(it.clave, it.file))
  }

  function quitar(clave) {
    vigentes.current.delete(clave)
    if (items.length === 1) return onSalir()
    invalidarZip()
    if (seguir) descartarHechos()
    setItems((prev) => prev.filter((it) => it.clave !== clave))
    setError(null)
  }

  function reordenar(nuevo) {
    setItems(nuevo)
    invalidarZip()
    if (seguir) descartarHechos()
  }

  function cambiar(nombre, valor) {
    onCambio(nombre, valor)
    setError(null)
    descartarHechos()
  }

  // Al quitar contrasenas, el campo comun sobra si ningun archivo la pide.
  const algunoCifrado = items.some((it) => it.cifrado)
  const visibles = useMemo(
    () => camposVisibles(herramienta.campos, valores).filter((c) => !quitaClave || algunoCifrado),
    [herramienta, valores, quitaClave, algunoCifrado]
  )

  // Vista previa: la primera pagina del primer archivo que se pueda abrir.
  const muestra = herramienta.vistaPrevia ? items.find((it) => it.paginas) : null
  useEffect(() => {
    if (!muestra) return setPrimera(null)
    let vigente = true
    const fd = new FormData()
    fd.append('archivo', muestra.file)
    fd.append('hasta', '1')
    if (muestra.contrasena) fd.append('contrasena', muestra.contrasena)
    insistir(() => enColaDeRevision(() => (vigente ? enviarJSON('miniaturas', fd) : null)))
      .then((datos) => vigente && setPrimera(datos.miniaturas[0]))
      .catch(() => {}) // sin vista previa se puede seguir igual
    return () => { vigente = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [muestra?.clave])

  // Numeracion de corrido: donde empieza cada archivo.
  const inicio = valores.inicio === '' ? 1 : Number(valores.inicio) || 0
  const todas = items.reduce((s, it) => s + (it.paginas || 0), 0)
  const desde = new Map()
  items.reduce((n, it) => {
    desde.set(it.clave, n)
    return n + (it.paginas || 0)
  }, inicio)

  function datosDe(it) {
    const fd = new FormData()
    fd.append('archivo', it.file)
    if (quitaClave) {
      const clave = it.contrasena || valores.contrasena
      if (it.cifrado && clave) fd.append('contrasena', clave)
      return fd
    }
    if (it.contrasena) fd.append('contrasena', it.contrasena)
    anexarCampos(fd, visibles, valores)
    if (numera && seguir) {
      fd.set('inicio', desde.get(it.clave))
      fd.set('total', inicio + todas - 1)
    }
    return fd
  }

  async function hacerZip(resultados) {
    const nombres = nombresUnicos(resultados.map((r) => r.nombre))
    return {
      blob: await crearZip(resultados.map((r, i) => ({ nombre: nombres[i], blob: r.blob }))),
      nombre: `${herramienta.id}_${resultados.length}_archivos.zip`,
      tipo: 'application/zip',
      archivos: resultados.length,
      origenBytes: resultados.reduce((s, r) => s + (r.origenBytes || 0), 0) || null,
    }
  }

  async function procesar(e) {
    e.preventDefault()
    const cola = items.filter((it) => PENDIENTES.includes(it.estado))
    if (corriendo || !cola.length) return
    // Con contrasena propia en cada fila, la comun no hace falta.
    const exigidos = quitaClave && cola.every((it) => !it.cifrado || it.contrasena) ? [] : visibles
    const falta = faltaEnCampos(exigidos, valores)
    setError(falta)
    if (falta) return

    parar.current = false
    invalidarZip()
    setParando(false)
    setCorriendo(true)
    const puedeSeguir = () => montada.current && !parar.current
    let nuevos = 0
    let conError = false
    const hechos = new Map(items.filter((it) => it.resultado).map((it) => [it.clave, it.resultado]))

    for (const it of cola) {
      if (!puedeSeguir()) break
      actualizar(it.clave, { estado: 'procesando', aviso: null, pideClave: false })
      try {
        // Si cambio en el disco, el navegador no lo manda y parece un fallo de conexion.
        await it.file.slice(0, 1).arrayBuffer().catch(() => {
          throw Object.assign(new Error('Este archivo cambió o ya no está en su sitio. Quítalo y vuelve a añadirlo.'), { estado: 'archivo' })
        })
        const res = await insistir(() => enviarYDescargar(herramienta.endpoint, datosDe(it), 'resultado.pdf'), {
          seguir: puedeSeguir,
          alEsperar: () => actualizar(it.clave, { aviso: 'El servidor está ocupado: esperando turno…' }),
        })
        if (!res) {
          actualizar(it.clave, { estado: 'ok', aviso: null })
          break
        }
        hechos.set(it.clave, res)
        nuevos++
        actualizar(it.clave, { estado: 'listo', resultado: res, aviso: avisoTope(valores, res.blob.size) })
      } catch (err) {
        // Sin conexion, ocupado o una opcion que no vale: pasaria igual con todos.
        if (!err.estado || err.ocupado || err.deOpciones || [400, 502, 530].includes(err.estado)) {
          actualizar(it.clave, { estado: 'ok', aviso: null })
          conError = true
          if (montada.current) setError(err.message)
          break
        }
        const cerrado = err.pideContrasena && !quitaClave
        actualizar(it.clave, { estado: cerrado ? 'protegido' : 'error', aviso: err.message, pideClave: Boolean(err.pideContrasena) })
        if (numera && seguir) {
          conError = true
          if (montada.current) setError(`La numeración se detuvo en ${it.file.name}, para no dejar huecos. Reinténtalo o quítalo de la lista.`)
          break
        }
      }
    }

    // Se anota aunque la herramienta ya no este: lo terminado no se pierde.
    const listos = items.filter((it) => hechos.has(it.clave)).map((it) => hechos.get(it.clave))
    try {
      if (listos.length > 1) zip.current = await hacerZip(listos)
      const faltan = items.filter((it) => it.estado !== 'omitido').length - listos.length
      const aviso = faltan ? `${faltan === 1 ? 'Falta 1 archivo' : `Faltan ${faltan} archivos`} de ${listos.length + faltan}.` : null
      if (nuevos) registrar({ ...(zip.current ?? listos[0]), aviso: zip.current ? aviso : listos[0].aviso ?? aviso })
    } catch {
      conError = true
      if (montada.current) setError('No se pudo juntar todo en un ZIP. Descarga los archivos uno a uno.')
    }
    if (!montada.current) return
    setCorriendo(false)
    if (!conError) setTerminado((n) => n + 1) // si no, el foco es del aviso
  }

  async function bajarTodo() {
    try {
      const mia = version.current
      const listo = zip.current ?? (await hacerZip(items.filter((it) => it.resultado).map((it) => it.resultado)))
      if (mia === version.current) zip.current = listo // si se quito alguno mientras, no se guarda
      descargarBlob(listo.blob, listo.nombre)
    } catch {
      setError('No se pudo juntar todo en un ZIP. Descarga los archivos uno a uno.')
    }
  }

  // --------------------------------------------------------------- estado
  const cuantos = (...estados) => items.filter((it) => estados.includes(it.estado)).length
  const pendientes = cuantos(...PENDIENTES)
  const listos = cuantos('listo')
  const revisando = cuantos('revisando')
  // De corrido no se puede saltar ninguno: quedaria un hueco en los numeros.
  const estorban = numera && seguir ? cuantos(...NO_ENTRAN) : 0

  let accion = `${verbo} ${pendientes} PDF`
  if (revisando) accion = 'Revisando los archivos…'
  else if (estorban) {
    accion = cuantos('protegido')
      ? 'Escribe la contraseña de los PDF protegidos'
      : estorban === 1 ? 'Quita el archivo que no se puede leer' : 'Quita los archivos que no se pueden leer'
  } else if (pendientes && pendientes === cuantos('error')) accion = `Reintentar ${pendientes} PDF`
  else if (pendientes && (listos || cuantos('error'))) accion = pendientes === 1 ? `${verbo} el que falta` : `${verbo} los ${pendientes} que faltan`

  const actual = items.findIndex((it) => it.estado === 'procesando')

  const ficha = (it, i) => (
    <div className={`ficha-archivo ficha-archivo--${it.estado}`}>
      <span className="ficha-archivo__num">{i + 1}</span>
      <div className="ficha-archivo__cuerpo">
        <span className="ficha-archivo__nombre" title={it.file.name}><NombreArchivo nombre={it.file.name} /></span>
        <span className="ficha-archivo__estado">
          {it.estado === 'revisando' && 'Revisando…'}
          {it.estado === 'ok' && (corriendo ? 'En espera' : it.paginas ? paginasTexto(it.paginas) : 'Listo para empezar')}
          {it.estado === 'procesando' && (it.aviso || 'Procesando…')}
          {it.estado === 'protegido' && <><Icono nombre="proteger" /> Protegido con contraseña</>}
          {it.estado === 'omitido' && it.aviso}
          {['danado', 'error'].includes(it.estado) && <><Icono nombre="ui-alerta" /> {it.aviso || 'No se puede leer.'}</>}
          {it.estado === 'listo' && <><Icono nombre="ui-hecho" /> {resumenResultado(it.resultado, herramienta.id === 'comprimir')}</>}
          {numera && seguir && it.paginas && ` · del ${desde.get(it.clave)} al ${desde.get(it.clave) + it.paginas - 1}`}
        </span>
        {it.estado === 'listo' && it.aviso && <span className="ficha-archivo__aviso">{it.aviso}</span>}
        {it.restringido && !NO_ENTRAN.includes(it.estado) && (
          <span className="ficha-archivo__estado">Tiene restricciones de su autor; el resultado no las llevará.</span>
        )}
        {!corriendo && (it.estado === 'protegido' || (quitaClave && it.pideClave)) && (
          <div
            className="ficha-archivo__clave"
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || quitaClave) return
              e.preventDefault() // Intro comprueba esta contraseña; no empieza el lote
              comprobar(it)
            }}
          >
            <CampoClave
              id={`lote-clave-${it.clave}`}
              etiqueta={`Contraseña de ${it.file.name}`}
              valor={it.contrasena}
              onCambio={(c) => actualizar(it.clave, { contrasena: c })}
              ayuda={quitaClave ? 'Este PDF tiene otra contraseña: escríbela y reinténtalo.' : it.aviso || 'Escríbela y pulsa «Comprobar».'}
            />
            {!quitaClave && (
              <button
                type="button"
                className="boton boton--secundario"
                disabled={!it.contrasena}
                onClick={() => comprobar(it)}
              >
                Comprobar
              </button>
            )}
          </div>
        )}
      </div>
      {it.estado === 'listo' && (
        <button
          type="button"
          className="albaran__descargar"
          aria-label={`Descargar ${it.resultado.nombre} (${it.file.name})`}
          onClick={() => descargarBlob(it.resultado.blob, it.resultado.nombre)}
        >
          Descargar
        </button>
      )}
      {!corriendo && (
        <button type="button" className="ficha-archivo__quitar" onClick={() => quitar(it.clave)} aria-label={`Quitar ${it.file.name}`}>
          <Icono nombre="ui-cerrar" />
        </button>
      )}
    </div>
  )

  return (
    <form className="formulario lote" ref={formulario} tabIndex={-1} onSubmit={procesar}>
      {!corriendo && <SubirArchivos acepta="pdf" multiple compacto onSeleccion={agregar} texto="Añadir más PDF" />}

      {numera && !corriendo && items.length > 1 ? (
        <>
          <p className="ayuda-reordenar">Arrastra o usa las flechas para cambiar el orden:</p>
          <ListaReordenable items={items} onReordenar={reordenar} clase="lista-archivos" etiqueta={(it) => it.file.name} render={ficha} />
        </>
      ) : (
        <ol className="reordenable lista-archivos lista-archivos--fija">
          {items.map((it, i) => <li key={it.clave} className="reordenable__item">{ficha(it, i)}</li>)}
        </ol>
      )}

      <fieldset className="lote__opciones" disabled={corriendo}>
        <legend className="sr">Opciones para todos los archivos</legend>
        <OpcionesHerramienta
          herramienta={herramienta}
          visibles={visibles}
          valores={valores}
          onCambio={cambiar}
          primera={primera}
          total={seguir ? todas : muestra?.paginas}
        />
        {numera && (
          <label className="interruptor">
            <input type="checkbox" checked={seguir} onChange={(e) => { setSeguir(e.target.checked); setError(null); descartarHechos() }} />
            <span>Seguir la numeración entre archivos</span>
          </label>
        )}
      </fieldset>

      <Alerta tipo="error" onCerrar={() => setError(null)}>{error}</Alerta>

      {corriendo ? (
        <div className="envio">
          <Cargando mensaje={actual >= 0 ? `Archivo ${actual + 1} de ${items.length}…` : 'Terminando…'} />
          <p className="campo__ayuda">No cierres esta página hasta que acabe.</p>
          <button type="button" ref={detener} className="boton boton--secundario" aria-disabled={parando} onClick={() => { parar.current = true; setParando(true) }}>
            {parando ? 'Se detendrá al acabar este archivo' : 'Detener'}
          </button>
        </div>
      ) : (
        <div className="envio">
          {listos > 1 && (
            <button type="button" ref={descargarTodo} className="boton boton--primario boton--ancho" onClick={bajarTodo}>
              <Icono nombre="ui-descargar" /> Descargar todo (ZIP)
            </button>
          )}
          {(pendientes > 0 || revisando > 0 || !listos) && (
            <button type="submit" className={`boton boton--ancho ${listos > 1 ? 'boton--secundario' : 'boton--primario'}`} disabled={!pendientes || revisando > 0 || estorban > 0}>
              {accion}
            </button>
          )}
          <button type="button" className="boton boton--texto" onClick={onSalir}>Empezar con otros archivos</button>
          <NotaOriginal texto="Tus PDF originales no cambian: descargarás copias nuevas." />
        </div>
      )}
    </form>
  )
}
