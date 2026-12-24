import { useEffect, useRef } from 'react'

// Hace algo cuando la pantalla se cierra de verdad. En desarrollo React desmonta y
// vuelve a montar cada una al abrirla: eso no es salir, y lo que ya hubiera
// empezado (un PDF que llega de otra herramienta) tiene que seguir.
export function useAlSalir(alSalir: () => void) {
  const espera = useRef<ReturnType<typeof setTimeout>>()
  const ultima = useRef(alSalir)
  ultima.current = alSalir
  useEffect(() => {
    clearTimeout(espera.current)
    return () => { espera.current = setTimeout(() => ultima.current()) }
  }, [])
}
