import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

interface Icono { src: string; sizes: string; purpose?: string }
const publico = (ruta: string) => resolve(process.cwd(), 'public', ruta.replace(/^\//, ''))
const manifiesto: { icons: Icono[] } = JSON.parse(readFileSync(publico('app.webmanifest'), 'utf8'))
const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')

// Ancho y alto reales de un PNG (cabecera IHDR).
function medidas(ruta: string) {
  const b = readFileSync(publico(ruta))
  expect(b.subarray(1, 4).toString()).toBe('PNG')
  return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`
}

describe('aplicacion instalable', () => {
  it('el manifiesto trae lo que piden los navegadores', () => {
    expect(manifiesto).toMatchObject({ name: 'PDFLITE', short_name: 'PDFLITE', id: '/', start_url: '/', scope: '/', display: 'standalone', lang: 'es' })
    expect(manifiesto.icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']))
    expect(manifiesto.icons.some((i) => i.purpose === 'maskable')).toBe(true)
  })

  it('cada icono existe y mide lo que dice', () => {
    for (const icono of manifiesto.icons) expect(medidas(icono.src)).toBe(icono.sizes)
    expect(medidas('/iconos/apple-touch-icon.png')).toBe('180x180')
  })

  it('la pagina enlaza el manifiesto con la sesion de Access', () => {
    // Sin use-credentials el navegador lo pide sin cookies y Access lo rechaza.
    expect(html).toMatch(/<link rel="manifest" href="\/app\.webmanifest" crossorigin="use-credentials"/)
    expect(html).toContain('rel="apple-touch-icon"')
    expect(html).toContain('name="theme-color"')
  })
})
