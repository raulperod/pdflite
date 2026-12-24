import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { BotonIcono } from './BotonIcono'
import { Icono } from './Icono'

// Aviso de error, exito o informacion. Un error nuevo recibe el foco: quien usa
// teclado o lector de pantalla no se queda perdido cuando el boton que pulso desaparece.
const ICONOS = { error: 'ui-alerta', exito: 'ui-hecho', info: 'info' } as const

interface Props {
  tipo?: keyof typeof ICONOS
  children?: ReactNode
  onCerrar?: (() => void) | null
  accion?: { texto: string; onClick: () => void } | null
  enfocar?: boolean
}

export function Alerta({ tipo = 'info', children, onCerrar, accion = null, enfocar = tipo === 'error' }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (children && enfocar) ref.current?.focus()
  }, [children, enfocar])

  if (!children) return null
  return (
    <div ref={ref} tabIndex={-1} className={`alerta alerta--${tipo}`} role={tipo === 'error' ? 'alert' : 'status'}>
      <Icono nombre={ICONOS[tipo]} className="alerta__icono" />
      <span className="alerta__texto">
        {children}
        {accion && (
          <button type="button" className="alerta__accion" onClick={accion.onClick}>
            {accion.texto}
          </button>
        )}
      </span>
      {onCerrar && (
        <BotonIcono icono="ui-cerrar" etiqueta="Cerrar aviso" className="alerta__cerrar" onClick={onCerrar} />
      )}
    </div>
  )
}
