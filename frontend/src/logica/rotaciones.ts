// Logica pura de rotacion de paginas (sin React ni red), facil de testear.

// Normaliza un angulo sumando un delta y dejandolo en [0, 360).
export function normalizarAngulo(actual: number | undefined, delta: number) {
  return ((((actual || 0) + delta) % 360) + 360) % 360
}

export type Giros = Record<90 | 180 | 270, number[]>

// Agrupa las paginas por su angulo neto de rotacion, ignorando las que estan a 0.
// `paginas`: [{ pagina }], `rotaciones`: { [pagina]: angulo }.
// Devuelve { 90: [...], 180: [...], 270: [...] } con numeros de pagina.
export function agruparRotaciones(paginas: { pagina: number }[], rotaciones: Record<number, number | undefined>) {
  const grupos: Giros = { 90: [], 180: [], 270: [] }
  for (const p of paginas) {
    const ang = rotaciones[p.pagina] || 0
    if (ang === 90 || ang === 180 || ang === 270) grupos[ang].push(p.pagina)
  }
  return grupos
}

// ¿Hay al menos una pagina con rotacion aplicada?
export function hayRotaciones(grupos: Giros) {
  return grupos[90].length > 0 || grupos[180].length > 0 || grupos[270].length > 0
}

// Construye el array plano de angulos (en el mismo orden que `paginas`) que se
// envia al backend al unir. `paginas`: [{ clave }], `rotaciones`: { [clave]: ang }.
// Devuelve null si todas las paginas estan a 0 (no hace falta enviar nada).
export function aplanarRotaciones(paginas: { clave: string | number }[], rotaciones: Record<string, number | undefined>) {
  const arr = paginas.map((p) => rotaciones[p.clave] || 0)
  return arr.some((a) => a !== 0) ? arr : null
}

// El giro dicho en palabras (nada de grados).
// forma: 'frase' (una pagina), 'plural' (todas) o 'corto' (etiqueta bajo la hoja).
type Forma = 'corto' | 'frase' | 'plural'
const PALABRAS: Record<0 | 90 | 180 | 270, Record<Forma, string>> = {
  0: { corto: 'Sin girar', frase: 'sin girar', plural: 'sin girar' },
  90: { corto: 'Girada a la derecha', frase: 'girada a la derecha', plural: 'giradas a la derecha' },
  180: { corto: 'Puesta del revés', frase: 'puesta del revés', plural: 'puestas del revés' },
  270: { corto: 'Girada a la izquierda', frase: 'girada a la izquierda', plural: 'giradas a la izquierda' },
}
export function describirGiro(angulo: number | undefined, forma: Forma = 'frase') {
  return (PALABRAS[((((angulo || 0) % 360) + 360) % 360) as keyof typeof PALABRAS] ?? PALABRAS[0])[forma]
}
