import { useRef, useState } from 'react'
import SubirArchivos from '../componentes/SubirArchivos.jsx'
import ArchivoElegido from '../componentes/ArchivoElegido.jsx'
import AperturaPdf from '../componentes/AperturaPdf.jsx'
import Cargando from '../componentes/Cargando.jsx'
import Alerta from '../componentes/Alerta.jsx'
import Icono from '../componentes/Icono.jsx'
import HojaMiniatura from '../componentes/HojaMiniatura.jsx'
import ResultadoDescarga from '../componentes/ResultadoDescarga.jsx'
import NotaOriginal from '../componentes/NotaOriginal.jsx'
import VisorGrande from '../componentes/VisorGrande.jsx'
import { agruparRotaciones, describirGiro, hayRotaciones, normalizarAngulo } from '../logica/rotaciones.js'
import { enviarJSON, enviarYDescargar } from '../api'

export default function Rotar() {
  const [file, setFile] = useState(null)
  const [contrasena, setContrasena] = useState('')
  const [pideClave, setPideClave] = useState(false)
  const [restringido, setRestringido] = useState(false)
  const [paginas, setPaginas] = useState([]) // {pagina, imagen}
  const [rotaciones, setRotaciones] = useState({}) // pagina -> 0|90|180|270
  const [anuncio, setAnuncio] = useState('') // ultimo giro, para lectores de pantalla
  const pulsacionesTodas = useRef(0)
  const [estado, setEstado] = useState('inicio')
  const [error, setError] = useState(null)
  const [resultado, setResultado] = useState(null)
  const [ampliada, setAmpliada] = useState(null)
  const [enfocarSubida, setEnfocarSubida] = useState(false)

  function reiniciar() {
    setFile(null)
    setPideClave(false)
    setContrasena('')
    setPaginas([])
    setResultado(null)
    setError(null)
    setEstado('inicio')
    setEnfocarSubida(true)
  }

  function seleccionar(archivos) {
    setEnfocarSubida(false)
    setFile(archivos[0])
    setPideClave(false)
    setContrasena('')
    setPaginas([])
    setRotaciones({})
    setResultado(null)
    setError(null)
    setEstado('inicio')
    cargarPaginas(archivos[0], '')
  }

  async function cargarPaginas(archivo = file, clave = contrasena) {
    setError(null)
    const fd = new FormData()
    fd.append('archivo', archivo)
    if (clave) fd.append('contrasena', clave)
    setEstado('cargando')
    try {
      const datos = await enviarJSON('miniaturas', fd)
      setPaginas(datos.miniaturas.map((m) => ({ pagina: m.pagina, imagen: m.imagen })))
      setRestringido(Boolean(datos.restringido))
      setRotaciones({})
      setEstado('listo')
    } catch (err) {
      if (err.pideContrasena) setPideClave(true)
      setError(err.message)
      setEstado('inicio')
    }
  }

  function girar(pagina, delta) {
    setAnuncio(`Página ${pagina} ${describirGiro(normalizarAngulo(rotaciones[pagina], delta))}`)
    setRotaciones((r) => ({ ...r, [pagina]: normalizarAngulo(r[pagina], delta) }))
    setResultado(null)
  }

  function girarTodas(delta) {
    // El anuncio cambia en cada pulsación: si todas quedan iguales dice el ángulo;
    // si no, cuenta las pulsaciones para que el lector de pantalla repita el aviso.
    const angulos = paginas.map((p) => normalizarAngulo(rotaciones[p.pagina], delta))
    const iguales = angulos.every((a) => a === angulos[0])
    pulsacionesTodas.current += 1
    setAnuncio(
      iguales
        ? `Todas las páginas ${describirGiro(angulos[0], 'plural')}`
        : `Todas las páginas giradas ${delta > 0 ? 'a la derecha' : 'a la izquierda'} (${pulsacionesTodas.current})`
    )
    setRotaciones((r) => {
      const nuevo = {}
      for (const p of paginas) nuevo[p.pagina] = normalizarAngulo(r[p.pagina], delta)
      return nuevo
    })
    setResultado(null)
  }

  async function aplicar() {
    setError(null)
    setResultado(null)

    // Agrupar paginas por angulo neto (ignorando 0).
    const grupos = agruparRotaciones(paginas, rotaciones)
    if (!hayRotaciones(grupos)) {
      setError('Gira al menos una página antes de guardar.')
      return
    }

    setEstado('procesando')
    try {
      // Se aplican las rotaciones encadenando: el resultado de un angulo es la
      // entrada del siguiente (cada pagina se rota como mucho una vez).
      let entrada = file
      let ultimo = null
      for (const ang of [90, 180, 270]) {
        if (!grupos[ang].length) continue
        const fd = new FormData()
        fd.append('archivo', entrada)
        fd.append('grados', String(ang))
        fd.append('paginas', grupos[ang].join(','))
        if (contrasena) fd.append('contrasena', contrasena)
        ultimo = await enviarYDescargar('rotar', fd, 'rotado.pdf')
        entrada = new File([ultimo.blob], 'rotado.pdf', { type: 'application/pdf' })
      }
      setResultado(ultimo)
      setEstado('listo')
    } catch (err) {
      setError(err.message)
      setEstado('listo')
    }
  }

  return (
    <div className="formulario">
      {file ? (
        <ArchivoElegido archivo={file} paginas={paginas.length || null} restringido={paginas.length > 0 && restringido} onCambiar={resultado || error ? null : reiniciar} />
      ) : (
        <SubirArchivos acepta="pdf" onSeleccion={seleccionar} enfocar={enfocarSubida} />
      )}

      {file && paginas.length === 0 && (
        <AperturaPdf
          cargando={estado === 'cargando'}
          pideClave={pideClave}
          clave={contrasena}
          onClave={setContrasena}
          error={error}
          onCerrarError={() => setError(null)}
          onReintentar={() => cargarPaginas()}
          onOtroArchivo={reiniciar}
          idClave="rotar-clave"
        />
      )}

      {paginas.length > 0 && (
        <>
          <div className="barra-rotar">
            <button type="button" className="boton boton--secundario" onClick={() => girarTodas(-90)}><Icono nombre="ui-girar-izq" /> Girar todas a la izquierda</button>
            <button type="button" className="boton boton--secundario" onClick={() => girarTodas(90)}><Icono nombre="ui-girar-der" /> Girar todas a la derecha</button>
            <button type="button" className="boton boton--texto" onClick={() => { setRotaciones({}); setResultado(null) }} disabled={!Object.values(rotaciones).some(Boolean)}>Dejar todas como estaban</button>
          </div>

          <p className="sr" aria-live="polite">{anuncio}</p>
          <div className="grid-paginas">
            {paginas.map((p) => {
              const ang = rotaciones[p.pagina] || 0
              return (
                <div key={p.pagina} className={`ficha-pagina ${ang ? 'ficha-pagina--rotada' : ''}`}>
                  <span className="ficha-pagina__num">{p.pagina}</span>
                  <HojaMiniatura src={p.imagen} alt={`Página ${p.pagina}`} angulo={ang}>
                    <button type="button" className="ampliar" onClick={() => setAmpliada(p)} aria-label={`Ver la página ${p.pagina} en grande`}><Icono nombre="ui-lupa" /></button>
                  </HojaMiniatura>
                  <div className="ficha-pagina__rot">
                    <button type="button" onClick={() => girar(p.pagina, -90)} aria-label={`Girar página ${p.pagina} a la izquierda`}><Icono nombre="ui-girar-izq" /></button>
                    <span>{describirGiro(ang, 'corto')}</span>
                    <button type="button" onClick={() => girar(p.pagina, 90)} aria-label={`Girar página ${p.pagina} a la derecha`}><Icono nombre="ui-girar-der" /></button>
                  </div>
                </div>
              )
            })}
          </div>

          <Alerta tipo="error" onCerrar={() => setError(null)}>{error}</Alerta>
          <VisorGrande pagina={ampliada} onCerrar={() => setAmpliada(null)} />

          {estado === 'procesando' ? (
            <Cargando mensaje="Girando páginas…" />
          ) : resultado ? (
            <ResultadoDescarga resultado={resultado} onOtroArchivo={reiniciar} />
          ) : (
            <div className="envio">
              <button type="button" className="boton boton--primario boton--ancho" onClick={aplicar} disabled={!Object.values(rotaciones).some(Boolean)}>
                {Object.values(rotaciones).some(Boolean) ? 'Guardar las páginas giradas' : 'Gira alguna página para guardar'}
              </button>
              <NotaOriginal />
            </div>
          )}
        </>
      )}
    </div>
  )
}
