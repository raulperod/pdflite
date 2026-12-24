import { createContext, useCallback, useContext, useMemo, useState } from 'react'

// Trabajos terminados en esta sesion (los "albaranes" del banco). Viven solo
// en memoria del navegador: se pierden al recargar, nada se guarda en disco.
const TrabajosContexto = createContext({
  trabajos: [],
  herramientaActual: null,
  registrar: () => {},
  marcarDescargado: () => {},
  seguirCon: null, // (idHerramienta, resultado): abrirla con ese PDF ya cargado
  tomarPendiente: () => null, // el PDF que espera a la herramienta recien abierta
})

let siguienteId = 0

export function TrabajosProvider({ herramientaActual, seguirCon = null, tomarPendiente = () => null, children }) {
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
    () => ({ trabajos, registrar, marcarDescargado, herramientaActual, seguirCon, tomarPendiente }),
    [trabajos, registrar, marcarDescargado, herramientaActual, seguirCon, tomarPendiente]
  )
  return <TrabajosContexto.Provider value={valor}>{children}</TrabajosContexto.Provider>
}

export function useTrabajos() {
  return useContext(TrabajosContexto)
}
