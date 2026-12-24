import Segmentos from './Segmentos.jsx'
import CampoClave from './CampoClave.jsx'
import SelectorPosicion from './SelectorPosicion.jsx'
import { numeroLegible } from '../logica/formato.js'

// Renderiza un campo de formulario segun su configuracion (tipo).
export default function CampoOpcion({ campo, valor, onCambio }) {
  const { nombre, etiqueta, tipo, ayuda } = campo
  const id = `campo-${nombre}`

  function comun(extra = {}) {
    return {
      id,
      value: valor ?? '',
      onChange: (e) => onCambio(nombre, e.target.value),
      ...extra,
    }
  }

  let control
  switch (tipo) {
    case 'posicion':
      return (
        <SelectorPosicion etiqueta={etiqueta} nombre={id} opciones={campo.opciones} valor={valor} ayuda={ayuda} onCambio={(v) => onCambio(nombre, v)} />
      )
    case 'select':
      if (campo.opciones.length <= 3 || campo.aLaVista) {
        return (
          <Segmentos etiqueta={etiqueta} nombre={id} opciones={campo.opciones} valor={valor} ayuda={ayuda} onCambio={(v) => onCambio(nombre, v)} />
        )
      }
      control = (
        <select className="control" {...comun()}>
          {campo.opciones.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.etiqueta}
            </option>
          ))}
        </select>
      )
      break
    case 'number':
      control = (
        <input
          className="control"
          type="number"
          min={campo.min}
          max={campo.max}
          {...comun()}
        />
      )
      break
    case 'cantidad': // numero con unidad y valores habituales a un toque
      control = (
        <div className="control-cantidad">
          <input className="control" type="number" min={campo.min} max={campo.max} step="any" {...comun()} />
          <span aria-hidden="true">{campo.unidad}</span>
          {campo.habituales.map((v) => (
            <button key={v} type="button" className="boton boton--secundario" onClick={() => onCambio(nombre, v)}>
              {numeroLegible(v)} {campo.unidad}
            </button>
          ))}
        </div>
      )
      break
    case 'password':
      return (
        <CampoClave id={id} etiqueta={etiqueta} valor={valor} ayuda={ayuda} requerido={campo.requerido} onCambio={(v) => onCambio(nombre, v)} />
      )
    case 'color':
      control = (
        <div className="control-color">
          <input className="control--color" type="color" {...comun()} />
        </div>
      )
      break
    case 'range':
      control = (
        <div className="control-range">
          <input
            type="range"
            min={campo.min}
            max={campo.max}
            step={campo.paso ?? 1}
            {...comun()}
          />
          <span className="control-range__valor">{numeroLegible(valor)}</span>
        </div>
      )
      break
    case 'archivo-imagen':
      control = (
        <label className="control-archivo">
          <input
            id={id}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => onCambio(nombre, e.target.files[0] || null)}
          />
          <span className="boton boton--secundario" aria-hidden="true">{valor ? 'Cambiar imagen' : 'Elegir imagen'}</span>
          <span className="control-archivo__nombre">{valor ? valor.name : 'Ninguna elegida (JPG, PNG o WEBP)'}</span>
        </label>
      )
      break
    default: // text
      control = (
        <input className="control" type="text" placeholder={campo.placeholder} maxLength={campo.maximo} {...comun()} />
      )
  }

  return (
    <div className="campo">
      <label className="campo__etiqueta" htmlFor={id}>
        {etiqueta}
        {campo.requerido && <span className="campo__req"> *</span>}
      </label>
      {control}
      {ayuda && <p className="campo__ayuda">{ayuda}</p>}
    </div>
  )
}
