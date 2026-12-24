import type { HTMLAttributes } from 'react'

const CLASES = {
  fila: 'ficha-archivo', // un archivo de una lista
  elegido: 'archivo-elegido', // el documento que esta en el banco
  resultado: 'resultado', // lo que se acaba de crear
}

export interface FichaProps extends Omit<HTMLAttributes<HTMLDivElement>, 'style'> {
  variante: keyof typeof CLASES
  estado?: 'revisando' | 'ok' | 'protegido' | 'danado' | 'listo' | 'procesando' | 'error' | 'omitido'
}

// Papel blanco sobre el banco.
export function Ficha({ variante, estado, className = '', ...resto }: FichaProps) {
  const clases = [CLASES[variante], estado && `ficha-archivo--${estado}`, className]
  return <div className={clases.filter(Boolean).join(' ')} {...resto} />
}
