import { useEffect, useRef } from 'react'
import type { PaginaVista } from '../tipos/paginas'
import { Boton } from '../ui'

// Una pagina en grande, para comprobar cual es antes de cortarla, quitarla o girarla.
// <dialog> nativo: atrapa el foco, Esc lo cierra y al cerrar el foco vuelve al boton.
export default function VisorGrande({ pagina, onCerrar }: { pagina: PaginaVista | null; onCerrar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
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
      onClick={(e) => e.target === ref.current && ref.current?.close()}
    >
      <div className="visor-grande__marco">
        <img src={pagina.imagen} alt={`Página ${pagina.pagina}`} />
        <p className="visor-grande__pie">
          Página {pagina.pagina}
          <Boton icono="ui-cerrar" onClick={() => ref.current?.close()} autoFocus>
            Cerrar
          </Boton>
        </p>
      </div>
    </dialog>
  )
}
