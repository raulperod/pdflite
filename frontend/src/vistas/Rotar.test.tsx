import { beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

vi.mock('../api', () => ({ enviarJSON: vi.fn(), enviarYDescargar: vi.fn(), descargarBlob: vi.fn() }))
import { enviarJSON, enviarYDescargar } from '../api'
import Rotar from './Rotar'
import { elegir, miniaturas, pdf } from '../test/util'

const pulsar = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
async function abrir(n: number) {
  vi.mocked(enviarJSON).mockResolvedValue(miniaturas(n))
  const r = render(<Rotar />)
  elegir(r.container, pdf())
  await screen.findByText('Girar todas a la derecha')
  return r
}

describe('Rotar', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(enviarYDescargar).mockImplementation(() => Promise.resolve({ blob: new Blob(['x']), nombre: 'rotado.pdf', tipo: 'application/pdf' }))
  })

  it('no se guarda hasta que se gira alguna página', async () => {
    await abrir(2)
    expect(screen.getByRole('button', { name: 'Gira alguna página para guardar' })).toBeDisabled()
    pulsar('Girar página 1 a la derecha')
    expect(screen.getByRole('button', { name: 'Guardar las páginas giradas' })).toBeEnabled()
    pulsar('Dejar todas como estaban')
    expect(screen.getByRole('button', { name: 'Gira alguna página para guardar' })).toBeDisabled()
  })

  it('cada ángulo es un envío, y el siguiente parte del resultado anterior', async () => {
    await abrir(3)
    pulsar('Girar página 1 a la derecha')
    pulsar('Girar página 3 a la izquierda')
    pulsar('Guardar las páginas giradas')
    await screen.findByText('Listo')
    const envios = vi.mocked(enviarYDescargar).mock.calls.map(([, fd]) => [fd.get('grados'), fd.get('paginas'), (fd.get('archivo') as File).name])
    expect(envios).toEqual([['90', '1', 'a.pdf'], ['270', '3', 'rotado.pdf']])
  })

  it('dice en voz alta cómo quedan', async () => {
    const { container } = await abrir(2)
    const anuncio = container.querySelector('[aria-live="polite"]')
    pulsar('Girar todas a la derecha')
    expect(anuncio).toHaveTextContent('Todas las páginas giradas a la derecha')
    pulsar('Girar página 2 a la derecha')
    expect(anuncio).toHaveTextContent('Página 2 puesta del revés')
  })
})
