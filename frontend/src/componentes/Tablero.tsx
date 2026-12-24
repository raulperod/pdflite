import { useEffect, useRef } from 'react'
import { HERRAMIENTAS, PANELES, coincideHerramienta } from '../herramientas'
import type { IdHerramienta, IdPanel } from '../tipos/herramientas'
import { Boton, Icono } from '../ui'

const GRANDES = new Set<IdPanel>(['diario'])

// El tablero de herramientas: cada una cuelga en su silueta. La que esta abierta
// deja su contorno vacio. Compacto = franja sobre el area de trabajo.
// En el inicio puede mostrar solo "Lo más usado" (todas = false): menos decisiones
// de entrada; el resto se despliega con un boton. Al buscar se ven siempre todas.
interface Props {
  activa?: IdHerramienta | null
  filtro?: string
  compacto?: boolean
  onTomar: (id: IdHerramienta) => void
  mostrarNumeros?: boolean
  todas?: boolean
  onTodas?: (todas: boolean) => void
}

export default function Tablero({ activa = null, filtro = '', compacto = false, onTomar, mostrarNumeros = true, todas = true, onTodas }: Props) {
  const ref = useRef<HTMLElement>(null)
  // En la franja compacta, la herramienta abierta queda siempre a la vista.
  useEffect(() => {
    if (!compacto) return
    const hueco = ref.current?.querySelector('.herr--fuera')
    hueco?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
  }, [compacto, activa])

  const hayFiltro = Boolean(filtro.trim())
  const coincidencias = HERRAMIENTAS.filter((h) => coincideHerramienta(h, filtro)).length
  const verTodo = compacto || hayFiltro || todas
  const paneles = verTodo ? PANELES : PANELES.filter((p) => GRANDES.has(p.id))
  const ocultas = HERRAMIENTAS.length - HERRAMIENTAS.filter((h) => GRANDES.has(h.panel)).length

  return (
    <nav
      ref={ref}
      id="tablero"
      className={`tablero ${compacto ? 'tablero--compacto' : ''} ${verTodo ? '' : 'tablero--resumido'}`}
      aria-label="Herramientas"
    >
      {hayFiltro && (
        <p className="tablero__resultado" role="status">
          {coincidencias
            ? `${coincidencias} herramienta${coincidencias === 1 ? '' : 's'} para «${filtro.trim()}»`
            : `Ninguna herramienta para «${filtro.trim()}». Prueba con otra palabra, p. ej. «juntar» o «reducir».`}
        </p>
      )}
      {paneles.map((panel) => (
        <section key={panel.id} className={`panel panel--${panel.id}`} aria-labelledby={`panel-${panel.id}`}>
          <h2 className="panel__nombre" id={`panel-${panel.id}`}>{panel.nombre}</h2>
          <ul className="colgadas">
            {HERRAMIENTAS.filter((h) => h.panel === panel.id)
              .sort((a, b) => a.numero - b.numero)
              .map((h) => {
                const fuera = h.id === activa
                const grande = GRANDES.has(panel.id) && !compacto
                const idDesc = `desc-${h.id}`
                return (
                  <li key={h.id}>
                    <button
                      type="button"
                      className={`herr ${grande ? 'herr--grande' : ''} ${fuera ? 'herr--fuera' : ''} ${
                        coincideHerramienta(h, filtro) ? '' : 'herr--atenuada'
                      }`}
                      aria-current={fuera ? 'true' : undefined}
                      disabled={!coincideHerramienta(h, filtro)}
                      aria-describedby={idDesc}
                      aria-keyshortcuts={mostrarNumeros ? String(h.numero) : undefined}
                      onClick={() => onTomar(h.id)}
                    >
                      <span className="contorno">
                        {mostrarNumeros && (
                          <span className="num" aria-hidden="true">{String(h.numero).padStart(2, '0')}</span>
                        )}
                        <Icono nombre={h.id} />
                        {fuera && <span className="contorno__aviso">Abierta</span>}
                      </span>
                      <span className="herr__nombre">{h.corto}</span>
                      <span id={idDesc} className={grande ? 'herr__desc' : 'herr__ayuda'}>
                        {h.descripcion}
                      </span>
                    </button>
                  </li>
                )
              })}
          </ul>
        </section>
      ))}
      {!compacto && !hayFiltro && onTodas && (
        <div className="tablero__mas">
          <Boton variante="tablero" icono={todas ? 'ui-arriba' : 'ui-abajo'} aria-expanded={todas} onClick={() => onTodas(!todas)}>
            {todas ? 'Ver solo las más usadas' : `Ver las otras ${ocultas} herramientas`}
          </Boton>
          {!todas && <p className="tablero__mas-ayuda">Comprimir, girar, proteger, marca de agua, imágenes…</p>}
        </div>
      )}
    </nav>
  )
}
