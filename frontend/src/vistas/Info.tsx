import { useEffect, useRef, useState } from 'react'
import SubirArchivos from '../componentes/SubirArchivos'
import ArchivoElegido from '../componentes/ArchivoElegido'
import { Alerta, Boton, Cargando, Clave } from '../ui'
import { enviarJSON } from '../api'
import { comoError } from '../logica/errores'
import type { InfoPDF } from '../tipos/servidor'
import { fechaLegible, tamanoLegible } from '../logica/formato'

function Fila({ etiqueta, valor }: { etiqueta: string; valor: string | number | null }) {
  return (
    <div className="info-fila">
      <span className="info-fila__et">{etiqueta}</span>
      <span className="info-fila__val">{valor === null || valor === '' ? '—' : valor}</span>
    </div>
  )
}

export default function Info() {
  const [file, setFile] = useState<File | null>(null)
  const [contrasena, setContrasena] = useState('')
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<InfoPDF | null>(null)
  const tarjeta = useRef<HTMLDivElement>(null)
  // Con los datos completos a la vista, el foco va a ellos (el lector los lee a continuacion).
  useEffect(() => {
    if (info && (info.numero_paginas || !info.cifrado)) tarjeta.current?.focus()
  }, [info])

  async function consultar(archivo = file, clave = contrasena) {
    setError(null)
    setInfo(null)
    if (!archivo) return
    const fd = new FormData()
    fd.append('archivo', archivo)
    if (clave) fd.append('contrasena', clave)

    setCargando(true)
    try {
      setInfo(await enviarJSON<InfoPDF>('info', fd))
    } catch (e) {
      const err = comoError(e)
      setError(err.message)
    } finally {
      setCargando(false)
    }
  }

  return (
    <div className="formulario">
      {file ? (
        <ArchivoElegido archivo={file} paginas={info?.numero_paginas} onCambiar={error ? null : () => { setFile(null); setInfo(null); setError(null) }} />
      ) : (
        <SubirArchivos acepta="pdf" onSeleccion={(a) => { setFile(a[0]!); setContrasena(''); consultar(a[0], '') }} />
      )}

      {info?.cifrado && !info.numero_paginas && (
        <>
          <Clave
            id="info-clave"
            etiqueta="Contraseña de este PDF"
            ayuda="Este PDF está protegido. Escribe su contraseña para ver todos sus datos."
            valor={contrasena}
            onCambio={setContrasena}
            autoFocus
          />
          <Boton variante="primario" ancho onClick={() => consultar()} disabled={!contrasena}>
            Ver todos los datos
          </Boton>
        </>
      )}

      <Alerta tipo="error" onCerrar={() => setError(null)} accion={file ? { texto: 'Elegir otro archivo', onClick: () => { setFile(null); setInfo(null); setError(null) } } : null}>
        {error}
      </Alerta>

      {cargando && <Cargando mensaje="Leyendo el documento…" />}

      {info && (
        <div className="info-tarjeta" ref={tarjeta} tabIndex={-1} aria-label="Datos del documento">
          <Fila etiqueta="Nombre" valor={info.nombre} />
          <Fila etiqueta="Páginas" valor={info.numero_paginas} />
          <Fila etiqueta="Tamaño" valor={tamanoLegible(info.tamano_bytes)} />
          <Fila etiqueta="Contraseña" valor={info.restringido ? 'No la pide, pero su autor limitó usos como imprimir o editar' : info.cifrado ? 'Sí, está protegido' : 'No tiene'} />
          <Fila etiqueta="Título" valor={info.titulo} />
          <Fila etiqueta="Autor" valor={info.autor} />
          <Fila etiqueta="Asunto" valor={info.asunto} />
          <Fila etiqueta="Palabras clave" valor={info.palabras_clave} />
          <Fila etiqueta="Programa que lo creó" valor={info.creador} />
          <Fila etiqueta="Programa que lo guardó" valor={info.productor} />
          <Fila etiqueta="Creación" valor={fechaLegible(info.fecha_creacion)} />
          <Fila etiqueta="Modificación" valor={fechaLegible(info.fecha_modificacion)} />
        </div>
      )}
    </div>
  )
}
