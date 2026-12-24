export interface Punto { x: number; y: number }
export interface Zona extends Punto { w: number; h: number }

// Zonas sobre una hoja, en partes de ella (0 a 1): { x, y, w, h }.
export const MINIMO = 0.006
export const PASO = 0.01
export const FLECHAS: Partial<Record<string, [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

export const entre = (v: number, min: number, max: number) => Math.min(Math.max(v, min), Math.max(min, max))
export const mover = (z: Zona, dx: number, dy: number): Zona => ({ x: entre(z.x + dx, 0, 1 - z.w), y: entre(z.y + dy, 0, 1 - z.h), w: z.w, h: z.h })
export const estirar = (z: Zona, dx: number, dy: number): Zona => ({ x: z.x, y: z.y, w: entre(z.w + dx, MINIMO, 1 - z.x), h: entre(z.h + dy, MINIMO, 1 - z.y) })
export const desdeEsquinas = (a: Punto, b: Punto): Zona => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) })
export const estilo = (z: Zona) => ({ left: `${z.x * 100}%`, top: `${z.y * 100}%`, width: `${z.w * 100}%`, height: `${z.h * 100}%` })

// Una imagen crece o encoge entera, sin deformarse ni salirse de la hoja.
export function escalar(z: Zona, dx: number, dy: number): Zona {
  const pedido = Math.max((z.w + dx) / z.w, (z.h + dy) / z.h)
  const f = entre(pedido, Math.max(0.02 / z.w, 0.01 / z.h), Math.min((1 - z.x) / z.w, (1 - z.y) / z.h))
  return { x: z.x, y: z.y, w: z.w * f, h: z.h * f }
}

// Lo mas grande que cabe en el hueco, centrado. `forma`: ancho entre alto, en
// partes de la hoja.
export function encajar(hueco: Zona, forma: number): Zona {
  const w = Math.min(hueco.w, hueco.h * forma)
  const h = w / forma
  return { x: hueco.x + (hueco.w - w) / 2, y: hueco.y + (hueco.h - h) / 2, w, h }
}

// Lo mismo, con su tamaño real, en una hoja de otras medidas ([ancho, alto]). Si
// no cabe, se encoge entero.
type Medidas = [ancho: number, alto: number]
export function enOtraHoja(cosa: Zona | { w?: undefined; tamano: number }, [ancho, alto]: Medidas, [ancho2, alto2]: Medidas): Zona | { tamano: number } {
  if (cosa.w === undefined) return { tamano: (cosa.tamano * alto) / alto2 }
  let w = (cosa.w * ancho) / ancho2
  let h = (cosa.h * alto) / alto2
  const f = Math.min(1, 1 / w, 1 / h)
  w *= f
  h *= f
  return { x: entre(cosa.x, 0, 1 - w), y: entre(cosa.y, 0, 1 - h), w, h }
}
