import { Campo } from './Campo'
import type { Etiquetado } from './Campo'

interface Props extends Etiquetado {
  valor: string | number
  min: number
  max: number
  paso?: number
  lectura: string // el valor, como se lee al lado
  onCambio: (valor: string) => void
}

export function Deslizador({ valor, min, max, paso = 1, lectura, onCambio, ...campo }: Props) {
  return (
    <Campo {...campo}>
      {(atributos) => (
        <div className="control-range">
          <input type="range" min={min} max={max} step={paso} {...atributos} value={valor} onChange={(e) => onCambio(e.target.value)} />
          <span className="control-range__valor">{lectura}</span>
        </div>
      )}
    </Campo>
  )
}
