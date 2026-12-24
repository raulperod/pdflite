import { useEffect, useState } from 'react'

// El aviso de Chrome y Edge no esta en los tipos del navegador.
interface OfertaInstalar extends Event {
  prompt: () => Promise<unknown>
}

// Chrome y Edge avisan una vez, a veces antes de que se dibuje la pagina, de que
// la app se puede instalar: se guarda el aviso hasta que se pulse el boton.
let oferta: OfertaInstalar | null = null
const oyentes = new Set<(o: OfertaInstalar | null) => void>()

function cambiar(nueva: OfertaInstalar | null) {
  oferta = nueva
  oyentes.forEach((avisar) => avisar(nueva))
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  cambiar(e as OfertaInstalar)
})
window.addEventListener('appinstalled', () => cambiar(null))

const estaInstalada = () =>
  Boolean(('standalone' in navigator && navigator.standalone) || window.matchMedia?.('(display-mode: standalone)').matches)

// El iPad se presenta como un Mac, pero con pantalla tactil.
const esIOS = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

// modo: 'boton' (el navegador instala) | 'ios' (se hace a mano) | null (nada que ofrecer)
export function useInstalacion() {
  const [actual, setActual] = useState(oferta)
  useEffect(() => {
    oyentes.add(setActual)
    setActual(oferta)
    return () => { oyentes.delete(setActual) }
  }, [])

  async function instalar() {
    const e = oferta
    cambiar(null) // cada aviso sirve una vez; si se cancela, el navegador puede mandar otro
    await e?.prompt()
  }

  let modo: 'boton' | 'ios' | null = null
  if (!estaInstalada()) modo = actual ? 'boton' : esIOS() ? 'ios' : null
  return { modo, instalar }
}
