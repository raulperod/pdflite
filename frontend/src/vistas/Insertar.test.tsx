import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('../api', () => ({ enviarJSON: vi.fn(), enviarYDescargar: vi.fn(), descargarBlob: vi.fn() }))
import * as api from '../api'
import Insertar from './Insertar'
import type { InfoPDF } from '../tipos/servidor'

const enviarJSON = vi.mocked(api.enviarJSON)
const enviarYDescargar = vi.mocked(api.enviarYDescargar)

const pdf = (nombre: string) => new File([new Uint8Array([37, 80, 68, 70])], nombre, { type: 'application/pdf' })
const ok = { blob: new Blob(['x']), nombre: 'c.pdf', tipo: 'application/pdf' }

async function elegirAmbos(container: ParentNode, infoBase: Partial<InfoPDF>, infoExtra: Partial<InfoPDF>) {
  enviarJSON.mockResolvedValueOnce(infoBase).mockResolvedValueOnce(infoExtra)
  const entradas = () => container.querySelectorAll('input[type="file"]')
  fireEvent.change(entradas()[0]!, { target: { files: [pdf('contrato.pdf')] } })
  await screen.findByText(new RegExp(`${infoBase.numero_paginas ?? ''} página`))
  fireEvent.change(entradas()[0]!, { target: { files: [pdf('anexo.pdf')] } })
  await waitFor(() => expect(enviarJSON).toHaveBeenCalledTimes(2))
}

describe('Insertar', () => {
  beforeEach(() => vi.clearAllMocks())

  it('por defecto añade al final y el botón lo dice', async () => {
    enviarYDescargar.mockResolvedValue(ok)
    const { container } = render(<Insertar />)
    await elegirAmbos(container, { numero_paginas: 5, cifrado: false }, { numero_paginas: 2, cifrado: false })
    const boton = await screen.findByRole('button', { name: 'Insertar al final' })
    fireEvent.click(boton)
    await screen.findByRole('button', { name: 'Descargar' })
    expect(enviarYDescargar.mock.calls[0]![1].get('posicion')).toBe('6')
  })

  it('"Antes de una página" valida contra las páginas del documento principal', async () => {
    const { container } = render(<Insertar />)
    await elegirAmbos(container, { numero_paginas: 5, cifrado: false }, { numero_paginas: 2, cifrado: false })
    fireEvent.click(screen.getByLabelText('Antes de una página'))
    fireEvent.change(screen.getByLabelText('Antes de la página'), { target: { value: '9' } })
    expect(screen.getByText(/escribe un número del 2 al 5/)).toHaveClass('campo__error')
    fireEvent.change(screen.getByLabelText('Antes de la página'), { target: { value: '3' } })
    expect(screen.getByRole('button', { name: 'Insertar antes de la página 3' })).toBeEnabled()
  })

  it('solo pide contraseña al documento que está protegido', async () => {
    const { container } = render(<Insertar />)
    await elegirAmbos(container, { numero_paginas: 5, cifrado: false }, { numero_paginas: null, cifrado: true, pide_contrasena: true })
    expect(await screen.findAllByLabelText('Contraseña de este PDF')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Insertar al final' })).toBeDisabled()
  })

  it('un documento con restricciones no pide contraseña y avisa solo en el suyo', async () => {
    const { container } = render(<Insertar />)
    await elegirAmbos(container, { numero_paginas: 5, cifrado: false }, { numero_paginas: 2, cifrado: true, pide_contrasena: false, restringido: true })
    expect(await screen.findAllByText(/restricciones de su autor.*resultado no las llevará/i)).toHaveLength(1)
    expect(screen.queryByLabelText('Contraseña de este PDF')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Insertar al final' })).toBeEnabled()
  })

  it('con un documento principal de una página no ofrece "Antes de una página"', async () => {
    const { container } = render(<Insertar />)
    await elegirAmbos(container, { numero_paginas: 1, cifrado: false }, { numero_paginas: 2, cifrado: false })
    expect(screen.queryByLabelText('Antes de una página')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Insertar al final' })).toBeEnabled()
  })
})
