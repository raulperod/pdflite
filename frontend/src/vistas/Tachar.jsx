import { useEffect, useRef, useState } from 'react'
import SubirArchivos from '../componentes/SubirArchivos.jsx'
import ArchivoElegido from '../componentes/ArchivoElegido.jsx'
import AperturaPdf from '../componentes/AperturaPdf.jsx'
import Cargando from '../componentes/Cargando.jsx'
import Alerta from '../componentes/Alerta.jsx'
import Icono from '../componentes/Icono.jsx'
import LienzoPagina from '../componentes/LienzoPagina.jsx'
import ResultadoDescarga from '../componentes/ResultadoDescarga.jsx'
import { insistir } from '../logica/cola.js'
import { sinTildes } from '../herramientas.js'
import { enviarJSON, enviarYDescargar } from '../api'

const POR_GRUPO = 5 // paginas que da el servidor de una vez
const inicioDe = (n) => Math.floor((n - 1) / POR_GRUPO) * POR_GRUPO + 1
const plegar = (t) => sinTildes(t).split(/\s+/).join(' ')
const cuantas = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`
let siguienteId = 0

export default function Tachar() {
  const [file, setFile] = useState(null)
  const [contrasena, setContrasena] = useState('')
  const [pideClave, setPideClave] = useState(false)
  const [restringido, setRestringido] = useState(false)
  const [total, setTotal] = useState(0)
  const [paginas, setPaginas] = useState({}) // numero -> { pagina, ancho, alto, imagen }
  const [actual, setActual] = useState(1)
  const [irA, setIrA] = useState('')
  const [fallo, setFallo] = useState(null) // grupo de paginas que no llego
  const [zonas, setZonas] = useState([]) // { id, pagina, x, y, w, h, palabra?, fija? }
  const [palabras, setPalabras] = useState([]) // { id, texto, dentro, veces, otras, marcas, paginas }
  const [sinTexto, setSinTexto] = useState([])
  const [texto, setTexto] = useState('')
  const [dentro, setDentro] = useState(false)
  const [estado, setEstado] = useState('inicio') // inicio | cargando | listo | buscando | tachando
  const [error, setError] = useState(null)
  const [resultado, setResultado] = useState(null)
  const [enfocarSubida, setEnfocarSubida] = useState(false)

  const turno = useRef(0) // cambia con cada archivo: lo que llegue del anterior no vale
  const pedidos = useRef(new Set()) // grupos en camino
  const porEnfocar = useRef(null)

  useEffect(() => () => { turno.current += 1 }, [])

  // El foco va a la zona recien puesta, o a la siguiente si se quito una.
  useEffect(() => {
    if (!porEnfocar.current) return
    document.getElementById(porEnfocar.current)?.focus()
    porEnfocar.current = null
  }, [zonas])

  function limpiar() {
    turno.current += 1
    pedidos.current = new Set()
    setPideClave(false)
    setContrasena('')
    setRestringido(false)
    setTotal(0)
    setPaginas({})
    setActual(1)
    setIrA('')
    setFallo(null)
    setZonas([])
    setPalabras([])
    setSinTexto([])
    setTexto('')
    setError(null)
    setResultado(null)
    setEstado('inicio')
  }

  function reiniciar() {
    limpiar()
    setFile(null)
    setEnfocarSubida(true)
  }

  function seleccionar(archivos) {
    limpiar()
    setEnfocarSubida(false)
    setFile(archivos[0])
    abrir(archivos[0], '')
  }

  function datos(archivo = file, clave = contrasena) {
    const fd = new FormData()
    fd.append('archivo', archivo)
    if (clave) fd.append('contrasena', clave)
    return fd
  }

  // Devuelve null si mientras tanto se cambio de archivo.
  async function pedirGrupo(desde, archivo, clave) {
    const mio = turno.current
    const fd = datos(archivo, clave)
    fd.append('desde', String(desde))
    pedidos.current.add(desde)
    try {
      const r = await insistir(() => enviarJSON('paginas', fd), { seguir: () => mio === turno.current })
      if (!r || mio !== turno.current) return null
      setPaginas((prev) => ({ ...prev, ...Object.fromEntries(r.paginas.map((p) => [p.pagina, p])) }))
      return r
    } catch (err) {
      if (mio !== turno.current) return null
      throw err
    } finally {
      if (mio === turno.current) pedidos.current.delete(desde)
    }
  }

  async function abrir(archivo = file, clave = contrasena) {
    setError(null)
    setEstado('cargando')
    try {
      const r = await pedirGrupo(1, archivo, clave)
      if (!r) return
      setTotal(r.numero_paginas)
      setRestringido(Boolean(r.restringido))
      setPideClave(false)
      setEstado('listo')
    } catch (err) {
      if (err.pideContrasena) setPideClave(true)
      setError(err.message)
      setEstado('inicio')
    }
  }

  async function ver(n) {
    setActual(n)
    const desde = inicioDe(n)
    if (paginas[n] || pedidos.current.has(desde)) return
    setFallo(null)
    try {
      await pedirGrupo(desde, file, contrasena)
    } catch (err) {
      setFallo({ desde, mensaje: err.message })
    }
  }

  function irAPagina(e) {
    e.preventDefault()
    const n = Number(irA)
    if (Number.isInteger(n) && n >= 1 && n <= total) ver(n)
    setIrA('')
  }

  // ---------------------------------------------------------------- marcas
  function cambiarZonas(nuevas) {
    setZonas(nuevas)
    setResultado(null)
    setError(null)
  }
  function crear(z, enfocar = false) {
    const id = ++siguienteId
    if (enfocar) porEnfocar.current = `zona-${id}`
    cambiarZonas((prev) => [...prev, { ...z, id, pagina: actual }])
  }
  const cambiar = (id, z) => cambiarZonas((prev) => prev.map((x) => (x.id === id ? { ...x, ...z } : x)))
  // `lugar`: donde estaba el foco, en la hoja («zona») o en la lista («quitar»).
  function quitar(id, lugar) {
    const vecinas = lugar === 'zona' ? deEsta : ordenadas
    const i = vecinas.findIndex((z) => z.id === id)
    const otra = vecinas[i + 1] ?? vecinas[i - 1]
    porEnfocar.current = otra ? `${lugar}-${otra.id}` : 'tachar-anadir'
    cambiarZonas((prev) => prev.filter((x) => x.id !== id))
  }

  function quitarPalabra(id) {
    setPalabras((prev) => prev.filter((p) => p.id !== id))
    cambiarZonas((prev) => prev.filter((z) => z.palabra !== id))
  }

  async function buscar(e) {
    e.preventDefault()
    const buscado = texto.trim()
    if (!buscado || estado !== 'listo') return
    const mio = turno.current
    setError(null)
    setEstado('buscando')
    const fd = datos()
    fd.append('texto', buscado)
    fd.append('dentro', String(dentro))
    try {
      const r = await insistir(() => enviarJSON('buscar-texto', fd), { seguir: () => mio === turno.current })
      if (!r || mio !== turno.current) return
      const id = ++siguienteId
      const nuevas = r.zonas.map(([pagina, x, y, w, h]) => ({ id: ++siguienteId, pagina, x, y, w, h, palabra: id, fija: buscado }))
      const repetidas = palabras.filter((p) => plegar(p.texto) === plegar(buscado)).map((p) => p.id)
      setPalabras((prev) => [
        ...prev.filter((p) => !repetidas.includes(p.id)),
        { id, texto: buscado, dentro, veces: r.veces, otras: r.dentro, marcas: nuevas.length, paginas: new Set(r.zonas.map((z) => z[0])).size },
      ])
      cambiarZonas((prev) => [...prev.filter((z) => !repetidas.includes(z.palabra)), ...nuevas])
      setSinTexto(r.sin_texto)
      setTexto('')
      if (nuevas.length && !nuevas.some((z) => z.pagina === actual)) ver(nuevas[0].pagina)
    } catch (err) {
      if (mio === turno.current) setError(err.message)
    } finally {
      if (mio === turno.current) setEstado('listo')
    }
  }

  // Una palabra con todas sus marcas se quita de todo el archivo; si se quito
  // alguna es que tiene que seguir en ese sitio, y solo se tachan las otras.
  const entera = (p) => zonas.filter((z) => z.palabra === p.id).length === p.marcas
  const enteras = palabras.filter(entera)

  async function tachar() {
    const mio = turno.current
    const idsEnteras = new Set(enteras.map((p) => p.id))
    const fd = datos()
    fd.append('marcas', JSON.stringify({
      zonas: zonas.filter((z) => !idsEnteras.has(z.palabra)).map((z) => [z.pagina, z.x, z.y, z.w, z.h]),
      palabras: enteras.map((p) => ({ texto: p.texto, dentro: p.dentro })),
    }))
    setError(null)
    setEstado('tachando')
    try {
      const r = await enviarYDescargar('tachar', fd, 'tachado.pdf')
      if (mio === turno.current) setResultado(r)
    } catch (err) {
      if (mio === turno.current) setError(err.message)
    } finally {
      if (mio === turno.current) setEstado('listo')
    }
  }

  // --------------------------------------------------------------- pantalla
  const ordenadas = [...zonas].sort((a, b) => a.pagina - b.pagina || a.id - b.id)
  const deEsta = ordenadas.filter((z) => z.pagina === actual)
  const ocupado = estado === 'buscando' || estado === 'tachando'
  const hoja = paginas[actual]
  let accion = 'Marca algo para tachar'
  if (zonas.length) accion = `Tachar ${cuantas(zonas.length, 'zona', 'zonas')}`
  else if (enteras.length) accion = 'Quitar de los datos ocultos'

  return (
    <div className="formulario">
      {file ? (
        <ArchivoElegido archivo={file} paginas={total || null} restringido={restringido} onCambiar={resultado || ocupado || (error && !total) ? null : reiniciar} />
      ) : (
        <SubirArchivos acepta="pdf" onSeleccion={seleccionar} enfocar={enfocarSubida} />
      )}

      {file && !total && (
        <AperturaPdf
          cargando={estado === 'cargando'}
          pideClave={pideClave}
          clave={contrasena}
          onClave={setContrasena}
          error={error}
          onCerrarError={() => setError(null)}
          onReintentar={() => abrir()}
          onOtroArchivo={reiniciar}
          idClave="tachar-clave"
        />
      )}

      {total > 0 && (
        <>
          <fieldset className="tachar" disabled={ocupado}>
            <legend className="sr">Qué tachar</legend>
            <div className="tachar__hoja">
              <p className="campo__ayuda">Arrastra sobre la hoja para tapar lo que quieras borrar.</p>
              {hoja ? (
                <LienzoPagina
                  key={actual}
                  pagina={hoja}
                  zonas={deEsta}
                  primerNumero={ordenadas.length ? ordenadas.findIndex((z) => z.pagina === actual) + 1 : 1}
                  onCrear={ocupado ? () => {} : crear}
                  onCambiar={ocupado ? () => {} : cambiar}
                  onQuitar={(id) => quitar(id, 'zona')}
                />
              ) : fallo?.desde === inicioDe(actual) ? (
                <Alerta tipo="error" accion={{ texto: 'Reintentar', onClick: () => ver(actual) }}>{fallo.mensaje}</Alerta>
              ) : (
                <Cargando mensaje={`Abriendo la página ${actual}…`} />
              )}
              <div className="tachar__paginas">
                <button type="button" className="boton boton--secundario" aria-label="Página anterior" disabled={actual === 1} onClick={() => ver(actual - 1)}><Icono nombre="ui-izquierda" /></button>
                <span aria-live="polite">Página {actual} de {total}</span>
                <button type="button" className="boton boton--secundario" aria-label="Página siguiente" disabled={actual === total} onClick={() => ver(actual + 1)}><Icono nombre="ui-derecha" /></button>
                {total > POR_GRUPO && (
                  <form onSubmit={irAPagina}>
                    <input className="control" type="number" min="1" max={total} inputMode="numeric" aria-label="Ir a la página" placeholder="Ir a…" value={irA} onChange={(e) => setIrA(e.target.value)} />
                  </form>
                )}
              </div>
            </div>

            <div className="tachar__marcas">
              <form className="campo" onSubmit={buscar}>
                <label className="campo__etiqueta" htmlFor="tachar-texto">Buscar un texto</label>
                <input id="tachar-texto" className="control" type="text" maxLength={100} autoComplete="off" placeholder="Un nombre, un número…" value={texto} onChange={(e) => setTexto(e.target.value)} />
                <label className="interruptor">
                  <input type="checkbox" checked={dentro} onChange={(e) => setDentro(e.target.checked)} />
                  <span>También dentro de otras palabras</span>
                </label>
                <button type="submit" className="boton boton--secundario" disabled={!texto.trim()}>{estado === 'buscando' ? 'Buscando…' : 'Marcar todas'}</button>
              </form>

              {palabras.length > 0 && (
                <ul className="tachar__palabras">
                  {palabras.map((p) => (
                    <li key={p.id}>
                      <b>«{p.texto}»</b>
                      <span>
                        {p.veces ? `${cuantas(p.veces, 'vez', 'veces')} en ${cuantas(p.paginas, 'página', 'páginas')}.` : 'No aparece en las páginas.'}
                        {' '}
                        {entera(p) ? 'También se quitará del título y de los datos ocultos.' : 'Quitaste alguna marca: seguirá en el documento.'}
                        {p.otras > 0 && ` Hay ${p.otras} más dentro de otras palabras, sin marcar.`}
                      </span>
                      <button type="button" className="ficha-archivo__quitar" aria-label={`Quitar «${p.texto}»`} onClick={() => quitarPalabra(p.id)}><Icono nombre="ui-cerrar" /></button>
                    </li>
                  ))}
                </ul>
              )}
              {palabras.length > 0 && sinTexto.length > 0 && (
                <Alerta tipo="info">
                  {sinTexto.length === 1
                    ? `La página ${sinTexto[0]} es solo imagen: ahí no se puede buscar. Márcala a mano.`
                    : `${sinTexto.length} páginas son solo imagen (la ${sinTexto.slice(0, 8).join(', ')}${sinTexto.length > 8 ? '…' : ''}): ahí no se puede buscar. Márcalas a mano.`}
                </Alerta>
              )}

              <button type="button" id="tachar-anadir" className="boton boton--texto" disabled={!hoja} onClick={() => crear({ x: 0.35, y: 0.45, w: 0.3, h: 0.05 }, true)}>Añadir una zona en el centro</button>

              {ordenadas.length > 0 && (
                <ol className="tachar__lista" aria-label="Zonas marcadas">
                  {ordenadas.map((z, i) => (
                    <li key={z.id}>
                      <button type="button" className="boton boton--texto" aria-label={`Ver la zona ${i + 1}, página ${z.pagina}`} onClick={() => ver(z.pagina)}>
                        {i + 1}. Página {z.pagina}{z.fija ? ` · «${z.fija}»` : ''}
                      </button>
                      <button type="button" className="ficha-archivo__quitar" id={`quitar-${z.id}`} aria-label={`Quitar la zona ${i + 1}`} onClick={() => quitar(z.id, 'quitar')}><Icono nombre="ui-cerrar" /></button>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </fieldset>

          <Alerta tipo="error" onCerrar={() => setError(null)}>{error}</Alerta>

          {estado === 'tachando' ? (
            <Cargando mensaje="Tachando y comprobando que no quede nada…" />
          ) : resultado ? (
            <>
              <Alerta tipo="info">Revísalo antes de enviarlo: solo se borró lo que marcaste. Tampoco lleva adjuntos ni datos ocultos.</Alerta>
              <ResultadoDescarga resultado={resultado} onOtroArchivo={reiniciar} />
            </>
          ) : (
            <div className="envio">
              <button type="button" className="boton boton--primario boton--ancho" onClick={tachar} disabled={ocupado || (!zonas.length && !enteras.length)}>{accion}</button>
              <p className="campo__ayuda">Lo marcado se borra del archivo, no solo se tapa. Tu PDF original no cambia.</p>
            </div>
          )}
        </>
      )}
    </div>
  )
}
