import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import * as ui from '../ui'
import Catalogo from './Catalogo'

const PIEZAS = Object.entries(ui).filter(([, v]) => typeof v === 'function' || (typeof v === 'object' && '$$typeof' in v)).map(([n]) => n)

describe('catálogo', () => {
  it('enseña todas las piezas del ui-kit', () => {
    render(<Catalogo />)
    expect(PIEZAS.length).toBeGreaterThan(15)
    for (const nombre of PIEZAS) expect(screen.getByRole('heading', { name: nombre, level: 2 })).toBeInTheDocument()
  })

  it('no se publica: solo se compila index.html, y no lo nombra', () => {
    expect(readFileSync('vite.config.js', 'utf8')).not.toMatch(/rollupOptions|catalogo/)
    expect(readFileSync('index.html', 'utf8')).not.toContain('catalogo')
  })
})
