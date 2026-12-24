import { forwardRef } from 'react'
import type { InputHTMLAttributes } from 'react'
import { Boton } from './Boton'
import { Campo } from './Campo'
import type { Etiquetado } from './Campo'

type Nativos = Omit<InputHTMLAttributes<HTMLInputElement>, 'style' | 'id' | 'value' | 'onChange'>
type Suelta = { id?: string; 'aria-label': string; etiqueta?: undefined; ayuda?: undefined; error?: undefined; requerido?: undefined }

export type EntradaProps = Nativos & (Etiquetado | Suelta) & {
  valor: string | number
  onCambio: (valor: string) => void // siempre texto: borrar una cifra da ''
  unidad?: string
  habituales?: number[] // valores a un toque, con su unidad
}

// Texto, numero o fecha. Con `etiqueta` trae su campo; sin ella hace falta `aria-label`.
export const Entrada = forwardRef<HTMLInputElement, EntradaProps>(function Entrada(
  { id, etiqueta, ayuda, error, requerido, valor, onCambio, unidad, habituales = [], className = '', ...resto }, ref,
) {
  const control = (atributos: object) => {
    const entrada = <input ref={ref} className={`control ${className}`.trim()} {...atributos} {...resto} value={valor} onChange={(e) => onCambio(e.target.value)} />
    if (!unidad) return entrada
    return (
      <div className="control-cantidad">
        {entrada}
        <span aria-hidden="true">{unidad}</span>
        {habituales.map((v) => (
          <Boton key={v} onClick={() => onCambio(String(v))}>{v.toLocaleString('es-ES')} {unidad}</Boton>
        ))}
      </div>
    )
  }
  if (etiqueta === undefined) return control({ id })
  return <Campo id={id!} etiqueta={etiqueta} ayuda={ayuda} error={error} requerido={requerido}>{control}</Campo>
})
