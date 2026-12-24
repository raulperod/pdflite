import { forwardRef } from 'react'
import type { ButtonHTMLAttributes } from 'react'
import { Icono } from './Icono'
import type { NombreIcono } from './Icono'

// primario: lo que termina el trabajo, uno por pantalla · secundario: lo demas ·
// texto: lo de menos peso · enlace: dentro de una lista · colgar: cerrar la herramienta · tablero: sobre el grafito.
export interface BotonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'style'> {
  variante?: 'primario' | 'secundario' | 'texto' | 'enlace' | 'colgar' | 'tablero'
  ancho?: boolean // ocupa todo el formulario
  icono?: NombreIcono
}

export const Boton = forwardRef<HTMLButtonElement, BotonProps>(function Boton(
  { variante = 'secundario', ancho = false, icono, className = '', type = 'button', children, ...resto }, ref,
) {
  const clases = [variante === 'tablero' || variante === 'enlace' ? `boton-${variante}` : `boton boton--${variante}`, ancho && 'boton--ancho', className]
  return (
    <button ref={ref} type={type} className={clases.filter(Boolean).join(' ')} {...resto}>
      {icono && <><Icono nombre={icono} />{' '}</>}
      {children}
    </button>
  )
})
