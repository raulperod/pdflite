import Cargando from './Cargando.jsx'
import Alerta from './Alerta.jsx'
import CampoClave from './CampoClave.jsx'

// Estado mientras se abre un PDF para ver sus paginas: cargando, contrasena
// (solo si el PDF la necesita) o error con salida para elegir otro archivo.
export default function AperturaPdf({ cargando, pideClave, clave, onClave, error, onCerrarError, onReintentar, onOtroArchivo, idClave }) {
  if (cargando) return <Cargando mensaje="Abriendo el documento…" />
  return (
    <>
      {pideClave && (
        <>
          <CampoClave
            id={idClave}
            etiqueta="Contraseña de este PDF"
            ayuda="Este PDF está protegido. Escribe su contraseña para ver sus páginas."
            valor={clave}
            onCambio={onClave}
            autoFocus
          />
          <button type="button" className="boton boton--primario boton--ancho" onClick={onReintentar} disabled={!clave}>
            Abrir el documento
          </button>
        </>
      )}
      <Alerta
        tipo="error"
        onCerrar={onCerrarError}
        accion={!pideClave ? { texto: 'Elegir otro archivo', onClick: onOtroArchivo } : null}
      >
        {error}
      </Alerta>
    </>
  )
}
