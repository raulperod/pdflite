import { tamanoLegible } from '../logica/formato.js'
import NombreArchivo from './NombreArchivo.jsx'

// Barra del documento que esta en el banco: sustituye a la zona de subida en
// cuanto hay archivo. "Cambiar archivo" vuelve a la zona de subida.
// `restringido`: se abre sin contrasena, pero su autor limito lo que se puede hacer.
export default function ArchivoElegido({ archivo, paginas, onCambiar, etiqueta = 'Cambiar archivo', restringido = false }) {
  const barra = (
    <p className="archivo-elegido archivo-elegido--fila">
      <span>
        <b><NombreArchivo nombre={archivo.name} /></b>
        {paginas ? ` · ${paginas} página${paginas === 1 ? '' : 's'}` : ''} · {tamanoLegible(archivo.size)}
      </span>
      {onCambiar && (
        <button type="button" className="boton boton--texto" onClick={onCambiar}>
          {etiqueta}
        </button>
      )}
    </p>
  )
  if (!restringido) return barra
  return (
    <>
      {barra}
      <p className="campo__ayuda" role="status">
        Este PDF tiene restricciones de su autor (por ejemplo, no imprimir o no editar). El resultado no las llevará.
      </p>
    </>
  )
}
