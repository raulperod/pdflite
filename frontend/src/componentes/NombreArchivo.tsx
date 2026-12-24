import { Fragment } from 'react'

// "contrato_firmado_2026.pdf" se parte en "contrato_ | firmado_ | 2026.pdf"
// cuando no cabe, nunca a mitad de una palabra.
export default function NombreArchivo({ nombre }: { nombre: string }) {
  const trozos = nombre.split(/(?<=[_\-.\s])/)
  return trozos.map((t, i) => (
    <Fragment key={i}>
      {t}
      {i < trozos.length - 1 && <wbr />}
    </Fragment>
  ))
}
