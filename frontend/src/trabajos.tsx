import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { Resultado } from './api'
import type { Herramienta, IdHerramienta } from './tipos/herramientas'

export type Trabajo = Resultado & {
  id: number
  herramienta: string
  herramientaId: string
  descargado: boolean
}

interface Contexto {
  trabajos: Trabajo[]
  herramientaActual?: Herramienta | null
  registrar: (resultado: Resultado) => void
  marcarDescargado: (id: number) => void
  seguirCon: ((id: IdHerramienta, resultado: Resultado) => void) | null
  tomarPendiente: (id: string | null) => File | null
  maxArchivos: number
  enMarcha: IdHerramienta[]
  marcarEnMarcha: (id: IdHerramienta, si: boolean) => void
  entregas: number
}

// Trabajos terminados en esta sesion (los "albaranes" del banco). Viven solo
// en memoria del navegador: se pierden al recargar, nada se guarda en disco.
const TrabajosContexto = createContext<Contexto>({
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
export const HerramientaContexto = createContext<IdHerramienta | null>(null)

let siguienteId = 0
const NINGUNA: IdHerramienta[] = []
const nada = () => {}

export function TrabajosProvider({ herramientaActual, seguirCon = null, tomarPendiente = () => null, entregas = 0, maxArchivos = 30, enMarcha = NINGUNA, marcarEnMarcha = nada, children }: Partial<Omit<Contexto, 'trabajos' | 'registrar' | 'marcarDescargado'>> & { children: ReactNode }) {
  const [trabajos, setTrabajos] = useState<Trabajo[]>([])

  const registrar = useCallback(
    (resultado: Resultado) => {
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

  const marcarDescargado = useCallback((id: number) => {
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
