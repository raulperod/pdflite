import { useState } from 'react'
import { Boton } from './Boton'
import { Campo } from './Campo'
import type { Etiquetado } from './Campo'

// Contrasena con boton «Mostrar»: permite comprobar lo escrito antes de cifrar o
// abrir un PDF.
export function Clave({ valor, onCambio, autoFocus = false, ...campo }: Etiquetado & { valor: string; onCambio: (valor: string) => void; autoFocus?: boolean }) {
  const [visible, setVisible] = useState(false)
  return (
    <Campo {...campo}>
      {(atributos) => (
        <div className="control-clave">
          <input
            {...atributos}
            className="control"
            type={visible ? 'text' : 'password'}
            autoComplete="off"
            spellCheck={false}
            autoFocus={autoFocus}
            value={valor}
            onChange={(e) => onCambio(e.target.value)}
          />
          <Boton className="control-clave__ver" aria-pressed={visible} onClick={() => setVisible((v) => !v)}>
            {visible ? 'Ocultar' : 'Mostrar'}
          </Boton>
        </div>
      )}
    </Campo>
  )
}
