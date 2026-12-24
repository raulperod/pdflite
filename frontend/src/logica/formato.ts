import type { Resultado } from '../api'
import type { Valor, Valores } from '../tipos/herramientas'

// Formatos en espanol, compartidos por toda la interfaz.
const numero = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 })
const fecha = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' })

// 950 -> "950 B" · 3962 -> "3,9 KB" · 1258291 -> "1,2 MB"
export function tamanoLegible(bytes: number | null | undefined) {
  if (bytes == null) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${numero.format(bytes / 1024)} KB`
  return `${numero.format(bytes / (1024 * 1024))} MB`
}

// Para comparar con un tope: "5,03 MB", donde tamanoLegible diria "5 MB".
export function tamanoPreciso(bytes: number) {
  if (bytes < 1024 * 1024) return tamanoLegible(bytes)
  // Hacia arriba: nunca parece menos de lo que es.
  return `${(Math.ceil((bytes / (1024 * 1024)) * 100) / 100).toLocaleString('es-ES')} MB`
}

// Fecha ISO -> "3 nov 2026, 14:16". Si no se puede leer, se devuelve tal cual.
export function fechaLegible(iso: string | null) {
  if (!iso) return iso
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : fecha.format(d)
}

export function numeroLegible(valor: Valor | undefined) {
  const n = Number(valor)
  return Number.isNaN(n) ? String(valor) : n.toLocaleString('es-ES')
}

// "4,1 MB -> 1,2 MB (-71 %)"
export function ahorro(antes: number, despues: number) {
  if (!antes || !despues) return ''
  const pct = Math.round((1 - despues / antes) * 100)
  // Si no se gano nada, se dice en palabras (un "+3 %" asusta y no explica).
  if (pct <= 0) return `${tamanoLegible(despues)} · este PDF ya estaba optimizado`
  return `${tamanoLegible(antes)} → ${tamanoLegible(despues)} (−${pct} %)`
}

// Texto del albaran: "14 págs · 2,8 MB", "3 archivos en un ZIP · 1,1 MB" o,
// al comprimir, "4 págs · 4,1 MB → 1,2 MB (−71 %)".
export function resumenResultado(r: Resultado, esCompresion = false) {
  const partes: string[] = []
  if (r.archivos) partes.push(`${r.archivos} archivos en un ZIP`)
  else if (r.paginas) partes.push(`${r.paginas} pág${r.paginas === 1 ? '' : 's'}`)
  partes.push(esCompresion && r.origenBytes ? ahorro(r.origenBytes, r.blob.size) : tamanoLegible(r.blob.size))
  return partes.join(' · ')
}

// Al comprimir a un tamaño: que decir si el resultado se paso. null si cumple.
export function avisoTope(valores: Valores, bytes: number) {
  const tope = valores.nivel === 'objetivo' ? Number(valores.objetivo_mb) * 1024 * 1024 : 0
  if (!tope || bytes <= tope) return null
  return `No se pudo bajar de ${tamanoLegible(tope)}: quedó en ${tamanoPreciso(bytes)}, lo más pequeño que se consiguió. Si necesitas menos, divídelo en partes.`
}
