import { useEffect, useRef, useState } from 'react'
import SubirArchivos from '../componentes/SubirArchivos'
import ListaReordenable from '../componentes/ListaReordenable'
import { Alerta, Boton, BotonIcono, Cargando, Clave, Ficha, Icono } from '../ui'
import HojaMiniatura from '../componentes/HojaMiniatura'
import NotaOriginal from '../componentes/NotaOriginal'
import NombreArchivo from '../componentes/NombreArchivo'
import ResultadoDescarga from '../componentes/ResultadoDescarga'
import { aplanarRotaciones, describirGiro, normalizarAngulo } from '../logica/rotaciones'
import { enColaDeRevision, insistir } from '../logica/cola'
import { enviarJSON, enviarYDescargar } from '../api'
import type { Resultado } from '../api'
import { comoError } from '../logica/errores'
import type { InfoPDF, RespuestaMiniaturas } from '../tipos/servidor'
import { useTrabajos } from '../trabajos'
import type { PaginaVista } from '../tipos/paginas'

let contador = 0

// Nombre corto para la etiqueta bajo cada hoja ("contrato · pág. 2").
const corto = (nombre: string) => {
  const base = nombre.replace(/\.pdf$/i, '')
  return base.length > 16 ? `${base.slice(0, 15)}…` : base
}

// Cada archivo se revisa al anadirlo: paginas, si esta danado o si tiene contrasena.
interface Item {
  clave: number
  file: File
  estado: 'revisando' | 'ok' | 'protegido' | 'danado'
  paginas: number | null
  contrasena: string
  aviso: string | null
  restringido?: boolean
  ocupado?: boolean // no se pudo revisar por el servidor, no por el archivo
}
interface PaginaDe extends PaginaVista {
  clave: string
  archivoNum: number
  nombre: string
}

