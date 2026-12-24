"""Enumeraciones y schemas de respuesta.

Las peticiones llegan como `multipart/form-data` (archivos + campos Form), por
lo que aqui definimos sobre todo enumeraciones de opciones y los modelos de
respuesta JSON (info y metadatos).
"""

from enum import Enum

from pydantic import BaseModel, Field


# --------------------------------------------------------------------------
# Enumeraciones de opciones
# --------------------------------------------------------------------------
class TamanoPagina(str, Enum):
    A4 = "a4"
    CARTA = "carta"
    AJUSTAR = "ajustar"  # la pagina toma el tamano de la imagen


class Orientacion(str, Enum):
    VERTICAL = "vertical"
    HORIZONTAL = "horizontal"
    AUTO = "auto"  # segun la proporcion de la imagen


class NivelCompresion(str, Enum):
    BAJA = "baja"
    MEDIA = "media"
    ALTA = "alta"
    OBJETIVO = "objetivo"  # usa el campo "objetivo_mb"


class ModoDivision(str, Enum):
    RANGOS = "rangos"  # usa el campo "rangos": 1-3,5,8-10
    INDIVIDUAL = "individual"  # una pagina por archivo
    CADA_N = "cada_n"  # bloques de N paginas


class FormatoImagen(str, Enum):
    PNG = "png"
    JPG = "jpg"


class Rotacion(int, Enum):
    GRADOS_90 = 90
    GRADOS_180 = 180
    GRADOS_270 = 270


class Posicion(str, Enum):
    SUPERIOR_IZQUIERDA = "superior-izquierda"
    SUPERIOR_CENTRO = "superior-centro"
    SUPERIOR_DERECHA = "superior-derecha"
    CENTRO_IZQUIERDA = "centro-izquierda"
    CENTRO = "centro"
    CENTRO_DERECHA = "centro-derecha"
    INFERIOR_IZQUIERDA = "inferior-izquierda"
    INFERIOR_CENTRO = "inferior-centro"
    INFERIOR_DERECHA = "inferior-derecha"


class TipoMarca(str, Enum):
    TEXTO = "texto"
    IMAGEN = "imagen"


# --------------------------------------------------------------------------
# Schemas de respuesta JSON
# --------------------------------------------------------------------------
class InfoPDF(BaseModel):
    """Metadatos e información general de un PDF."""

    nombre: str
    numero_paginas: int | None = None
    tamano_bytes: int
    tamano_legible: str
    cifrado: bool
    # Hace falta escribirla para abrirlo.
    pide_contrasena: bool = False
    # Se abre sin contrasena, pero su autor limito imprimir, editar...
    restringido: bool = False
    titulo: str | None = None
    autor: str | None = None
    asunto: str | None = None
    palabras_clave: str | None = None
    creador: str | None = None
    productor: str | None = None
    fecha_creacion: str | None = None
    fecha_modificacion: str | None = None


class Miniatura(BaseModel):
    """Una miniatura de página codificada en base64 (data URL PNG)."""

    pagina: int = Field(..., description="Número de página en base 1")
    ancho: int
    alto: int
    rotacion: int = 0
    ancho_pt: float | None = Field(None, description="Ancho de la página en puntos")
    alto_pt: float | None = Field(None, description="Alto de la página en puntos")
    imagen: str = Field(..., description="data URL PNG en base64")


class RespuestaMiniaturas(BaseModel):
    numero_paginas: int
    miniaturas: list[Miniatura]
    restringido: bool = False


class PaginaGrande(BaseModel):
    """Una página a tamaño de lectura (data URL JPEG)."""

    pagina: int
    ancho: int
    alto: int
    imagen: str


class RespuestaPaginas(BaseModel):
    numero_paginas: int
    paginas: list[PaginaGrande]
    restringido: bool = False


class RespuestaBusqueda(BaseModel):
    """Dónde aparece un texto. Las zonas van en partes (0 a 1) de la hoja."""

    veces: int
    dentro: int = Field(0, description="Veces que solo aparece dentro de otra palabra")
    zonas: list[tuple[int, float, float, float, float]] = Field(..., description="[página, x, y, ancho, alto]")
    sin_texto: list[int] = Field(..., description="Páginas que son solo imagen")


class ParteCampo(BaseModel):
    """Un hueco de un campo, en partes (0 a 1) de la hoja como se ve."""

    pagina: int
    x: float
    y: float
    w: float
    h: float
    estado: str | None = Field(None, description="Valor del campo con esta casilla marcada")


class CampoPDF(BaseModel):
    nombre: str
    etiqueta: str
    tipo: str = Field(..., description="texto, casilla, opcion, lista o firma (sin firmar)")
    valor: str | list[str]
    opciones: list[tuple[str, str]] = Field([], description="[lo que guarda, lo que enseña]")
    multilinea: bool = False
    varias: bool = False
    editable: bool = False
    solo_lectura: bool = False
    maximo: int | None = None
    partes: list[ParteCampo]


class RespuestaCampos(BaseModel):
    campos: list[CampoPDF]
    hojas: list[tuple[float, float]] = Field(..., description="Ancho y alto de cada hoja, en puntos")
    firmado: bool = Field(..., description="Lleva una firma electrónica, que se invalida al cambiarlo")
    xfa: bool = Field(..., description="Formulario que solo entiende Adobe Reader")


class RespuestaEscaneadas(BaseModel):
    numero_paginas: int
    escaneadas: list[int] = Field(..., description="Páginas sin texto que se pueda buscar")
    firmado: bool = Field(..., description="Lleva una firma electrónica, que se invalida al cambiarlo")
    restringido: bool = False


class PaginaLeida(BaseModel):
    """Lo leído en una hoja, en puntos desde su esquina superior izquierda como se ve."""

    pagina: int
    angulo: float = Field(..., description="Inclinación del texto, en grados hacia la izquierda")
    lineas: list[list[tuple[float, float, float, float, str]]] = Field(
        ..., description="Renglones de [x, y de la base, ancho, tamaño de letra, palabra]"
    )
    fallo: bool = False


class RespuestaLectura(BaseModel):
    paginas: list[PaginaLeida] = Field(..., description="Las que dio tiempo a leer: las demás hay que volver a pedirlas")


class RespuestaError(BaseModel):
    error: str
