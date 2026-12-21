// Logica pura de rotacion de paginas (sin React ni red), facil de testear.

// Normaliza un angulo sumando un delta y dejandolo en [0, 360).
export function normalizarAngulo(actual, delta) {
  return ((((actual || 0) + delta) % 360) + 360) % 360
}

// Agrupa las paginas por su angulo neto de rotacion, ignorando las que estan a 0.
// `paginas`: [{ pagina }], `rotaciones`: { [pagina]: angulo }.
// Devuelve { 90: [...], 180: [...], 270: [...] } con numeros de pagina.
export function agruparRotaciones(paginas, rotaciones) {
  const grupos = { 90: [], 180: [], 270: [] }
  for (const p of paginas) {
    const ang = rotaciones[p.pagina] || 0
    if (ang === 90 || ang === 180 || ang === 270) grupos[ang].push(p.pagina)
  }
  return grupos
}

// ¿Hay al menos una pagina con rotacion aplicada?
export function hayRotaciones(grupos) {
  return grupos[90].length > 0 || grupos[180].length > 0 || grupos[270].length > 0
}

// Construye el array plano de angulos (en el mismo orden que `paginas`) que se
// envia al backend al unir. `paginas`: [{ clave }], `rotaciones`: { [clave]: ang }.
// Devuelve null si todas las paginas estan a 0 (no hace falta enviar nada).
export function aplanarRotaciones(paginas, rotaciones) {
  const arr = paginas.map((p) => rotaciones[p.clave] || 0)
  return arr.some((a) => a !== 0) ? arr : null
}

// El giro dicho en palabras (nada de grados).
// forma: 'frase' (una pagina), 'plural' (todas) o 'corto' (etiqueta bajo la hoja).
const PALABRAS = {
  0: { corto: 'Sin girar', frase: 'sin girar', plural: 'sin girar' },
  90: { corto: 'Girada a la derecha', frase: 'girada a la derecha', plural: 'giradas a la derecha' },
  180: { corto: 'Puesta del revés', frase: 'puesta del revés', plural: 'puestas del revés' },
  270: { corto: 'Girada a la izquierda', frase: 'girada a la izquierda', plural: 'giradas a la izquierda' },
}
export function describirGiro(angulo, forma = 'frase') {
  return (PALABRAS[(((angulo || 0) % 360) + 360) % 360] ?? PALABRAS[0])[forma]
}
