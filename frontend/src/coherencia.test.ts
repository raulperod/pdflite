import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Lo que mantiene iguales a todas las pantallas: que nadie rehaga por su cuenta lo
// que ya esta en el ui-kit. Si una pieza no llega, se le añade una variante.
const RAIZ = 'src'
const leer = (archivo: string) => readFileSync(join(RAIZ, archivo), 'utf8').replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, '')
const TODOS = readdirSync(RAIZ, { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).filter((f) => !f.includes('.test.') && !f.startsWith('test/'))
const CODIGO = TODOS.filter((f) => /\.tsx?$/.test(f))
const CSS = TODOS.filter((f) => f.endsWith('.css'))

const CONTROL = /<(button|input|select|textarea|progress)\b/
const COLOR = /#[0-9a-f]{3,8}\b|\b(rgb|hsl)a?\(/i

// Controles que solo tienen sentido en un sitio.
const EXCEPCIONES: Record<string, string> = {
  'App.tsx': 'el nombre y el buscador de la cabecera',
  'componentes/Tablero.tsx': 'las herramientas colgadas',
  'componentes/SeguirCon.tsx': 'la lista de destinos',
  'componentes/SelectorPosicion.tsx': 'el dibujo de la hoja',
  'componentes/LienzoPagina.tsx': 'las zonas que se dibujan',
  'componentes/HojaRellenable.tsx': 'los campos del PDF y lo que se pone encima',
  'vistas/Cortar.tsx': 'las hojas que se marcan y las tijeras',
  'vistas/Rellenar.tsx': 'el botón que enseña la firma',
  'catalogo/Catalogo.tsx': 'el ejemplo de un control propio dentro de Campo',
}

describe('coherencia', () => {
  it('los controles salen del ui-kit', () => {
    const propios = CODIGO.filter((f) => !f.startsWith('ui/') && CONTROL.test(leer(f)))
    expect(propios.filter((f) => !EXCEPCIONES[f])).toEqual([])
  })

  it('no sobran excepciones', () => {
    expect(Object.keys(EXCEPCIONES).filter((f) => !CODIGO.includes(f) || !CONTROL.test(leer(f)))).toEqual([])
  })

  it('el ui-kit no conoce el resto de la aplicación', () => {
    const fuera = CODIGO.filter((f) => f.startsWith('ui/') && /from '\.\.\//.test(leer(f)))
    expect(fuera).toEqual([])
  })

  it('los colores viven en variables.css', () => {
    // Los de herramientas.ts y firma.ts no son de la pantalla: van dentro del PDF.
    const sueltos = [...CSS, ...CODIGO.filter((f) => f.endsWith('.tsx') && !f.startsWith('catalogo/'))]
    expect(sueltos.filter((f) => f !== 'estilos/variables.css' && COLOR.test(leer(f)))).toEqual([])
  })

  it('cada clase es de un solo archivo de estilos', () => {
    // «.hueco» fue dos cosas a la vez y las tijeras de Dividir acabaron encima de las hojas.
    const dueno = new Map<string, Set<string>>()
    for (const f of CSS) {
      for (const [, clase] of leer(f).matchAll(/^\s*\.([a-z][\w-]*)\s*\{/gm)) dueno.set(clase!, (dueno.get(clase!) ?? new Set()).add(f))
    }
    const repetidas = [...dueno].filter(([, archivos]) => archivos.size > 1).map(([clase, archivos]) => `${clase}: ${[...archivos].join(', ')}`)
    expect(repetidas).toEqual([])
  })

  it('no hay estilos sin uso', () => {
    // Una clase se nombra entera o por trozos: `ficha-archivo--${estado}`.
    const codigo = CODIGO.map(leer).join('\n')
    const prefijos = [...codigo.matchAll(/([a-z][\w-]*-)\$\{/g)].map((m) => m[1]!)
    const clases = new Set(CSS.flatMap((f) => [...leer(f).matchAll(/\.([a-z][\w-]*)/g)].map((m) => m[1]!)))
    const usada = (c: string) => new RegExp(`(?<![\\w-])${c}(?![\\w-])`).test(codigo) || prefijos.some((p) => c.startsWith(p))
    expect([...clases].filter((c) => !usada(c))).toEqual([])
  })
})
