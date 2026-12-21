import { useEffect, useRef } from 'react'
import Icono from './Icono.jsx'

// Aviso de error, exito o informacion. Un error nuevo recibe el foco: quien usa
// teclado o lector de pantalla no se queda perdido cuando el boton que pulso desaparece.
const ICONOS = { error: 'ui-alerta', exito: 'ui-hecho', info: 'info' }

export default function Alerta({ tipo = 'info', children, onCerrar, accion = null, enfocar = tipo === 'error' }) {
  const ref = useRef(null)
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
        <button type="button" className="alerta__cerrar" onClick={onCerrar} aria-label="Cerrar aviso">
          <Icono nombre="ui-cerrar" />
        </button>
      )}
    </div>
  )
}
