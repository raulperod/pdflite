import { useEffect, useRef } from 'react'
import { descargarBlob } from '../api'
import { useTrabajos } from '../trabajos'
import type { Resultado } from '../api'
import { Boton, Ficha, Icono } from '../ui'
import BotonCompartir from './BotonCompartir'
import SeguirCon from './SeguirCon'
import { resumenResultado } from '../logica/formato'

// Resultado listo para descargar. Ademas lo deja como albaran en el banco.
// Al aparecer, el foco va a "Descargar" (el boton pulsado ya no existe).
// - onOtroArchivo: repetir la misma operacion con otro archivo (conserva las opciones).
// - onReiniciar: empezar de cero.
export { tamanoLegible } from '../logica/formato'

interface Props {
  resultado: Resultado | null
  onReiniciar?: () => void
  onOtroArchivo?: () => void
  textoOtro?: string
}

export default function ResultadoDescarga({ resultado, onReiniciar, onOtroArchivo, textoOtro = 'Hacer lo mismo con otro archivo' }: Props) {
  const { registrar, herramientaActual } = useTrabajos()
  const descargar = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (resultado) registrar(resultado)
  }, [resultado, registrar])

  useEffect(() => {
    if (resultado) descargar.current?.focus()
  }, [resultado])

  if (!resultado) return null
  const esZip = resultado.tipo.includes('zip')
  return (
    <Ficha variante="resultado" role="status">
      <Icono nombre="ui-hecho" className="resultado__icono" />
      <div className="resultado__texto">
        <p className="resultado__titulo">Listo{esZip ? ' · varios archivos en un ZIP' : ''}</p>
        <p className="resultado__detalle">
          {resultado.nombre} · {resumenResultado(resultado, herramientaActual?.id === 'comprimir')}
        </p>
        {resultado.aviso && <p className="resultado__aviso">{resultado.aviso}</p>}
      </div>
      <div className="resultado__acciones">
        <Boton ref={descargar} variante="primario" icono="ui-descargar" onClick={() => descargarBlob(resultado.blob, resultado.nombre)}>
          Descargar
        </Boton>
        <BotonCompartir resultado={resultado} />
        {onOtroArchivo ? (
          <>
            <Boton onClick={onOtroArchivo}>
              {textoOtro}
            </Boton>
            {onReiniciar && (
              <Boton variante="texto" onClick={onReiniciar}>
                Empezar de cero
              </Boton>
            )}
          </>
        ) : (
          onReiniciar && (
            <Boton onClick={onReiniciar}>
              Empezar de cero
            </Boton>
          )
        )}
      </div>
      <SeguirCon resultado={resultado} />
    </Ficha>
  )
}
