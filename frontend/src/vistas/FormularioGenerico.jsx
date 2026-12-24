import { useMemo, useRef, useState } from 'react'
import SubirArchivos from '../componentes/SubirArchivos.jsx'
import ArchivoElegido from '../componentes/ArchivoElegido.jsx'
import CampoOpcion from '../componentes/CampoOpcion.jsx'
import CampoClave from '../componentes/CampoClave.jsx'
import Cargando from '../componentes/Cargando.jsx'
import Alerta from '../componentes/Alerta.jsx'
import NotaOriginal from '../componentes/NotaOriginal.jsx'
import VistaPrevia from '../componentes/VistaPrevia.jsx'
import ResultadoDescarga from '../componentes/ResultadoDescarga.jsx'
import { camposVisibles, valoresIniciales } from '../logica/campos.js'
import { tamanoLegible, tamanoPreciso } from '../logica/formato.js'
import { enviarJSON, enviarYDescargar } from '../api'

// Formulario configurable para las herramientas "genericas": un archivo PDF +
// campos de opciones declarados en el registro, con resultado descargable.
// - El archivo se revisa al elegirlo (no al final): si esta danado o protegido
//   se dice en ese momento.
// - Los campos `avanzado` quedan dentro de "Más opciones".
// - Las herramientas con `vistaPrevia` muestran la primera pagina con el cambio.
export default function FormularioGenerico({ herramienta }) {
  const campos = herramienta.campos || []
  const [archivos, setArchivos] = useState([])
  const [valores, setValores] = useState(() => valoresIniciales(campos))
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState(null)
  const [resultado, setResultado] = useState(null)
  // Revision del archivo al elegirlo: paginas, primera hoja y si es valido.
  const [revision, setRevision] = useState({ estado: 'nada' }) // nada | revisando | ok | malo
  // La contrasena del PDF solo se pide si hace falta.
  const [pideClave, setPideClave] = useState(false)
  const [clavePdf, setClavePdf] = useState('')
  const [enfocarSubida, setEnfocarSubida] = useState(false)
  // Cada archivo elegido abre un turno: la revision de uno anterior ya no escribe nada.
  const turno = useRef(0)

  const quitaClave = herramienta.id === 'desproteger' // aqui la contrasena es el propio campo
  const visibles = useMemo(
    // Si el PDF se abre sin contrasena no hay ninguna que escribir para quitarla.
    () => (quitaClave && revision.restringido ? [] : camposVisibles(campos, valores)),
    [campos, valores, quitaClave, revision.restringido]
  )
  const basicos = visibles.filter((c) => !c.avanzado)
  const avanzados = visibles.filter((c) => c.avanzado)

  function cambiar(nombre, valor) {
    setValores((v) => ({ ...v, [nombre]: valor }))
    setResultado(null) // un "Listo" de otros ajustes ya no vale
  }

  async function revisar(archivo) {
    const mio = ++turno.current
    const vigente = () => mio === turno.current
    setRevision({ estado: 'revisando' })
    const fd = new FormData()
    fd.append('archivo', archivo)
    try {
      if (herramienta.vistaPrevia) {
        fd.append('hasta', '1')
        try {
          const datos = await enviarJSON('miniaturas', fd)
          if (!vigente()) return
          setRevision({ estado: 'ok', paginas: datos.numero_paginas, primera: datos.miniaturas[0], restringido: datos.restringido })
          return
        } catch (err) {
          if (!err.pideContrasena) throw err
        }
      }
      const fdInfo = new FormData()
      fdInfo.append('archivo', archivo)
      const info = await enviarJSON('info', fdInfo)
      if (!vigente()) return
      setRevision({ estado: 'ok', paginas: info.numero_paginas, restringido: info.restringido })
      if (info.pide_contrasena && !quitaClave) setPideClave(true)
      if (!info.cifrado && quitaClave) {
        setError('Este PDF no tiene contraseña: ya se puede abrir sin ella. Elige otro archivo si te equivocaste.')
      }
    } catch (err) {
      if (!vigente()) return
      setRevision({ estado: 'malo' })
      setError(err.message)
    }
  }

  function seleccionar(lista) {
    setArchivos(lista)
    setResultado(null)
    setError(null)
    setPideClave(false)
    setClavePdf('')
    setEnfocarSubida(false)
    revisar(lista[0])
  }

  async function enviar(e) {
    e.preventDefault()
    setError(null)
    setResultado(null)

    if (!archivos.length) {
      setError('Selecciona un archivo PDF.')
      return
    }
    // Validacion de campos requeridos visibles.
    for (const c of visibles) {
      if (c.requerido) {
        const val = valores[c.nombre]
        if (val === '' || val === null || val === undefined) {
          setError(`Falta rellenar «${c.etiqueta}».`)
          return
        }
      }
      if (c.debeCoincidir && valores[c.nombre] !== valores[c.debeCoincidir]) {
        setError('Las dos contraseñas no coinciden. Escríbelas de nuevo (puedes pulsar «Mostrar» para comprobarlas).')
        return
      }
    }

    const fd = new FormData()
    fd.append('archivo', archivos[0])
    if (pideClave && clavePdf) fd.append('contrasena', clavePdf)
    for (const c of visibles) {
      const val = valores[c.nombre]
      if (c.noEnviar) continue
      if (c.tipo === 'archivo-imagen') {
        if (val) fd.append(c.nombre, val)
      } else if (val !== '' && val !== null && val !== undefined) {
        fd.append(c.nombre, c.opciones?.find((o) => o.valor === val)?.envia ?? val)
      }
    }

    setCargando(true)
    try {
      const res = await enviarYDescargar(herramienta.endpoint, fd, 'resultado.pdf')
      const tope = valores.nivel === 'objetivo' ? Number(valores.objetivo_mb) * 1024 * 1024 : 0
      if (tope && res.blob.size > tope) {
        res.aviso = `No se pudo bajar de ${tamanoLegible(tope)}: quedó en ${tamanoPreciso(res.blob.size)}, lo más pequeño que se consiguió. Si necesitas menos, divídelo en partes.`
      }
      setResultado(res)
    } catch (err) {
      if (err.pideContrasena && !quitaClave) setPideClave(true)
      setError(err.message)
    } finally {
      setCargando(false)
    }
  }

  // Otro archivo con los mismos ajustes: vuelve la zona de subida, con el foco.
  function otroArchivo() {
    turno.current += 1
    setArchivos([])
    setResultado(null)
    setError(null)
    setRevision({ estado: 'nada' })
    setPideClave(false)
    setClavePdf('')
    setEnfocarSubida(true)
  }

  function reiniciar() {
    otroArchivo()
    setValores(valoresIniciales(campos))
  }

  const archivoMalo = revision.estado === 'malo'
  const hayArchivo = archivos.length > 0

  return (
    <form className="formulario" onSubmit={enviar}>
      {hayArchivo ? (
        <ArchivoElegido
          archivo={archivos[0]}
          paginas={revision.paginas}
          restringido={revision.restringido}
          onCambiar={resultado || error ? null : otroArchivo}
        />
      ) : (
        <SubirArchivos acepta={herramienta.acepta || 'pdf'} onSeleccion={seleccionar} enfocar={enfocarSubida} />
      )}

      {revision.estado === 'revisando' && <Cargando mensaje="Abriendo el documento…" />}

      {pideClave && (
        <CampoClave
          id={`clave-pdf-${herramienta.id}`}
          etiqueta="Contraseña de este PDF"
          ayuda="Este PDF está protegido. Escribe su contraseña para continuar."
          valor={clavePdf}
          onCambio={setClavePdf}
          autoFocus
        />
      )}

      {!archivoMalo && (basicos.length > 0 || herramienta.vistaPrevia) && (
        <div className={herramienta.vistaPrevia && revision.primera ? 'con-vista-previa' : undefined}>
          <div className="formulario__opciones">
            {basicos.length > 0 && (
              <div className="campos">
                {basicos.map((c) => (
                  <CampoOpcion key={c.nombre} campo={c} valor={valores[c.nombre]} onCambio={cambiar} />
                ))}
              </div>
            )}
            {avanzados.length > 0 && (
              <details className="mas-opciones">
                <summary>Más opciones</summary>
                <div className="campos">
                  {avanzados.map((c) => (
                    <CampoOpcion key={c.nombre} campo={c} valor={valores[c.nombre]} onCambio={cambiar} />
                  ))}
                </div>
              </details>
            )}
          </div>
          {herramienta.vistaPrevia && revision.primera && (
            <VistaPrevia tipo={herramienta.vistaPrevia} pagina={revision.primera} valores={valores} total={revision.paginas || 1} />
          )}
        </div>
      )}

      <Alerta
        tipo="error"
        onCerrar={archivoMalo ? otroArchivo : () => setError(null)}
        accion={hayArchivo && !pideClave ? { texto: 'Elegir otro archivo', onClick: otroArchivo } : null}
      >
        {error}
      </Alerta>

      {cargando ? (
        <Cargando />
      ) : resultado ? (
        <ResultadoDescarga resultado={resultado} onOtroArchivo={otroArchivo} onReiniciar={reiniciar} />
      ) : (
        !archivoMalo && (
          <div className="envio">
            <button className="boton boton--primario boton--ancho" type="submit" disabled={!hayArchivo || revision.estado === 'revisando'}>
              {herramienta.titulo}
            </button>
            <NotaOriginal />
          </div>
        )
      )}
    </form>
  )
}
