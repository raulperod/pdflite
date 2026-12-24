import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import type { PaginaGrande } from '../tipos/servidor'
import { Alerta, Boton, Cargando, Entrada, Icono } from '../ui'

// La hoja que se esta viendo (o su espera, o su error) y los botones para pasar
// de una a otra. `doc` es lo que devuelve usePaginas.
interface Props {
  doc: { hoja?: PaginaGrande; fallo: string | null; actual: number; total: number; ver: (n: number) => void }
  children: ReactNode
}

export default function HojaGrande({ doc, children }: Props) {
  const { hoja, fallo, actual, total, ver } = doc
  const [irA, setIrA] = useState('')

  function irAPagina(e: FormEvent) {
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
        <Boton aria-label="Página anterior" disabled={actual === 1} onClick={() => ver(actual - 1)}><Icono nombre="ui-izquierda" /></Boton>
        <span aria-live="polite">Página {actual} de {total}</span>
        <Boton aria-label="Página siguiente" disabled={actual === total} onClick={() => ver(actual + 1)}><Icono nombre="ui-derecha" /></Boton>
        {total > 5 && (
          <form onSubmit={irAPagina}>
            <Entrada type="number" min="1" max={total} inputMode="numeric" aria-label="Ir a la página" placeholder="Ir a…" valor={irA} onCambio={setIrA} />
          </form>
        )}
      </div>
    </>
  )
}
