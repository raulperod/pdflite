import { forwardRef } from 'react'
import type { ButtonHTMLAttributes } from 'react'
import { Icono } from './Icono'
import type { NombreIcono } from './Icono'

const CLASES = {
  redondo: 'ampliar', // sobre una hoja: verla en grande
  plano: 'boton-icono boton-icono--plano', // quitar, cerrar
  borde: 'boton-icono boton-icono--borde', // mover, girar
}

// Un boton que solo ensena un dibujo. La etiqueta es obligatoria: sin ella no se
// sabe que hace al usar un lector de pantalla.
export interface BotonIconoProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'style' | 'children' | 'aria-label'> {
  icono: NombreIcono
  etiqueta: string
  variante?: keyof typeof CLASES
}

export const BotonIcono = forwardRef<HTMLButtonElement, BotonIconoProps>(function BotonIcono(
  { icono, etiqueta, variante = 'plano', className = '', type = 'button', ...resto }, ref,
) {
  return (
    <button ref={ref} type={type} className={`${CLASES[variante]} ${className}`.trim()} aria-label={etiqueta} {...resto}>
      <Icono nombre={icono} />
    </button>
  )
})
