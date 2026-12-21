import { useInstalacion } from '../logica/instalar.js'
import Icono from './Icono.jsx'

// Oferta discreta para tener PDFLITE con su icono y su propia ventana.
export default function InstalarApp() {
  const { modo, instalar } = useInstalacion()
  if (!modo) return null
  return (
    <div className="instalar">
      {modo === 'boton' ? (
        <>
          <button type="button" className="boton boton--secundario" onClick={instalar}>
            <Icono nombre="ui-descargar" /> Instalar PDFLITE
          </button>
          <p>Tendrás su icono y su propia ventana. Necesita conexión con el servidor.</p>
        </>
      ) : (
        <p>
          <b>Instálala en tu iPhone o iPad:</b> pulsa Compartir en el navegador y elige «Agregar a inicio». La primera vez puede pedirte entrar de nuevo.
        </p>
      )}
    </div>
  )
}
