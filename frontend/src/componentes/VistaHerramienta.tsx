import { useEffect, useRef } from 'react'
import type { ComponentType } from 'react'
import FormularioGenerico from '../vistas/FormularioGenerico'
import Unir from '../vistas/Unir'
import DesdeImagenes from '../vistas/DesdeImagenes'
import Reordenar from '../vistas/Reordenar'
import Rotar from '../vistas/Rotar'
import Insertar from '../vistas/Insertar'
import Info from '../vistas/Info'
import Cortar from '../vistas/Cortar'
import Tachar from '../vistas/Tachar'
import Rellenar from '../vistas/Rellenar'
import Reconocer from '../vistas/Reconocer'
import { HerramientaContexto } from '../trabajos'
import type { Herramienta, NombreVista } from '../tipos/herramientas'
import { Boton } from '../ui'

// Vistas personalizadas (las demas usan el formulario generico).
const VISTAS: Record<NombreVista, ComponentType<{ herramienta: Herramienta }>> = { Unir, DesdeImagenes, Reordenar, Rotar, Insertar, Info, Cortar, Tachar, Rellenar, Reconocer }

export default function VistaHerramienta({ herramienta, onCerrar, visible = true }: { herramienta: Herramienta; onCerrar: () => void; visible?: boolean }) {
  const Vista = herramienta.vista === 'generico' ? FormularioGenerico : VISTAS[herramienta.vista]
  const titulo = useRef<HTMLHeadingElement>(null)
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
        <Boton variante="colgar" onClick={onCerrar} aria-keyshortcuts="Escape">
          Cerrar
        </Boton>
      </header>
      <HerramientaContexto.Provider value={herramienta.id}>
        <Vista herramienta={herramienta} />
      </HerramientaContexto.Provider>
    </section>
  )
}
