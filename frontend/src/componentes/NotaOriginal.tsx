// Tranquilidad antes de una accion que suena destructiva (eliminar, comprimir,
// proteger...): el documento original nunca se toca.
export default function NotaOriginal({ texto = 'Tu archivo original no cambia: descargarás una copia nueva.' }: { texto?: string }) {
  return <p className="nota-original">{texto}</p>
}
