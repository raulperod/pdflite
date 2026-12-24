import { useEffect, useRef } from 'react'
import FormularioGenerico from '../vistas/FormularioGenerico.jsx'
import Unir from '../vistas/Unir.jsx'
import DesdeImagenes from '../vistas/DesdeImagenes.jsx'
import Reordenar from '../vistas/Reordenar.jsx'
import Rotar from '../vistas/Rotar.jsx'
import Insertar from '../vistas/Insertar.jsx'
import Info from '../vistas/Info.jsx'
import Cortar from '../vistas/Cortar.jsx'
import Tachar from '../vistas/Tachar.jsx'
import Rellenar from '../vistas/Rellenar.jsx'
import Reconocer from '../vistas/Reconocer.jsx'
import { HerramientaContexto } from '../trabajos.jsx'

// Vistas personalizadas (las demas usan el formulario generico).
const VISTAS = { Unir, DesdeImagenes, Reordenar, Rotar, Insertar, Info, Cortar, Tachar, Rellenar, Reconocer }

export default function VistaHerramienta({ herramienta, onCerrar, visible = true }) {
  const Personalizada = VISTAS[herramienta.vista]
  const titulo = useRef(null)
  const idTitulo = `tarea-titulo-${herramienta.id}`

  // Al abrir la herramienta, el foco va a su titulo: teclado y lector de
  // pantalla empiezan donde esta el trabajo, no en el panel de herramientas.
  useEffect(() => {
    if (visible) titulo.current?.focus({ preventScroll: true })
  }, [visible])

  return (
    <section className="tarea" aria-labelledby={idTitulo}>
      <header className="tarea__cabecera">
        <div>
          <h1 className="tarea__titulo" id={idTitulo} ref={titulo} tabIndex={-1}>{herramienta.titulo}</h1>
          <p className="tarea__desc">{herramienta.descripcion}</p>
        </div>
        <button type="button" className="boton boton--colgar" onClick={onCerrar} aria-keyshortcuts="Escape">
          Cerrar
        </button>
      </header>
      <HerramientaContexto.Provider value={herramienta.id}>
        {Personalizada ? <Personalizada herramienta={herramienta} /> : <FormularioGenerico herramienta={herramienta} />}
      </HerramientaContexto.Provider>
    </section>
  )
}
