import { useState } from 'react'

// Campo de contrasena con boton "Mostrar": permite comprobar lo escrito antes de
// cifrar o abrir un PDF.
export default function CampoClave({ id, etiqueta, valor, onCambio, ayuda, requerido = false, autoFocus = false }) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="campo">
      <label className="campo__etiqueta" htmlFor={id}>
        {etiqueta}
        {requerido && <span className="campo__req"> *</span>}
      </label>
      <div className="control-clave">
        <input
          id={id}
          className="control"
          type={visible ? 'text' : 'password'}
          autoComplete="off"
          spellCheck={false}
          autoFocus={autoFocus}
          value={valor ?? ''}
          onChange={(e) => onCambio(e.target.value)}
          aria-describedby={ayuda ? `${id}-ayuda` : undefined}
        />
        <button type="button" className="boton boton--secundario control-clave__ver" aria-pressed={visible} onClick={() => setVisible((v) => !v)}>
          {visible ? 'Ocultar' : 'Mostrar'}
        </button>
      </div>
      {ayuda && <p className="campo__ayuda" id={`${id}-ayuda`}>{ayuda}</p>}
    </div>
  )
}
