import { createContext, useCallback, useContext, useMemo, useState } from 'react'

// Trabajos terminados en esta sesion (los "albaranes" del banco). Viven solo
// en memoria del navegador: se pierden al recargar, nada se guarda en disco.
const TrabajosContexto = createContext({
  trabajos: [],
  herramientaActual: null,
  registrar: () => {},
  marcarDescargado: () => {},
  seguirCon: null, // (idHerramienta, resultado): abrirla con ese PDF ya cargado
  tomarPendiente: () => null, // el PDF que espera a esa herramienta
  maxArchivos: 30, // limite del servidor
  enMarcha: [], // herramientas con un lote a medias
  marcarEnMarcha: () => {},
  entregas: 0, // cambia si llega un PDF a una herramienta que ya estaba abierta
})

// Dentro de que herramienta se esta: cada PDF pendiente es para una.
export const HerramientaContexto = createContext(null)

let siguienteId = 0
const NINGUNA = []
const nada = () => {}

export function TrabajosProvider({ herramientaActual, seguirCon = null, tomarPendiente = () => null, entregas = 0, maxArchivos = 30, enMarcha = NINGUNA, marcarEnMarcha = nada, children }) {
  const [trabajos, setTrabajos] = useState([])

  const registrar = useCallback(
    (resultado) => {
      setTrabajos((prev) => {
        if (prev.some((t) => t.blob === resultado.blob)) return prev
        return [
          {
            id: ++siguienteId,
            ...resultado,
            herramienta: herramientaActual?.titulo ?? '',
            herramientaId: herramientaActual?.id ?? '',
            descargado: false,
          },
          ...prev,
        ]
      })
    },
    [herramientaActual]
  )

  const marcarDescargado = useCallback((id) => {
    setTrabajos((prev) => prev.map((t) => (t.id === id ? { ...t, descargado: true } : t)))
  }, [])

  const valor = useMemo(
    () => ({ trabajos, registrar, marcarDescargado, herramientaActual, seguirCon, tomarPendiente, entregas, maxArchivos, enMarcha, marcarEnMarcha }),
    [trabajos, registrar, marcarDescargado, herramientaActual, seguirCon, tomarPendiente, entregas, maxArchivos, enMarcha, marcarEnMarcha]
  )
  return <TrabajosContexto.Provider value={valor}>{children}</TrabajosContexto.Provider>
}

export function useTrabajos() {
  return useContext(TrabajosContexto)
}
