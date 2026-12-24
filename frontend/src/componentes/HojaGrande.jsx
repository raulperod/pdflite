import { useState } from 'react'
import Alerta from './Alerta.jsx'
import Cargando from './Cargando.jsx'
import Icono from './Icono.jsx'

// La hoja que se esta viendo (o su espera, o su error) y los botones para pasar
// de una a otra. `doc` es lo que devuelve usePaginas.
export default function HojaGrande({ doc, children }) {
  const { hoja, fallo, actual, total, ver } = doc
  const [irA, setIrA] = useState('')

  function irAPagina(e) {
    e.preventDefault()
    const n = Number(irA)
    if (Number.isInteger(n) && n >= 1 && n <= total) ver(n)
    setIrA('')
  }

  return (
    <>
      {hoja ? (
        children
      ) : fallo ? (
        <Alerta tipo="error" accion={{ texto: 'Reintentar', onClick: () => ver(actual) }}>{fallo}</Alerta>
      ) : (
        <Cargando mensaje={`Abriendo la página ${actual}…`} />
      )}
      <div className="tachar__paginas">
        <button type="button" className="boton boton--secundario" aria-label="Página anterior" disabled={actual === 1} onClick={() => ver(actual - 1)}><Icono nombre="ui-izquierda" /></button>
        <span aria-live="polite">Página {actual} de {total}</span>
        <button type="button" className="boton boton--secundario" aria-label="Página siguiente" disabled={actual === total} onClick={() => ver(actual + 1)}><Icono nombre="ui-derecha" /></button>
        {total > 5 && (
          <form onSubmit={irAPagina}>
            <input className="control" type="number" min="1" max={total} inputMode="numeric" aria-label="Ir a la página" placeholder="Ir a…" value={irA} onChange={(e) => setIrA(e.target.value)} />
          </form>
        )}
      </div>
    </>
  )
}
