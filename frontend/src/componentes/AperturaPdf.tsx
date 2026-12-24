import { Alerta, Boton, Cargando, Clave } from '../ui'

// Estado mientras se abre un PDF para ver sus paginas: cargando, contrasena
// (solo si el PDF la necesita) o error con salida para elegir otro archivo.
interface Props {
  cargando: boolean
  pideClave: boolean
  clave: string
  onClave: (clave: string) => void
  error: string | null
  onCerrarError: () => void
  onReintentar: () => void
  onOtroArchivo: () => void
  idClave: string
}

export default function AperturaPdf({ cargando, pideClave, clave, onClave, error, onCerrarError, onReintentar, onOtroArchivo, idClave }: Props) {
  if (cargando) return <Cargando mensaje="Abriendo el documento…" />
  return (
    <>
      {pideClave && (
        <>
          <Clave
            id={idClave}
            etiqueta="Contraseña de este PDF"
            ayuda="Este PDF está protegido. Escribe su contraseña para ver sus páginas."
            valor={clave}
            onCambio={onClave}
            autoFocus
          />
          <Boton variante="primario" ancho onClick={onReintentar} disabled={!clave}>
            Abrir el documento
          </Boton>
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
