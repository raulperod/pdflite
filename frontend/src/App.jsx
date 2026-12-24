import { useCallback, useEffect, useRef, useState } from 'react'
import Tablero from './componentes/Tablero.jsx'
import VistaHerramienta from './componentes/VistaHerramienta.jsx'
import Albaranes from './componentes/Albaranes.jsx'
import Alerta from './componentes/Alerta.jsx'
import InstalarApp from './componentes/InstalarApp.jsx'
import { HERRAMIENTAS, buscarHerramienta, buscarPorNumero, coincideHerramienta } from './herramientas.js'
import { TrabajosProvider } from './trabajos.jsx'
import { obtenerLimites } from './api'

function escribiendo(el) {
  return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
}

// La herramienta abierta vive en la URL (#dividir): favoritos y boton Atras.
function idDesdeHash() {
  const id = decodeURIComponent(window.location.hash.slice(1))
  return buscarHerramienta(id) ? id : null
}

// Preferencias del usuario en este navegador (si no hay almacenamiento, valen por defecto).
function leerPreferencia(clave, porDefecto) {
  try {
    const v = localStorage.getItem(clave)
    return v === null ? porDefecto : v === 'si'
  } catch {
    return porDefecto
  }
}

function guardarPreferencia(clave, valor) {
  try {
    localStorage.setItem(clave, valor ? 'si' : 'no')
  } catch {
    // sin almacenamiento: la preferencia dura esta visita
  }
}

