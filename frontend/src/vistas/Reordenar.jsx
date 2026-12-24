import { useState } from 'react'
import SubirArchivos from '../componentes/SubirArchivos.jsx'
import ArchivoElegido from '../componentes/ArchivoElegido.jsx'
import AperturaPdf from '../componentes/AperturaPdf.jsx'
import ListaReordenable from '../componentes/ListaReordenable.jsx'
import HojaMiniatura from '../componentes/HojaMiniatura.jsx'
import Cargando from '../componentes/Cargando.jsx'
import Alerta from '../componentes/Alerta.jsx'
import ResultadoDescarga from '../componentes/ResultadoDescarga.jsx'
import NotaOriginal from '../componentes/NotaOriginal.jsx'
import { enviarJSON, enviarYDescargar } from '../api'

export default function Reordenar() {
  const [file, setFile] = useState(null)
  const [contrasena, setContrasena] = useState('')
  const [pideClave, setPideClave] = useState(false)
  const [restringido, setRestringido] = useState(false)
  const [paginas, setPaginas] = useState([]) // {clave, pagina, imagen}
  const [estado, setEstado] = useState('inicio') // inicio | cargando | listo | procesando
  const [error, setError] = useState(null)
  const [resultado, setResultado] = useState(null)
  const [enfocarSubida, setEnfocarSubida] = useState(false)

  function reiniciar() {
    setFile(null)
    setPideClave(false)
    setContrasena('')
    setPaginas([])
    setResultado(null)
    setError(null)
    setEstado('inicio')
    setEnfocarSubida(true)
  }

  function seleccionar(archivos) {
    setEnfocarSubida(false)
    setFile(archivos[0])
    setPideClave(false)
    setContrasena('')
    setPaginas([])
    setResultado(null)
    setError(null)
    setEstado('inicio')
    cargarPaginas(archivos[0], '')
  }

  async function cargarPaginas(archivo = file, clave = contrasena) {
    setError(null)
    const fd = new FormData()
    fd.append('archivo', archivo)
    if (clave) fd.append('contrasena', clave)
    setEstado('cargando')
    try {
      const datos = await enviarJSON('miniaturas', fd)
      setPaginas(datos.miniaturas.map((m) => ({ clave: m.pagina, pagina: m.pagina, imagen: m.imagen })))
      setRestringido(Boolean(datos.restringido))
      setEstado('listo')
    } catch (err) {
      if (err.pideContrasena) setPideClave(true)
      setError(err.message)
      setEstado('inicio')
    }
  }

  const cambiado = paginas.some((p, i) => p.pagina !== i + 1)

  async function aplicar() {
    setError(null)
    setResultado(null)
    const fd = new FormData()
    fd.append('archivo', file)
    fd.append('orden', paginas.map((p) => p.pagina).join(','))
    if (contrasena) fd.append('contrasena', contrasena)
    setEstado('procesando')
    try {
      setResultado(await enviarYDescargar('reordenar', fd, 'reordenado.pdf'))
      setEstado('listo')
    } catch (err) {
      setError(err.message)
      setEstado('listo')
    }
  }

  return (
    <div className="formulario">
      {file ? (
        <ArchivoElegido archivo={file} paginas={paginas.length || null} restringido={paginas.length > 0 && restringido} onCambiar={resultado || error ? null : reiniciar} />
      ) : (
        <SubirArchivos acepta="pdf" onSeleccion={seleccionar} enfocar={enfocarSubida} />
      )}

      {file && estado !== 'listo' && estado !== 'procesando' && (
        <AperturaPdf
          cargando={estado === 'cargando'}
          pideClave={pideClave}
          clave={contrasena}
          onClave={setContrasena}
          error={error}
          onCerrarError={() => setError(null)}
          onReintentar={() => cargarPaginas()}
          onOtroArchivo={reiniciar}
          idClave="reordenar-clave"
        />
      )}

      {paginas.length > 0 && (estado === 'listo' || estado === 'procesando') && (
        <>
          <p className="ayuda-reordenar">Arrastra las miniaturas o usa las flechas para reordenar:</p>
          <ListaReordenable
            items={paginas}
            onReordenar={(nuevo) => { setPaginas(nuevo); setResultado(null) }}
            clase="grid-paginas"
            eje="horizontal"
            etiqueta={(p) => `página ${p.pagina}`}
            render={(p, i) => (
              <div className="ficha-pagina">
                <span className="ficha-pagina__num">{i + 1}</span>
                <HojaMiniatura src={p.imagen} alt={`Página ${p.pagina}`} />
                <span className="ficha-pagina__orig">{p.pagina !== i + 1 ? `Antes era la ${p.pagina}` : null}</span>
              </div>
            )}
          />

          <Alerta tipo="error" onCerrar={() => setError(null)}>{error}</Alerta>

          {estado === 'procesando' ? (
            <Cargando mensaje="Guardando el nuevo orden…" />
          ) : resultado ? (
            <ResultadoDescarga resultado={resultado} onOtroArchivo={reiniciar} />
          ) : (
            <div className="envio">
              <button type="button" className="boton boton--primario boton--ancho" onClick={aplicar} disabled={!cambiado}>
                {cambiado ? 'Guardar el nuevo orden' : 'Mueve alguna página para guardar'}
              </button>
              <NotaOriginal />
            </div>
          )}
        </>
      )}
    </div>
  )
}
