import type { ReactNode } from 'react'

export interface Opcion<V extends string | number = string> {
  valor: V
  etiqueta: string
}

// Lo que rodea a cualquier control: su nombre, la ayuda y el error.
export interface Etiquetado {
  id: string
  etiqueta: ReactNode
  ayuda?: ReactNode
  error?: ReactNode
  requerido?: boolean
}

// Lo que el control tiene que llevar para que un lector de pantalla los lea juntos.
interface Atributos {
  id: string
  'aria-describedby'?: string
  'aria-invalid'?: true
}

export function Campo({ id, etiqueta, ayuda, error, requerido = false, children }: Etiquetado & { children: (a: Atributos) => ReactNode }) {
  const descripcion = [ayuda && `${id}-ayuda`, error && `${id}-error`].filter(Boolean).join(' ')
  return (
    <div className="campo">
      <label className="campo__etiqueta" htmlFor={id}>
        {etiqueta}
        {requerido && <span className="campo__req"> *</span>}
      </label>
      {children({ id, 'aria-describedby': descripcion || undefined, 'aria-invalid': error ? true : undefined })}
      {ayuda && <p className="campo__ayuda" id={`${id}-ayuda`}>{ayuda}</p>}
      {error && <p className="campo__error" id={`${id}-error`}>{error}</p>}
    </div>
  )
}
