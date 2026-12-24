import { tamanoLegible } from '../logica/formato'
import NombreArchivo from './NombreArchivo'
import { Boton, Ficha } from '../ui'

// Barra del documento que esta en el banco: sustituye a la zona de subida en
// cuanto hay archivo. "Cambiar archivo" vuelve a la zona de subida.
// `restringido`: se abre sin contrasena, pero su autor limito lo que se puede hacer.
interface Props {
  archivo: File
  paginas?: number | null
  onCambiar?: (() => void) | null
  etiqueta?: string
  restringido?: boolean
}

export default function ArchivoElegido({ archivo, paginas, onCambiar, etiqueta = 'Cambiar archivo', restringido = false }: Props) {
  const barra = (
    <Ficha variante="elegido" className="archivo-elegido--fila">
      <span>
        <b><NombreArchivo nombre={archivo.name} /></b>
        {paginas ? ` · ${paginas} página${paginas === 1 ? '' : 's'}` : ''} · {tamanoLegible(archivo.size)}
      </span>
      {onCambiar && (
        <Boton variante="texto" onClick={onCambiar}>
          {etiqueta}
        </Boton>
      )}
    </Ficha>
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
