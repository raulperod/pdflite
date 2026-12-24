import { Campo } from './Campo'
import type { Etiquetado, Opcion } from './Campo'

interface Props<V extends string | number> extends Etiquetado {
  opciones: Opcion<V>[]
  valor: V
  onCambio: (valor: V) => void
}

// Lista desplegable. Con tres opciones o menos es mejor `Segmentos`: se ven todas.
export function Lista<V extends string | number>({ opciones, valor, onCambio, ...campo }: Props<V>) {
  return (
    <Campo {...campo}>
      {(atributos) => (
        <select className="control" {...atributos} value={valor} onChange={(e) => onCambio(opciones[e.target.selectedIndex]!.valor)}>
          {opciones.map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
        </select>
      )}
    </Campo>
  )
}
