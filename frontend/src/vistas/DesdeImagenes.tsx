import { useState } from 'react'
import SubirArchivos from '../componentes/SubirArchivos'
import ListaReordenable from '../componentes/ListaReordenable'
import { Alerta, Boton, BotonIcono, Cargando, Segmentos } from '../ui'
import HojaMiniatura from '../componentes/HojaMiniatura'
import ResultadoDescarga from '../componentes/ResultadoDescarga'
import NotaOriginal from '../componentes/NotaOriginal'
import { enviarYDescargar } from '../api'
import type { Resultado } from '../api'
import { comoError } from '../logica/errores'

let contador = 0

export default function DesdeImagenes() {
  const [items, setItems] = useState<{ clave: number; file: File; url: string }[]>([])
  const [tamano, setTamano] = useState('a4')
  const [orientacion, setOrientacion] = useState('auto')
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const [enfocarSubida, setEnfocarSubida] = useState(false)

  function agregar(archivos: File[]) {
    setItems((prev) => [
      ...prev,
      ...archivos.map((file) => ({ clave: ++contador, file, url: URL.createObjectURL(file) })),
    ])
    setResultado(null)
  }

  function quitar(clave: number) {
    setItems((prev) => {
      const it = prev.find((x) => x.clave === clave)
      if (it) URL.revokeObjectURL(it.url)
      return prev.filter((x) => x.clave !== clave)
    })
    setResultado(null)
  }

  function reiniciar() {
    items.forEach((it) => URL.revokeObjectURL(it.url))
    setItems([])
    setResultado(null)
    setError(null)
    setEnfocarSubida(true)
  }

  async function generar() {
    setError(null)
    setResultado(null)
    if (!items.length) {
      setError('Añade al menos una imagen.')
      return
    }
    const fd = new FormData()
    items.forEach((it) => fd.append('archivos', it.file))
    fd.append('tamano', tamano)
    fd.append('orientacion', orientacion)

    setCargando(true)
    try {
      setResultado(await enviarYDescargar('desde-imagenes', fd, 'documento.pdf'))
    } catch (e) {
      const err = comoError(e)
      setError(err.message)
    } finally {
      setCargando(false)
    }
  }

  return (
    <div className="formulario">
      <SubirArchivos
        acepta="imagen"
        multiple
        onSeleccion={agregar}
        compacto={items.length > 0}
        enfocar={enfocarSubida}
        texto={items.length > 0 ? 'Añadir más imágenes' : undefined}
      />

      {items.length > 0 && (
        <>
          <p className="ayuda-reordenar">Arrastra o usa las flechas para ordenar las páginas:</p>
          <ListaReordenable
            items={items}
            onReordenar={(nuevo) => { setItems(nuevo); setResultado(null) }}
            clase="grid-imagenes"
            eje="horizontal"
            etiqueta={(it) => it.file.name}
            render={(it, i) => (
              <div className="ficha-imagen">
                <span className="ficha-imagen__num">{i + 1}</span>
                <HojaMiniatura src={it.url} alt={`Imagen ${i + 1}: ${it.file.name}`}>
                  <BotonIcono
                    icono="ui-cerrar" className="ficha-imagen__quitar"
                    onClick={() => quitar(it.clave)}
                    etiqueta={`Quitar ${it.file.name}`}
                  />
                </HojaMiniatura>
              </div>
            )}
          />

          <div className="campos">
            <Segmentos
              etiqueta="Tamaño de página"
              nombre="tamano"
              valor={tamano}
              onCambio={(v) => { setTamano(v); setResultado(null) }}
              opciones={[{ valor: 'a4', etiqueta: 'A4' }, { valor: 'carta', etiqueta: 'Carta' }, { valor: 'ajustar', etiqueta: 'Ajustar a la imagen' }]}
            />
            <Segmentos
              etiqueta="Orientación"
              nombre="orientacion"
              valor={orientacion}
              onCambio={(v) => { setOrientacion(v); setResultado(null) }}
              deshabilitado={tamano === 'ajustar'}
              ayuda={tamano === 'ajustar' ? 'Con «Ajustar a la imagen», cada página toma la forma de su imagen.' : undefined}
              opciones={[{ valor: 'auto', etiqueta: 'Automática' }, { valor: 'vertical', etiqueta: 'Vertical' }, { valor: 'horizontal', etiqueta: 'Horizontal' }]}
            />
          </div>
        </>
      )}

      <Alerta tipo="error" onCerrar={() => setError(null)}>{error}</Alerta>

      {cargando ? (
        <Cargando mensaje="Generando PDF…" />
      ) : resultado ? (
        <ResultadoDescarga resultado={resultado} onOtroArchivo={reiniciar} textoOtro="Crear otro PDF" />
      ) : (
        <div className="envio">
          <Boton variante="primario" ancho onClick={generar} disabled={!items.length}>
            {items.length ? `Crear PDF con ${items.length} ${items.length === 1 ? 'imagen' : 'imágenes'}` : 'Añade alguna imagen'}
          </Boton>
          <NotaOriginal texto="Tus imágenes no cambian: descargarás un PDF nuevo." />
        </div>
      )}
    </div>
  )
}
