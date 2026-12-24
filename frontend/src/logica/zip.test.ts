import { describe, it, expect } from 'vitest'
import { crearZip, nombresUnicos } from './zip'

const leer = (blob: Blob) => new Promise<DataView<ArrayBuffer>>((resolve) => {
  const r = new FileReader()
  r.onload = () => resolve(new DataView(r.result as ArrayBuffer))
  r.readAsArrayBuffer(blob)
})
const texto = (v: DataView<ArrayBuffer>, desde: number, largo: number) => new TextDecoder().decode(new Uint8Array(v.buffer, desde, largo))

describe('crearZip', () => {
  it('guarda cada archivo con su nombre, su contenido y su CRC', async () => {
    const zip = await crearZip([
      { nombre: 'a.pdf', blob: new Blob(['123456789']) },
      { nombre: 'año.pdf', blob: new Blob([]) },
    ])
    const v = await leer(zip)
    expect(v.getUint32(0, true)).toBe(0x04034b50)
    expect(v.getUint32(14, true)).toBe(0xcbf43926) // CRC-32 de «123456789»
    expect([v.getUint32(18, true), v.getUint32(22, true)]).toEqual([9, 9])
    expect(texto(v, 30, 5)).toBe('a.pdf')
    expect(texto(v, 35, 9)).toBe('123456789')
    const fin = v.byteLength - 22
    expect(v.getUint32(fin, true)).toBe(0x06054b50)
    expect(v.getUint16(fin + 10, true)).toBe(2)
    const indice = v.getUint32(fin + 16, true)
    expect(v.getUint32(indice, true)).toBe(0x02014b50)
    expect(v.getUint32(indice + 46 + 5 + 42, true)).toBe(44) // donde empieza el segundo
    expect(v.getUint16(indice + 8, true) & 0x800).toBe(0x800) // nombres en UTF-8
    expect(zip.type).toBe('application/zip')
  })

  it('no repite nombres', () => {
    expect(nombresUnicos(['a.pdf', 'A.pdf', 'a_2.pdf', 'a.pdf', 'b'])).toEqual(['a.pdf', 'A_3.pdf', 'a_2.pdf', 'a_4.pdf', 'b'])
  })
})
