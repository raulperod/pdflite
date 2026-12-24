import { forwardRef, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Icono } from './Icono'

interface Props {
  acepta: string
  titulo: ReactNode
  detalle?: ReactNode
  multiple?: boolean
  compacta?: boolean // «Añadir más», cuando ya hay archivos
  onArchivos: (archivos: File[]) => void
}

// Zona de subida: soltar los archivos encima, o pulsar para elegirlos.
export const ZonaSubida = forwardRef<HTMLDivElement, Props>(function ZonaSubida({ acepta, titulo, detalle, multiple = false, compacta = false, onArchivos }, ref) {
  const entrada = useRef<HTMLInputElement>(null)
  const [arrastrando, setArrastrando] = useState(false)

  function entregar(lista: FileList | null) {
    const archivos = Array.from(lista ?? [])
    if (archivos.length) onArchivos(multiple ? archivos : archivos.slice(0, 1))
  }

  return (
    <div
      ref={ref}
      className={`dropzone ${compacta ? 'dropzone--compacta' : ''} ${arrastrando ? 'dropzone--activa' : ''}`}
      onClick={() => entrada.current?.click()}
      onDragOver={(e) => {
        e.preventDefault()
        setArrastrando(true)
      }}
      onDragLeave={() => setArrastrando(false)}
      onDrop={(e) => {
        e.preventDefault()
        setArrastrando(false)
        entregar(e.dataTransfer.files)
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault() // Espacio no debe desplazar la pagina
          entrada.current?.click()
        }
      }}
    >
      <Icono nombre="ui-subir" className="dropzone__icono" />
      <p className="dropzone__titulo">{titulo}</p>
      {detalle && <p className="dropzone__sub">{detalle}</p>}
      <input
        ref={entrada}
        type="file"
        accept={acepta}
        multiple={multiple}
        hidden
        onChange={(e) => {
          entregar(e.target.files)
          e.target.value = '' // permite volver a elegir el mismo archivo
        }}
      />
    </div>
  )
})
