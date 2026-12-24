// Indicador de procesamiento: una barra que recorre el banco como una cinta.
export function Cargando({ mensaje = 'Procesando…' }: { mensaje?: string }) {
  return (
    <div className="cargando" role="status" aria-live="polite">
      <span className="cargando__cinta" aria-hidden="true" />
      <span>{mensaje}</span>
    </div>
  )
}
