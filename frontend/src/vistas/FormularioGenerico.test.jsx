import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('../api', () => ({ enviarJSON: vi.fn(), enviarYDescargar: vi.fn(), descargarBlob: vi.fn() }))
import { enviarJSON, enviarYDescargar } from '../api'
import FormularioGenerico from './FormularioGenerico.jsx'
import { buscarHerramienta } from '../herramientas.js'

const pdf = (nombre = 'factura.pdf') => new File([new Uint8Array([37, 80, 68, 70])], nombre, { type: 'application/pdf' })
const ok = { blob: new Blob(['x']), nombre: 'r.pdf', tipo: 'application/pdf', origenBytes: 10 }
const elegir = (container, archivo = pdf()) =>
  fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [archivo] } })

describe('FormularioGenerico', () => {
  beforeEach(() => vi.clearAllMocks())

  it('revisa el archivo al elegirlo: un PDF dañado avisa antes de configurar nada', async () => {
    enviarJSON.mockRejectedValueOnce(new Error('«factura.pdf» no es un PDF válido.'))
    const { container } = render(<FormularioGenerico herramienta={buscarHerramienta('comprimir')} />)
    elegir(container)
    expect(await screen.findByRole('alert')).toHaveTextContent('no es un PDF válido')
    expect(screen.queryByRole('button', { name: 'Comprimir PDF' })).not.toBeInTheDocument()
    // Cerrar el aviso devuelve la zona de subida (sin callejon sin salida).
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar aviso' }))
    expect(container.querySelector('.dropzone')).toBeInTheDocument()
  })

  it('"Hacer lo mismo con otro archivo" conserva las opciones; el foco va a Descargar', async () => {
    enviarJSON.mockResolvedValue({ numero_paginas: 3, cifrado: false })
    enviarYDescargar.mockResolvedValue(ok)
    const { container } = render(<FormularioGenerico herramienta={buscarHerramienta('comprimir')} />)
    elegir(container)
    await screen.findByText(/3 páginas/)
    fireEvent.click(screen.getByLabelText('Mucho: fotos menos nítidas'))
    fireEvent.click(screen.getByRole('button', { name: 'Comprimir PDF' }))
    const descargar = await screen.findByRole('button', { name: 'Descargar' })
    expect(descargar).toHaveFocus()
    // Solo una forma de cambiar de archivo a la vista
    expect(screen.queryByRole('button', { name: 'Cambiar archivo' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Hacer lo mismo con otro archivo' }))
    expect(container.querySelector('.dropzone')).toHaveFocus()
    expect(screen.getByLabelText('Mucho: fotos menos nítidas')).toBeChecked()
  })

  it('cambiar una opcion retira el resultado anterior', async () => {
    enviarJSON.mockResolvedValue({ numero_paginas: 1, cifrado: false })
    enviarYDescargar.mockResolvedValue(ok)
    const { container } = render(<FormularioGenerico herramienta={buscarHerramienta('comprimir')} />)
    elegir(container)
    await screen.findByText(/1 página/)
    fireEvent.click(screen.getByRole('button', { name: 'Comprimir PDF' }))
    await screen.findByRole('button', { name: 'Descargar' })
    fireEvent.click(screen.getByLabelText('Poco: se ve igual'))
    expect(screen.queryByRole('button', { name: 'Descargar' })).not.toBeInTheDocument()
  })

  it('un PDF protegido pide su contraseña al elegirlo', async () => {
    enviarJSON.mockResolvedValue({ numero_paginas: null, cifrado: true })
    const { container } = render(<FormularioGenerico herramienta={buscarHerramienta('comprimir')} />)
    elegir(container)
    expect(await screen.findByLabelText('Contraseña de este PDF')).toBeInTheDocument()
  })

  it('marca de agua: «BORRADOR» es un valor real, la posición se elige en la hoja y hay vista previa', async () => {
    enviarJSON.mockResolvedValue({
      numero_paginas: 2,
      miniaturas: [{ pagina: 1, ancho: 10, alto: 14, ancho_pt: 595, alto_pt: 842, imagen: 'data:image/png;base64,AA' }],
    })
    const { container } = render(<FormularioGenerico herramienta={buscarHerramienta('marca-agua')} />)
    elegir(container)
    await waitFor(() => expect(container.querySelector('.vista-previa__texto')).toHaveTextContent('BORRADOR'))
    expect(screen.getByLabelText(/Texto de la marca/)).toHaveValue('BORRADOR')
    fireEvent.click(screen.getByLabelText('Superior derecha'))
    const marca = container.querySelector('.vista-previa__texto')
    expect(parseFloat(marca.style.top)).toBeLessThan(20) // arriba, pero entera dentro de la hoja
    // Lo poco frecuente queda plegado
    expect(screen.getByText('Más opciones').closest('details')).not.toHaveAttribute('open')
  })

  it('la revisión de un archivo anterior no pisa la del nuevo', async () => {
    let resolverA
    enviarJSON
      .mockImplementationOnce(() => new Promise((r) => { resolverA = r }))
      .mockResolvedValueOnce({ numero_paginas: 2, cifrado: false })
    const { container } = render(<FormularioGenerico herramienta={buscarHerramienta('comprimir')} />)
    elegir(container, pdf('a.pdf'))
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar archivo' }))
    elegir(container, pdf('b.pdf'))
    await screen.findByText(/2 páginas/)
    resolverA({ numero_paginas: 9, cifrado: true })
    await new Promise((r) => setTimeout(r, 0))
    expect(screen.getByText(/2 páginas/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Contraseña de este PDF')).not.toBeInTheDocument()
  })
})
