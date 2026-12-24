import { useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'

// Miniatura de una hoja suelta sobre el banco.
// - La hoja se apoya en la base del cuadrado y queda centrada sobre su numero.
// - Al girar, gira la propia hoja sobre su centro; el envoltorio toma la forma
//   girada (vertical <-> apaisada) para que siga apoyada en la misma linea.
// - La sombra de papel va en el envoltorio, que no gira: la luz siempre viene
//   de arriba, sea cual sea el angulo.
const PROPORCION_A4 = 210 / 297

export default function HojaMiniatura({ src, alt, angulo = 0, children }: { src: string; alt: string; angulo?: number; children?: ReactNode }) {
  const [proporcion, setProporcion] = useState(PROPORCION_A4) // ancho / alto real
  const cuarto = angulo % 180 !== 0
  const girada = cuarto ? 1 / proporcion : proporcion // proporcion ya girada

  const hoja = {
    aspectRatio: String(girada),
    ...(girada >= 1 ? { width: '100%' } : { height: '100%' }),
  }
  // En un cuarto de vuelta la imagen se dibuja con los lados intercambiados y se gira.
  const imagen = cuarto
    ? { width: `${100 / girada}%`, height: `${100 * girada}%`, '--giro': `${angulo}deg` }
    : { width: '100%', height: '100%', '--giro': `${angulo}deg` }

  return (
    <span className="visor">
      <span className="visor__hoja" style={hoja}>
        {/* Solo el papel lleva sombra; los controles hijos quedan fuera de ella */}
        <span className="visor__papel">
          <img
            src={src}
            alt={alt}
            draggable={false}
            style={imagen as CSSProperties}
            onLoad={(e) => {
              const { naturalWidth: w, naturalHeight: h } = e.currentTarget
              if (w && h) setProporcion(w / h)
            }}
          />
        </span>
        {children}
      </span>
    </span>
  )
}
