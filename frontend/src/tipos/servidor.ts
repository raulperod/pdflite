// Lo que responde el servidor. Copia a mano de backend/app/modelos/esquemas.py:
// si cambia alli, se cambia aqui.

export interface InfoPDF {
  nombre: string
  numero_paginas: number | null
  tamano_bytes: number
  tamano_legible: string
  cifrado: boolean
  pide_contrasena: boolean
  restringido: boolean
  titulo: string | null
  autor: string | null
  asunto: string | null
  palabras_clave: string | null
  creador: string | null
  productor: string | null
  fecha_creacion: string | null
  fecha_modificacion: string | null
}

export interface Miniatura {
  pagina: number
  ancho: number
  alto: number
  rotacion: number
  ancho_pt: number | null
  alto_pt: number | null
  imagen: string
}

export interface RespuestaMiniaturas {
  numero_paginas: number
  miniaturas: Miniatura[]
  restringido: boolean
}

export interface PaginaGrande {
  pagina: number
  ancho: number
  alto: number
  imagen: string
}

export interface RespuestaPaginas {
  numero_paginas: number
  paginas: PaginaGrande[]
  restringido: boolean
}

export interface RespuestaBusqueda {
  veces: number
  dentro: number
  zonas: [pagina: number, x: number, y: number, ancho: number, alto: number][]
  sin_texto: number[]
}

export interface ParteCampo {
  pagina: number
  x: number
  y: number
  w: number
  h: number
  estado: string | null
}

export interface CampoPDF {
  nombre: string
  etiqueta: string
  tipo: 'texto' | 'casilla' | 'opcion' | 'lista' | 'firma'
  valor: string | string[]
  opciones: [guarda: string, ensena: string][]
  multilinea: boolean
  varias: boolean
  editable: boolean
  solo_lectura: boolean
  maximo: number | null
  partes: ParteCampo[]
}

export interface RespuestaCampos {
  campos: CampoPDF[]
  hojas: [ancho: number, alto: number][]
  firmado: boolean
  xfa: boolean
}

export interface RespuestaEscaneadas {
  numero_paginas: number
  escaneadas: number[]
  firmado: boolean
  restringido: boolean
}

export interface PaginaLeida {
  pagina: number
  angulo: number
  lineas: [x: number, y: number, ancho: number, tamano: number, palabra: string][][]
  fallo: boolean
}

export interface RespuestaLectura {
  paginas: PaginaLeida[]
}

// GET /api/limites
export interface Limites {
  max_tamano_total_mb: number
  max_tamano_archivo_mb: number
  max_archivos: number
  max_paginas: number
}
