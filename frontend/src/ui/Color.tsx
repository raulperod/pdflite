import { Campo } from './Campo'
import type { Etiquetado } from './Campo'

export function Color({ valor, onCambio, ...campo }: Etiquetado & { valor: string; onCambio: (valor: string) => void }) {
  return (
    <Campo {...campo}>
      {(atributos) => (
        <div className="control-color">
          <input className="control--color" type="color" {...atributos} value={valor} onChange={(e) => onCambio(e.target.value)} />
        </div>
      )}
    </Campo>
  )
}
