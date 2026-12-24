import { Clave, Color, Deslizador, ElegirArchivo, Entrada, Lista, Segmentos } from '../ui'
import SelectorPosicion from './SelectorPosicion'
import { numeroLegible } from '../logica/formato'

// Elige la pieza del ui-kit para un campo de una herramienta, segun su tipo.
export default function CampoOpcion({ campo, valor, onCambio }) {
  const { nombre, etiqueta, tipo, ayuda, requerido } = campo
  const id = `campo-${nombre}`
  const cambiar = (v) => onCambio(nombre, v)
  const comun = { id, etiqueta, ayuda, requerido, valor: valor ?? '', onCambio: cambiar }
  const elegir = { etiqueta, ayuda, nombre: id, opciones: campo.opciones, valor, onCambio: cambiar }

  switch (tipo) {
    case 'posicion':
      return <SelectorPosicion {...elegir} />
    case 'select':
      if (campo.opciones.length <= 3 || campo.aLaVista) return <Segmentos {...elegir} />
      return <Lista {...comun} opciones={campo.opciones} />
    case 'number':
      return <Entrada {...comun} type="number" min={campo.min} max={campo.max} />
    case 'cantidad': // numero con unidad y valores habituales a un toque
      return <Entrada {...comun} type="number" min={campo.min} max={campo.max} step="any" unidad={campo.unidad} habituales={campo.habituales} />
    case 'password':
      return <Clave {...comun} />
    case 'color':
      return <Color {...comun} />
    case 'range':
      return <Deslizador {...comun} min={campo.min} max={campo.max} paso={campo.paso} lectura={numeroLegible(valor)} />
    case 'archivo-imagen':
      return (
        <ElegirArchivo
          id={id}
          etiqueta={etiqueta}
          ayuda={ayuda}
          requerido={requerido}
          archivo={valor}
          acepta="image/png,image/jpeg,image/webp"
          cosa="imagen"
          vacio="Ninguna elegida (JPG, PNG o WEBP)"
          onCambio={cambiar}
        />
      )
    default: // text
      return <Entrada {...comun} type="text" placeholder={campo.placeholder} maxLength={campo.maximo} />
  }
}
