import { useEffect, useRef } from 'react'
import Icono from './Icono.jsx'

// Una pagina en grande, para comprobar cual es antes de cortarla, quitarla o girarla.
// <dialog> nativo: atrapa el foco, Esc lo cierra y al cerrar el foco vuelve al boton.
export default function VisorGrande({ pagina, onCerrar }) {
  const ref = useRef(null)
  useEffect(() => {
    const d = ref.current
    if (pagina && d && !d.open) d.showModal?.()
  }, [pagina])

  if (!pagina) return null
  return (
    <dialog
      ref={ref}
      className="visor-grande"
      aria-label={`Página ${pagina.pagina}`}
      onClose={onCerrar}
      onClick={(e) => e.target === ref.current && ref.current.close()}
    >
      <div className="visor-grande__marco">
        <img src={pagina.imagen} alt={`Página ${pagina.pagina}`} />
        <p className="visor-grande__pie">
          Página {pagina.pagina}
          <button type="button" className="boton boton--secundario" onClick={() => ref.current?.close()} autoFocus>
            <Icono nombre="ui-cerrar" /> Cerrar
          </button>
        </p>
      </div>
    </dialog>
  )
}
