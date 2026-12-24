import { Campo } from './Campo'
import type { Etiquetado } from './Campo'

interface Props extends Etiquetado {
  archivo: File | null
  acepta: string
  cosa?: string // «Elegir imagen», «Cambiar imagen»
  vacio: string // lo que se lee sin nada elegido
  onCambio: (archivo: File | null) => void // null al cancelar
}

// Un archivo suelto dentro de un formulario. Para el PDF principal, `ZonaSubida`.
export function ElegirArchivo({ archivo, acepta, cosa = 'archivo', vacio, onCambio, ...campo }: Props) {
  return (
    <Campo {...campo}>
      {(atributos) => (
        <label className="control-archivo">
          <input type="file" {...atributos} accept={acepta} onChange={(e) => onCambio(e.target.files?.[0] ?? null)} />
          <span className="boton boton--secundario" aria-hidden="true">{archivo ? 'Cambiar' : 'Elegir'} {cosa}</span>
          <span className="control-archivo__nombre">{archivo ? archivo.name : vacio}</span>
        </label>
      )}
    </Campo>
  )
}
