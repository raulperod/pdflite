import type { Punto, Zona } from './zonas'

export interface Firma { blob: Blob; url: string; forma: number }

// La imagen de una firma: dibujada, escrita o sacada de una foto. Todo pasa en el
// navegador; al servidor solo llega con el PDF.

export const TINTAS = [
  { valor: '#14328c', etiqueta: 'Azul' },
  { valor: '#151515', etiqueta: 'Negra' },
]
const LETRA = '"Segoe Script", "Snell Roundhand", "Brush Script MT", "Dancing Script", "Apple Chancery", cursive'
const LADO = 1400
const BLOQUE = 24 // la luz del papel se mide a trozos: una foto siempre tiene sombras

// Vuelve transparente el papel y deja el trazo. Cambia `d` (RGBA) y devuelve la
// caja que ocupa lo que queda, o null si no se distingue una firma.
export function quitarFondo(d: Uint8ClampedArray, ancho: number, alto: number): Zona | null {
  let transparentes = 0
  for (let i = 3; i < d.length; i += 4) if (d[i]! < 128) transparentes += 1
  if (transparentes < (d.length / 4) * 0.05) borrarPapel(d, ancho, alto)

  let x0 = ancho, y0 = alto, x1 = -1, y1 = -1, puntos = 0
  for (let y = 0; y < alto; y++) {
    for (let x = 0; x < ancho; x++) {
      if (d[(y * ancho + x) * 4 + 3]! < 60) continue
      puntos += 1
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }
  // Nada, o casi todo: no es un trazo sobre papel.
  if (!puntos || puntos > ancho * alto * 0.7) return null
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}

function borrarPapel(d: Uint8ClampedArray, ancho: number, alto: number) {
  const luz = new Float32Array(ancho * alto)
  for (let i = 0; i < luz.length; i++) luz[i] = d[i * 4]! * 0.299 + d[i * 4 + 1]! * 0.587 + d[i * 4 + 2]! * 0.114

  // Lo mas claro de cada trozo es papel.
  const cols = Math.ceil(ancho / BLOQUE)
  const filas = Math.ceil(alto / BLOQUE)
  let papel = new Float32Array(cols * filas)
  for (let f = 0; f < filas; f++) {
    for (let c = 0; c < cols; c++) {
      const valores: number[] = []
      for (let y = f * BLOQUE; y < Math.min(alto, (f + 1) * BLOQUE); y += 2) {
        for (let x = c * BLOQUE; x < Math.min(ancho, (c + 1) * BLOQUE); x += 2) valores.push(luz[y * ancho + x]!)
      }
      valores.sort((a, b) => a - b)
      papel[f * cols + c] = valores[Math.floor(valores.length * 0.9)]!
    }
  }
  // Un trozo tapado por un trazo grueso toma la luz de sus vecinos.
  papel = papel.map((_, i) => {
    const f = Math.floor(i / cols)
    const c = i % cols
    let mayor = 0
    for (let a = Math.max(0, f - 1); a <= Math.min(filas - 1, f + 1); a++) {
      for (let b = Math.max(0, c - 1); b <= Math.min(cols - 1, c + 1); b++) mayor = Math.max(mayor, papel[a * cols + b]!)
    }
    return Math.max(papel[i]!, mayor * 0.8)
  })
  const enPapel = (x: number, y: number) => {
    const fx = Math.min(Math.max(x / BLOQUE - 0.5, 0), cols - 1)
    const fy = Math.min(Math.max(y / BLOQUE - 0.5, 0), filas - 1)
    const c = Math.floor(fx), f = Math.floor(fy)
    const c2 = Math.min(c + 1, cols - 1), f2 = Math.min(f + 1, filas - 1)
    const arriba = papel[f * cols + c]! * (1 - fx + c) + papel[f * cols + c2]! * (fx - c)
    const abajo = papel[f2 * cols + c]! * (1 - fx + c) + papel[f2 * cols + c2]! * (fx - c)
    return arriba * (1 - fy + f) + abajo * (fy - f)
  }
  for (let y = 0; y < alto; y++) {
    for (let x = 0; x < ancho; x++) {
      const i = y * ancho + x
      const parte = luz[i]! / Math.max(enPapel(x, y), 1)
      const a = Math.min(Math.max((0.82 - parte) / 0.3, 0), 1)
      // Sin el papel que se mezclaba con ella, la tinta recupera su color.
      if (a > 0) for (let k = 0; k < 3; k++) d[i * 4 + k] = Math.max(0, d[i * 4 + k]! * Math.min(1, 0.6 + 0.4 * (1 - a)))
      d[i * 4 + 3] = Math.round(a * 255)
    }
  }
}

function lienzo(ancho: number, alto: number) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(ancho))
  c.height = Math.max(1, Math.round(alto))
  return c
}

