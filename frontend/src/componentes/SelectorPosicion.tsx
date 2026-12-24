import type { Opcion } from '../ui'

// Posicion sobre la pagina: se elige pulsando en un dibujo de la hoja (3 x 3)
// en lugar de leer nueve nombres en una lista. Son radios nativos: se recorren
// con las flechas del teclado y el lector de pantalla dice el nombre de cada sitio.
interface Props {
  etiqueta: string
  nombre: string
  opciones: Opcion[]
  valor: string
  onCambio: (valor: string) => void
  ayuda?: string
}

export default function SelectorPosicion({ etiqueta, nombre, opciones, valor, onCambio, ayuda }: Props) {
  const actual = opciones.find((o) => o.valor === valor)
  return (
    <fieldset className="campo posicion">
      <legend className="campo__etiqueta">{etiqueta}</legend>
      <div className="posicion__fila">
        <div className="posicion__hoja">
          {opciones.map((o) => (
            <label key={o.valor} className={`posicion__celda ${valor === o.valor ? 'posicion__celda--activa' : ''}`} title={o.etiqueta}>
              <input type="radio" name={nombre} value={o.valor} checked={valor === o.valor} onChange={() => onCambio(o.valor)} />
              <span className="sr">{o.etiqueta}</span>
            </label>
          ))}
        </div>
        <p className="posicion__nombre" aria-hidden="true">{actual?.etiqueta}</p>
      </div>
      {ayuda && <p className="campo__ayuda">{ayuda}</p>}
    </fieldset>
  )
}
