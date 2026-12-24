// Un fallo de la API: el mensaje ya se puede ensenar.
export type ErrorApi = Error & {
  estado?: number
  ocupado?: boolean // el servidor tiene demasiadas tareas: vale reintentar
  delTrabajo?: boolean // el trabajo empezo y no acabo
  deOpciones?: boolean // con otro archivo pasaria lo mismo
  pideContrasena?: boolean
}

// Lo que llega a un `catch` puede ser cualquier cosa.
export function comoError(e: unknown): ErrorApi {
  return e instanceof Error ? e : new Error(String(e))
}
