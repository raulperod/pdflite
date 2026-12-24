import { useEffect, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import SubirArchivos from '../componentes/SubirArchivos'
import ArchivoElegido from '../componentes/ArchivoElegido'
import { Alerta, Boton, Cargando, Clave, Entrada, Segmentos } from '../ui'
import NotaOriginal from '../componentes/NotaOriginal'
import ResultadoDescarga from '../componentes/ResultadoDescarga'
import { enviarJSON, enviarYDescargar } from '../api'
import type { Resultado } from '../api'
import { comoError } from '../logica/errores'
import type { InfoPDF } from '../tipos/servidor'

// Meter las paginas de un PDF dentro de otro. Cada archivo se revisa al elegirlo
// (paginas, si esta danado o protegido) y la contrasena solo se pide al que la tiene.
type Donde = 'principio' | 'final' | 'pagina'
const DONDE: { valor: Donde; etiqueta: string }[] = [
  { valor: 'principio', etiqueta: 'Al principio' },
  { valor: 'final', etiqueta: 'Al final' },
  { valor: 'pagina', etiqueta: 'Antes de una página' },
]
interface Doc {
  file: File | null
  paginas: number | null
  cifrado: boolean
  restringido: boolean
  revisando: boolean
  clave: string
}
const VACIO: Doc = { file: null, paginas: null, cifrado: false, restringido: false, revisando: false, clave: '' }

interface PropsHueco {
  titulo: string
  ayuda: string
  doc: Doc
  onElegir: (archivo: File) => void
  onQuitar: () => void
  bloqueado: boolean
  idClave: string
  onClave: (clave: string) => void
  enfocar?: boolean
}

function Hueco({ titulo, ayuda, doc, onElegir, onQuitar, bloqueado, idClave, onClave, enfocar = false }: PropsHueco) {
  return (
    <div className="hueco-doc">
      <p className="subtitulo-bloque">{titulo}</p>
      {doc.file ? (
        <ArchivoElegido archivo={doc.file} paginas={doc.paginas} restringido={doc.restringido} onCambiar={bloqueado ? null : onQuitar} />
      ) : (
        <SubirArchivos acepta="pdf" onSeleccion={(a) => onElegir(a[0]!)} texto={ayuda} enfocar={enfocar} />
      )}
      {doc.revisando && <Cargando mensaje="Abriendo el documento…" />}
      {doc.cifrado && (
        <Clave
          id={idClave}
          etiqueta="Contraseña de este PDF"
          ayuda="Este PDF está protegido. Escribe su contraseña para continuar."
          valor={doc.clave}
          onCambio={onClave}
        />
      )}
    </div>
  )
}

export default function Insertar() {
  const [base, setBase] = useState(VACIO)
  const [extra, setExtra] = useState(VACIO)
  const [donde, setDonde] = useState<Donde>('final')
  const [pagina, setPagina] = useState<number | string>(2)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const [enfocar, setEnfocar] = useState<'base' | 'extra' | null>(null) // hueco que recibe el foco

  async function elegir(archivo: File, setDoc: Dispatch<SetStateAction<Doc>>) {
    setError(null)
    setResultado(null)
    setDoc({ ...VACIO, file: archivo, revisando: true })
    const fd = new FormData()
    fd.append('archivo', archivo)
    try {
      const info = await enviarJSON<InfoPDF>('info', fd)
      setDoc((d) => (d.file === archivo ? { ...d, revisando: false, paginas: info.numero_paginas, cifrado: info.pide_contrasena, restringido: info.restringido } : d))
    } catch (e) {
      const err = comoError(e)
      setDoc(VACIO)
      setError(err.message)
    }
  }

  // Posicion que entiende el servidor: pagina del documento principal ANTES de la cual se inserta.
  const total = base.paginas
  // Con una sola pagina no hay "antes de una pagina" posible: solo principio o final.
  const opcionesDonde = total === 1 ? DONDE.filter((o) => o.valor !== 'pagina') : DONDE
  useEffect(() => {
    if (total === 1 && donde === 'pagina') setDonde('final')
    if (total) setPagina((p) => Math.min(Math.max(Number(p) || 2, 2), Math.max(total, 2)))
  }, [total, donde])
  const posicion = donde === 'principio' ? 1 : donde === 'final' ? (total ?? 100000) + 1 : Number(pagina) || 1
  const paginaInvalida = donde === 'pagina' && Boolean(total) && (posicion < 2 || posicion > total!)

  const explicacion = total
    ? `El documento principal tiene ${total} páginas: escribe un número del 2 al ${total}.`
    : 'Las páginas nuevas quedarán justo delante de esta.'

  async function insertar() {
    setError(null)
    setResultado(null)
    const fd = new FormData()
    fd.append('archivo_base', base.file!)
    fd.append('archivo_insertar', extra.file!)
    fd.append('posicion', String(posicion))
    if (base.clave) fd.append('contrasena_base', base.clave)
    if (extra.clave) fd.append('contrasena_insertar', extra.clave)

    setCargando(true)
    try {
      setResultado(await enviarYDescargar('insertar', fd, 'combinado.pdf'))
    } catch (e) {
      const err = comoError(e)
      setError(err.message)
    } finally {
      setCargando(false)
    }
  }

  // Repetir lo habitual: el mismo documento principal con otro anexo.
  function otroAnexo() {
    setEnfocar('extra')
    setExtra(VACIO)
    setResultado(null)
    setError(null)
  }

  function reiniciar() {
    setEnfocar('base')
    setBase(VACIO)
    setExtra(VACIO)
    setResultado(null)
    setError(null)
  }

  const listos = base.file && extra.file && !base.revisando && !extra.revisando
  const faltaClave = (base.cifrado && !base.clave) || (extra.cifrado && !extra.clave)
  const bloqueado = Boolean(resultado || cargando)

  let accion = 'Insertar PDF'
  if (listos && donde === 'principio') accion = 'Insertar al principio'
  else if (listos && donde === 'final') accion = 'Insertar al final'
  else if (listos && !paginaInvalida) accion = `Insertar antes de la página ${posicion}`

  return (
    <div className="formulario">
      <div className="dos-columnas">
        <Hueco
          titulo="1 · Documento principal"
          ayuda="Elige el PDF que recibe las páginas (o suéltalo aquí)"
          doc={base}
          onElegir={(f) => elegir(f, setBase)}
          onQuitar={() => { setBase(VACIO); setResultado(null) }}
          bloqueado={bloqueado}
          enfocar={enfocar === 'base'}
          idClave="insertar-clave-base"
          onClave={(c) => setBase((d) => ({ ...d, clave: c }))}
        />
        <Hueco
          titulo="2 · Páginas que vas a meter"
          ayuda="Elige el PDF que quieres meter (o suéltalo aquí)"
          doc={extra}
          onElegir={(f) => elegir(f, setExtra)}
          onQuitar={() => { setExtra(VACIO); setResultado(null) }}
          bloqueado={bloqueado}
          enfocar={enfocar === 'extra'}
          idClave="insertar-clave-ins"
          onClave={(c) => setExtra((d) => ({ ...d, clave: c }))}
        />
      </div>

      <div className="campos">
        <Segmentos
          etiqueta="Dónde ponerlas"
          nombre="insertar-donde"
          opciones={opcionesDonde}
          valor={donde}
          onCambio={(v) => { setDonde(v); setResultado(null) }}
        />
        {donde === 'pagina' && (
          <Entrada
            id="insertar-pagina"
            etiqueta="Antes de la página"
            type="number"
            min={2}
            max={total || undefined}
            ayuda={!paginaInvalida && explicacion}
            error={paginaInvalida && explicacion}
            valor={pagina}
            onCambio={(v) => { setPagina(v); setResultado(null) }}
          />
        )}
      </div>

      <Alerta tipo="error" onCerrar={() => setError(null)}>{error}</Alerta>

      {cargando ? (
        <Cargando mensaje="Insertando páginas…" />
      ) : resultado ? (
        <ResultadoDescarga resultado={resultado} onOtroArchivo={otroAnexo} textoOtro="Meter otro PDF en el mismo documento" onReiniciar={reiniciar} />
      ) : (
        <div className="envio">
          <Boton variante="primario" ancho onClick={insertar} disabled={!listos || faltaClave || paginaInvalida}>
            {accion}
          </Boton>
          {!listos ? (
            <p className="campo__ayuda envio__motivo">Añade los dos documentos para continuar.</p>
          ) : faltaClave ? (
            <p className="campo__ayuda envio__motivo">Escribe la contraseña del documento protegido.</p>
          ) : (
            <NotaOriginal />
          )}
        </div>
      )}
    </div>
  )
}
