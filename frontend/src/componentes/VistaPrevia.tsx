import { useEffect, useState } from 'react'
import type { Valores } from '../tipos/herramientas'
import type { Miniatura } from '../tipos/servidor'

// Vista aproximada de la primera pagina con la marca de agua o el numero
// encima, para decidir posicion, tamano e intensidad sin procesar a ciegas.
// Reproduce la geometria del servidor (marca_agua.py / numeros_pagina.py):
// ancla con margen en puntos, texto centrado en el ancla, giro antihorario y
// la marca desplazada para que no se salga de la hoja.
const MARGEN = { marca: 28, numero: 22 }

function dentro(centro: number, medio: number, lado: number, margen: number) {
  const minimo = margen + medio
  const maximo = lado - margen - medio
  return minimo > maximo ? lado / 2 : Math.min(Math.max(centro, minimo), maximo)
}

function colocar(posicion: string, ancho: number, alto: number, margen: number, medioX: number, medioY: number) {
  const [v, h] = (posicion === 'centro' ? ['centro', 'centro'] : posicion.split('-')) as ['superior' | 'centro' | 'inferior', 'izquierda' | 'centro' | 'derecha']
  const x = { izquierda: margen, centro: ancho / 2, derecha: ancho - margen }[h]
  const y = { superior: margen, centro: alto / 2, inferior: alto - margen }[v] // desde arriba
  return {
    left: `${(dentro(x, medioX, ancho, margen) / ancho) * 100}%`,
    top: `${(dentro(y, medioY, alto, margen) / alto) * 100}%`,
  }
}

// Semitamano del texto girado, en puntos (como semitamano_texto del servidor).
let lienzo: CanvasRenderingContext2D | null = null
function semitamano(texto: string, negrita: boolean, tamano: number, rotacion = 0): [number, number] {
  lienzo ??= document.createElement('canvas').getContext?.('2d') ?? null
  let ancho = texto.length * tamano * 0.6 // estimacion si no hay canvas
  if (lienzo) {
    lienzo.font = `${negrita ? 700 : 400} ${tamano}px Helvetica, Arial, sans-serif`
    ancho = lienzo.measureText(texto).width || ancho
  }
  const mw = ancho / 2
  const mh = tamano * 0.4
  const rad = (rotacion * Math.PI) / 180
  const c = Math.abs(Math.cos(rad))
  const sn = Math.abs(Math.sin(rad))
  return [mw * c + mh * sn, mw * sn + mh * c]
}

function textoNumero({ formato, inicio, prefijo, cifras, sufijo }: Valores, total: number) {
  const n = inicio === '' ? 1 : Number(inicio) || 0 // vacio, el servidor empieza en 1
  if (formato === 'folio') {
    const signo = n < 0 ? '-' : ''
    return `${prefijo}${signo}${String(Math.abs(n)).padStart((Number(cifras) || 1) - signo.length, '0')}${sufijo}`
  }
  return String(formato || '{n}').replace('{n}', String(n)).replace('{total}', String(n + total - 1))
}

interface Props {
  tipo: 'marca' | 'numero'
  pagina: Miniatura | null
  valores: Valores
  total: number
}

export default function VistaPrevia({ tipo, pagina, valores, total }: Props) {
  const imagenMarca = tipo === 'marca' && valores.tipo === 'imagen' && valores.imagen instanceof File ? valores.imagen : null
  const [urlImagen, setUrlImagen] = useState<string | null>(null)
  const [proporcionLogo, setProporcionLogo] = useState(1) // alto / ancho de la imagen
  useEffect(() => {
    if (!imagenMarca) return setUrlImagen(null)
    const url = URL.createObjectURL(imagenMarca)
    setUrlImagen(url)
    return () => URL.revokeObjectURL(url)
  }, [imagenMarca])

  if (!pagina) return null
  const ancho = pagina.ancho_pt || 595
  const alto = pagina.alto_pt || 842
  const posicion = String(valores.posicion || 'centro')
  const texto = String(valores.texto ?? '')
  const color = String(valores.color ?? '')
  const opacidad = Number(valores.opacidad ?? 1)
  const sitio = (mx: number, my: number) => colocar(posicion, ancho, alto, MARGEN[tipo], mx, my)
  // Tamano relativo al ancho de la hoja (cqw = 1 % del ancho del contenedor).
  const letra = (pt: unknown) => `${(Number(pt) / ancho) * 100}cqw`

  let encima = null
  let pie = 'Así quedará la página 1 (vista aproximada)'
  if (tipo === 'numero') {
    const numero = textoNumero(valores, total)
    const pos = sitio(...semitamano(numero, false, Number(valores.tamano_fuente)))
    pie = `El número irá donde está el círculo: «${numero}» (vista aproximada)`
    // A este tamaño el numero real es diminuto: un circulo marca el sitio.
    encima = (
      <>
        <span className="vista-previa__sitio" style={pos} aria-hidden="true" />
        <span className="vista-previa__texto vista-previa__texto--numero" style={{ ...pos, fontSize: letra(valores.tamano_fuente), color }}>
          {numero}
        </span>
      </>
    )
  } else if (valores.tipo === 'imagen') {
    const medio = (ancho * Number(valores.escala_imagen)) / 2
    const pos = sitio(medio, medio * proporcionLogo)
    encima = urlImagen && (
      <img
        className="vista-previa__logo"
        src={urlImagen}
        alt=""
        onLoad={(e) => e.currentTarget.naturalWidth && setProporcionLogo(e.currentTarget.naturalHeight / e.currentTarget.naturalWidth)}
        style={{ ...pos, width: `${Number(valores.escala_imagen) * 100}%`, opacity: opacidad }} />
    )
  } else if (texto) {
    const pos = sitio(...semitamano(texto, true, Number(valores.tamano_fuente), Number(valores.rotacion) || 0))
    encima = (
      <span
        className="vista-previa__texto"
        style={{
          ...pos,
          fontSize: letra(valores.tamano_fuente),
          color,
          opacity: opacidad,
          transform: `translate(-50%, -50%) rotate(${-Number(valores.rotacion) || 0}deg)`,
        }}
      >
        {texto}
      </span>
    )
  }

  return (
    <figure className="vista-previa">
      <div className="vista-previa__hoja" style={{ aspectRatio: `${ancho} / ${alto}` }}>
        <img className="vista-previa__pagina" src={pagina.imagen} alt="" />
        {encima}
      </div>
      <figcaption>{pie}</figcaption>
    </figure>
  )
}
