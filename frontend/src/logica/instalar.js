import { useEffect, useState } from 'react'

// Chrome y Edge avisan una vez, a veces antes de que se dibuje la pagina, de que
// la app se puede instalar: se guarda el aviso hasta que se pulse el boton.
let oferta = null
const oyentes = new Set()

function cambiar(nueva) {
  oferta = nueva
  oyentes.forEach((avisar) => avisar(nueva))
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  cambiar(e)
})
window.addEventListener('appinstalled', () => cambiar(null))

const estaInstalada = () =>
  Boolean(navigator.standalone || window.matchMedia?.('(display-mode: standalone)').matches)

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
    return () => oyentes.delete(setActual)
  }, [])

  async function instalar() {
    const e = oferta
    cambiar(null) // cada aviso sirve una vez; si se cancela, el navegador puede mandar otro
    await e?.prompt()
  }

  let modo = null
  if (!estaInstalada()) modo = actual ? 'boton' : esIOS() ? 'ios' : null
  return { modo, instalar }
}
