import { fireEvent } from '@testing-library/react'
import type { InfoPDF, RespuestaMiniaturas } from '../tipos/servidor'

// Lo que comparten las pruebas de las pantallas.
export const pdf = (nombre = 'a.pdf') => new File(['%PDF'], nombre, { type: 'application/pdf' })
export const entrada = (c: ParentNode) => c.querySelector<HTMLInputElement>('input[type="file"]')!
export const elegir = (c: ParentNode, ...files: File[]) => fireEvent.change(entrada(c), { target: { files } })

export const miniaturas = (n: number, mas: Partial<RespuestaMiniaturas> = {}): RespuestaMiniaturas => ({
  numero_paginas: n,
  restringido: false,
  miniaturas: Array.from({ length: n }, (_, i) => ({ pagina: i + 1, ancho: 10, alto: 14, rotacion: 0, ancho_pt: 595, alto_pt: 842, imagen: 'data:image/png;base64,AA' })),
  ...mas,
})

export const info = (mas: Partial<InfoPDF> = {}): InfoPDF => ({
  nombre: 'a.pdf', numero_paginas: 3, tamano_bytes: 2048, tamano_legible: '2 KB', cifrado: false, pide_contrasena: false, restringido: false,
  titulo: null, autor: null, asunto: null, palabras_clave: null, creador: null, productor: null, fecha_creacion: null, fecha_modificacion: null, ...mas,
})

export const archivoDe = (fd: FormData, campo = 'archivo') => fd.get(campo) as File
export const textoDe = (fd: FormData, campo: string) => fd.get(campo) as string

// jsdom no mide nada: todo mide esto.
export const medida = (left: number, top: number, width: number, height: number) => new DOMRect(left, top, width, height)
