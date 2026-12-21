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
