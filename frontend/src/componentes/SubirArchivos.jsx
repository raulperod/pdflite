import { useContext, useEffect, useRef, useState } from 'react'
import Icono from './Icono.jsx'
import { HerramientaContexto, useTrabajos } from '../trabajos.jsx'

// Zona de subida con arrastrar y soltar (drag & drop) + selector de archivos.
// Controlado: informa de los File seleccionados via onSeleccion.
// En pantallas tactiles no se "hace clic" ni se "suelta": se toca.
const tactil = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches

const ACEPTA = {
  pdf: { attr: 'application/pdf,.pdf', etiqueta: 'PDF' },
  imagen: { attr: 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp', etiqueta: 'JPG, PNG o WEBP' },
}

export default function SubirArchivos({
  acepta = 'pdf',
  multiple = false,
  onSeleccion,
  texto,
  compacto = false, // version reducida: "Añadir más" cuando ya hay archivos
  enfocar = false, // al volver a la zona de subida tras un resultado o un error
}) {
  const inputRef = useRef(null)
  const zonaRef = useRef(null)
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
  const [arrastrando, setArrastrando] = useState(false)
  const cfg = ACEPTA[acepta] || ACEPTA.pdf

  function manejarArchivos(lista) {
    const archivos = Array.from(lista || [])
    if (!archivos.length) return
    onSeleccion(multiple ? archivos : [archivos[0]])
  }

  return (
    <div
      ref={zonaRef}
      className={`dropzone ${compacto ? 'dropzone--compacta' : ''} ${arrastrando ? 'dropzone--activa' : ''}`}
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => {
        e.preventDefault()
        setArrastrando(true)
      }}
      onDragLeave={() => setArrastrando(false)}
      onDrop={(e) => {
        e.preventDefault()
        setArrastrando(false)
        manejarArchivos(e.dataTransfer.files)
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault() // Espacio no debe desplazar la pagina
          inputRef.current?.click()
        }
      }}
    >
      <Icono nombre="ui-subir" className="dropzone__icono" />
      <p className="dropzone__titulo">
        {texto ||
          (tactil()
            ? `Toca aquí para elegir ${multiple ? 'los archivos' : 'el archivo'}`
            : `Suelta ${multiple ? 'los archivos' : 'el archivo'} aquí o haz clic para elegir`)}
      </p>
      {!compacto && (
        <p className="dropzone__sub">
          Formatos: {cfg.etiqueta} · Tus archivos se procesan en este servidor y no salen de tu organización.
        </p>
      )}
      <input
        ref={inputRef}
        type="file"
        accept={cfg.attr}
        multiple={multiple}
        hidden
        onChange={(e) => {
          manejarArchivos(e.target.files)
          e.target.value = '' // permite volver a elegir el mismo archivo
        }}
      />
    </div>
  )
}
