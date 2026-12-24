import { useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import {
  Alerta, Boton, BotonIcono, Campo, Cargando, Clave, Color, Deslizador, ElegirArchivo, Entrada, Ficha, Icono,
  ICONOS_DISPONIBLES, Interruptor, Lista, Progreso, Segmentos, ZonaSubida,
} from '../ui'

// Todas las piezas del ui-kit, con sus variantes. Solo existe en desarrollo:
// http://localhost:5173/catalogo.html
const COLORES = [
  'trazo', 'tablero', 'tablero-agujero', 'sobre-tablero', 'placa', 'placa-texto', 'placa-borde', 'placa-tenue', 'placa-claro', 'led',
  'banco', 'banco-borde', 'hoja', 'hoja-borde', 'tinta', 'tinta-2', 'corte', 'corte-fondo', 'corte-texto', 'hecho', 'hecho-fondo',
  'apagado', 'apagado-borde', 'apagado-fondo', 'resalte', 'barra',
]
const NIVELES = [{ valor: 'poco', etiqueta: 'Poco' }, { valor: 'normal', etiqueta: 'Normal' }, { valor: 'mucho', etiqueta: 'Mucho' }]
const ESTADOS = ['protegido', 'danado', 'listo', 'procesando', 'error', 'omitido'] as const

function Pieza({ nombre, uso, columnas = false, children }: { nombre: string; uso: string; columnas?: boolean; children: ReactNode }) {
  return (
    <section className="catalogo__pieza">
      <h2>{nombre}</h2>
      <p>{uso}</p>
      <div className={columnas ? 'catalogo__columnas' : 'catalogo__muestras'}>{children}</div>
    </section>
  )
}

export default function Catalogo() {
  const [texto, setTexto] = useState('1-3, 5')
  const [tamano, setTamano] = useState('10')
  const [clave, setClave] = useState('secreto')
  const [nivel, setNivel] = useState('normal')
  const [color, setColor] = useState('#666666')
  const [fuerza, setFuerza] = useState('3')
  const [marcado, setMarcado] = useState(true)
  const [archivo, setArchivo] = useState<File | null>(null)
  const nada = () => {}

  return (
    <main className="catalogo">
      <h1>Catálogo del ui-kit</h1>
      <p>Las piezas con las que se montan todas las pantallas. Si una pantalla necesita algo que no está aquí, se añade como variante de su pieza.</p>

      <Pieza nombre="Boton" uso="Primario: lo que termina el trabajo, uno por pantalla. Secundario: lo demás. Texto: lo de menos peso.">
        <Boton variante="primario">Primario</Boton>
        <Boton>Secundario</Boton>
        <Boton variante="texto">Texto</Boton>
        <Boton variante="enlace">Enlace</Boton>
        <Boton variante="colgar">Cerrar</Boton>
        <Boton variante="primario" icono="ui-descargar">Con icono</Boton>
        <Boton variante="primario" disabled>Primario</Boton>
        <Boton disabled>Secundario</Boton>
        <Boton variante="texto" disabled>Texto</Boton>
        <Boton variante="primario" ancho>Primario ancho</Boton>
        <div className="catalogo__oscuro"><Boton variante="tablero" icono="ui-abajo">Sobre el tablero</Boton></div>
      </Pieza>

      <Pieza nombre="BotonIcono" uso="Solo un dibujo, con su nombre para lectores de pantalla. Redondo: ver en grande. Plano: quitar. Borde: mover y girar.">
        <BotonIcono variante="redondo" icono="ui-lupa" etiqueta="Ver en grande" />
        <BotonIcono variante="plano" icono="ui-cerrar" etiqueta="Quitar" />
        <BotonIcono variante="borde" icono="ui-arriba" etiqueta="Mover antes" />
      </Pieza>

      <Pieza nombre="Campo" uso="Lo que rodea a un control propio: etiqueta, ayuda y error. Las piezas de abajo ya lo llevan." columnas>
        <Campo id="cat-campo" etiqueta="Nota" ayuda="Para un control que no esté en el ui-kit.">
          {(atributos) => <textarea className="control" {...atributos} rows={2} defaultValue="Un control cualquiera" />}
        </Campo>
      </Pieza>

      <Pieza nombre="Entrada" uso="Texto o número. Con unidad, puede ofrecer valores habituales." columnas>
        <Entrada id="cat-texto" etiqueta="Páginas" requerido ayuda="Separa con comas. Ej.: 1-3, 5" valor={texto} onCambio={setTexto} />
        <Entrada id="cat-error" etiqueta="Con error" error="Esa página no existe." valor="99" onCambio={nada} />
        <Entrada id="cat-apagada" etiqueta="Deshabilitada" disabled valor="No se puede cambiar" onCambio={nada} />
        <Entrada id="cat-unidad" etiqueta="Tamaño máximo" type="number" unidad="MB" habituales={[5, 10, 25]} valor={tamano} onCambio={setTamano} />
      </Pieza>

      <Pieza nombre="Clave" uso="Toda contraseña se puede ver antes de usarla." columnas>
        <Clave id="cat-clave" etiqueta="Contraseña" ayuda="Si la olvidas, nadie podrá abrir el PDF." valor={clave} onCambio={setClave} />
      </Pieza>

      <Pieza nombre="Segmentos" uso="Pocas opciones, todas a la vista." columnas>
        <Segmentos etiqueta="Cuánto reducir" nombre="cat-nivel" opciones={NIVELES} valor={nivel} onCambio={setNivel} ayuda="Normal sirve casi siempre." />
        <Segmentos etiqueta="Deshabilitada" nombre="cat-nivel-2" deshabilitado opciones={NIVELES} valor="poco" onCambio={nada} />
      </Pieza>

      <Pieza nombre="Lista" uso="Cuando hay demasiadas opciones para enseñarlas todas." columnas>
        <Lista id="cat-lista" etiqueta="Cuánto reducir" opciones={NIVELES} valor={nivel} onCambio={setNivel} />
      </Pieza>

      <Pieza nombre="Interruptor" uso="Algo que se marca o se quita. En pantallas táctiles se oculta salvo donde hace falta.">
        <Interruptor marcado={marcado} onCambio={setMarcado}>También dentro de otras palabras</Interruptor>
      </Pieza>

      <Pieza nombre="Deslizador" uso="Una cantidad aproximada, con su lectura al lado." columnas>
        <Deslizador id="cat-fuerza" etiqueta="Fuerza" min={1} max={5} lectura={fuerza} valor={fuerza} onCambio={setFuerza} />
      </Pieza>

      <Pieza nombre="Color" uso="Una muestra, sin códigos a la vista.">
        <Color id="cat-color" etiqueta="Color de la marca" valor={color} onCambio={setColor} />
      </Pieza>

      <Pieza nombre="ElegirArchivo" uso="Un archivo suelto dentro de un formulario." columnas>
        <ElegirArchivo id="cat-archivo" etiqueta="Logo" cosa="imagen" acepta="image/*" vacio="Ninguna elegida (JPG, PNG o WEBP)" archivo={archivo} onCambio={setArchivo} />
      </Pieza>

      <Pieza nombre="ZonaSubida" uso="El principio de cada herramienta. Compacta, para añadir más." columnas>
        <ZonaSubida acepta=".pdf" titulo="Suelta el archivo aquí o haz clic para elegir" detalle="Formatos: PDF" onArchivos={nada} />
        <ZonaSubida acepta=".pdf" compacta titulo="Añadir más" onArchivos={nada} />
      </Pieza>

      <Pieza nombre="Alerta" uso="Un error recibe el foco al aparecer, y si se puede ofrece la salida." columnas>
        <Alerta tipo="error" enfocar={false} onCerrar={nada} accion={{ texto: 'Elegir otro archivo', onClick: nada }}>El PDF está dañado.</Alerta>
        <Alerta tipo="exito">Se guardó el nuevo orden.</Alerta>
        <Alerta>Este PDF lleva una firma electrónica.</Alerta>
      </Pieza>

      <Pieza nombre="Cargando" uso="Cuando no se sabe cuánto falta." columnas>
        <Cargando mensaje="Uniendo los documentos…" />
      </Pieza>

      <Pieza nombre="Progreso" uso="Cuando se puede contar." columnas>
        <Progreso valor={4} maximo={6} etiqueta="Páginas leídas" />
      </Pieza>

      <Pieza nombre="Ficha" uso="Papel sobre el banco: una fila de archivos, el documento abierto o el resultado." columnas>
        <Ficha variante="elegido"><b>contrato.pdf</b> · 6 páginas · 1,2 MB</Ficha>
        <Ficha variante="resultado"><Icono nombre="ui-hecho" className="resultado__icono" /><p className="resultado__titulo">Listo</p></Ficha>
        {ESTADOS.map((e) => (
          <Ficha key={e} variante="fila" estado={e}>
            <span className="ficha-archivo__nombre">expediente.pdf</span>
            <span className="ficha-archivo__estado"><Icono nombre={e === 'listo' ? 'ui-hecho' : 'ui-alerta'} />{e}</span>
          </Ficha>
        ))}
      </Pieza>

      <Pieza nombre="Icono" uso="Dibujos propios. Los de cada herramienta llevan su mismo nombre.">
        {ICONOS_DISPONIBLES.map((n) => <span key={n} className="catalogo__icono"><Icono nombre={n} />{n}</span>)}
      </Pieza>

      <section className="catalogo__pieza">
        <h2>Colores y letra</h2>
        <p>Salen de <code>estilos/variables.css</code>. Ningún otro archivo escribe un color a mano.</p>
        <div className="catalogo__muestras">
          {COLORES.map((c) => <span key={c} className="catalogo__color"><i style={{ background: `var(--${c})` } as CSSProperties} />{c}</span>)}
        </div>
        <p style={{ font: '800 40px/1.2 var(--cond)' }}>BARLOW CONDENSED: LO QUE SE LEE DE LEJOS</p>
        <p>Barlow: todo lo que se toca o se lee de cerca. 0123456789</p>
      </section>
    </main>
  )
}
