// Como se describe una herramienta y los campos de su formulario.

export type Valor = string | number | boolean | File | null
export type Valores = Record<string, Valor | undefined>

export interface Opcion {
  valor: string
  etiqueta: string
  envia?: string // lo que se manda al servidor, si no es el valor
}

interface Base {
  nombre: string
  etiqueta: string
  ayuda?: string
  defecto?: string | number
  requerido?: boolean
  opcional?: boolean
  avanzado?: boolean // va en «Más opciones»
  mostrarSi?: { campo: string; valor: string }
  noEnviar?: boolean
  debeCoincidir?: string // nombre del campo con el que tiene que ser igual
}

export type Campo =
  | (Base & { tipo: 'posicion'; opciones: Opcion[] })
  | (Base & { tipo: 'select'; opciones: Opcion[]; aLaVista?: boolean })
  | (Base & { tipo: 'number'; min?: number; max?: number })
  | (Base & { tipo: 'cantidad'; min?: number; max?: number; unidad: string; habituales: number[] })
  | (Base & { tipo: 'range'; min: number; max: number; paso?: number })
  | (Base & { tipo: 'text'; placeholder?: string; maximo?: number })
  | (Base & { tipo: 'password' | 'color' | 'archivo-imagen' })

export type IdHerramienta =
  | 'unir' | 'desde-imagenes' | 'dividir' | 'extraer-paginas' | 'eliminar-paginas' | 'reordenar' | 'rotar'
  | 'comprimir' | 'a-imagenes' | 'reconocer' | 'proteger' | 'desproteger' | 'tachar' | 'marca-agua'
  | 'numeros-pagina' | 'rellenar' | 'insertar' | 'info' | 'metadatos'

export type IdPanel = 'diario' | 'organizar' | 'optimizar' | 'sellar'

export type NombreVista =
  | 'Unir' | 'DesdeImagenes' | 'Cortar' | 'Reordenar' | 'Rotar' | 'Reconocer' | 'Tachar' | 'Rellenar' | 'Insertar' | 'Info'

export interface Herramienta {
  id: IdHerramienta
  endpoint: string
  titulo: string
  descripcion: string
  numero: number // tambien es su atajo
  corto: string
  claves?: string
  panel: IdPanel
  categoria: string
  vista: NombreVista | 'generico'
  acepta?: 'pdf'
  resultado?: 'descarga'
  vistaPrevia?: 'marca' | 'numero'
  lote?: { verbo: string } // admite varios archivos: «Comprimir 3 PDF»
  campos?: Campo[]
}
