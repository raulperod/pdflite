"""Anadir una marca de agua de texto o imagen a todas las páginas.

Construye una capa (overlay) con reportlab del tamaño de cada página, tal como
se ve, y la pone encima. Permite posición, opacidad, tamaño y rotación.
"""

import io
import math

from reportlab.lib.colors import Color, HexColor
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase.pdfmetrics import getFont, stringWidth, unicode2T1
from reportlab.pdfgen import canvas

from ..config import Ajustes
from ..modelos.esquemas import Posicion, TipoMarca
from ..utilidades.errores import ParametroInvalido
from ..utilidades.pdf_comun import abrir_lector, copiar_documento, escribir_a_bytes, estampar

_MARGEN = 28.0  # puntos


def _centro_ancla(
    posicion: Posicion, ancho: float, alto: float, margen: float = _MARGEN
) -> tuple[float, float]:
    """Devuelve el punto central (cx, cy) donde colocar la marca según la
    posición elegida, respetando un margen en los bordes."""
    izquierda, centro_h, derecha = margen, ancho / 2, ancho - margen
    inferior, centro_v, superior = margen, alto / 2, alto - margen

    mapa = {
        Posicion.SUPERIOR_IZQUIERDA: (izquierda, superior),
        Posicion.SUPERIOR_CENTRO: (centro_h, superior),
        Posicion.SUPERIOR_DERECHA: (derecha, superior),
        Posicion.CENTRO_IZQUIERDA: (izquierda, centro_v),
        Posicion.CENTRO: (centro_h, centro_v),
        Posicion.CENTRO_DERECHA: (derecha, centro_v),
        Posicion.INFERIOR_IZQUIERDA: (izquierda, inferior),
        Posicion.INFERIOR_CENTRO: (centro_h, inferior),
        Posicion.INFERIOR_DERECHA: (derecha, inferior),
    }
    return mapa[posicion]


def _dentro(centro: float, medio: float, lado: float, margen: float) -> float:
    """Desplaza un centro para que una caja de semitamano `medio` quede dentro
    de la pagina respetando el margen (si no cabe, la centra)."""
    minimo, maximo = margen + medio, lado - margen - medio
    if minimo > maximo:
        return lado / 2
    return min(max(centro, minimo), maximo)


def centro_dentro(
    posicion: Posicion,
    ancho: float,
    alto: float,
    medio_x: float,
    medio_y: float,
    margen: float = _MARGEN,
) -> tuple[float, float]:
    """Centro de la marca para la posicion elegida, sin que se salga de la hoja:
    una marca en una esquina queda entera en la esquina, no cortada por el borde."""
    cx, cy = _centro_ancla(posicion, ancho, alto, margen)
    return _dentro(cx, medio_x, ancho, margen), _dentro(cy, medio_y, alto, margen)


def validar_letras(texto: str, fuente: str) -> None:
    """Las letras que la fuente no tiene saldrian como un cuadro negro."""
    letra = getFont(fuente)
    for c in texto:
        usada, codigo = unicode2T1(c, [letra, *letra.substitutionFonts])[0]
        if usada is letra._notdefFont and codigo == letra._notdefChar and c != "\u25a0":
            raise ParametroInvalido(f"No se puede escribir «{c}» en el PDF. Quítalo o cámbialo por otro.")


def semitamano_texto(texto: str, fuente: str, tamano: float, rotacion: float = 0.0) -> tuple[float, float]:
    """Semiancho y semialto de la caja que ocupa un texto girado."""
    medio_w = stringWidth(texto, fuente, tamano) / 2
    medio_h = tamano * 0.4  # mayusculas y descendentes, centradas en el ancla
    rad = math.radians(rotacion)
    c, s = abs(math.cos(rad)), abs(math.sin(rad))
    return medio_w * c + medio_h * s, medio_w * s + medio_h * c


def _color(hex_color: str, opacidad: float) -> Color:
    try:
        base = HexColor(hex_color)
    except Exception:  # noqa: BLE001
        base = HexColor("#000000")
    return Color(base.red, base.green, base.blue, alpha=opacidad)


