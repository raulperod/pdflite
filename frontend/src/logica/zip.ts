// ZIP sin comprimir (los PDF ya lo estan), hecho en el navegador: no hay que
// volver a subir nada al servidor. Sin ZIP64: hasta 4 GB, de sobra para un lote.
const TABLA = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c
})

function crc32(bytes: Uint8Array) {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = TABLA[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

// Numeros seguidos en little-endian: [valor, bytes].
type Par = [valor: number, bytes: 2 | 4]
function campos(...pares: Par[]) {
  const v = new DataView(new ArrayBuffer(pares.reduce<number>((s, [, n]) => s + n, 0)))
  let en = 0
  for (const [valor, n] of pares) {
    if (n === 2) v.setUint16(en, valor, true)
    else v.setUint32(en, valor, true)
    en += n
  }
  return v.buffer
}

const UTF8 = 0x800

// archivos: [{ nombre, blob }], con nombres ya distintos (ver nombresUnicos).
export async function crearZip(archivos: { nombre: string; blob: Blob }[]) {
  const hoy = new Date()
  const hora = (hoy.getHours() << 11) | (hoy.getMinutes() << 5) | (hoy.getSeconds() >> 1)
  const dia = ((hoy.getFullYear() - 1980) << 9) | ((hoy.getMonth() + 1) << 5) | hoy.getDate()
  const partes: BlobPart[] = []
  const indice: (ArrayBuffer | Uint8Array<ArrayBuffer>)[] = []
  let posicion = 0
  for (const { nombre, blob } of archivos) {
    const letras = new TextEncoder().encode(nombre)
    // De uno en uno: en memoria solo esta el archivo que se lee.
    const crc = crc32(new Uint8Array(await blob.arrayBuffer()))
    const comun: Par[] = [[20, 2], [UTF8, 2], [0, 2], [hora, 2], [dia, 2], [crc, 4], [blob.size, 4], [blob.size, 4], [letras.length, 2], [0, 2]]
    partes.push(campos([0x04034b50, 4], ...comun), letras, blob)
    indice.push(campos([0x02014b50, 4], [20, 2], ...comun, [0, 2], [0, 2], [0, 2], [0, 4], [posicion, 4]), letras)
    posicion += 30 + letras.length + blob.size
  }
  const largo = indice.reduce((s, p) => s + p.byteLength, 0)
  const n = archivos.length
  const fin = campos([0x06054b50, 4], [0, 2], [0, 2], [n, 2], [n, 2], [largo, 4], [posicion, 4], [0, 2])
  return new Blob([...partes, ...indice, fin], { type: 'application/zip' })
}

// Dos archivos con el mismo nombre se pisarian al descomprimir (Windows no
// distingue mayusculas): "a.pdf", "a_2.pdf"...
export function nombresUnicos(nombres: string[]) {
  const originales = new Set(nombres.map((n) => n.toLowerCase()))
  const usados = new Set<string>()
  return nombres.map((nombre) => {
    let final = nombre
    const punto = nombre.lastIndexOf('.')
    const [raiz, ext] = punto > 0 ? [nombre.slice(0, punto), nombre.slice(punto)] : [nombre, '']
    for (let n = 2; usados.has(final.toLowerCase()) || (n > 2 && originales.has(final.toLowerCase())); n++) {
      final = `${raiz}_${n}${ext}`
    }
    usados.add(final.toLowerCase())
    return final
  })
}
