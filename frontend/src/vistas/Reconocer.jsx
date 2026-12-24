import { useEffect, useRef, useState } from 'react'
import SubirArchivos from '../componentes/SubirArchivos.jsx'
import ArchivoElegido from '../componentes/ArchivoElegido.jsx'
import AperturaPdf from '../componentes/AperturaPdf.jsx'
import Alerta from '../componentes/Alerta.jsx'
import Cargando from '../componentes/Cargando.jsx'
import ResultadoDescarga from '../componentes/ResultadoDescarga.jsx'
import { insistir } from '../logica/cola.js'
import { useAlSalir } from '../logica/useAlSalir.js'
import { useTrabajos } from '../trabajos.jsx'
import { enviarJSON, enviarYDescargar } from '../api'

// Un escaneo largo no cabe en el plazo de una peticion: se piden las paginas por
// tandas, el servidor devuelve las que le dio tiempo a leer y aqui se juntan. El
// PDF viaja en cada tanda, asi que solo con uno ligero compensa pedir pocas para
// ver el avance mas a menudo.
const LIGERO = 5 * 1024 * 1024
const TANDA_LIGERA = 4
const FALLOS_SEGUIDOS = 3

const cuantas = (n) => `${n} ${n === 1 ? 'página' : 'páginas'}`
const lista = (n) => `${n.slice(0, 10).join(', ')}${n.length > 10 ? '…' : ''}`
const tiempo = (n) => (n <= 15 ? 'menos de un minuto' : `unos ${Math.ceil((n * 3.5) / 60)} minutos`)

