import { useRef, useState } from 'react'
import { insistir } from './cola'
import { useAlSalir } from './useAlSalir'
import { comoError } from './errores'
import { enviarJSON } from '../api'
import type { PaginaGrande, RespuestaPaginas } from '../tipos/servidor'

// Abrir un PDF y ver sus paginas en grande, de cinco en cinco. Lo comparten las
// herramientas que trabajan encima de la hoja.
// - alLimpiar: olvidar lo que hubiera del archivo anterior.
// - alAbrir(datos, seguir): lo que haga falta pedir ademas, antes de ensenarlo.
const POR_GRUPO = 5 // paginas que da el servidor de una vez
const inicioDe = (n: number) => Math.floor((n - 1) / POR_GRUPO) * POR_GRUPO + 1

interface Opciones {
  alLimpiar: () => void
  alAbrir?: (datos: FormData, seguir: () => boolean) => Promise<void> | void
}

// E: los estados propios de la vista («tachando», «creando»…).
export function usePaginas<E extends string = never>({ alLimpiar, alAbrir }: Opciones) {
  const [file, setFile] = useState<File | null>(null)
  const [contrasena, setContrasena] = useState('')
  const [pideClave, setPideClave] = useState(false)
  const [restringido, setRestringido] = useState(false)
  const [total, setTotal] = useState(0)
  const [paginas, setPaginas] = useState<Record<number, PaginaGrande>>({}) // numero -> { pagina, ancho, alto, imagen }
  const [actual, setActual] = useState(1)
  const [fallo, setFallo] = useState<{ desde: number; mensaje: string } | null>(null) // grupo de paginas que no llego
  const [estado, setEstado] = useState<'inicio' | 'cargando' | 'listo' | E>('inicio') // inicio | cargando | listo | (lo que haga cada vista)
  const [error, setError] = useState<string | null>(null)
  const [enfocarSubida, setEnfocarSubida] = useState(false)

  const turno = useRef(0) // cambia con cada archivo: lo que llegue del anterior no vale
  const pedidos = useRef(new Set<number>()) // grupos en camino

  useAlSalir(() => { turno.current += 1 })

  function limpiar() {
    turno.current += 1
    pedidos.current = new Set()
    setPideClave(false)
    setContrasena('')
    setRestringido(false)
    setTotal(0)
    setPaginas({})
    setActual(1)
    setFallo(null)
    setError(null)
    setEstado('inicio')
    alLimpiar()
  }

  function reiniciar() {
    limpiar()
    setFile(null)
    setEnfocarSubida(true)
  }

  function seleccionar(archivos: File[]) {
    limpiar()
    setEnfocarSubida(false)
    setFile(archivos[0]!)
    abrir(archivos[0]!, '')
  }

  function datos(archivo = file, clave = contrasena) {
    const fd = new FormData()
    fd.append('archivo', archivo!)
    if (clave) fd.append('contrasena', clave)
    return fd
  }

  // Devuelve null si mientras tanto se cambio de archivo.
  async function pedirGrupo(desde: number, archivo: File | null, clave: string) {
    const mio = turno.current
    const fd = datos(archivo, clave)
    fd.append('desde', String(desde))
    pedidos.current.add(desde)
    try {
      const r = await insistir(() => enviarJSON<RespuestaPaginas>('paginas', fd), { seguir: () => mio === turno.current })
      if (!r || mio !== turno.current) return null
      setPaginas((prev) => ({ ...prev, ...Object.fromEntries(r.paginas.map((p) => [p.pagina, p])) }))
      return r
    } catch (err) {
      if (mio !== turno.current) return null
      throw err
    } finally {
      if (mio === turno.current) pedidos.current.delete(desde)
    }
  }

  async function abrir(archivo = file, clave = contrasena) {
    const mio = turno.current
    const seguir = () => mio === turno.current
    setError(null)
    setEstado('cargando')
    try {
      const r = await pedirGrupo(1, archivo, clave)
      if (!r) return
      await alAbrir?.(datos(archivo, clave), seguir)
      if (!seguir()) return
      setTotal(r.numero_paginas)
      setRestringido(Boolean(r.restringido))
      setPideClave(false)
      setEstado('listo')
    } catch (e) {
      const err = comoError(e)
      if (!seguir()) return
      if (err.pideContrasena) setPideClave(true)
      setError(err.message)
      setEstado('inicio')
    }
  }

  async function ver(n: number) {
    setActual(n)
    const desde = inicioDe(n)
    if (paginas[n] || pedidos.current.has(desde)) return
    setFallo(null)
    try {
      await pedirGrupo(desde, file, contrasena)
    } catch (err) {
      setFallo({ desde, mensaje: comoError(err).message })
    }
  }

  return {
    file, contrasena, setContrasena, pideClave, restringido, total, actual, estado, setEstado, error, setError,
    enfocarSubida, turno, reiniciar, seleccionar, datos, abrir, ver,
    hoja: paginas[actual],
    fallo: fallo?.desde === inicioDe(actual) ? fallo.mensaje : null,
  }
}
