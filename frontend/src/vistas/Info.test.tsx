import { beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('../api', () => ({ enviarJSON: vi.fn() }))
import { enviarJSON } from '../api'
import Info from './Info'
import { elegir, info, pdf } from '../test/util'

const dato = (etiqueta: string) => screen.getByText(etiqueta).nextSibling?.textContent

describe('Info', () => {
  beforeEach(() => { vi.mocked(enviarJSON).mockReset() })

  it('enseña los datos, un guion en los que faltan, y lleva el foco a ellos', async () => {
    vi.mocked(enviarJSON).mockResolvedValue(info({ autor: 'Ana Ruiz' }))
    const { container } = render(<Info />)
    elegir(container, pdf())
    await waitFor(() => expect(screen.getByLabelText('Datos del documento')).toHaveFocus())
    expect(dato('Autor')).toBe('Ana Ruiz')
    expect(dato('Título')).toBe('—')
    expect(dato('Páginas')).toBe('3')
    expect(dato('Contraseña')).toBe('No tiene')
  })

  it('si está protegido pide la contraseña y la manda', async () => {
    vi.mocked(enviarJSON).mockResolvedValueOnce(info({ cifrado: true, pide_contrasena: true, numero_paginas: null })).mockResolvedValueOnce(info({ cifrado: true }))
    const { container } = render(<Info />)
    elegir(container, pdf())
    fireEvent.change(await screen.findByLabelText('Contraseña de este PDF'), { target: { value: 'abc' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ver todos los datos' }))
    await waitFor(() => expect(dato('Páginas')).toBe('3'))
    expect(vi.mocked(enviarJSON).mock.calls[1]![1].get('contrasena')).toBe('abc')
    expect(screen.queryByLabelText('Contraseña de este PDF')).not.toBeInTheDocument()
  })

  it('con un error ofrece elegir otro archivo', async () => {
    vi.mocked(enviarJSON).mockRejectedValue(new Error('El PDF está dañado.'))
    const { container } = render(<Info />)
    elegir(container, pdf())
    expect(await screen.findByText('El PDF está dañado.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Elegir otro archivo' }))
    expect(screen.queryByText('El PDF está dañado.')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Suelta el archivo/ })).toBeInTheDocument()
  })
})
