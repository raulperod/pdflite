import { beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

vi.mock('../api', () => ({ enviarYDescargar: vi.fn(), descargarBlob: vi.fn() }))
import { enviarYDescargar } from '../api'
import DesdeImagenes from './DesdeImagenes'
import { elegir } from '../test/util'

const foto = (nombre: string) => new File(['x'], nombre, { type: 'image/png' })

describe('DesdeImagenes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    URL.createObjectURL = vi.fn(() => 'blob:foto')
    URL.revokeObjectURL = vi.fn()
  })

  it('manda las imágenes en su orden, con el tamaño elegido', async () => {
    vi.mocked(enviarYDescargar).mockResolvedValue({ blob: new Blob(['x']), nombre: 'documento.pdf', tipo: 'application/pdf' })
    const { container } = render(<DesdeImagenes />)
    expect(screen.getByRole('button', { name: 'Añade alguna imagen' })).toBeDisabled()
    elegir(container, foto('uno.png'), foto('dos.png'))
    fireEvent.click(screen.getByRole('button', { name: 'Mover dos.png antes' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Carta' }))
    fireEvent.click(screen.getByRole('button', { name: 'Crear PDF con 2 imágenes' }))
    await screen.findByText('Listo')
    const fd = vi.mocked(enviarYDescargar).mock.calls[0]![1]
    expect(fd.getAll('archivos').map((f) => (f as File).name)).toEqual(['dos.png', 'uno.png'])
    expect([fd.get('tamano'), fd.get('orientacion')]).toEqual(['carta', 'auto'])
  })

  it('ajustar a la imagen apaga la orientación', () => {
    const { container } = render(<DesdeImagenes />)
    elegir(container, foto('uno.png'))
    fireEvent.click(screen.getByRole('radio', { name: 'Ajustar a la imagen' }))
    expect(screen.getByRole('radio', { name: 'Vertical' })).toBeDisabled()
  })

  it('quitar una imagen libera su memoria', () => {
    const { container } = render(<DesdeImagenes />)
    elegir(container, foto('uno.png'))
    fireEvent.click(screen.getByRole('button', { name: 'Quitar uno.png' }))
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:foto')
    expect(screen.queryByAltText(/uno\.png/)).not.toBeInTheDocument()
  })
})