export default function Unir() {
  const [items, setItems] = useState<Item[]>([])
  const [paso, setPaso] = useState<'archivos' | 'paginas'>('archivos')
  const [paginas, setPaginas] = useState<PaginaDe[]>([])
  const [rotaciones, setRotaciones] = useState<Record<string, number>>({}) // clave -> angulo
  const [anuncio, setAnuncio] = useState('') // ultimo giro, para lectores de pantalla
  const pulsacionesTodas = useRef(0)
  const [estado, setEstado] = useState<'idle' | 'cargando' | 'uniendo'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const [enfocarSubida, setEnfocarSubida] = useState(false)

  // Archivos que siguen en la lista: los quitados no se revisan ni se reintentan.
  const vigentes = useRef(new Set<number>())
  const montada = useRef(true)
  useEffect(() => {
    montada.current = true
    return () => { montada.current = false }
  }, [])

  // Llega un PDF con «Seguir en Unir»: la zona que lo recoge esta en el paso 1.
  const { entregas } = useTrabajos()
  useEffect(() => setPaso('archivos'), [entregas])

  const actualizar = (clave: number, cambios: Partial<Item>) =>
    setItems((prev) => prev.map((it) => (it.clave === clave ? { ...it, ...cambios } : it)))

  async function revisar(clave: number, file: File, contrasena = '') {
    const fd = new FormData()
    fd.append('archivo', file)
    if (contrasena) fd.append('contrasena', contrasena)
    try {
      const info = await insistir(() =>
        enColaDeRevision(() => (montada.current && vigentes.current.has(clave) ? enviarJSON<InfoPDF>('info', fd) : null))
      )
      if (!info) return
      if (info.cifrado && !info.numero_paginas) {
        actualizar(clave, { estado: 'protegido', aviso: contrasena ? 'Esa contraseña no abre este PDF.' : null })
      } else {
        actualizar(clave, { estado: 'ok', paginas: info.numero_paginas, restringido: info.restringido, aviso: null })
      }
    } catch (e) {
      const err = comoError(e)
      actualizar(clave, {
        estado: 'danado',
        aviso: err.ocupado ? 'No se pudo revisar: el servidor está ocupado. Quita el archivo y vuelve a añadirlo.' : err.message,
        ocupado: Boolean(err.ocupado),
      })
    }
  }

  function agregar(archivos: File[]) {
    const nuevos = archivos.map((file): Item => ({ clave: ++contador, file, estado: 'revisando', paginas: null, contrasena: '', aviso: null }))
    setItems((prev) => [...prev, ...nuevos])
    setResultado(null)
    setError(null)
    setEnfocarSubida(false)
    nuevos.forEach((it) => vigentes.current.add(it.clave))
    nuevos.forEach((it) => revisar(it.clave, it.file))
  }

  function quitar(clave: number) {
    vigentes.current.delete(clave)
    setItems((prev) => prev.filter((it) => it.clave !== clave))
    setResultado(null)
  }

  function reordenar(nuevo: Item[]) {
    setItems(nuevo)
    setResultado(null)
  }

  function reiniciar() {
    vigentes.current.clear()
    setItems([])
    setPaginas([])
    setRotaciones({})
    setResultado(null)
    setError(null)
    setPaso('archivos')
    setEnfocarSubida(true)
  }

  // Carga las miniaturas de todos los archivos (en orden) y pasa al paso de paginas.
  async function cargarPaginas() {
    setError(null)
    setEstado('cargando')
    try {
      const todas: PaginaDe[] = []
      for (const [i, it] of items.entries()) {
        const fd = new FormData()
        fd.append('archivo', it.file)
        if (it.contrasena) fd.append('contrasena', it.contrasena)
        const datos = await enviarJSON<RespuestaMiniaturas>('miniaturas', fd)
        datos.miniaturas.forEach((m) =>
          todas.push({
            clave: `${it.clave}-${m.pagina}`,
            archivoNum: i + 1,
            nombre: corto(it.file.name),
            pagina: m.pagina,
            imagen: m.imagen,
          })
        )
      }
      setPaginas(todas)
      setRotaciones({})
      setResultado(null)
      setPaso('paginas')
      setEstado('idle')
    } catch (e) {
      const err = comoError(e)
      setError(`No se pudieron cargar las páginas: ${err.message}`)
      setEstado('idle')
    }
  }

  function girar(clave: string, delta: number) {
    const p = paginas.find((x) => x.clave === clave)!
    setAnuncio(`Página ${p.pagina} del PDF ${p.archivoNum} ${describirGiro(normalizarAngulo(rotaciones[clave], delta))}`)
    setRotaciones((r) => ({ ...r, [clave]: normalizarAngulo(r[clave], delta) }))
    setResultado(null)
  }

  function girarTodas(delta: number) {
    // El anuncio cambia en cada pulsación: si todas quedan iguales dice el ángulo;
    // si no, cuenta las pulsaciones para que el lector de pantalla repita el aviso.
    const angulos = paginas.map((p) => normalizarAngulo(rotaciones[p.clave], delta))
    const iguales = angulos.every((a) => a === angulos[0])
    pulsacionesTodas.current += 1
    setAnuncio(
      iguales
        ? `Todas las páginas ${describirGiro(angulos[0], 'plural')}`
        : `Todas las páginas giradas ${delta > 0 ? 'a la derecha' : 'a la izquierda'} (${pulsacionesTodas.current})`
    )
    setRotaciones((r) => {
      const nuevo: Record<string, number> = {}
      for (const p of paginas) nuevo[p.clave] = normalizarAngulo(r[p.clave], delta)
      return nuevo
    })
    setResultado(null)
  }

  async function unir(conRotacion: boolean) {
    setError(null)
    setResultado(null)
    const fd = new FormData()
    items.forEach((it) => fd.append('archivos', it.file))
    if (items.some((it) => it.contrasena)) fd.append('contrasenas', JSON.stringify(items.map((it) => it.contrasena || '')))
    if (conRotacion) {
      const arr = aplanarRotaciones(paginas, rotaciones)
      if (arr) fd.append('rotaciones', arr.join(','))
    }
    setEstado('uniendo')
    try {
      setResultado(await enviarYDescargar('unir', fd, 'unido.pdf'))
      setEstado('idle')
    } catch (e) {
      const err = comoError(e)
      setError(err.message)
      setEstado('idle')
    }
  }

  // El boton dice que falta, en vez de fallar al final.
  const revisando = items.some((it) => it.estado === 'revisando')
  const danados = items.filter((it) => it.estado === 'danado').length
  const protegidos = items.filter((it) => it.estado === 'protegido').length
  const listos = items.length >= 2 && !revisando && !danados && !protegidos
  let accion = `Unir ${items.length} PDFs`
  if (items.length < 2) accion = items.length ? 'Añade al menos otro PDF' : 'Unir PDFs'
  else if (revisando) accion = 'Revisando los archivos…'
  else if (items.some((it) => it.ocupado)) accion = 'Quita los archivos sin revisar y vuelve a añadirlos'
  else if (danados) accion = danados === 1 ? 'Quita el archivo que no se puede leer' : 'Quita los archivos que no se pueden leer'
  else if (protegidos) accion = 'Escribe la contraseña de los PDF protegidos'

  const resultadoUnir = (
    <ResultadoDescarga resultado={resultado} onOtroArchivo={reiniciar} textoOtro="Unir otros PDF" />
  )

  // ------------------------------------------------------------------ Paso 1
  if (paso === 'archivos') {
    return (
      <div className="formulario">
        <SubirArchivos
          acepta="pdf"
          multiple
          onSeleccion={agregar}
          compacto={items.length > 0}
          enfocar={enfocarSubida}
          texto={items.length > 0 ? 'Añadir más PDF' : 'Elige los PDF que quieres unir (o suéltalos aquí)'}
        />

        {items.length > 0 && (
          <>
            <p className="ayuda-reordenar">Arrastra o usa las flechas para elegir en qué orden se juntan:</p>
            <ListaReordenable
              items={items}
              onReordenar={reordenar}
              clase="lista-archivos"
              etiqueta={(it) => it.file.name}
              render={(it, i) => (
                <Ficha variante="fila" estado={it.estado}>
                  <span className="ficha-archivo__num">{i + 1}</span>
                  <div className="ficha-archivo__cuerpo">
                    <span className="ficha-archivo__nombre" title={it.file.name}><NombreArchivo nombre={it.file.name} /></span>
                    <span className="ficha-archivo__estado">
                      {it.estado === 'revisando' && 'Revisando…'}
                      {it.estado === 'ok' && (it.paginas ? `${it.paginas} página${it.paginas === 1 ? '' : 's'}` : 'Listo')}
                      {it.estado === 'ok' && it.restringido && ' · tiene restricciones de su autor; el resultado no las llevará'}
                      {it.estado === 'protegido' && <><Icono nombre="proteger" /> Protegido con contraseña</>}
                      {it.estado === 'danado' && <><Icono nombre="ui-alerta" /> {it.aviso || 'No se puede leer.'}{!it.ocupado && ' Quítalo de la lista.'}</>}
                    </span>
                    {it.estado === 'protegido' && (
                      <div className="ficha-archivo__clave">
                        <Clave
                          id={`unir-clave-${it.clave}`}
                          etiqueta={`Contraseña de ${it.file.name}`}
                          valor={it.contrasena}
                          onCambio={(c) => actualizar(it.clave, { contrasena: c })}
                          ayuda={it.aviso || 'Escríbela y pulsa «Comprobar». También puedes quitarla antes con «Quitar contraseña».'}
                        />
                        <Boton
                          disabled={!it.contrasena}
                          onClick={() => { actualizar(it.clave, { estado: 'revisando' }); revisar(it.clave, it.file, it.contrasena) }}
                        >
                          Comprobar
                        </Boton>
                      </div>
                    )}
                  </div>
                  <BotonIcono
                    icono="ui-cerrar" className="ficha-archivo__quitar"
                    onClick={() => quitar(it.clave)}
                    etiqueta={`Quitar ${it.file.name}`}
                  />
                </Ficha>
              )}
            />
          </>
        )}

        <Alerta tipo="error" onCerrar={() => setError(null)}>{error}</Alerta>

        {estado === 'cargando' ? (
          <Cargando mensaje="Preparando las páginas…" />
        ) : estado === 'uniendo' ? (
          <Cargando mensaje="Uniendo PDFs…" />
        ) : resultado ? (
          resultadoUnir
        ) : (
          <div className="acciones-unir envio">
            <Boton variante="primario" ancho onClick={() => unir(false)} disabled={!listos}>
              {accion}
            </Boton>
            <Boton variante="texto" onClick={cargarPaginas} disabled={!listos}>
              Girar páginas antes de unir
            </Boton>
            <NotaOriginal texto="Tus PDF originales no cambian: descargarás uno nuevo con todos juntos." />
          </div>
        )}
      </div>
    )
  }

  // ------------------------------------------------------------------ Paso 2
  return (
    <div className="formulario">
      <Boton variante="texto" className="boton--atras" icono="ui-izquierda" onClick={() => setPaso('archivos')}>
        Volver a los archivos
      </Boton>

      <div className="barra-rotar">
        <Boton icono="ui-girar-izq" onClick={() => girarTodas(-90)}>Girar todas a la izquierda</Boton>
        <Boton icono="ui-girar-der" onClick={() => girarTodas(90)}>Girar todas a la derecha</Boton>
        <Boton variante="texto" onClick={() => { setRotaciones({}); setResultado(null) }} disabled={!Object.values(rotaciones).some(Boolean)}>Dejar todas como estaban</Boton>
      </div>

      <p className="ayuda-reordenar">
        Gira las páginas que estén de lado y después pulsa «Unir». Debajo de cada página verás de qué PDF viene
        ({paginas.length} páginas en total).
      </p>

      <p className="sr" aria-live="polite">{anuncio}</p>
      <div className="grid-paginas">
        {paginas.map((p) => {
          const ang = rotaciones[p.clave] || 0
          return (
            <div key={p.clave} className={`ficha-pagina ${ang ? 'ficha-pagina--rotada' : ''}`}>
              <span className="ficha-pagina__num" title={`PDF ${p.archivoNum}`}>{p.nombre} · pág. {p.pagina}</span>
              <HojaMiniatura src={p.imagen} alt={`${p.nombre}, página ${p.pagina}`} angulo={ang} />
              <div className="ficha-pagina__rot">
                <BotonIcono icono="ui-girar-izq" variante="borde" onClick={() => girar(p.clave, -90)} etiqueta={`Girar página ${p.pagina} del PDF ${p.archivoNum} a la izquierda`} />
                <span>{describirGiro(ang, 'corto')}</span>
                <BotonIcono icono="ui-girar-der" variante="borde" onClick={() => girar(p.clave, 90)} etiqueta={`Girar página ${p.pagina} del PDF ${p.archivoNum} a la derecha`} />
              </div>
            </div>
          )
        })}
      </div>

      <Alerta tipo="error" onCerrar={() => setError(null)}>{error}</Alerta>

      {estado === 'uniendo' ? (
        <Cargando mensaje="Uniendo PDFs…" />
      ) : resultado ? (
        resultadoUnir
      ) : (
        <div className="envio">
          <Boton variante="primario" ancho onClick={() => unir(true)}>
            Unir {items.length} PDFs
          </Boton>
          <NotaOriginal texto="Tus PDF originales no cambian: descargarás uno nuevo con todos juntos." />
        </div>
      )}
    </div>
  )
}
