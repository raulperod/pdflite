// Configuracion global de los tests (Vitest + Testing Library).
import '@testing-library/jest-dom'

// jsdom no trae Blob.arrayBuffer; los navegadores, desde 2020.
Blob.prototype.arrayBuffer ??= function () {
  return new Promise((resolve, reject) => {
    const lector = new FileReader()
    lector.onload = () => resolve(lector.result)
    lector.onerror = () => reject(lector.error)
    lector.readAsArrayBuffer(this)
  })
}

// Tampoco PointerEvent (dibujar con raton o dedo).
globalThis.PointerEvent ??= class PointerEvent extends MouseEvent {
  constructor(tipo, datos = {}) {
    super(tipo, datos)
    this.pointerId = datos.pointerId ?? 0
  }
}

// jsdom no dibuja: sin esto avisa de cada lienzo.
HTMLCanvasElement.prototype.getContext = () => null
