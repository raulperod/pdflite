import { Clave, Color, Deslizador, ElegirArchivo, Entrada, Lista, Segmentos } from '../ui'
import SelectorPosicion from './SelectorPosicion'
import { numeroLegible } from '../logica/formato'
import type { Campo, Valor } from '../tipos/herramientas'

// Elige la pieza del ui-kit para un campo de una herramienta, segun su tipo.
interface Props {
  campo: Campo
  valor: Valor | undefined
  onCambio: (nombre: string, valor: Valor) => void
}

export default function CampoOpcion({ campo, valor, onCambio }: Props) {
  const { nombre, etiqueta, ayuda, requerido } = campo
  const id = `campo-${nombre}`
  const cambiar = (v: Valor) => onCambio(nombre, v)
  // El campo archivo-imagen guarda un File; los demas, texto o numero.
  const escrito = typeof valor === 'number' ? valor : String(valor ?? '')
  const comun = { id, etiqueta, ayuda, requerido, valor: escrito, onCambio: cambiar }
  const elegir = { etiqueta, ayuda, nombre: id, valor: String(escrito), onCambio: cambiar }

  switch (campo.tipo) {
    case 'posicion':
      return <SelectorPosicion {...elegir} opciones={campo.opciones} />
    case 'select':
      if (campo.opciones.length <= 3 || campo.aLaVista) return <Segmentos {...elegir} opciones={campo.opciones} />
      return <Lista {...comun} valor={String(escrito)} opciones={campo.opciones} />
    case 'number':
      return <Entrada {...comun} type="number" min={campo.min} max={campo.max} />
    case 'cantidad': // numero con unidad y valores habituales a un toque
      return <Entrada {...comun} type="number" min={campo.min} max={campo.max} step="any" unidad={campo.unidad} habituales={campo.habituales} />
    case 'password':
      return <Clave {...comun} valor={String(escrito)} />
    case 'color':
      return <Color {...comun} valor={String(escrito)} />
    case 'range':
      return <Deslizador {...comun} min={campo.min} max={campo.max} paso={campo.paso} lectura={numeroLegible(valor)} />
    case 'archivo-imagen':
      return (
        <ElegirArchivo
          id={id}
          etiqueta={etiqueta}
          ayuda={ayuda}
          requerido={requerido}
          archivo={valor instanceof File ? valor : null}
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
