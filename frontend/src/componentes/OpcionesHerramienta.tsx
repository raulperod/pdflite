import CampoOpcion from './CampoOpcion'
import VistaPrevia from './VistaPrevia'
import type { Campo, Herramienta, Valor, Valores } from '../tipos/herramientas'
import type { Miniatura } from '../tipos/servidor'

// Opciones de una herramienta: a la vista las basicas, el resto en "Más opciones",
// y al lado la primera pagina con el cambio si la herramienta tiene vista previa.
interface Props {
  herramienta: Herramienta
  visibles: Campo[]
  valores: Valores
  onCambio: (nombre: string, valor: Valor) => void
  primera?: Miniatura | null
  total?: number | null
}

export default function OpcionesHerramienta({ herramienta, visibles, valores, onCambio, primera, total }: Props) {
  const basicos = visibles.filter((c) => !c.avanzado)
  const avanzados = visibles.filter((c) => c.avanzado)
  const pintar = (c: Campo) => <CampoOpcion key={c.nombre} campo={c} valor={valores[c.nombre]} onCambio={onCambio} />
  if (!basicos.length && !herramienta.vistaPrevia) return null

  return (
    <div className={herramienta.vistaPrevia && primera ? 'con-vista-previa' : undefined}>
      <div className="formulario__opciones">
        {basicos.length > 0 && <div className="campos">{basicos.map(pintar)}</div>}
        {avanzados.length > 0 && (
          <details className="mas-opciones">
            <summary>Más opciones</summary>
            <div className="campos">{avanzados.map(pintar)}</div>
          </details>
        )}
      </div>
      {herramienta.vistaPrevia && primera && (
        <VistaPrevia tipo={herramienta.vistaPrevia} pagina={primera} valores={valores} total={total || 1} />
      )}
    </div>
  )
}
