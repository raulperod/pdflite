// Barra segmentada: opciones a la vista (radio nativo, accesible por teclado).
export default function Segmentos({ etiqueta, nombre, opciones, valor, onCambio, ayuda, deshabilitado = false }) {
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