// Recorta a lo dibujado y lo da como PNG: { blob, url, forma } (forma: ancho / alto).
async function terminar(c: HTMLCanvasElement, caja: Zona): Promise<Firma> {
  const margen = 4
  const r = lienzo(caja.w + margen * 2, caja.h + margen * 2)
  r.getContext('2d')!.drawImage(c, caja.x - margen, caja.y - margen, r.width, r.height, 0, 0, r.width, r.height)
  const blob = await new Promise<Blob | null>((listo) => r.toBlob(listo, 'image/png'))
  if (!blob) throw new Error('El navegador no pudo preparar la firma. Prueba de otra manera.')
  return { blob, url: r.toDataURL('image/png'), forma: r.width / r.height }
}

function recortar(c: HTMLCanvasElement, mensaje: string) {
  const g = c.getContext('2d')!
  const imagen = g.getImageData(0, 0, c.width, c.height)
  const caja = quitarFondo(imagen.data, c.width, c.height)
  if (!caja || caja.w < 8) throw new Error(mensaje)
  g.putImageData(imagen, 0, 0)
  return terminar(c, caja)
}

// Dibuja los trazos (listas de puntos) suavizando las esquinas.
export function pintarTrazos(g: CanvasRenderingContext2D, trazos: Punto[][], color: string, grosor: number) {
  g.strokeStyle = g.fillStyle = color
  g.lineWidth = grosor
  g.lineCap = g.lineJoin = 'round'
  for (const t of trazos) {
    g.beginPath()
    if (t.length < 3) {
      g.arc(t[0]!.x, t[0]!.y, grosor / 2, 0, Math.PI * 2)
      g.fill()
      g.beginPath()
    }
    g.moveTo(t[0]!.x, t[0]!.y)
    for (let i = 1; i < t.length - 1; i++) g.quadraticCurveTo(t[i]!.x, t[i]!.y, (t[i]!.x + t[i + 1]!.x) / 2, (t[i]!.y + t[i + 1]!.y) / 2)
    const ultimo = t[t.length - 1]!
    g.lineTo(ultimo.x, ultimo.y)
    g.stroke()
  }
}

export async function firmaDeTrazos(trazos: Punto[][], ancho: number, alto: number, color: string) {
  const f = LADO / ancho
  const c = lienzo(LADO, alto * f)
  pintarTrazos(c.getContext('2d')!, trazos.map((t) => t.map((p) => ({ x: p.x * f, y: p.y * f }))), color, 3 * f)
  return recortar(c, 'Dibuja tu firma en el recuadro.')
}

export async function firmaDeTexto(texto: string, color: string) {
  const medida = lienzo(1, 1).getContext('2d')!
  medida.font = `160px ${LETRA}`
  const f = Math.min(1, LADO / (medida.measureText(texto).width + 160))
  const c = lienzo((medida.measureText(texto).width + 160) * f, 400 * f)
  const g = c.getContext('2d')!
  g.scale(f, f)
  g.font = medida.font
  g.fillStyle = color
  g.textBaseline = 'middle'
  g.fillText(texto, 80, 200)
  return recortar(c, 'Escribe tu nombre.')
}

export async function firmaDeFoto(archivo: File) {
  const url = URL.createObjectURL(archivo)
  try {
    const img = new Image()
    img.src = url
    await img.decode().catch(() => { throw new Error('No se pudo abrir esa imagen. Usa JPG, PNG o WEBP.') })
    const f = Math.min(1, LADO / Math.max(img.naturalWidth, img.naturalHeight))
    const c = lienzo(img.naturalWidth * f, img.naturalHeight * f)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return await recortar(c, 'No se distingue la firma. Hazla con tinta oscura sobre papel blanco y con buena luz.')
  } finally {
    URL.revokeObjectURL(url)
  }
}
