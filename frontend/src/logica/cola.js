// Limita cuantas tareas asincronas corren a la vez. Devuelve una funcion que
// encola una tarea y entrega su resultado (o su error) a quien la pidio.
export function crearCola(maximo) {
  const pendientes = []
  let activas = 0

  function seguir() {
    if (activas >= maximo || !pendientes.length) return
    activas++
    const { tarea, resolve, reject } = pendientes.shift()
    Promise.resolve().then(tarea).then(resolve, reject).finally(() => {
      activas--
      seguir()
    })
  }

  return (tarea) => new Promise((resolve, reject) => {
    pendientes.push({ tarea, resolve, reject })
    seguir()
  })
}

// El servidor hace dos trabajos a la vez: revisar mas a la vez solo llenaria su cola.
export const enColaDeRevision = crearCola(2)

// Pausas entre intentos si esta ocupado: un minuto y medio, lo que puede durar un trabajo.
const PAUSAS_MS = [3000, 6000, 12000, 24000, 45000]
const TRAMO_MS = 500

// Repite `tarea` mientras el servidor diga que esta ocupado. `seguir` se mira
// durante la espera: si deja de cumplirse, devuelve null sin volver a intentarlo.
export async function insistir(tarea, { seguir = () => true, alEsperar } = {}) {
  for (let intento = 0; ; intento++) {
    try {
      return await tarea()
    } catch (err) {
      if (!err.ocupado || intento === PAUSAS_MS.length) throw err
      alEsperar?.()
      for (let ms = 0; ms < PAUSAS_MS[intento] && seguir(); ms += TRAMO_MS) {
        await new Promise((r) => setTimeout(r, TRAMO_MS))
      }
      if (!seguir()) return null
    }
  }
}
