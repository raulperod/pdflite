import { useId, useRef, useState } from 'react'
import { HERRAMIENTAS } from '../herramientas.js'
import { useTrabajos } from '../trabajos.jsx'
import Icono from './Icono.jsx'

// Abre otra herramienta con este resultado ya cargado, sin descargarlo antes.
// Solo para PDF: un ZIP o una imagen no se pueden seguir trabajando aqui.
const DESTINOS = HERRAMIENTAS.filter((h) => h.id !== 'desde-imagenes').sort((a, b) => a.numero - b.numero)

export default function SeguirCon({ resultado, className = 'boton boton--secundario', texto = 'Seguir con este PDF', etiqueta }) {
  const { seguirCon, enMarcha } = useTrabajos()
  const [abierto, setAbierto] = useState(false)
  const boton = useRef(null)
  const idLista = useId()

  if (!seguirCon || !resultado.tipo.includes('pdf')) return null

  function alPulsar(e) {
    if (e.key !== 'Escape' || !abierto) return
    e.stopPropagation() // Esc cierra la lista, no la herramienta
    setAbierto(false)
    boton.current?.focus()
  }

  return (
    <div className="seguir" onKeyDown={alPulsar}>
      <button
        type="button"
        ref={boton}
        className={className}
        aria-label={etiqueta}
        aria-expanded={abierto}
        aria-controls={abierto ? idLista : undefined}
        onClick={() => setAbierto((a) => !a)}
      >
        {texto}
      </button>
      {abierto && (
        <ul className="seguir__lista" id={idLista}>
          {DESTINOS.map((h) => (
            <li key={h.id}>
              <button
                type="button"
                className="seguir__destino"
                aria-label={`Seguir en ${h.corto}${enMarcha.includes(h.id) ? ' (ocupada con otros archivos)' : ''}`}
                disabled={enMarcha.includes(h.id)}
                onClick={() => {
                  setAbierto(false)
                  seguirCon(h.id, resultado)
                }}
              >
                <Icono nombre={h.id} /> {h.corto}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
