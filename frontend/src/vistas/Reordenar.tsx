import { useState } from 'react'
import SubirArchivos from '../componentes/SubirArchivos'
import ArchivoElegido from '../componentes/ArchivoElegido'
import AperturaPdf from '../componentes/AperturaPdf'
import ListaReordenable from '../componentes/ListaReordenable'
import HojaMiniatura from '../componentes/HojaMiniatura'
import { Alerta, Boton, Cargando } from '../ui'
import ResultadoDescarga from '../componentes/ResultadoDescarga'
import NotaOriginal from '../componentes/NotaOriginal'
import { enviarJSON, enviarYDescargar } from '../api'
import type { Resultado } from '../api'
import { comoError } from '../logica/errores'
import type { PaginaVista } from '../tipos/paginas'
import type { RespuestaMiniaturas } from '../tipos/servidor'

export default function Reordenar() {
  const [file, setFile] = useState<File | null>(null)
  const [contrasena, setContrasena] = useState('')
  const [pideClave, setPideClave] = useState(false)
  const [restringido, setRestringido] = useState(false)
  const [paginas, setPaginas] = useState<(PaginaVista & { clave: number })[]>([])
  const [estado, setEstado] = useState<'inicio' | 'cargando' | 'listo' | 'procesando'>('inicio')
  const [error, setError] = useState<string | null>(null)
  const [resultado, setResultado] = useState<Resultado | null>(null)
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

  function seleccionar(archivos: File[]) {
    setEnfocarSubida(false)
    setFile(archivos[0]!)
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
    fd.append('archivo', archivo!)
    if (clave) fd.append('contrasena', clave)
    setEstado('cargando')
    try {
      const datos = await enviarJSON<RespuestaMiniaturas>('miniaturas', fd)
      setPaginas(datos.miniaturas.map((m) => ({ clave: m.pagina, pagina: m.pagina, imagen: m.imagen })))
      setRestringido(Boolean(datos.restringido))
      setEstado('listo')
    } catch (e) {
      const err = comoError(e)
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
    fd.append('archivo', file!)
    fd.append('orden', paginas.map((p) => p.pagina).join(','))
    if (contrasena) fd.append('contrasena', contrasena)
    setEstado('procesando')
    try {
      setResultado(await enviarYDescargar('reordenar', fd, 'reordenado.pdf'))
      setEstado('listo')
    } catch (e) {
      const err = comoError(e)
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
              <Boton variante="primario" ancho onClick={aplicar} disabled={!cambiado}>
                {cambiado ? 'Guardar el nuevo orden' : 'Mueve alguna página para guardar'}
              </Boton>
              <NotaOriginal />
            </div>
          )}
        </>
      )}
    </div>
  )
}
