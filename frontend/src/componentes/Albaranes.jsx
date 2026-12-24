import { descargarBlob } from '../api'
import { useTrabajos } from '../trabajos.jsx'
import { resumenResultado } from '../logica/formato.js'
import BotonCompartir from './BotonCompartir.jsx'
import SeguirCon from './SeguirCon.jsx'

// Trabajos terminados de esta sesion: quedan a la vista hasta que se descargan.
export default function Albaranes() {
  const { trabajos, marcarDescargado } = useTrabajos()

  return (
    <aside className="albaranes" aria-labelledby="albaranes-titulo">
      <h2 id="albaranes-titulo" className="albaranes__titulo">Tus resultados</h2>
      {trabajos.length === 0 ? (
        <p className="albaranes__vacio">Aquí quedará cada resultado que generes, listo para descargarlo otra vez.</p>
      ) : (
        <ul className="albaranes__lista">
          {trabajos.map((t) => (
            <li key={t.id} className={`albaran ${t.descargado ? '' : 'albaran--nuevo'}`}>
              <span className="albaran__archivo">{t.nombre}</span>
              <span className="albaran__datos">
                {t.herramienta} · {resumenResultado(t, t.herramientaId === 'comprimir')}
              </span>
              {t.aviso && <span className="albaran__datos">{t.aviso}</span>}
              <span className="albaran__acciones">
                <button
                  type="button"
                  className="albaran__descargar"
                  aria-label={`Descargar ${t.nombre}`}
                  onClick={() => {
                    descargarBlob(t.blob, t.nombre)
                    marcarDescargado(t.id)
                  }}
                >
                  Descargar
                </button>
                <BotonCompartir
                  resultado={t}
                  className="albaran__descargar"
                  etiqueta={`Compartir ${t.nombre}`}
                  onHecho={() => marcarDescargado(t.id)}
                />
              </span>
              <SeguirCon resultado={t} className="albaran__descargar" texto="Seguir con él" etiqueta={`Seguir con ${t.nombre}`} />
            </li>
          ))}
        </ul>
      )}
      <p className="albaranes__nota">
        Esta lista dura mientras tengas la página abierta. Descarga lo que quieras conservar.
      </p>
    </aside>
  )
}
