import { useRef, useState } from 'react'
import SubirArchivos from '../componentes/SubirArchivos'
import ArchivoElegido from '../componentes/ArchivoElegido'
import AperturaPdf from '../componentes/AperturaPdf'
import { Alerta, Boton, BotonIcono, Cargando } from '../ui'
import HojaMiniatura from '../componentes/HojaMiniatura'
import ResultadoDescarga from '../componentes/ResultadoDescarga'
import NotaOriginal from '../componentes/NotaOriginal'
import VisorGrande from '../componentes/VisorGrande'
import { agruparRotaciones, describirGiro, hayRotaciones, normalizarAngulo } from '../logica/rotaciones'
import { enviarJSON, enviarYDescargar } from '../api'
import type { Resultado } from '../api'
import { comoError } from '../logica/errores'
import type { PaginaVista } from '../tipos/paginas'
import type { RespuestaMiniaturas } from '../tipos/servidor'

export default function Rotar() {
  const [file, setFile] = useState<File | null>(null)
  const [contrasena, setContrasena] = useState('')
  const [pideClave, setPideClave] = useState(false)
  const [restringido, setRestringido] = useState(false)
  const [paginas, setPaginas] = useState<PaginaVista[]>([])
  const [rotaciones, setRotaciones] = useState<Record<number, number>>({}) // pagina -> 0|90|180|270
  const [anuncio, setAnuncio] = useState('') // ultimo giro, para lectores de pantalla
  const pulsacionesTodas = useRef(0)
  const [estado, setEstado] = useState<'inicio' | 'cargando' | 'listo' | 'procesando'>('inicio')
  const [error, setError] = useState<string | null>(null)
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const [ampliada, setAmpliada] = useState<PaginaVista | null>(null)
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
    setRotaciones({})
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
      setPaginas(datos.miniaturas.map((m) => ({ pagina: m.pagina, imagen: m.imagen })))
      setRestringido(Boolean(datos.restringido))
      setRotaciones({})
      setEstado('listo')
    } catch (e) {
      const err = comoError(e)
      if (err.pideContrasena) setPideClave(true)
      setError(err.message)
      setEstado('inicio')
    }
  }

  function girar(pagina: number, delta: number) {
    setAnuncio(`Página ${pagina} ${describirGiro(normalizarAngulo(rotaciones[pagina], delta))}`)
    setRotaciones((r) => ({ ...r, [pagina]: normalizarAngulo(r[pagina], delta) }))
    setResultado(null)
  }

  function girarTodas(delta: number) {
    // El anuncio cambia en cada pulsación: si todas quedan iguales dice el ángulo;
    // si no, cuenta las pulsaciones para que el lector de pantalla repita el aviso.
    const angulos = paginas.map((p) => normalizarAngulo(rotaciones[p.pagina], delta))
    const iguales = angulos.every((a) => a === angulos[0])
    pulsacionesTodas.current += 1
    setAnuncio(
      iguales
        ? `Todas las páginas ${describirGiro(angulos[0], 'plural')}`
        : `Todas las páginas giradas ${delta > 0 ? 'a la derecha' : 'a la izquierda'} (${pulsacionesTodas.current})`
    )
    setRotaciones((r) => {
      const nuevo: Record<number, number> = {}
      for (const p of paginas) nuevo[p.pagina] = normalizarAngulo(r[p.pagina], delta)
      return nuevo
    })
    setResultado(null)
  }

  async function aplicar() {
    setError(null)
    setResultado(null)

    // Agrupar paginas por angulo neto (ignorando 0).
    const grupos = agruparRotaciones(paginas, rotaciones)
    if (!hayRotaciones(grupos)) {
      setError('Gira al menos una página antes de guardar.')
      return
    }

    setEstado('procesando')
    try {
      // Se aplican las rotaciones encadenando: el resultado de un angulo es la
      // entrada del siguiente (cada pagina se rota como mucho una vez).
      let entrada = file!
      let ultimo: Resultado | null = null
      for (const ang of [90, 180, 270] as const) {
        if (!grupos[ang].length) continue
        const fd = new FormData()
        fd.append('archivo', entrada)
        fd.append('grados', String(ang))
        fd.append('paginas', grupos[ang].join(','))
        if (contrasena) fd.append('contrasena', contrasena)
        ultimo = await enviarYDescargar('rotar', fd, 'rotado.pdf')
        entrada = new File([ultimo.blob], 'rotado.pdf', { type: 'application/pdf' })
      }
      setResultado(ultimo)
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

      {file && paginas.length === 0 && (
        <AperturaPdf
          cargando={estado === 'cargando'}
          pideClave={pideClave}
          clave={contrasena}
          onClave={setContrasena}
          error={error}
          onCerrarError={() => setError(null)}
          onReintentar={() => cargarPaginas()}
          onOtroArchivo={reiniciar}
          idClave="rotar-clave"
        />
      )}

      {paginas.length > 0 && (
        <>
          <div className="barra-rotar">
            <Boton icono="ui-girar-izq" onClick={() => girarTodas(-90)}>Girar todas a la izquierda</Boton>
            <Boton icono="ui-girar-der" onClick={() => girarTodas(90)}>Girar todas a la derecha</Boton>
            <Boton variante="texto" onClick={() => { setRotaciones({}); setResultado(null) }} disabled={!Object.values(rotaciones).some(Boolean)}>Dejar todas como estaban</Boton>
          </div>

          <p className="sr" aria-live="polite">{anuncio}</p>
          <div className="grid-paginas">
            {paginas.map((p) => {
              const ang = rotaciones[p.pagina] || 0
              return (
                <div key={p.pagina} className={`ficha-pagina ${ang ? 'ficha-pagina--rotada' : ''}`}>
                  <span className="ficha-pagina__num">{p.pagina}</span>
                  <HojaMiniatura src={p.imagen} alt={`Página ${p.pagina}`} angulo={ang}>
                    <BotonIcono icono="ui-lupa" variante="redondo" onClick={() => setAmpliada(p)} etiqueta={`Ver la página ${p.pagina} en grande`} />
                  </HojaMiniatura>
                  <div className="ficha-pagina__rot">
                    <BotonIcono icono="ui-girar-izq" variante="borde" onClick={() => girar(p.pagina, -90)} etiqueta={`Girar página ${p.pagina} a la izquierda`} />
                    <span>{describirGiro(ang, 'corto')}</span>
                    <BotonIcono icono="ui-girar-der" variante="borde" onClick={() => girar(p.pagina, 90)} etiqueta={`Girar página ${p.pagina} a la derecha`} />
                  </div>
                </div>
              )
            })}
          </div>

          <Alerta tipo="error" onCerrar={() => setError(null)}>{error}</Alerta>
          <VisorGrande pagina={ampliada} onCerrar={() => setAmpliada(null)} />

          {estado === 'procesando' ? (
            <Cargando mensaje="Girando páginas…" />
          ) : resultado ? (
            <ResultadoDescarga resultado={resultado} onOtroArchivo={reiniciar} />
          ) : (
            <div className="envio">
              <Boton variante="primario" ancho onClick={aplicar} disabled={!Object.values(rotaciones).some(Boolean)}>
                {Object.values(rotaciones).some(Boolean) ? 'Guardar las páginas giradas' : 'Gira alguna página para guardar'}
              </Boton>
              <NotaOriginal />
            </div>
          )}
        </>
      )}
    </div>
  )
}
