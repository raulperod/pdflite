// Logica pura del formulario generico: valores iniciales y visibilidad
// condicional de campos. Separada de React para poder testearla.

// Calcula el objeto de valores iniciales a partir de la config de campos.
export function valoresIniciales(campos) {
  const v = {}
  for (const c of campos) {
    if (c.tipo === 'archivo-imagen') v[c.nombre] = null
    else if (c.defecto !== undefined) v[c.nombre] = c.defecto
    else v[c.nombre] = ''
  }
  return v
}

// ¿Es visible un campo segun la condicion `mostrarSi` y los valores actuales?
export function esVisible(campo, valores) {
  return !campo.mostrarSi || valores[campo.mostrarSi.campo] === campo.mostrarSi.valor
}

// Filtra los campos visibles para el estado actual del formulario.
export function camposVisibles(campos, valores) {
  return campos.filter((c) => esVisible(c, valores))
}
