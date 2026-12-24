import type { ReactNode } from 'react'
import type { Opcion } from './Campo'

interface Props<V extends string | number> {
  etiqueta: ReactNode
  nombre: string
  opciones: Opcion<V>[]
  valor: V
  onCambio: (valor: V) => void
  ayuda?: ReactNode
  deshabilitado?: boolean
}

// Barra segmentada: opciones a la vista (radio nativo, accesible por teclado).
export function Segmentos<V extends string | number>({ etiqueta, nombre, opciones, valor, onCambio, ayuda, deshabilitado = false }: Props<V>) {
  return (
    <fieldset className="campo segmentos" disabled={deshabilitado}>
      <legend className="campo__etiqueta">{etiqueta}</legend>
      <div className="segmentos__barra">
        {opciones.map((o) => (
          <label key={o.valor} className={`segmento ${valor === o.valor ? 'segmento--activo' : ''}`}>
            <input type="radio" name={nombre} value={o.valor} checked={valor === o.valor} onChange={() => onCambio(o.valor)} />
            {o.etiqueta}
          </label>
        ))}
      </div>
      {ayuda && <p className="campo__ayuda">{ayuda}</p>}
    </fieldset>
  )
}