export default function Reconocer() {
  const { marcarEnMarcha } = useTrabajos()
  const [file, setFile] = useState(null)
  const [contrasena, setContrasena] = useState('')
  const [pideClave, setPideClave] = useState(false)
  const [revision, setRevision] = useState(null) // { numero_paginas, escaneadas, firmado, restringido }
  const [leidas, setLeidas] = useState([]) // lo que devuelve el servidor por pagina; { pagina, lineas, fallo }
  const [estado, setEstado] = useState('inicio') // inicio | cargando | listo | leyendo | anadiendo
  const [error, setError] = useState(null)
  const [resultado, setResultado] = useState(null)
  const [enfocarSubida, setEnfocarSubida] = useState(false)

  const turno = useRef(0) // cambia con cada archivo y al parar: lo que llegue de antes no vale
  const corte = useRef(null)
  const parar = useRef(null)
  const seguir = useRef(null)
  const parada = useRef(false)

  const trabajando = estado === 'leyendo' || estado === 'anadiendo'
  const buenas = leidas.filter((p) => !p.fallo) // las que fallaron se vuelven a pedir
  const faltan = revision ? revision.escaneadas.filter((n) => !buenas.some((p) => p.pagina === n)) : []
  const sinTexto = buenas.filter((p) => !p.lineas.length).map((p) => p.pagina).sort((a, b) => a - b)
  // Hay algo que perder: trabajo en marcha, o paginas leidas y sin entregar.
  const aMedias = trabajando || (leidas.length > 0 && !resultado)

  function cortar() {
    turno.current += 1
    corte.current?.abort()
  }
  useAlSalir(cortar)

  // A medias no se cierra aunque se abra otra herramienta, y el navegador
  // pregunta antes de cerrar la pestaña.
  useEffect(() => {
    if (!aMedias) return
    marcarEnMarcha('reconocer', true)
    const avisar = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', avisar)
    return () => {
      marcarEnMarcha('reconocer', false)
      window.removeEventListener('beforeunload', avisar)
    }
  }, [aMedias, marcarEnMarcha])

  // El boton pulsado desaparece: el foco pasa al que ocupa su lugar.
  useEffect(() => {
    if (estado === 'leyendo') parar.current?.focus()
    if (estado === 'listo' && parada.current) seguir.current?.focus()
    parada.current = false
  }, [estado])

  function limpiar() {
    cortar()
    setContrasena('')
    setPideClave(false)
    setRevision(null)
    setLeidas([])
    setResultado(null)
    setError(null)
    setEstado('inicio')
  }

  function reiniciar() {
    limpiar()
    setFile(null)
    setEnfocarSubida(true)
  }

  function datos(archivo = file, clave = contrasena) {
    const fd = new FormData()
    fd.append('archivo', archivo)
    if (clave) fd.append('contrasena', clave)
    return fd
  }

  async function revisar(archivo = file, clave = contrasena) {
    const mio = turno.current
    setError(null)
    setEstado('cargando')
    try {
      const r = await insistir(() => enviarJSON('escaneadas', datos(archivo, clave)), { seguir: () => mio === turno.current })
      if (!r || mio !== turno.current) return
      setRevision(r)
      setPideClave(false)
      setEstado('listo')
    } catch (err) {
      if (mio !== turno.current) return
      if (err.pideContrasena) setPideClave(true)
      setError(err.message)
      setEstado('inicio')
    }
  }

  async function reconocer() {
    const mio = ++turno.current
    const vigente = () => mio === turno.current
    const { signal } = (corte.current = new AbortController())
    const tanda = file.size <= LIGERO ? TANDA_LIGERA : Infinity
    let hechas = buenas
    let quedan = faltan
    let fallos = 0
    setError(null)
    setResultado(null)
    setLeidas(hechas)
    setEstado('leyendo')
    try {
      while (quedan.length) {
        const fd = datos()
        fd.append('paginas', quedan.slice(0, tanda).join(','))
        let nuevas
        try {
          const r = await insistir(() => enviarJSON('reconocer', fd, { signal }), { seguir: vigente })
          if (!r || !vigente()) return
          nuevas = r.paginas
          fallos = 0
        } catch (err) {
          // El servidor entrega lo leido aunque el trabajo se caiga: si no hay nada,
          // la culpa es de la primera. Se salta, salvo que fallen todas.
          if (!vigente() || !err.delTrabajo || ++fallos >= FALLOS_SEGUIDOS) throw err
          nuevas = [{ pagina: quedan[0], angulo: 0, lineas: [], fallo: true }]
        }
        const numeros = new Set(nuevas.map((p) => p.pagina))
        if (!quedan.some((n) => numeros.has(n))) throw new Error('El servidor no pudo leer estas páginas. Vuelve a intentarlo.')
        hechas = [...hechas, ...nuevas]
        quedan = quedan.filter((n) => !numeros.has(n))
        setLeidas(hechas)
      }

      const conTexto = hechas.filter((p) => p.lineas.length)
      if (!conTexto.length) throw new Error('No se encontró texto en este PDF. Si es un escaneo, puede que se vea muy borroso o que esté escrito a mano.')
      setEstado('anadiendo')
      const fd = datos()
      fd.append('texto', new Blob([JSON.stringify({ paginas: conTexto })], { type: 'application/json' }), 'texto.json')
      const r = await insistir(() => enviarYDescargar('anadir-texto', fd, 'con_texto.pdf', { signal }), { seguir: vigente })
      if (r && vigente()) setResultado({ ...r, origenBytes: file.size })
    } catch (err) {
      if (vigente()) setError(err.message)
    } finally {
      if (vigente()) setEstado('listo')
    }
  }

  function alParar() {
    cortar()
    parada.current = true
    setEstado('listo')
  }

  const total = revision?.numero_paginas ?? 0
  const escaneadas = revision?.escaneadas ?? []
  const seLeyoAlgo = leidas.length > 0
  let accion = 'Reconocer el texto'
  if (seLeyoAlgo) accion = faltan.length ? `Seguir con ${faltan.length === 1 ? 'la que falta' : `las ${faltan.length} que faltan`}` : 'Volver a intentarlo'

  return (
    <div className="formulario">
      {file ? (
        <ArchivoElegido archivo={file} paginas={total || null} restringido={revision?.restringido} onCambiar={resultado || trabajando || (error && !revision) ? null : reiniciar} />
      ) : (
        <SubirArchivos acepta="pdf" enfocar={enfocarSubida} onSeleccion={([archivo]) => { limpiar(); setEnfocarSubida(false); setFile(archivo); revisar(archivo, '') }} />
      )}

      {file && !revision && (
        <AperturaPdf
          cargando={estado === 'cargando'}
          pideClave={pideClave}
          clave={contrasena}
          onClave={setContrasena}
          error={error}
          onCerrarError={() => setError(null)}
          onReintentar={() => revisar()}
          onOtroArchivo={reiniciar}
          idClave="reconocer-clave"
        />
      )}

      {revision && !escaneadas.length && (
        <Alerta tipo="info" accion={{ texto: 'Elegir otro archivo', onClick: reiniciar }}>
          Este PDF ya tiene texto: se puede buscar y copiar tal como está.
        </Alerta>
      )}

      {escaneadas.length > 0 && (
        <>
          {!resultado && !trabajando && (
            <p className="campo__ayuda">
              {escaneadas.length === total
                ? (total === 1 ? 'La página es imagen, sin texto.' : `Las ${total} páginas son imagen, sin texto.`)
                : `${escaneadas.length} de las ${total} páginas ${escaneadas.length === 1 ? 'es' : 'son'} imagen. Las demás ya tienen texto y no se tocan.`}
              {faltan.length > 0 && ` Suele tardar ${tiempo(faltan.length)}.`}
            </p>
          )}
          {revision.firmado && !resultado && (
            <Alerta tipo="info">Este PDF lleva una firma electrónica. Al añadirle texto dejará de ser válida en la copia; tu original no cambia.</Alerta>
          )}

          <Alerta tipo="error" onCerrar={() => setError(null)}>{error}</Alerta>

          {estado === 'leyendo' && (
            <div className="reconocer__avance">
              <progress className="reconocer__barra" max={escaneadas.length} value={leidas.length} aria-label="Páginas leídas" />
              <p className="reconocer__cuenta" role="status">
                {leidas.length ? `Leídas ${leidas.length} de ${cuantas(escaneadas.length)}…` : `Leyendo ${cuantas(escaneadas.length)}…`}
              </p>
              <button type="button" ref={parar} className="boton boton--secundario" onClick={alParar}>Parar</button>
            </div>
          )}
          {estado === 'anadiendo' && <Cargando mensaje="Añadiendo el texto al PDF…" />}

          {resultado ? (
            <>
              <Alerta tipo="info">
                Ya se puede buscar y copiar. Compruébalo a ojo en lo importante: una palabra mal leída no se encuentra al buscar ni al tachar.
                {sinTexto.length > 0 && ` En ${sinTexto.length === 1 ? 'la página' : 'las páginas'} ${lista(sinTexto)} no se encontró texto.`}
              </Alerta>
              {faltan.length > 0 && (
                <Alerta tipo="info" accion={{ texto: 'Volver a intentarlo', onClick: reconocer }}>
                  No se pudo leer {faltan.length === 1 ? 'la página' : 'las páginas'} {lista(faltan)}: tardó demasiado o su imagen es muy grande.{' '}
                </Alerta>
              )}
              <ResultadoDescarga resultado={resultado} onOtroArchivo={reiniciar} />
            </>
          ) : !trabajando && (
            <div className="envio">
              <button type="button" ref={seguir} className="boton boton--primario boton--ancho" onClick={reconocer}>{accion}</button>
              <p className="campo__ayuda">Las páginas se verán igual, con el texto debajo de la imagen. Lee español impreso; la letra a mano, no.</p>
            </div>
          )}
        </>
      )}
    </div>
  )
}
