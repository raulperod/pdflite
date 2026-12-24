// Registro central de herramientas. Cada entrada describe una herramienta:
// metadatos para el dashboard, su endpoint y, para las herramientas "genericas",
// la configuracion de campos del formulario. Las herramientas con interaccion
// especial (reordenar, rotar, etc.) declaran `vista` con un componente propio.

import type { Herramienta, IdPanel, Opcion } from './tipos/herramientas'

const POSICIONES: Opcion[] = [
  { valor: 'superior-izquierda', etiqueta: 'Superior izquierda' },
  { valor: 'superior-centro', etiqueta: 'Superior centro' },
  { valor: 'superior-derecha', etiqueta: 'Superior derecha' },
  { valor: 'centro-izquierda', etiqueta: 'Centro izquierda' },
  { valor: 'centro', etiqueta: 'Centro' },
  { valor: 'centro-derecha', etiqueta: 'Centro derecha' },
  { valor: 'inferior-izquierda', etiqueta: 'Inferior izquierda' },
  { valor: 'inferior-centro', etiqueta: 'Inferior centro' },
  { valor: 'inferior-derecha', etiqueta: 'Inferior derecha' },
]


export const CATEGORIAS = [
  'Unir y crear',
  'Dividir y extraer',
  'Organizar',
  'Optimizar y convertir',
  'Seguridad',
  'Edición ligera',
  'Utilidad',
]

