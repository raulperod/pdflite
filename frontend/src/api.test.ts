import { describe, it, expect, vi, afterEach } from 'vitest'
import { mensajePorEstado, esDireccionLocal, enviarJSON } from './api'

const SESION = 'Tu sesión ha caducado o se perdió la conexión. Pulsa «Volver a entrar», arriba.'

// Simula desde qué dirección se abrió la app y qué responde fetch.
function simular(host: string, fetchFalso: unknown, protocol = 'https:') {
  vi.spyOn(window, 'location', 'get').mockReturnValue({ hostname: host, protocol } as Location)
  vi.stubGlobal('fetch', fetchFalso)
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('mensajePorEstado', () => {
  it('524 explica que tardó demasiado', () =>
    expect(mensajePorEstado(524)).toBe('El archivo tardó demasiado en procesarse. Prueba con uno más pequeño o con menos páginas.'))
  it.each([502, 503, 530])('%i dice que el servidor no está disponible', (e) =>
    expect(mensajePorEstado(e)).toBe('El servidor de PDFLITE no está disponible ahora mismo. Vuelve a intentarlo en unos minutos o avisa a quien lo administra.'))
  it('413 se mantiene', () => expect(mensajePorEstado(413)).toMatch(/demasiado grande/))
})

describe('esDireccionLocal', () => {
  it.each(['localhost', '127.0.0.1', '[::1]', '::1', '10.0.0.5', '172.16.0.1', '172.20.0.3', '172.31.255.1', '192.168.1.50', 'pdflite.local',
    'raspberrypi', 'pdflite.lan', 'nas.home', 'srv.internal', '169.254.1.2', 'fe80::1', 'fd12:3456::7'])(
    '%s es local', (h) => expect(esDireccionLocal(h)).toBe(true))
  it.each(['pdf.ejemplo.com', '8.8.8.8', '172.32.0.1', '172.15.0.1'])(
    '%s no es local', (h) => expect(esDireccionLocal(h)).toBe(false))
})

describe('errores de red y de Cloudflare', () => {
  it('fallo de red fuera de la oficina pide recargar', async () => {
    simular('pdf.ejemplo.com', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))))
    await expect(enviarJSON('info', new FormData())).rejects.toThrow(SESION)
  })

  it('fallo de red en la oficina mantiene el mensaje', async () => {
    simular('192.168.1.50', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))), 'http:')
    await expect(enviarJSON('info', new FormData())).rejects.toThrow(/No hay conexión con el servidor/)
  })

  it('por http nunca es Cloudflare, aunque el nombre no parezca local', async () => {
    simular('servidor-pdf.miempresa.com', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))), 'http:')
    await expect(enviarJSON('info', new FormData())).rejects.toThrow(/No hay conexión con el servidor/)
  })

  it('página HTML de Cloudflare con 524 da el mensaje del estado', async () => {
    simular('pdf.ejemplo.com', vi.fn(() => Promise.resolve(new Response('<html>A timeout occurred</html>', { status: 524 }))))
    await expect(enviarJSON('info', new FormData())).rejects.toThrow(/tardó demasiado/)
  })

  it('distingue el trabajo que no acabó del servidor caído y del ocupado', async () => {
    const casos = [[{ error: 'Tardó demasiado.' }, true], [{ error: 'Hay muchas tareas.', ocupado: true }, false], [null, false]]
    for (const [cuerpo, esperado] of casos) {
      simular('pdf.ejemplo.com', vi.fn(() => Promise.resolve(new Response(cuerpo ? JSON.stringify(cuerpo) : '<html>', { status: 503 }))))
      await expect(enviarJSON('reconocer', new FormData())).rejects.toMatchObject({ delTrabajo: esperado })
    }
  })

  it('cortarla a propósito no es que caducara la sesión', async () => {
    const aviso = vi.fn()
    window.addEventListener('pdflite:sesion', aviso)
    const corte = new AbortController()
    simular('pdf.ejemplo.com', vi.fn((_: string, { signal }: { signal: AbortSignal }) => new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason)))))
    const peticion = enviarJSON('reconocer', new FormData(), { signal: corte.signal })
    corte.abort()
    await expect(peticion).rejects.toMatchObject({ name: 'AbortError' })
    expect(aviso).not.toHaveBeenCalled()
    window.removeEventListener('pdflite:sesion', aviso)
  })

  it('500 con JSON del backend conserva su texto', async () => {
    const cuerpo = JSON.stringify({ error: 'La contraseña del PDF es incorrecta.' })
    simular('pdf.ejemplo.com', vi.fn(() => Promise.resolve(new Response(cuerpo, { status: 500, headers: { 'Content-Type': 'application/json' } }))))
    await expect(enviarJSON('info', new FormData())).rejects.toThrow('La contraseña del PDF es incorrecta.')
  })
})

describe('servidor ocupado', () => {
  const responde = (estado: number, cuerpo: unknown) => vi.fn(() => Promise.resolve(new Response(JSON.stringify(cuerpo), { status: estado })))

  it('distingue la cola llena de un PDF que falla', async () => {
    simular('pdf.ejemplo.com', responde(503, { error: 'Hay muchas tareas.', ocupado: true }))
    await expect(enviarJSON('info', new FormData())).rejects.toMatchObject({ message: 'Hay muchas tareas.', estado: 503, ocupado: true })
    simular('pdf.ejemplo.com', responde(503, { error: 'No se pudo procesar este archivo.' }))
    await expect(enviarJSON('info', new FormData())).rejects.toMatchObject({ estado: 503, ocupado: false })
  })
})

describe('sesion caducada', () => {
  it('lo anuncia para que la app ofrezca volver a entrar', async () => {
    const alCaducar = vi.fn()
    window.addEventListener('pdflite:sesion', alCaducar)
    simular('pdf.ejemplo.com', () => Promise.reject(new TypeError('Failed to fetch')))
    await expect(enviarJSON('info', new FormData())).rejects.toThrow(SESION)
    simular('localhost', () => Promise.reject(new TypeError('Failed to fetch')), 'http:')
    await expect(enviarJSON('info', new FormData())).rejects.toThrow(/No hay conexión/)
    expect(alCaducar).toHaveBeenCalledTimes(1)
    window.removeEventListener('pdflite:sesion', alCaducar)
  })
})
