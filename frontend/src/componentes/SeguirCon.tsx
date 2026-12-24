import { useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { Resultado } from '../api'
import { HERRAMIENTAS } from '../herramientas'
import { useTrabajos } from '../trabajos'
import { Boton, Icono } from '../ui'
import type { BotonProps } from '../ui'

// Abre otra herramienta con este resultado ya cargado, sin descargarlo antes.
// Solo para PDF: un ZIP o una imagen no se pueden seguir trabajando aqui.
const DESTINOS = HERRAMIENTAS.filter((h) => h.id !== 'desde-imagenes').sort((a, b) => a.numero - b.numero)

interface Props {
  resultado: Resultado
  variante?: BotonProps['variante']
  texto?: string
  etiqueta?: string
}

export default function SeguirCon({ resultado, variante, texto = 'Seguir con este PDF', etiqueta }: Props) {
  const { seguirCon, enMarcha } = useTrabajos()
  const [abierto, setAbierto] = useState(false)
  const boton = useRef<HTMLButtonElement>(null)
  const idLista = useId()

  if (!seguirCon || !resultado.tipo.includes('pdf')) return null

  function alPulsar(e: KeyboardEvent) {
    if (e.key !== 'Escape' || !abierto) return
    e.stopPropagation() // Esc cierra la lista, no la herramienta
    setAbierto(false)
    boton.current?.focus()
  }

  return (
    <div className="seguir" onKeyDown={alPulsar}>
      <Boton
        ref={boton}
        variante={variante}
        aria-label={etiqueta}
        aria-expanded={abierto}
        aria-controls={abierto ? idLista : undefined}
        onClick={() => setAbierto((a) => !a)}
      >
        {texto}
      </Boton>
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
