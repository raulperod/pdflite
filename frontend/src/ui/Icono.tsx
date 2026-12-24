// Siluetas propias (rejilla 48x48, relleno evenodd). Las de herramienta usan
// el id de la herramienta; las de interfaz empiezan por "ui-".
const RUTAS = {
  unir: 'M6 31h36v6H6z M9 23h27a4 4 0 0 1 4 4v2H9z M31 16h8v5h-8z M12 39h24v3H12z',
  'desde-imagenes': 'M6 15h10l3-4h10l3 4h10v23H6z M24 19a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15z M24 23a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z',
  dividir: 'M14 29a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z M14 33a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z M34 29a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z M34 33a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z M17.5 30 31 5l3.2 1.8L21 31.5z M30.5 30 17 5l-3.2 1.8L27 31.5z',
  'extraer-paginas': 'M7 5h19l7 7v7h-4v-5h-6V9H11v30h18v-5h4v9H7z M22 22h13v-6l9 8-9 8v-6H22z',
  'eliminar-paginas': 'M12 15h24l-2.2 27H14.2z M17 19v19h3V19z M28 19v19h3V19z M8 9h32v4H8z M19 5h10v4H19z',
  reordenar: 'M7 9h24v6H7z M7 21h33v6H7z M7 33h19v6H7z M38 5l6 8H32z',
  rotar: 'M24 6a18 18 0 1 0 17.4 22.6h-6.3A12 12 0 1 1 24 12v6l9-9-9-9z',
  comprimir: 'M24 21 14 11h6V3h8v8h6z M24 27l10 10h-6v8h-8v-8h-6z M5 22h38v4H5z',
  'a-imagenes': 'M6 8h36v32H6z M10 12v24h28V12z M12 34l8-11 6 7 4-5 7 9z M31 15a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  proteger: 'M14 22v-6a10 10 0 0 1 20 0v6h4v21H10V22z M19 22h10v-6a5 5 0 0 0-10 0z M22 29h4v8h-4z',
  desproteger: 'M15 11a10 10 0 1 1 0 20 10 10 0 0 1 0-20z M15 17a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M24 18.5h20v5h-4v6h-5v-6H24z',
  tachar: 'M6 8h30v4H6z M6 18h36v11H6z M6 35h24v4H6z',
  rellenar: 'M6 6h26v5H11v28h26V28h5v16H6z M39 6l5 5-18 18-7 2 2-7z',
  reconocer: 'M5 5h12v5h-7v7H5z M31 5h12v12h-5v-7h-7z M5 31h5v7h7v5H5z M38 31h5v12H31v-5h7z M14 14h20v5h-7.5v16h-5V19H14z',
  'marca-agua': 'M18 4h12v14H18z M10 20h28v8H10z M6 30h36v6H6z M10 40h28v4H10z',
  'numeros-pagina': 'M7 9h34v19H7z M11 14v10h7V14z M21 14v10h6V14z M30 14v10h7V14z M14 30h20v13H14z',
  insertar: 'M10 5h20l8 8v30H10z M22 18v6h-6v4h6v6h4v-6h6v-4h-6v-6z',
  info: 'M24 4a20 20 0 1 0 0 40 20 20 0 0 0 0-40z M24 9a15 15 0 1 1 0 30 15 15 0 0 1 0-30z M21.5 20h5v15h-5z M24 12a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  metadatos: 'M5 6h19l19 18-19 18L5 24z M13 11a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4z',

  'ui-girar-der': 'M24 8a16 16 0 1 0 15.5 20h-5.2A11 11 0 1 1 24 13v6l8-8.5L24 2z',
  'ui-girar-izq': 'M24 8a16 16 0 1 1-15.5 20h5.2A11 11 0 1 0 24 13v6l-8-8.5L24 2z',
  'ui-arriba': 'M24 10 40 28h-10v12H18V28H8z',
  'ui-abajo': 'M24 38 8 20h10V8h12v12h10z',
  'ui-izquierda': 'M10 24 28 8v10h12v12H28v10z',
  'ui-derecha': 'M38 24 20 40V30H8V18h12V8z',
  'ui-cerrar': 'M11 7.5 24 20.5 37 7.5l3.5 3.5L27.5 24l13 13-3.5 3.5L24 27.5l-13 13L7.5 37l13-13-13-13z',
  'ui-subir': 'M24 4 38 19H29v13H19V19h-9z M6 36h36v6H6z',
  'ui-descargar': 'M19 4h10v15h9L24 34 10 19h9z M6 36h36v6H6z',
  'ui-alerta': 'M24 4 45 42H3z M22 17v13h4V17z M22 33v4h4v-4z',
  'ui-hecho': 'M18 34 6 22l4-4 8 8L38 6l4 4z',
  'ui-mover': 'M24 3l8 9h-5v9h9v-5l9 8-9 8v-5h-9v9h5l-8 9-8-9h5v-9h-9v5l-9-8 9-8v5h9v-9h-5z',
  'ui-lupa': 'M20 5a15 15 0 1 0 8.9 27.1L39 42.2l3.2-3.2-10.1-10.1A15 15 0 0 0 20 5z M20 10a10 10 0 1 1 0 20 10 10 0 0 1 0-20z',
}

export type NombreIcono = keyof typeof RUTAS

export function Icono({ nombre, className = '', titulo }: { nombre: NombreIcono; className?: string; titulo?: string }) {
  return (
    <svg
      className={`icono ${className}`}
      viewBox="0 0 48 48"
      aria-hidden={titulo ? undefined : true}
      role={titulo ? 'img' : undefined}
      focusable="false"
    >
      {titulo && <title>{titulo}</title>}
      <path fillRule="evenodd" d={RUTAS[nombre]} />
    </svg>
  )
}

export const ICONOS_DISPONIBLES = Object.keys(RUTAS) as NombreIcono[]
