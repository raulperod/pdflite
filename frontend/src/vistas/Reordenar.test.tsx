import { beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

vi.mock('../api', () => ({ enviarJSON: vi.fn(), enviarYDescargar: vi.fn(), descargarBlob: vi.fn() }))
import { enviarJSON, enviarYDescargar } from '../api'
import type { ErrorApi } from '../logica/errores'
import Reordenar from './Reordenar'
import { elegir, miniaturas, pdf } from '../test/util'

describe('Reordenar', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    globalThis.CSS ??= {} as typeof CSS
    CSS.escape ??= (t: string) => t
    vi.mocked(enviarYDescargar).mockResolvedValue({ blob: new Blob(['x']), nombre: 'reordenado.pdf', tipo: 'application/pdf' })
  })

  it('mover con las flechas cambia el orden que se manda, y el foco sigue a la hoja', async () => {
    vi.mocked(enviarJSON).mockResolvedValue(miniaturas(3))
    const { container } = render(<Reordenar />)
    elegir(container, pdf())
    expect(await screen.findByRole('button', { name: 'Mueve alguna página para guardar' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Mover página 1 después' }))
    expect(screen.getByText('Antes era la 1')).toBeInTheDocument()
    expect(screen.getByText('página 1, posición 2 de 3')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mover página 1 después' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar el nuevo orden' }))
    await screen.findByText('Listo')
    expect(vi.mocked(enviarYDescargar).mock.calls[0]![1].get('orden')).toBe('2,1,3')
  })

  it('pide la contraseña si hace falta', async () => {
    const error: ErrorApi = Object.assign(new Error('Este PDF está protegido con contraseña.'), { pideContrasena: true })
    vi.mocked(enviarJSON).mockRejectedValueOnce(error).mockResolvedValueOnce(miniaturas(2))
    const { container } = render(<Reordenar />)
    elegir(container, pdf())
    fireEvent.change(await screen.findByLabelText('Contraseña de este PDF'), { target: { value: 'abc' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abrir el documento' }))
    expect(await screen.findByAltText('Página 2')).toBeInTheDocument()
    expect(vi.mocked(enviarJSON).mock.calls[1]![1].get('contrasena')).toBe('abc')
  })
})
