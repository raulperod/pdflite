import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

vi.mock('../api', () => ({ enviarJSON: vi.fn(), enviarYDescargar: vi.fn(), descargarBlob: vi.fn() }))
import { enviarJSON } from '../api'
import Rotar from './Rotar.jsx'
import Reordenar from './Reordenar.jsx'
import Info from './Info.jsx'

const elegir = (container) =>
  fireEvent.change(container.querySelector('input[type="file"]'), {
    target: { files: [new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })] },
  })

describe('PDF que solo tiene restricciones', () => {
  it.each([['Girar', Rotar], ['Reordenar', Reordenar]])('%s avisa antes de guardar', async (_, Vista) => {
    enviarJSON.mockResolvedValue({ numero_paginas: 1, restringido: true, miniaturas: [{ pagina: 1, imagen: 'data:image/png;base64,AA' }] })
    const { container } = render(<Vista />)
    elegir(container)
    expect(await screen.findByText(/restricciones de su autor.*resultado no las llevará/i)).toBeInTheDocument()
  })

  it('Información lo explica sin decir que pide contraseña', async () => {
    enviarJSON.mockResolvedValue({ nombre: 'a.pdf', numero_paginas: 1, tamano_bytes: 10, cifrado: true, pide_contrasena: false, restringido: true })
    const { container } = render(<Info />)
    elegir(container)
    expect(await screen.findByText('No la pide, pero su autor limitó usos como imprimir o editar')).toBeInTheDocument()
    expect(screen.queryByText('Sí, está protegido')).not.toBeInTheDocument()
  })
})
