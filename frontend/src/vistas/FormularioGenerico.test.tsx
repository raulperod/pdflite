import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('../api', () => ({ enviarJSON: vi.fn(), enviarYDescargar: vi.fn(), descargarBlob: vi.fn() }))
import * as api from '../api'
import FormularioGenerico from './FormularioGenerico'
import { buscarHerramienta } from '../herramientas'

const enviarJSON = vi.mocked(api.enviarJSON)
const enviarYDescargar = vi.mocked(api.enviarYDescargar)

const pdf = (nombre = 'factura.pdf') => new File([new Uint8Array([37, 80, 68, 70])], nombre, { type: 'application/pdf' })
const ok = { blob: new Blob(['x']), nombre: 'r.pdf', tipo: 'application/pdf', origenBytes: 10 }
const elegir = (container: ParentNode, archivo = pdf()) =>
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [archivo] } })

describe('FormularioGenerico', () => {
  beforeEach(() => vi.clearAllMocks())

  it('revisa el archivo al elegirlo: un PDF dañado avisa antes de configurar nada', async () => {
    enviarJSON.mockRejectedValueOnce(new Error('«factura.pdf» no es un PDF válido.'))
    const { container } = render(<FormularioGenerico herramienta={buscarHerramienta('comprimir')!} />)
    elegir(container)
    expect(await screen.findByRole('alert')).toHaveTextContent('no es un PDF válido')
    expect(screen.queryByRole('button', { name: 'Comprimir PDF' })).not.toBeInTheDocument()
    // Cerrar el aviso devuelve la zona de subida (sin callejon sin salida).
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar aviso' }))
    expect(container.querySelector('.dropzone')!).toBeInTheDocument()
  })

  it('"Hacer lo mismo con otro archivo" conserva las opciones; el foco va a Descargar', async () => {
    enviarJSON.mockResolvedValue({ numero_paginas: 3, cifrado: false })
    enviarYDescargar.mockResolvedValue(ok)
    const { container } = render(<FormularioGenerico herramienta={buscarHerramienta('comprimir')!} />)
    elegir(container)
    await screen.findByText(/3 páginas/)
    fireEvent.click(screen.getByLabelText('Mucho: fotos menos nítidas'))
    fireEvent.click(screen.getByRole('button', { name: 'Comprimir PDF' }))
    const descargar = await screen.findByRole('button', { name: 'Descargar' })
    expect(descargar).toHaveFocus()
    // Solo una forma de cambiar de archivo a la vista
    expect(screen.queryByRole('button', { name: 'Cambiar archivo' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Hacer lo mismo con otro archivo' }))
    expect(container.querySelector('.dropzone')!).toHaveFocus()
    expect(screen.getByLabelText('Mucho: fotos menos nítidas')).toBeChecked()
  })

  it('cambiar una opcion retira el resultado anterior', async () => {
    enviarJSON.mockResolvedValue({ numero_paginas: 1, cifrado: false })
    enviarYDescargar.mockResolvedValue(ok)
    const { container } = render(<FormularioGenerico herramienta={buscarHerramienta('comprimir')!} />)
    elegir(container)
    await screen.findByText(/1 página/)
    fireEvent.click(screen.getByRole('button', { name: 'Comprimir PDF' }))
    await screen.findByRole('button', { name: 'Descargar' })
    fireEvent.click(screen.getByLabelText('Poco: se ve igual'))
    expect(screen.queryByRole('button', { name: 'Descargar' })).not.toBeInTheDocument()
  })

  it('un PDF protegido pide su contraseña al elegirlo', async () => {
    enviarJSON.mockResolvedValue({ numero_paginas: null, cifrado: true, pide_contrasena: true })
    const { container } = render(<FormularioGenerico herramienta={buscarHerramienta('comprimir')!} />)
    elegir(container)
    expect(await screen.findByLabelText('Contraseña de este PDF')).toBeInTheDocument()
  })

  describe('comprimir a un tamaño', () => {
    const comprimir = async (peso: number) => {
      enviarJSON.mockResolvedValue({ numero_paginas: 3, cifrado: false })
      enviarYDescargar.mockResolvedValue({ ...ok, blob: { size: peso } as Blob })
      const { container } = render(<FormularioGenerico herramienta={buscarHerramienta('comprimir')!} />)
      elegir(container)
      await screen.findByText(/3 páginas/)
      expect(screen.queryByLabelText(/^Tamaño máximo/)).not.toBeInTheDocument()
      fireEvent.click(screen.getByLabelText('Que pese menos de…'))
      expect(screen.getByLabelText(/^Tamaño máximo/)).toHaveValue(10)
      fireEvent.click(screen.getByRole('button', { name: '5 MB' }))
      fireEvent.click(screen.getByRole('button', { name: 'Comprimir PDF' }))
      await screen.findByRole('button', { name: 'Descargar' })
      const fd = enviarYDescargar.mock.calls.at(-1)![1]
      expect([fd.get('nivel'), fd.get('objetivo_mb')]).toEqual(['objetivo', '5'])
    }

    it('si lo consigue no dice nada más', async () => {
      await comprimir(5 * 1024 * 1024)
      expect(screen.queryByText(/No se pudo bajar/)).not.toBeInTheDocument()
    })

    it('si no llega, dice cuánto pesa', async () => {
      await comprimir(6.2 * 1024 * 1024)
      expect(screen.getByText(/No se pudo bajar de 5 MB.*6,2 MB/)).toBeInTheDocument()
    })

    it('si se pasa por muy poco, no dice dos veces lo mismo', async () => {
      await comprimir(5.03 * 1024 * 1024)
      expect(screen.getByText(/No se pudo bajar de 5 MB: quedó en 5,03 MB/)).toBeInTheDocument()
    })
  })

  it('folio: se compone con sus partes y la vista previa lo muestra', async () => {
    enviarJSON.mockResolvedValue({
      numero_paginas: 2,
      miniaturas: [{ pagina: 1, ancho: 10, alto: 14, ancho_pt: 595, alto_pt: 842, imagen: 'data:image/png;base64,AA' }],
    })
    enviarYDescargar.mockResolvedValue(ok)
    const { container } = render(<FormularioGenerico herramienta={buscarHerramienta('numeros-pagina')!} />)
    elegir(container)
    await screen.findByText(/2 páginas/)
    fireEvent.change(screen.getByLabelText('Cómo se escribe'), { target: { value: 'folio' } })
    fireEvent.change(screen.getByLabelText('Texto delante'), { target: { value: 'EXP-' } })
    fireEvent.change(screen.getByLabelText('Texto detrás'), { target: { value: '/26' } })
    // Vacío, el servidor empieza en 1.
    fireEvent.change(screen.getByLabelText('Empezar a contar en'), { target: { value: '' } })
    expect(screen.getByText(/«EXP-000001\/26»/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Empezar a contar en'), { target: { value: '123' } })
    expect(screen.getByText(/«EXP-000123\/26»/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Añadir números de página' }))
    await screen.findByRole('button', { name: 'Descargar' })
    const fd = enviarYDescargar.mock.calls.at(-1)![1]
    expect(['formato', 'prefijo', 'cifras', 'sufijo', 'inicio'].map((c) => fd.get(c))).toEqual(['{n}', 'EXP-', '6', '/26', '123'])
  })

  it('un PDF que solo tiene restricciones no pide contraseña y avisa', async () => {
    enviarJSON.mockResolvedValue({ numero_paginas: 3, cifrado: true, pide_contrasena: false, restringido: true })
    const { container } = render(<FormularioGenerico herramienta={buscarHerramienta('comprimir')!} />)
    elegir(container)
    expect(await screen.findByText(/restricciones de su autor.*resultado no las llevará/i)).toBeInTheDocument()
    expect(screen.queryByLabelText('Contraseña de este PDF')).not.toBeInTheDocument()
    // Con otro archivo el aviso no se queda.
    enviarJSON.mockResolvedValue({ numero_paginas: 1, cifrado: false })
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar archivo' }))
    elegir(container)
    await screen.findByText(/1 página/)
    expect(screen.queryByText(/restricciones/)).not.toBeInTheDocument()
  })

  it('quitar contraseña: si solo hay restricciones no hay nada que escribir', async () => {
    enviarJSON.mockResolvedValue({ numero_paginas: 3, cifrado: true, pide_contrasena: false, restringido: true })
    enviarYDescargar.mockResolvedValue(ok)
    const { container } = render(<FormularioGenerico herramienta={buscarHerramienta('desproteger')!} />)
    elegir(container)
    await screen.findByText(/restricciones de su autor.*resultado no las llevará/i)
    expect(screen.queryByLabelText(/Contraseña actual/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Quitar contraseña' }))
    await screen.findByRole('button', { name: 'Descargar' })
    expect(enviarYDescargar.mock.calls[0]![1].get('contrasena')).toBeNull()
  })

  it('quitar contraseña: si es incorrecta no aparece un segundo campo', async () => {
    enviarJSON.mockResolvedValue({ numero_paginas: null, cifrado: true, pide_contrasena: true })
    enviarYDescargar.mockRejectedValue(Object.assign(new Error('La contraseña del PDF es incorrecta.'), { pideContrasena: true }))
    const { container } = render(<FormularioGenerico herramienta={buscarHerramienta('desproteger')!} />)
    elegir(container)
    fireEvent.change(await screen.findByLabelText(/Contraseña actual/), { target: { value: 'mala' } })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Quitar contraseña' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Quitar contraseña' }))
    await screen.findByText('La contraseña del PDF es incorrecta.')
    expect(screen.queryByLabelText('Contraseña de este PDF')).not.toBeInTheDocument()
  })

  it('marca de agua: el aviso de restricciones llega con la vista previa', async () => {
    enviarJSON.mockResolvedValue({
      numero_paginas: 2,
      restringido: true,
      miniaturas: [{ pagina: 1, ancho: 10, alto: 14, ancho_pt: 595, alto_pt: 842, imagen: 'data:image/png;base64,AA' }],
    })
    const { container } = render(<FormularioGenerico herramienta={buscarHerramienta('marca-agua')!} />)
    elegir(container)
    expect(await screen.findByText(/restricciones de su autor.*resultado no las llevará/i)).toBeInTheDocument()
  })

  it('marca de agua: «BORRADOR» es un valor real, la posición se elige en la hoja y hay vista previa', async () => {
    enviarJSON.mockResolvedValue({
      numero_paginas: 2,
      miniaturas: [{ pagina: 1, ancho: 10, alto: 14, ancho_pt: 595, alto_pt: 842, imagen: 'data:image/png;base64,AA' }],
    })
    const { container } = render(<FormularioGenerico herramienta={buscarHerramienta('marca-agua')!} />)
    elegir(container)
    await waitFor(() => expect(container.querySelector('.vista-previa__texto')!).toHaveTextContent('BORRADOR'))
    expect(screen.getByLabelText(/Texto de la marca/)).toHaveValue('BORRADOR')
    fireEvent.click(screen.getByLabelText('Superior derecha'))
    const marca = container.querySelector('.vista-previa__texto')
    expect(parseFloat((marca as HTMLElement).style.top)).toBeLessThan(20) // arriba, pero entera dentro de la hoja
    // Lo poco frecuente queda plegado
    expect(screen.getByText('Más opciones').closest('details')).not.toHaveAttribute('open')
  })

  it('la revisión de un archivo anterior no pisa la del nuevo', async () => {
    let resolverA
    enviarJSON
      .mockImplementationOnce(() => new Promise((r) => { resolverA = r }))
      .mockResolvedValueOnce({ numero_paginas: 2, cifrado: false })
    const { container } = render(<FormularioGenerico herramienta={buscarHerramienta('comprimir')!} />)
    elegir(container, pdf('a.pdf'))
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar archivo' }))
    elegir(container, pdf('b.pdf'))
    await screen.findByText(/2 páginas/)
    resolverA!({ numero_paginas: 9, cifrado: true, pide_contrasena: true })
    await new Promise((r) => setTimeout(r, 0))
    expect(screen.getByText(/2 páginas/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Contraseña de este PDF')).not.toBeInTheDocument()
  })
})
