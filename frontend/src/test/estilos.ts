import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

// Una hoja de estilos con sus @import puestos en su sitio, en orden.
export function leerEstilos(ruta = resolve(process.cwd(), 'src/estilos/index.css')): string {
  return readFileSync(ruta, 'utf8').replace(/@import '(.+?)';/g, (_, otra: string) => leerEstilos(resolve(dirname(ruta), otra)))
}

// jsdom no carga las hojas de estilo: esto pone las de la aplicacion, para comprobar
// que regla gana. Devuelve como quitarlas.
export function ponerEstilos() {
  const hoja = document.createElement('style')
  hoja.textContent = leerEstilos()
  document.head.append(hoja)
  return () => hoja.remove()
}