def _overlay_texto(
    ancho: float,
    alto: float,
    texto: str,
    posicion: Posicion,
    opacidad: float,
    tamano_fuente: float,
    rotacion: float,
    color: str,
) -> bytes:
    buffer = io.BytesIO()
    lienzo = canvas.Canvas(buffer, pagesize=(ancho, alto))
    lienzo.setFont("Helvetica-Bold", tamano_fuente)
    lienzo.setFillColor(_color(color, opacidad))

    cx, cy = centro_dentro(posicion, ancho, alto, *semitamano_texto(texto, "Helvetica-Bold", tamano_fuente, rotacion))
    lienzo.saveState()
    lienzo.translate(cx, cy)
    if rotacion:
        lienzo.rotate(rotacion)
    # drawCentredString centra horizontalmente; ajustamos un poco en vertical.
    lienzo.drawCentredString(0, -tamano_fuente / 3, texto)
    lienzo.restoreState()
    lienzo.save()
    return buffer.getvalue()


def _preparar_imagen(imagen_datos: bytes, opacidad: float):
    from PIL import Image

    try:
        img = Image.open(io.BytesIO(imagen_datos)).convert("RGBA")
    except Exception as exc:  # noqa: BLE001
        raise ParametroInvalido("La imagen de la marca de agua no es válida.") from exc

    alpha = img.split()[3].point(lambda a: int(a * opacidad))
    img.putalpha(alpha)
    return img


def _overlay_imagen(
    ancho: float,
    alto: float,
    imagen,
    posicion: Posicion,
    escala: float,
) -> bytes:
    buffer = io.BytesIO()
    lienzo = canvas.Canvas(buffer, pagesize=(ancho, alto))

    ancho_destino = max(1.0, ancho * escala)
    proporcion = imagen.height / imagen.width
    alto_destino = ancho_destino * proporcion

    cx, cy = centro_dentro(posicion, ancho, alto, ancho_destino / 2, alto_destino / 2)
    x = cx - ancho_destino / 2
    y = cy - alto_destino / 2

    lienzo.drawImage(
        ImageReader(imagen),
        x,
        y,
        width=ancho_destino,
        height=alto_destino,
        mask="auto",
        preserveAspectRatio=True,
    )
    lienzo.save()
    return buffer.getvalue()


def agregar_marca_agua(
    datos: bytes,
    ajustes: Ajustes,
    tipo: TipoMarca,
    posicion: Posicion,
    opacidad: float,
    *,
    texto: str | None = None,
    tamano_fuente: float = 48.0,
    rotacion: float = 45.0,
    color: str = "#888888",
    imagen_datos: bytes | None = None,
    escala_imagen: float = 0.35,
    contrasena: str | None = None,
) -> bytes:
    opacidad = min(1.0, max(0.0, opacidad))
    lector = abrir_lector(datos, ajustes, contrasena=contrasena)

    if tipo == TipoMarca.TEXTO and not (texto and texto.strip()):
        raise ParametroInvalido("Indica el texto de la marca de agua.")
    if tipo == TipoMarca.TEXTO:
        validar_letras(texto, "Helvetica-Bold")
    if tipo == TipoMarca.IMAGEN and not imagen_datos:
        raise ParametroInvalido("Adjunta la imagen para la marca de agua.")

    imagen_pil = _preparar_imagen(imagen_datos, opacidad) if tipo == TipoMarca.IMAGEN else None

    def dibujar(_indice: int, ancho: float, alto: float) -> bytes:
        if tipo == TipoMarca.TEXTO:
            return _overlay_texto(ancho, alto, texto, posicion, opacidad, tamano_fuente, rotacion, color)
        return _overlay_imagen(ancho, alto, imagen_pil, posicion, escala_imagen)

    escritor = copiar_documento(lector)
    estampar(escritor, dibujar)
    return escribir_a_bytes(escritor)
