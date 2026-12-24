// Configuracion global de los tests (Vitest + Testing Library).
import '@testing-library/jest-dom'

// jsdom no trae Blob.arrayBuffer; los navegadores, desde 2020.
Blob.prototype.arrayBuffer ??= function () {
  return new Promise((resolve, reject) => {
    const lector = new FileReader()
    lector.onload = () => resolve(lector.result as ArrayBuffer)
    lector.onerror = () => reject(lector.error)
    lector.readAsArrayBuffer(this)
  })
}

// Tampoco PointerEvent (dibujar con raton o dedo).
class PunteroFalso extends MouseEvent {
  pointerId: number
  constructor(tipo: string, datos: PointerEventInit = {}) {
    super(tipo, datos)
    this.pointerId = datos.pointerId ?? 0
  }
}
globalThis.PointerEvent ??= PunteroFalso as unknown as typeof PointerEvent

// jsdom no dibuja: sin esto avisa de cada lienzo.
HTMLCanvasElement.prototype.getContext = () => null
