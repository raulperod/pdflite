import { useMemo } from 'react'
import { descargarBlob } from '../api'
import { compartir, sePuedeCompartir } from '../logica/compartir.js'

// Solo aparece si el telefono acepta ese archivo. Si al final lo rechaza, se descarga.
export default function BotonCompartir({ resultado, className, etiqueta, onHecho, children = 'Compartir' }) {
  const visible = useMemo(() => sePuedeCompartir(resultado), [resultado])
  if (!visible) return null

  async function alPulsar() {
    try {
      if (!(await compartir(resultado))) return
    } catch {
      descargarBlob(resultado.blob, resultado.nombre)
    }
    onHecho?.()
  }

  return (
    <button type="button" className={className} aria-label={etiqueta} onClick={alPulsar}>
      {children}
    </button>
  )
}
