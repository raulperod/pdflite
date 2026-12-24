import { useMemo } from 'react'
import { descargarBlob } from '../api'
import type { Resultado } from '../api'
import { Boton } from '../ui'
import type { BotonProps } from '../ui'
import { compartir, sePuedeCompartir } from '../logica/compartir'

// Solo aparece si el telefono acepta ese archivo. Si al final lo rechaza, se descarga.
interface Props {
  resultado: Resultado
  variante?: BotonProps['variante']
  etiqueta?: string
  onHecho?: () => void
}

export default function BotonCompartir({ resultado, variante, etiqueta, onHecho }: Props) {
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
    <Boton variante={variante} aria-label={etiqueta} onClick={alPulsar}>Compartir</Boton>
  )
}
