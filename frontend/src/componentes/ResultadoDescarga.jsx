import { useEffect, useRef } from 'react'
import { descargarBlob } from '../api'
import { useTrabajos } from '../trabajos.jsx'
import Icono from './Icono.jsx'
import BotonCompartir from './BotonCompartir.jsx'
import SeguirCon from './SeguirCon.jsx'
import { resumenResultado } from '../logica/formato.js'

// Resultado listo para descargar. Ademas lo deja como albaran en el banco.
// Al aparecer, el foco va a "Descargar" (el boton pulsado ya no existe).
// - onOtroArchivo: repetir la misma operacion con otro archivo (conserva las opciones).
// - onReiniciar: empezar de cero.
export { tamanoLegible } from '../logica/formato.js'

export default function ResultadoDescarga({ resultado, onReiniciar, onOtroArchivo, textoOtro = 'Hacer lo mismo con otro archivo' }) {
  const { registrar, herramientaActual } = useTrabajos()
  const descargar = useRef(null)

  useEffect(() => {
    if (resultado) registrar(resultado)
  }, [resultado, registrar])

  useEffect(() => {
    if (resultado) descargar.current?.focus()
  }, [resultado])

  if (!resultado) return null
  const esZip = resultado.tipo.includes('zip')
  return (
    <div className="resultado" role="status">
      <Icono nombre="ui-hecho" className="resultado__icono" />
      <div className="resultado__texto">
        <p className="resultado__titulo">Listo{esZip ? ' · varios archivos en un ZIP' : ''}</p>
        <p className="resultado__detalle">
          {resultado.nombre} · {resumenResultado(resultado, herramientaActual?.id === 'comprimir')}
        </p>
        {resultado.aviso && <p className="resultado__aviso">{resultado.aviso}</p>}
      </div>
      <div className="resultado__acciones">
        <button type="button" ref={descargar} className="boton boton--primario" onClick={() => descargarBlob(resultado.blob, resultado.nombre)}>
          <Icono nombre="ui-descargar" /> Descargar
        </button>
        <BotonCompartir resultado={resultado} className="boton boton--secundario" />
        {onOtroArchivo ? (
          <>
            <button type="button" className="boton boton--secundario" onClick={onOtroArchivo}>
              {textoOtro}
            </button>
            {onReiniciar && (
              <button type="button" className="boton boton--texto" onClick={onReiniciar}>
                Empezar de cero
              </button>
            )}
          </>
        ) : (
          onReiniciar && (
            <button type="button" className="boton boton--secundario" onClick={onReiniciar}>
              Empezar de cero
            </button>
          )
        )}
      </div>
      <SeguirCon resultado={resultado} />
    </div>
  )
}
