// Logica pura de rangos de paginas ("1-3,5,8-10"), en base 1, como el backend.

// Parsea "1-3,5" en grupos [[1,2,3],[5]]. Devuelve null si algo no es valido
// o queda fuera de [1, total]. Un rango invertido (3-1) se ordena ascendente.
export function parsearGrupos(texto: string, total: number) {
  if (!texto || !texto.trim()) return null
  const grupos: number[][] = []
  for (const parte of texto.split(',')) {
    const p = parte.trim()
    if (!p) continue
    const m = p.match(/^(\d+)\s*(?:-\s*(\d+))?$/)
    if (!m) return null
    let a = Number(m[1])
    let b = m[2] ? Number(m[2]) : a
    if (a > b) [a, b] = [b, a]
    if (a < 1 || b > total) return null
    grupos.push(Array.from({ length: b - a + 1 }, (_, i) => a + i))
  }
  return grupos.length ? grupos : null
}

// Conjunto de paginas (sin duplicados) de un texto de rangos, o null si no vale.
export function parsearSeleccion(texto: string, total: number) {
  const g = parsearGrupos(texto, total)
  return g ? new Set(g.flat()) : null
}

// [1,2,3,5,7,8] -> "1-3,5,7-8"
export function compactar(numeros: Iterable<number>) {
  const n = [...new Set(numeros)].sort((a, b) => a - b)
  const out: string[] = []
  for (let i = 0; i < n.length; i++) {
    let j = i
    while (j + 1 < n.length && n[j + 1] === n[j]! + 1) j++
    out.push(i === j ? `${n[i]}` : `${n[i]}-${n[j]}`)
    i = j
  }
  return out.join(',')
}

// Cortes = paginas tras las que se corta. Con 6 paginas y cortes {3,4}
// salen los grupos 1-3, 4, 5-6, que se escriben "1-3,4,5-6".
export function rangosDesdeCortes(total: number, cortes: Set<number>) {
  const grupos: string[] = []
  let inicio = 1
  for (let p = 1; p <= total; p++) {
    if (cortes.has(p) || p === total) {
      grupos.push(inicio === p ? `${p}` : `${inicio}-${p}`)
      inicio = p + 1
    }
  }
  return grupos.join(',')
}

// Si los grupos son contiguos y cubren todo el documento, sus cortes; si no, null.
export function cortesDesdeGrupos(grupos: number[][] | null, total: number) {
  if (!grupos) return null
  const plano = grupos.flat()
  if (plano.length !== total || plano.some((p, i) => p !== i + 1)) return null
  const cortes = new Set<number>()
  let acumulado = 0
  for (const g of grupos.slice(0, -1)) {
    acumulado += g.length
    cortes.add(acumulado)
  }
  return cortes
}
