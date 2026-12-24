import { useContext, useEffect, useRef } from 'react'
import { ZonaSubida } from '../ui'
import { HerramientaContexto, useTrabajos } from '../trabajos'

// Zona de subida con arrastrar y soltar (drag & drop) + selector de archivos.
// Controlado: informa de los File seleccionados via onSeleccion.
// En pantallas tactiles no se "hace clic" ni se "suelta": se toca.
const tactil = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches

interface Props {
  acepta?: 'pdf' | 'imagen'
  multiple?: boolean
  onSeleccion: (archivos: File[]) => void
  texto?: string
  compacto?: boolean // version reducida: "Añadir más" cuando ya hay archivos
  enfocar?: boolean // al volver a la zona de subida tras un resultado o un error
}

const ACEPTA = {
  pdf: { attr: 'application/pdf,.pdf', etiqueta: 'PDF' },
  imagen: { attr: 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp', etiqueta: 'JPG, PNG o WEBP' },
}

export default function SubirArchivos({
  acepta = 'pdf',
  multiple = false,
  onSeleccion,
  texto,
  compacto = false,
  enfocar = false,
}: Props) {
  const zonaRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (enfocar) zonaRef.current?.focus()
  }, [enfocar])
  // Se llego con «Seguir con este PDF»: el archivo ya esta elegido.
  const { tomarPendiente, entregas } = useTrabajos()
  const herramienta = useContext(HerramientaContexto)
  useEffect(() => {
    const archivo = acepta === 'pdf' ? tomarPendiente(herramienta) : null
    if (archivo) onSeleccion([archivo])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entregas])
  const cfg = ACEPTA[acepta]

  return (
    <ZonaSubida
      ref={zonaRef}
      acepta={cfg.attr}
      multiple={multiple}
      compacta={compacto}
      onArchivos={onSeleccion}
      titulo={texto ||
        (tactil()
          ? `Toca aquí para elegir ${multiple ? 'los archivos' : 'el archivo'}`
          : `Suelta ${multiple ? 'los archivos' : 'el archivo'} aquí o haz clic para elegir`)}
      detalle={!compacto && `Formatos: ${cfg.etiqueta} · Tus archivos se procesan en este servidor y no salen de tu organización.`}
    />
  )
}
