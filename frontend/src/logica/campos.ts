import type { Campo, Valores } from '../tipos/herramientas'

// Logica pura del formulario generico: valores iniciales y visibilidad
// condicional de campos. Separada de React para poder testearla.

// Calcula el objeto de valores iniciales a partir de la config de campos.
export function valoresIniciales(campos: Pick<Campo, 'nombre' | 'tipo' | 'defecto'>[]) {
  const v: Valores = {}
  for (const c of campos) {
    if (c.tipo === 'archivo-imagen') v[c.nombre] = null
    else if (c.defecto !== undefined) v[c.nombre] = c.defecto
    else v[c.nombre] = ''
  }
  return v
}

// ¿Es visible un campo segun la condicion `mostrarSi` y los valores actuales?
export function esVisible(campo: Pick<Campo, 'mostrarSi'>, valores: Valores) {
  return !campo.mostrarSi || valores[campo.mostrarSi.campo] === campo.mostrarSi.valor
}

// Filtra los campos visibles para el estado actual del formulario.
export function camposVisibles<C extends Pick<Campo, 'mostrarSi'>>(campos: C[], valores: Valores): C[] {
  return campos.filter((c) => esVisible(c, valores))
}

// Lo que impide enviar, en palabras; null si esta todo.
export function faltaEnCampos(visibles: Campo[], valores: Valores) {
  for (const c of visibles) {
    const val = valores[c.nombre]
    if (c.requerido && (val === '' || val === null || val === undefined)) return `Falta rellenar «${c.etiqueta}».`
    if (c.debeCoincidir && val !== valores[c.debeCoincidir]) {
      return 'Las dos contraseñas no coinciden. Escríbelas de nuevo (puedes pulsar «Mostrar» para comprobarlas).'
    }
  }
  return null
}

// Añade a un FormData los campos rellenos, tal como los espera el servidor.
export function anexarCampos(fd: FormData, visibles: Campo[], valores: Valores) {
  for (const c of visibles) {
    const val = valores[c.nombre]
    if (c.noEnviar || val === '' || val === null || val === undefined) continue
    const envia = ('opciones' in c ? c.opciones.find((o) => o.valor === val)?.envia : undefined) ?? val
    fd.append(c.nombre, envia instanceof Blob ? envia : String(envia))
  }
}
