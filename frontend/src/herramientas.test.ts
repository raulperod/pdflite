import { describe, it, expect } from 'vitest'
import { CATEGORIAS, HERRAMIENTAS, PANELES, buscarHerramienta, buscarPorNumero } from './herramientas'
import type { Campo } from './tipos/herramientas'
import { ICONOS_DISPONIBLES } from './componentes/Icono'

describe('registro de herramientas', () => {
  it('hay 19 herramientas', () => {
    expect(HERRAMIENTAS).toHaveLength(19)
  })

  it('cada herramienta tiene los campos obligatorios y categoria valida', () => {
    for (const h of HERRAMIENTAS) {
      expect(h.id, 'id').toBeTruthy()
      expect(h.titulo, `titulo de ${h.id}`).toBeTruthy()
      expect(h.descripcion, `descripcion de ${h.id}`).toBeTruthy()
      expect(h.corto, `corto de ${h.id}`).toBeTruthy()
      expect(h.vista, `vista de ${h.id}`).toBeTruthy()
      expect(CATEGORIAS, `categoria de ${h.id}`).toContain(h.categoria)
    }
  })

  it('los ids son unicos', () => {
    const ids = HERRAMIENTAS.map((h) => h.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('las herramientas genericas declaran campos y aceptan PDF', () => {
    for (const h of HERRAMIENTAS.filter((h) => h.vista === 'generico')) {
      expect(Array.isArray(h.campos), `campos de ${h.id}`).toBe(true)
      expect(h.acepta, `acepta de ${h.id}`).toBeTruthy()
      expect(h.resultado, `resultado de ${h.id}`).toBeTruthy()
    }
  })

  it('los campos condicionales referencian un campo existente del mismo tool', () => {
    for (const h of HERRAMIENTAS) {
      const nombres = new Set((h.campos || []).map((c) => c.nombre))
      for (const c of h.campos || []) {
        if (c.mostrarSi) {
          expect(nombres, `${h.id}.${c.nombre} -> ${c.mostrarSi.campo}`).toContain(
            c.mostrarSi.campo
          )
        }
      }
    }
  })
})

describe('tablero', () => {
  it('cada herramienta tiene un numero unico del 1 al 19 (su atajo)', () => {
    const numeros = HERRAMIENTAS.map((h) => h.numero).sort((a, b) => a - b)
    expect(numeros).toEqual(Array.from({ length: 19 }, (_, i) => i + 1))
    expect(buscarPorNumero(2)!.id).toBe('dividir')
  })

  it('cada herramienta cuelga en un panel existente y tiene su silueta', () => {
    const paneles = PANELES.map((p) => p.id)
    for (const h of HERRAMIENTAS) {
      expect(paneles).toContain(h.panel)
      expect(ICONOS_DISPONIBLES).toContain(h.id)
    }
  })
})

describe('buscarHerramienta', () => {
  it('encuentra por id', () => {
    expect(buscarHerramienta('unir')!.titulo).toBe('Unir PDFs')
  })

  it('devuelve undefined si no existe', () => {
    expect(buscarHerramienta('no-existe')).toBeUndefined()
  })
})

describe('opciones en lenguaje llano', () => {
  const campo = (id: string, nombre: string) =>
    buscarHerramienta(id)!.campos!.find((c) => c.nombre === nombre) as Extract<Campo, { tipo: 'select' }>

  it('PDF a imágenes elige PNG o JPG, y la calidad sin hablar de DPI', () => {
    expect(campo('a-imagenes', 'formato').opciones.map((o) => o.valor)).toEqual(['png', 'jpg'])
    expect(campo('a-imagenes', 'formato').ayuda).toBe('Para documentos escaneados, JPG es más rápido y ocupa mucho menos.')
    expect(campo('a-imagenes', 'formato').defecto).toBe('png')
    expect(campo('a-imagenes', 'dpi').etiqueta).not.toMatch(/dpi/i)
  })

  it('Números de página se eligen con ejemplos, sin marcadores {n}', () => {
    const f = campo('numeros-pagina', 'formato')
    expect(f.tipo).toBe('select')
    for (const o of f.opciones) expect(o.etiqueta).not.toMatch(/[{}]/)
  })

  it('ninguna herramienta pide la contraseña del PDF por defecto', () => {
    for (const h of HERRAMIENTAS) {
      for (const c of h.campos || []) {
        if (c.nombre === 'contrasena') expect(['proteger', 'desproteger']).toContain(h.id)
      }
    }
  })
})
