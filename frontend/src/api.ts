// Capa de acceso a la API. Centraliza el envio de formularios multipart, el
// manejo de errores (mensajes claros del backend) y la descarga de archivos.

import type { ErrorApi } from './logica/errores'
import type { Limites } from './tipos/servidor'

const BASE = '/api/pdf'

// Un archivo listo para descargar.
export interface Resultado {
  blob: Blob
  nombre: string
  tipo: string
  paginas?: number | null
  archivos?: number | null
  origenBytes?: number | null
  aviso?: string | null
}

interface OpcionesEnvio { signal?: AbortSignal }

// Extrae el nombre de archivo de la cabecera Content-Disposition.
function nombreDesdeCabecera(respuesta: Response, porDefecto: string) {
  const cd = respuesta.headers.get('Content-Disposition') || ''
  const m = cd.match(/filename="?([^"]+)"?/i)
  return m ? m[1]! : porDefecto
}

// Mensaje en lenguaje llano cuando el servidor no explica el fallo.
export function mensajePorEstado(estado: number) {
  if (estado === 413) return 'El archivo es demasiado grande para este servidor. Prueba con uno más pequeño.'
  // 524: Cloudflare corta las respuestas que tardan mas de unos 100 s.
  if (estado === 524) return 'El archivo tardó demasiado en procesarse. Prueba con uno más pequeño o con menos páginas.'
  // 502/503/530: Cloudflare no llega al servidor (apagado o sin tunel).
  if ([502, 503, 530].includes(estado)) {
    return 'El servidor de PDFLITE no está disponible ahora mismo. Vuelve a intentarlo en unos minutos o avisa a quien lo administra.'
  }
  if (estado >= 500) return 'El servidor no pudo terminar. Vuelve a intentarlo en unos segundos.'
  return `No se pudo completar la operación (código ${estado}). Vuelve a intentarlo.`
}

// La app se abrio desde la red de la oficina (o el propio equipo), no desde fuera.
export function esDireccionLocal(host: string) {
  const h = String(host).toLowerCase().replace(/^\[|\]$/g, '')
  // IPv6: bucle local, enlace local (fe80::) y direcciones privadas (fc00::/7).
  if (h.includes(':')) return h === '::1' || /^fe[89ab]/.test(h) || /^f[cd]/.test(h)
  const m = h.match(/^(\d+)\.(\d+)\.\d+\.\d+$/)
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])]
    return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 169 && b === 254)
  }
  // Nombres sin punto (p. ej. "raspberrypi") o con sufijos de red local.
  return !h.includes('.') || /\.(local|lan|home|internal)$/.test(h)
}

// fetch que, si no hay conexion, lanza un error comprensible en vez de "Failed to fetch".
async function pedir(url: string, opciones?: RequestInit) {
  try {
    return await fetch(url, opciones)
  } catch (err) {
    if (opciones?.signal?.aborted) throw err // la corto la propia pantalla
    // Desde fuera, al caducar la sesion de Cloudflare Access la peticion se
    // redirige a otro dominio y fetch falla igual que sin conexion. Cloudflare
    // siempre sirve por https; en la oficina se entra por http.
    const { protocol, hostname } = window.location
    if (protocol === 'https:' && !esDireccionLocal(hostname)) {
      // App.jsx lo escucha y ofrece volver a entrar (instalada, no hay boton de recargar).
      window.dispatchEvent(new Event('pdflite:sesion'))
      throw new Error('Tu sesión ha caducado o se perdió la conexión. Pulsa «Volver a entrar», arriba.')
    }
    throw new Error('No hay conexión con el servidor. Comprueba que sigue en marcha y vuelve a intentarlo.')
  }
}

// Lanza un error con el mensaje del backend (JSON {error}) si la respuesta falla.
async function lanzarSiError(respuesta: Response) {
  if (respuesta.ok) return
  let mensaje = mensajePorEstado(respuesta.status)
  let ocupado = false
  let deOpciones = false
  let explicado = false
  try {
    const datos = await respuesta.json()
    ocupado = datos?.ocupado === true
    explicado = Boolean(datos?.error)
    if (explicado) mensaje = datos.error
    // Los errores de validacion de FastAPI vienen en ingles: no se muestran tal cual.
    else if (datos && datos.detail) {
      mensaje = 'Falta un dato o alguno no es válido. Revisa las opciones e inténtalo de nuevo.'
      deOpciones = true
    }
  } catch {
    // respuesta sin cuerpo JSON
  }
  const error: ErrorApi = new Error(mensaje)
  error.estado = respuesta.status
  // El servidor tiene demasiadas tareas: el archivo esta bien, vale reintentar.
  error.ocupado = ocupado
  // El trabajo empezo y no acabo (tardo demasiado o se cayo). Sin explicacion, el
  // 503 es de Cloudflare: el servidor no responde.
  error.delTrabajo = respuesta.status === 503 && explicado && !ocupado
  error.deOpciones = deOpciones // con otro archivo pasaria lo mismo
  // El PDF esta protegido o la contrasena no vale: la vista puede pedirla.
  error.pideContrasena = /protegido con contraseña|contraseña del PDF es incorrecta/i.test(mensaje)
  throw error
}

// POST multipart que devuelve un archivo binario (PDF / imagen / ZIP).
// Devuelve { blob, nombre, tipo }.
export async function enviarYDescargar(endpoint: string, formData: FormData, nombrePorDefecto = 'resultado', { signal }: OpcionesEnvio = {}): Promise<Resultado> {
  const respuesta = await pedir(`${BASE}/${endpoint}`, {
    method: 'POST',
    body: formData,
    signal,
  })
  await lanzarSiError(respuesta)
  const blob = await respuesta.blob()
  const paginas = Number(respuesta.headers.get('X-PDFLITE-Paginas')) || null
  const archivos = Number(respuesta.headers.get('X-PDFLITE-Archivos')) || null
  // Tamano de los archivos de entrada, para el "antes -> despues" del albaran.
  let origenBytes = 0
  for (const [, v] of formData.entries()) if (v instanceof Blob) origenBytes += v.size
  return {
    blob,
    nombre: nombreDesdeCabecera(respuesta, nombrePorDefecto),
    tipo: respuesta.headers.get('Content-Type') || 'application/octet-stream',
    paginas,
    archivos,
    origenBytes: origenBytes || null,
  }
}

// POST multipart que devuelve JSON.
export async function enviarJSON<T>(endpoint: string, formData: FormData, { signal }: OpcionesEnvio = {}): Promise<T> {
  const respuesta = await pedir(`${BASE}/${endpoint}`, {
    method: 'POST',
    body: formData,
    signal,
  })
  await lanzarSiError(respuesta)
  return respuesta.json()
}

// Dispara la descarga de un blob en el navegador.
export function descargarBlob(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// Consulta los limites configurados en el backend.
export async function obtenerLimites(): Promise<Limites | null> {
  try {
    const r = await pedir('/api/limites')
    if (!r.ok) return null
    return await r.json()
  } catch {
    return null
  }
}