export default function App() {
  const [activaId, setActivaId] = useState(() => idDesdeHash())
  // Ultima herramienta cerrada: sigue montada (con sus archivos) para poder volver.
  const [apartadaId, setApartadaId] = useState(null)
  const [filtro, setFiltro] = useState('')
  const [limites, setLimites] = useState(null)
  const [sinSesion, setSinSesion] = useState(false)
  // Atajos: abrir herramientas con su numero (se pueden desactivar).
  const [atajos, setAtajos] = useState(() => leerPreferencia('pdflite.atajos', true))
  // El inicio arranca con "Lo más usado"; quien despliega todas, las sigue viendo.
  const [todas, setTodas] = useState(() => leerPreferencia('pdflite.todas', false))
  const buscarRef = useRef(null)
  const volverRef = useRef(null) // "Volver a abrirla": recibe el foco al cerrar
  const [enfocarVolver, setEnfocarVolver] = useState(false)
  // "Seguir con este PDF": la herramienta se abre de nuevo (otra vuelta) y su
  // zona de subida recoge el archivo que espera.
  const pendienteRef = useRef(null)
  const [vueltas, setVueltas] = useState({})
  const [entregas, setEntregas] = useState(0)
  const tomarPendiente = useCallback((id) => {
    const pendiente = pendienteRef.current
    if (pendiente?.id !== id) return null
    pendienteRef.current = null
    return pendiente.archivo
  }, [])
  // Con un lote a medias siguen montadas aunque se abran otras.
  const [enMarcha, setEnMarcha] = useState([])
  const marcarEnMarcha = useCallback((id, si) => {
    setEnMarcha((prev) => (si ? [...prev.filter((x) => x !== id), id] : prev.filter((x) => x !== id)))
  }, [])
  const bufferRef = useRef({ digitos: '', temporizador: null })

  useEffect(() => {
    const alCaducar = () => setSinSesion(true)
    window.addEventListener('pdflite:sesion', alCaducar)
    return () => window.removeEventListener('pdflite:sesion', alCaducar)
  }, [])

  useEffect(() => {
    obtenerLimites().then(setLimites)
  }, [])

  const activa = activaId ? buscarHerramienta(activaId) : null
  const apartada = apartadaId && apartadaId !== activaId ? buscarHerramienta(apartadaId) : null

  useEffect(() => {
    const deseado = activaId ? `#${activaId}` : ''
    if (window.location.hash !== deseado) {
      history.pushState(null, '', deseado || window.location.pathname + window.location.search)
    }
  }, [activaId])

  useEffect(() => {
    const alCambiar = () => setActivaId(idDesdeHash())
    window.addEventListener('popstate', alCambiar)
    return () => window.removeEventListener('popstate', alCambiar)
  }, [])

  function tomar(id) {
    if (id === activaId) return
    // La que estaba abierta queda apartada; si se vuelve a ella, conserva su trabajo.
    setApartadaId(id === apartadaId ? null : activaId)
    setActivaId(id)
    setFiltro('')
  }

  function seguirCon(id, resultado) {
    pendienteRef.current = { id, archivo: new File([resultado.blob], resultado.nombre, { type: 'application/pdf' }) }
    // Unir admite varios: si ya tiene archivos, este se añade a su lista.
    if (id === 'unir' && (activaId === id || apartadaId === id)) setEntregas((n) => n + 1)
    else setVueltas((v) => ({ ...v, [id]: (v[id] ?? 0) + 1 }))
    tomar(id)
    // Desde «Tus resultados» (al final en el movil) se sube al trabajo.
    document.getElementById('banco')?.scrollIntoView?.({ block: 'start' })
  }

  function cerrar() {
    if (!activaId) return
    setApartadaId(activaId)
    setActivaId(null)
    setEnfocarVolver(true)
  }

  // Al cerrar, el foco no se pierde: va a "Volver a abrirla".
  useEffect(() => {
    if (enfocarVolver && !activaId) {
      volverRef.current?.focus()
      setEnfocarVolver(false)
    }
  }, [enfocarVolver, activaId])

  function cambiarAtajos(valor) {
    setAtajos(valor)
    guardarPreferencia('pdflite.atajos', valor)
  }

  function cambiarTodas(valor) {
    setTodas(valor)
    guardarPreferencia('pdflite.todas', valor)
  }

  // Teclado: Esc cierra (o sale del campo), "/" busca, numeros abren herramientas.
  useEffect(() => {
    function alPulsar(e) {
      const foco = document.activeElement
      // Una pagina vista en grande se cierra sola con Esc: no debe cerrar tambien la herramienta.
      if (document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') {
        if (foco === buscarRef.current) {
          setFiltro('')
          buscarRef.current.blur()
        } else if (escribiendo(foco)) {
          // Esc dentro de un campo solo sale del campo: nunca descarta el trabajo.
          foco.blur()
        } else if (activaId) {
          cerrar()
        }
        return
      }
      if (escribiendo(foco) || e.ctrlKey || e.metaKey || e.altKey) return
      // Con el foco en un control del trabajo (una hoja, un boton), un digito no cambia de herramienta.
      const enTrabajo = foco?.closest?.('.banco') && foco.matches?.('button, a, summary, [role="button"]')
      if (e.key === '/') {
        e.preventDefault()
        buscarRef.current?.focus()
        return
      }
      if (atajos && !enTrabajo && /^\d$/.test(e.key)) {
        const b = bufferRef.current
        clearTimeout(b.temporizador)
        b.digitos = (b.digitos + e.key).slice(-2)
        const abrir = () => {
          const h = buscarPorNumero(Number(b.digitos))
          b.digitos = ''
          if (h) tomar(h.id)
        }
        // "1" espera un instante por si llega "10".."16"; el resto abre al momento.
        if (b.digitos.length === 2 || b.digitos !== '1') abrir()
        else b.temporizador = setTimeout(abrir, 450)
      }
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  })

  function alBuscarEnter(e) {
    if (e.key !== 'Enter') return
    const h = HERRAMIENTAS.find((x) => coincideHerramienta(x, filtro))
    if (h && filtro.trim()) {
      tomar(h.id)
      buscarRef.current.blur()
    }
  }

  // Herramientas montadas: la abierta, la apartada (oculta) para poder volver y
  // las que tienen un lote en marcha.
  const montadas = [...new Set([activa, apartada, ...enMarcha.map(buscarHerramienta)].filter(Boolean))]

  return (
    <TrabajosProvider herramientaActual={activa} seguirCon={seguirCon} tomarPendiente={tomarPendiente} entregas={entregas} maxArchivos={limites?.max_archivos} enMarcha={enMarcha} marcarEnMarcha={marcarEnMarcha}>
      <div className={`app ${activa ? 'app--trabajando' : ''}`}>
        <a className="saltar" href="#banco">Saltar al área de trabajo</a>
        <header className="placa">
          <button className="placa__marca" onClick={cerrar} aria-label="PDFLITE, volver al inicio">
            PDFLITE
          </button>
          <p className="placa__datos">
            <span className="placa__local"><span className="led" aria-hidden="true" />Tus archivos no salen de este servidor</span>
            {limites && (
              <span className="placa__limites">
                Hasta {limites.max_tamano_archivo_mb} MB por archivo · {limites.max_archivos} archivos a la vez
              </span>
            )}
          </p>
          <label className="buscar">
            <span className="sr">Buscar herramienta</span>
            <input
              ref={buscarRef}
              type="search"
              placeholder="Buscar: unir, comprimir, contraseña…"
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
              onKeyDown={alBuscarEnter}
            />
            <kbd aria-hidden="true" title="Pulsa / para buscar">/</kbd>
          </label>
        </header>

        {sinSesion && (
          <div className="aviso-sesion">
            <Alerta
              tipo="error"
              enfocar={false}
              accion={{ texto: 'Volver a entrar', onClick: () => window.location.reload() }}
              onCerrar={() => setSinSesion(false)}
            >
              Tu sesión ha caducado o se perdió la conexión. Al volver a entrar se vacía esta página: descarga antes los resultados que quieras conservar.
            </Alerta>
          </div>
        )}

        {!activa && (
          <section className="bienvenida" aria-labelledby="vacio-titulo">
            <h1 id="vacio-titulo">¿Qué quieres hacer con tu PDF?</h1>
            <ol className="pasos">
              <li><b>Elige una herramienta</b> aquí debajo</li>
              <li><b>Añade tu archivo</b> eligiéndolo o arrastrándolo</li>
              <li><b>Descarga el resultado</b></li>
            </ol>
          </section>
        )}

        <Tablero
          activa={activaId}
          filtro={filtro}
          compacto={Boolean(activa)}
          onTomar={tomar}
          mostrarNumeros={atajos}
          todas={todas}
          onTodas={cambiarTodas}
        />

        <main className="banco" id="banco" tabIndex={-1}>
          <div className="banco__trabajo">
            {apartada && (
              <div className="aviso-apartada" role="status">
                <span>
                  Has cerrado <b>{apartada.titulo}</b>. Lo que tenías cargado sigue ahí.
                </span>
                <button type="button" ref={volverRef} className="boton boton--secundario" onClick={() => tomar(apartada.id)}>
                  Volver a abrirla
                </button>
                <button type="button" className="boton boton--texto" onClick={() => { marcarEnMarcha(apartada.id, false); setApartadaId(null) }}>
                  Descartar
                </button>
              </div>
            )}

            {montadas.map((h) => (
              <div key={`${h.id}-${vueltas[h.id] ?? 0}`} hidden={h.id !== activaId}>
                <VistaHerramienta herramienta={h} visible={h.id === activaId} onCerrar={cerrar} />
              </div>
            ))}

            {!activa && (
              <section className="banco__vacio" aria-label="Ayuda">
                <p className="banco__pista">
                  ¿No ves la que buscas? Escribe arriba, en «Buscar», lo que quieres hacer: por ejemplo «juntar», «reducir» o «contraseña».
                </p>
                <p className="banco__pista">
                  Cada resultado queda también en «Tus resultados», para descargarlo otra vez.
                </p>
                <InstalarApp />
                <label className="interruptor">
                  <input type="checkbox" checked={atajos} onChange={(e) => cambiarAtajos(e.target.checked)} />
                  <span>
                    Atajos de teclado: abrir cada herramienta con su número, buscar con <kbd>/</kbd> y cerrar con <kbd>Esc</kbd>
                  </span>
                </label>
              </section>
            )}
          </div>
          <Albaranes />
        </main>
      </div>
    </TrabajosProvider>
  )
}