export const HERRAMIENTAS: Herramienta[] = [
  // ---------------- Unir y crear ----------------
  {
    id: 'unir',
    endpoint: 'unir',
    titulo: 'Unir PDFs',
    descripcion: 'Junta varios PDF en uno solo, en el orden que quieras.',
    numero: 1,
    corto: 'Unir',
    claves: 'juntar combinar fusionar agrupar',
    panel: 'diario',
    categoria: 'Unir y crear',
    vista: 'Unir',
  },
  {
    id: 'desde-imagenes',
    endpoint: 'desde-imagenes',
    titulo: 'Crear PDF desde imágenes',
    descripcion: 'Convierte fotos o imágenes (JPG, PNG, WEBP) en un PDF.',
    numero: 7,
    corto: 'Imágenes a PDF',
    claves: 'foto fotos escaneo convertir jpg png',
    panel: 'organizar',
    categoria: 'Unir y crear',
    vista: 'DesdeImagenes',
  },

  // ---------------- Dividir y extraer ----------------
  {
    id: 'dividir',
    endpoint: 'dividir',
    titulo: 'Dividir PDF',
    descripcion: 'Parte un PDF en varios archivos más pequeños.',
    numero: 2,
    corto: 'Dividir',
    claves: 'partir separar cortar trocear',
    panel: 'diario',
    categoria: 'Dividir y extraer',
    vista: 'Cortar',
    acepta: 'pdf',
    resultado: 'descarga',
    campos: [
      {
        nombre: 'modo',
        etiqueta: 'Modo de división',
        tipo: 'select',
        defecto: 'rangos',
        opciones: [
          { valor: 'rangos', etiqueta: 'Por cortes' },
          { valor: 'individual', etiqueta: 'Una página por archivo' },
          { valor: 'cada_n', etiqueta: 'Cada N páginas' },
        ],
      },
      {
        nombre: 'rangos',
        etiqueta: 'Páginas de cada parte',
        tipo: 'text',
        placeholder: '1-3,5,8-10',
        ayuda: 'Separa con comas y usa un guion para un tramo. Ej.: 1-3, 5 da dos archivos.',
        mostrarSi: { campo: 'modo', valor: 'rangos' },
      },
      {
        nombre: 'cada_n',
        etiqueta: 'Páginas por archivo',
        tipo: 'number',
        defecto: 2,
        min: 1,
        mostrarSi: { campo: 'modo', valor: 'cada_n' },
      },
    ],
  },
  {
    id: 'extraer-paginas',
    endpoint: 'extraer-paginas',
    titulo: 'Extraer páginas',
    descripcion: 'Saca las páginas que elijas a un PDF nuevo.',
    numero: 3,
    corto: 'Extraer',
    claves: 'sacar copiar seleccionar paginas',
    panel: 'diario',
    categoria: 'Dividir y extraer',
    vista: 'Cortar',
    acepta: 'pdf',
    resultado: 'descarga',
    campos: [
      {
        nombre: 'paginas',
        etiqueta: 'Páginas a extraer',
        tipo: 'text',
        placeholder: '1-3,5,8-10',
        requerido: true,
      },
    ],
  },
  {
    id: 'eliminar-paginas',
    endpoint: 'eliminar-paginas',
    titulo: 'Eliminar páginas',
    descripcion: 'Quita las páginas que no quieras y guarda el resto.',
    numero: 6,
    corto: 'Eliminar páginas',
    claves: 'borrar quitar suprimir',
    panel: 'organizar',
    categoria: 'Dividir y extraer',
    vista: 'Cortar',
    acepta: 'pdf',
    resultado: 'descarga',
    campos: [
      {
        nombre: 'paginas',
        etiqueta: 'Páginas a eliminar',
        tipo: 'text',
        placeholder: '2,4,6-8',
        requerido: true,
      },
    ],
  },

  // ---------------- Organizar ----------------
  {
    id: 'reordenar',
    endpoint: 'reordenar',
    titulo: 'Reordenar páginas',
    descripcion: 'Cambia el orden de las páginas.',
    numero: 4,
    corto: 'Reordenar',
    claves: 'ordenar mover orden',
    panel: 'organizar',
    categoria: 'Organizar',
    vista: 'Reordenar',
  },
  {
    id: 'rotar',
    endpoint: 'rotar',
    titulo: 'Girar páginas',
    descripcion: 'Gira páginas que están de lado o del revés.',
    numero: 5,
    corto: 'Girar',
    claves: 'rotar girar voltear orientacion',
    panel: 'organizar',
    categoria: 'Organizar',
    vista: 'Rotar',
  },

  // ---------------- Optimizar y convertir ----------------
  {
    id: 'comprimir',
    endpoint: 'comprimir',
    lote: { verbo: 'Comprimir' }, // admite varios archivos: «Comprimir 3 PDF»
    titulo: 'Comprimir PDF',
    descripcion: 'Hace el PDF más ligero para enviarlo por correo.',
    numero: 9,
    corto: 'Comprimir',
    claves: 'reducir tamaño peso ligero achicar correo megas mb',
    panel: 'optimizar',
    categoria: 'Optimizar y convertir',
    vista: 'generico',
    acepta: 'pdf',
    resultado: 'descarga',
    campos: [
      {
        nombre: 'nivel',
        etiqueta: 'Cuánto reducir',
        tipo: 'select',
        defecto: 'media',
        opciones: [
          { valor: 'baja', etiqueta: 'Poco: se ve igual' },
          { valor: 'media', etiqueta: 'Normal (recomendado)' },
          { valor: 'alta', etiqueta: 'Mucho: fotos menos nítidas' },
          { valor: 'objetivo', etiqueta: 'Que pese menos de…' },
        ],
        aLaVista: true,
      },
      {
        nombre: 'objetivo_mb',
        etiqueta: 'Tamaño máximo (MB)',
        tipo: 'cantidad',
        unidad: 'MB',
        habituales: [5, 10, 25],
        defecto: 10,
        min: 0,
        requerido: true,
        mostrarSi: { campo: 'nivel', valor: 'objetivo' },
        ayuda: 'Reduce lo justo para llegar. Cuanto menor sea el tamaño, menos nítidas quedan las fotos.',
      },
    ],
  },
  {
    id: 'a-imagenes',
    endpoint: 'a-imagenes',
    titulo: 'PDF a imágenes',
    descripcion: 'Guarda cada página como una imagen (JPG o PNG).',
    numero: 10,
    corto: 'PDF a imágenes',
    claves: 'convertir foto jpg png exportar',
    panel: 'optimizar',
    categoria: 'Optimizar y convertir',
    vista: 'generico',
    acepta: 'pdf',
    resultado: 'descarga',
    campos: [
      {
        nombre: 'formato',
        etiqueta: 'Tipo de imagen',
        tipo: 'select',
        defecto: 'png',
        opciones: [
          { valor: 'png', etiqueta: 'PNG (máxima calidad)' },
          { valor: 'jpg', etiqueta: 'JPG (ocupa menos)' },
        ],
        ayuda: 'Para documentos escaneados, JPG es más rápido y ocupa mucho menos.',
      },
      {
        nombre: 'dpi',
        etiqueta: 'Calidad de la imagen',
        tipo: 'select',
        defecto: '150',
        opciones: [
          { valor: '96', etiqueta: 'Ligera (para pantalla)' },
          { valor: '150', etiqueta: 'Normal' },
          { valor: '300', etiqueta: 'Alta (para imprimir)' },
        ],
      },
    ],
  },

  {
    id: 'reconocer',
    endpoint: 'reconocer',
    titulo: 'Reconocer texto',
    descripcion: 'Convierte un escaneo en un PDF donde se puede buscar y copiar.',
    numero: 19,
    corto: 'Reconocer texto',
    claves: 'ocr escaneo escaneado escanear buscar copiar leer imagen foto digitalizar',
    panel: 'optimizar',
    categoria: 'Optimizar y convertir',
    vista: 'Reconocer',
  },

  // ---------------- Seguridad ----------------
  {
    id: 'proteger',
    endpoint: 'proteger',
    lote: { verbo: 'Proteger' }, // admite varios archivos: «Proteger 3 PDF»
    titulo: 'Proteger con contraseña',
    descripcion: 'Pon una contraseña para que solo quien la sepa pueda abrirlo.',
    numero: 11,
    corto: 'Proteger',
    claves: 'contraseña candado clave cifrar bloquear seguridad',
    panel: 'sellar',
    categoria: 'Seguridad',
    vista: 'generico',
    acepta: 'pdf',
    resultado: 'descarga',
    campos: [
      {
        nombre: 'contrasena',
        etiqueta: 'Nueva contraseña',
        tipo: 'password',
        requerido: true,
        ayuda: 'Este servidor no la guarda. Si la olvidas, nadie podrá abrir el PDF.',
      },
      {
        nombre: 'contrasena_repetida',
        etiqueta: 'Repite la contraseña',
        tipo: 'password',
        requerido: true,
        noEnviar: true,
        debeCoincidir: 'contrasena',
      },
    ],
  },
  {
    id: 'desproteger',
    endpoint: 'desproteger',
    lote: { verbo: 'Quitar contraseña a' }, // admite varios archivos: «Quitar contraseña a 3 PDF»
    titulo: 'Quitar contraseña',
    descripcion: 'Quita la contraseña de un PDF (necesitas saberla).',
    numero: 12,
    corto: 'Quitar contraseña',
    claves: 'desbloquear clave abrir descifrar',
    panel: 'sellar',
    categoria: 'Seguridad',
    vista: 'generico',
    acepta: 'pdf',
    resultado: 'descarga',
    campos: [
      {
        nombre: 'contrasena',
        etiqueta: 'Contraseña actual',
        tipo: 'password',
        requerido: true,
      },
    ],
  },

  {
    id: 'tachar',
    endpoint: 'tachar',
    titulo: 'Tachar datos',
    descripcion: 'Borra para siempre nombres, números o partes de una página.',
    numero: 17,
    corto: 'Tachar datos',
    claves: 'censurar ocultar borrar testar redactar anonimizar tapar privado',
    panel: 'sellar',
    categoria: 'Seguridad',
    vista: 'Tachar',
  },

  // ---------------- Edición ligera ----------------
  {
    id: 'marca-agua',
    endpoint: 'marca-agua',
    lote: { verbo: 'Añadir marca de agua a' }, // admite varios archivos: «Añadir marca de agua a 3 PDF»
    titulo: 'Añadir marca de agua',
    descripcion: 'Añade un texto o logo encima de cada página, p. ej. «BORRADOR».',
    numero: 13,
    corto: 'Marca de agua',
    claves: 'sello borrador confidencial logo texto',
    panel: 'sellar',
    categoria: 'Edición ligera',
    vista: 'generico',
    acepta: 'pdf',
    resultado: 'descarga',
    vistaPrevia: 'marca',
    campos: [
      {
        nombre: 'tipo',
        etiqueta: 'Qué poner',
        tipo: 'select',
        defecto: 'texto',
        opciones: [
          { valor: 'texto', etiqueta: 'Un texto' },
          { valor: 'imagen', etiqueta: 'Una imagen o logo' },
        ],
      },
      {
        nombre: 'texto',
        etiqueta: 'Texto de la marca',
        tipo: 'text',
        defecto: 'BORRADOR',
        requerido: true,
        mostrarSi: { campo: 'tipo', valor: 'texto' },
      },
      {
        nombre: 'imagen',
        etiqueta: 'Imagen de la marca',
        tipo: 'archivo-imagen',
        requerido: true,
        mostrarSi: { campo: 'tipo', valor: 'imagen' },
      },
      { nombre: 'posicion', etiqueta: 'Dónde ponerla', tipo: 'posicion', defecto: 'centro', opciones: POSICIONES },
      {
        nombre: 'opacidad',
        etiqueta: 'Intensidad',
        tipo: 'select',
        defecto: '0.3',
        opciones: [
          { valor: '0.15', etiqueta: 'Suave' },
          { valor: '0.3', etiqueta: 'Media' },
          { valor: '0.6', etiqueta: 'Fuerte' },
        ],
      },
      {
        nombre: 'tamano_fuente',
        etiqueta: 'Tamaño de la letra',
        tipo: 'select',
        defecto: '48',
        avanzado: true,
        opciones: [
          { valor: '32', etiqueta: 'Pequeña' },
          { valor: '48', etiqueta: 'Mediana' },
          { valor: '72', etiqueta: 'Grande' },
        ],
        mostrarSi: { campo: 'tipo', valor: 'texto' },
      },
      {
        nombre: 'rotacion',
        etiqueta: 'Inclinación',
        tipo: 'select',
        defecto: '45',
        avanzado: true,
        opciones: [
          { valor: '0', etiqueta: 'Recta' },
          { valor: '45', etiqueta: 'En diagonal' },
          { valor: '90', etiqueta: 'Vertical' },
        ],
        mostrarSi: { campo: 'tipo', valor: 'texto' },
      },
      {
        nombre: 'color',
        etiqueta: 'Color',
        tipo: 'color',
        defecto: '#666666',
        avanzado: true,
        mostrarSi: { campo: 'tipo', valor: 'texto' },
      },
      {
        nombre: 'escala_imagen',
        etiqueta: 'Tamaño de la imagen',
        tipo: 'select',
        defecto: '0.35',
        opciones: [
          { valor: '0.2', etiqueta: 'Pequeña' },
          { valor: '0.35', etiqueta: 'Mediana' },
          { valor: '0.6', etiqueta: 'Grande' },
        ],
        mostrarSi: { campo: 'tipo', valor: 'imagen' },
      },
    ],
  },
  {
    id: 'numeros-pagina',
    endpoint: 'numeros-pagina',
    lote: { verbo: 'Numerar' }, // admite varios archivos: «Numerar 3 PDF»
    titulo: 'Añadir números de página',
    descripcion: 'Escribe el número de página en cada hoja.',
    numero: 14,
    corto: 'Números de página',
    claves: 'numerar paginar numeracion folio foliar expediente bates',
    panel: 'sellar',
    categoria: 'Edición ligera',
    vista: 'generico',
    acepta: 'pdf',
    resultado: 'descarga',
    vistaPrevia: 'numero',
    campos: [
      { nombre: 'posicion', etiqueta: 'Dónde ponerlos', tipo: 'posicion', defecto: 'inferior-centro', opciones: POSICIONES },
      {
        nombre: 'formato',
        etiqueta: 'Cómo se escribe',
        tipo: 'select',
        defecto: '{n}',
        opciones: [
          { valor: '{n}', etiqueta: '1, 2, 3…' },
          { valor: '{n}/{total}', etiqueta: '1/10' },
          { valor: 'Página {n} de {total}', etiqueta: 'Página 1 de 10' },
          { valor: 'folio', etiqueta: 'Folio: EXP-000001', envia: '{n}' },
        ],
      },
      { nombre: 'prefijo', etiqueta: 'Texto delante', tipo: 'text', maximo: 40, placeholder: 'EXP-', mostrarSi: { campo: 'formato', valor: 'folio' } },
      { nombre: 'cifras', etiqueta: 'Cuántas cifras', tipo: 'number', defecto: 6, min: 1, max: 12, requerido: true, mostrarSi: { campo: 'formato', valor: 'folio' } },
      { nombre: 'sufijo', etiqueta: 'Texto detrás', tipo: 'text', maximo: 40, mostrarSi: { campo: 'formato', valor: 'folio' } },
      { nombre: 'inicio', etiqueta: 'Empezar a contar en', tipo: 'number', defecto: 1, min: 0 },
      {
        nombre: 'tamano_fuente',
        etiqueta: 'Tamaño de la letra',
        tipo: 'select',
        defecto: '11',
        avanzado: true,
        opciones: [
          { valor: '9', etiqueta: 'Pequeña' },
          { valor: '11', etiqueta: 'Normal' },
          { valor: '14', etiqueta: 'Grande' },
        ],
      },
      { nombre: 'color', etiqueta: 'Color', tipo: 'color', defecto: '#000000', avanzado: true },
    ],
  },
  {
    id: 'rellenar',
    endpoint: 'rellenar',
    titulo: 'Rellenar y firmar',
    descripcion: 'Rellena un formulario, escribe encima de la hoja y pon tu firma.',
    numero: 18,
    corto: 'Rellenar y firmar',
    claves: 'firma firmar formulario campos escribir texto fecha casilla rubrica solicitud',
    panel: 'organizar',
    categoria: 'Edición ligera',
    vista: 'Rellenar',
  },
  {
    id: 'insertar',
    endpoint: 'insertar',
    titulo: 'Insertar un PDF en otro',
    descripcion: 'Mete las páginas de un PDF dentro de otro.',
    numero: 8,
    corto: 'Insertar PDF',
    claves: 'añadir anexar meter combinar',
    panel: 'organizar',
    categoria: 'Edición ligera',
    vista: 'Insertar',
  },

  // ---------------- Utilidad ----------------
  {
    id: 'info',
    endpoint: 'info',
    titulo: 'Información del PDF',
    descripcion: 'Muestra cuántas páginas tiene, su tamaño y quién lo creó.',
    numero: 15,
    corto: 'Ver información',
    claves: 'detalles propiedades datos paginas',
    panel: 'sellar',
    categoria: 'Utilidad',
    vista: 'Info',
  },
  {
    id: 'metadatos',
    endpoint: 'metadatos',
    titulo: 'Editar metadatos',
    descripcion: 'Cambia el título y el autor que guarda el archivo.',
    numero: 16,
    corto: 'Título y autor',
    claves: 'metadatos propiedades autor titulo',
    panel: 'sellar',
    categoria: 'Utilidad',
    vista: 'generico',
    acepta: 'pdf',
    resultado: 'descarga',
    campos: [
      { nombre: 'titulo', etiqueta: 'Título', tipo: 'text', opcional: true },
      { nombre: 'autor', etiqueta: 'Autor', tipo: 'text', opcional: true },
      { nombre: 'asunto', etiqueta: 'Asunto', tipo: 'text', opcional: true },
      { nombre: 'palabras_clave', etiqueta: 'Palabras clave', tipo: 'text', opcional: true },
    ],
  },
]

