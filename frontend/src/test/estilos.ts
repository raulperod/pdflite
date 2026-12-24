import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// jsdom no carga las hojas de estilo: esto pone las de la aplicacion, para comprobar
// que regla gana. Devuelve como quitarlas.
export function ponerEstilos() {
  const hoja = document.createElement('style')
  hoja.textContent = readFileSync(resolve(process.cwd(), 'src/estilos.css'), 'utf8')
  document.head.append(hoja)
  return () => hoja.remove()
}
