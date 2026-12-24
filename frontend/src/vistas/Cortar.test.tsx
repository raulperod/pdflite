import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { ponerEstilos } from '../test/estilos'

vi.mock('../api', () => ({ enviarJSON: vi.fn(), enviarYDescargar: vi.fn(), descargarBlob: vi.fn() }))
import * as api from '../api'
import Cortar from './Cortar'
import { buscarHerramienta } from '../herramientas'

const enviarJSON = vi.mocked(api.enviarJSON)
const enviarYDescargar = vi.mocked(api.enviarYDescargar)

const mini = (n: number) => ({
  numero_paginas: n,
  miniaturas: Array.from({ length: n }, (_, i) => ({ pagina: i + 1, ancho: 10, alto: 14, rotacion: 0, imagen: 'data:image/png;base64,AA' })),
})
const pdf = () => new File([new Uint8Array([37, 80, 68, 70])], 'expediente.pdf', { type: 'application/pdf' })
const ok = { blob: new Blob(['x']), nombre: 'r.zip', tipo: 'application/zip' }

async function abrir(id: string, n: number) {
  enviarJSON.mockResolvedValueOnce(mini(n))
  const r = render(<Cortar herramienta={buscarHerramienta(id)!} />)
  fireEvent.change(r.container.querySelector('input[type="file"]')!, { target: { files: [pdf()] } })
  await waitFor(() => expect(r.container.querySelectorAll('.hojas__item')).toHaveLength(n))
  return r
}

describe('Cortar', () => {
  beforeEach(() => vi.clearAllMocks())

  it('dividir: las tijeras van entre las hojas, no encima', async () => {
    const quitar = ponerEstilos()
    await abrir('dividir', 6)
    const tijeras = getComputedStyle(screen.getByRole('button', { name: 'Cortar entre la página 1 y la 2' }))
    expect(tijeras.position).toBe('relative')
    expect(tijeras.width).toBe('44px')
    quitar()
  })

  it('dividir: el hueco entre hojas corta (teclado) y el boton dice el resultado', async () => {
    enviarYDescargar.mockResolvedValue(ok)
    await abrir('dividir', 6)
    fireEvent.click(screen.getByRole('button', { name: 'Cortar entre la página 3 y la 4' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cortar entre la página 4 y la 5' }))
    expect(screen.getByLabelText('Páginas de cada parte (opcional)')).toHaveValue('1-3,4,5-6')
    fireEvent.click(screen.getByRole('button', { name: 'Cortar en 3 archivos' }))
    await waitFor(() => expect(enviarYDescargar).toHaveBeenCalled())
    const fd = enviarYDescargar.mock.calls[0]![1]
    expect(fd.get('modo')).toBe('rangos')
    expect(fd.get('rangos')).toBe('1-3,4,5-6')
  })

  it('extraer: marcar hojas escribe las paginas', async () => {
    enviarYDescargar.mockResolvedValue(ok)
    await abrir('extraer-paginas', 5)
    fireEvent.click(screen.getByRole('button', { name: 'Página 2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Página 3' }))
    expect(screen.getByLabelText('Páginas (opcional)')).toHaveValue('2-3')
    fireEvent.click(screen.getByRole('button', { name: 'Extraer 2 páginas' }))
    await waitFor(() => expect(enviarYDescargar.mock.calls[0]![1].get('paginas')).toBe('2-3'))
  })

  it('avisa si el PDF tiene restricciones', async () => {
    enviarJSON.mockResolvedValueOnce({ ...mini(2), restringido: true })
    const { container } = render(<Cortar herramienta={buscarHerramienta('extraer-paginas')!} />)
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [pdf()] } })
    expect(await screen.findByText(/restricciones de su autor.*resultado no las llevará/i)).toBeInTheDocument()
  })

  it('eliminar: no deja borrar todas las paginas', async () => {
    await abrir('eliminar-paginas', 2)
    fireEvent.change(screen.getByLabelText('Páginas (opcional)'), { target: { value: '1-2' } })
    expect(screen.getByRole('button', { name: 'No puedes eliminar todas' })).toBeDisabled()
  })
})