// Paneles del tablero (agrupacion visual por frecuencia de uso).
export const PANELES: { id: IdPanel; nombre: string }[] = [
  { id: 'diario', nombre: 'Lo más usado' },
  { id: 'organizar', nombre: 'Páginas y documentos' },
  { id: 'optimizar', nombre: 'Reducir y convertir' },
  { id: 'sellar', nombre: 'Proteger y revisar' },
]

// Busqueda tolerante: nombre, descripcion, sinonimos ("juntar", "reducir"...)
// y numero. Ignora tildes y mayusculas.
const MARCAS_DIACRITICAS = new RegExp(`[${String.fromCharCode(0x300)}-${String.fromCharCode(0x36f)}]`, 'g') // tildes y dieresis tras normalize('NFD')
export const sinTildes = (t: string) => t.normalize('NFD').replace(MARCAS_DIACRITICAS, '').toLowerCase()

export function coincideHerramienta(h: Herramienta, filtro: string) {
  const q = sinTildes(filtro.trim())
  if (!q) return true
  if (String(h.numero) === q) return true
  const texto = sinTildes(`${h.titulo} ${h.corto} ${h.descripcion} ${h.claves ?? ''}`)
  return q.split(/\s+/).every((palabra) => texto.includes(palabra))
}

export function buscarPorNumero(numero: number) {
  return HERRAMIENTAS.find((h) => h.numero === numero)
}

export function buscarHerramienta(id: string) {
  return HERRAMIENTAS.find((h) => h.id === id)
}
