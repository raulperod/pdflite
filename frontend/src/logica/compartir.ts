import type { Resultado } from '../api'

// Menu de compartir del telefono: guardar en Archivos, enviar por correo...

const comoArchivo = ({ blob, nombre, tipo }: Resultado) => new File([blob], nombre, { type: tipo })

// Solo en pantallas tactiles: en un ordenador basta con descargar.
export function sePuedeCompartir(resultado: Resultado) {
  if (!navigator.share || !navigator.canShare || !window.matchMedia?.('(pointer: coarse)').matches) return false
  return navigator.canShare({ files: [comoArchivo(resultado)] })
}

// true si se compartio, false si la persona cancelo. Otros fallos se lanzan.
export async function compartir(resultado: Resultado) {
  try {
    await navigator.share({ files: [comoArchivo(resultado)] })
    return true
  } catch (err) {
    if ((err as Error | null)?.name === 'AbortError') return false
    throw err
  }
}
