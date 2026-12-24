import { useEffect, useRef, useState } from 'react'
import SubirArchivos from '../componentes/SubirArchivos.jsx'
import ArchivoElegido from '../componentes/ArchivoElegido.jsx'
import Cargando from '../componentes/Cargando.jsx'
import Alerta from '../componentes/Alerta.jsx'
import CampoClave from '../componentes/CampoClave.jsx'
import { enviarJSON } from '../api'
import { fechaLegible, tamanoLegible } from '../logica/formato.js'

function Fila({ etiqueta, valor }) {
  return (
    <div className="info-fila">
      <span className="info-fila__et">{etiqueta}</span>
      <span className="info-fila__val">{valor === null || valor === undefined || valor === '' ? '—' : valor}</span>
    </div>
  )
}

export default function Info() {
  const [file, setFile] = useState(null)
  const [contrasena, setContrasena] = useState('')
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState(null)
  const [info, setInfo] = useState(null)
  const tarjeta = useRef(null)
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
      setInfo(await enviarJSON('info', fd))
    } catch (err) {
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
        <SubirArchivos acepta="pdf" onSeleccion={(a) => { setFile(a[0]); setContrasena(''); consultar(a[0], '') }} />
      )}

      {info?.cifrado && !info.numero_paginas && (
        <>
          <CampoClave
            id="info-clave"
            etiqueta="Contraseña de este PDF"
            ayuda="Este PDF está protegido. Escribe su contraseña para ver todos sus datos."
            valor={contrasena}
            onCambio={setContrasena}
            autoFocus
          />
          <button type="button" className="boton boton--primario boton--ancho" onClick={() => consultar()} disabled={!contrasena}>
            Ver todos los datos
          </button>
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
