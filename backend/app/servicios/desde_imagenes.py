"""Crear un PDF a partir de imágenes (una imagen por página).

Usa img2pdf para evitar recompresion de los JPG. Las imágenes con canal alfa
(transparencia) o en formato WEBP se normalizan con Pillow a RGB/PNG, porque
img2pdf no las admite directamente.
"""

import io

import img2pdf
from PIL import Image

from ..config import Ajustes
from ..modelos.esquemas import Orientacion, TamanoPagina
from ..utilidades.errores import ArchivoInvalido


def _normalizar_imagen(datos: bytes, tipo: str) -> bytes:
    """Devuelve bytes aptos para img2pdf.

    - JPEG sin transparencia: se devuelve tal cual (sin recompresion).
    - Resto (PNG con alfa, WEBP, paleta, etc.): se aplana sobre blanco y se
      reescribe como PNG sin perdidas.
    """
    try:
        imagen = Image.open(io.BytesIO(datos))
        imagen.load()
    except Exception as exc:  # noqa: BLE001
        raise ArchivoInvalido("Una de las imágenes está dañada o no se puede leer.") from exc

    if tipo == "jpeg" and imagen.mode in ("RGB", "L"):
        return datos

    if imagen.mode in ("RGBA", "LA") or (
        imagen.mode == "P" and "transparency" in imagen.info
    ):
        imagen = imagen.convert("RGBA")
        fondo = Image.new("RGB", imagen.size, (255, 255, 255))
        fondo.paste(imagen, mask=imagen.split()[-1])
        imagen = fondo
    else:
        imagen = imagen.convert("RGB")

    buffer = io.BytesIO()
    imagen.save(buffer, format="PNG")
    return buffer.getvalue()


def _tamano_pagina(tamano: TamanoPagina, orientacion: Orientacion):
    """Devuelve (ancho, alto) en puntos para A4/Carta, o None para 'ajustar'."""
    if tamano == TamanoPagina.AJUSTAR:
        return None

    if tamano == TamanoPagina.A4:
        ancho, alto = img2pdf.mm_to_pt(210), img2pdf.mm_to_pt(297)
    else:  # CARTA
        ancho, alto = img2pdf.in_to_pt(8.5), img2pdf.in_to_pt(11)

    if orientacion == Orientacion.HORIZONTAL:
        ancho, alto = alto, ancho

    return (ancho, alto)


def crear_pdf_desde_imagenes(
    imagenes: list[tuple[bytes, str]],
    tamano: TamanoPagina,
    orientacion: Orientacion,
    ajustes: Ajustes,
) -> bytes:
    """Genera un PDF con una imagen por página, en el orden recibido."""
    if not imagenes:
        raise ArchivoInvalido("No se recibió ninguna imagen.")

    procesadas = [_normalizar_imagen(datos, tipo) for datos, tipo in imagenes]

    try:
        if tamano == TamanoPagina.AJUSTAR:
            return img2pdf.convert(procesadas)

        pagesize = _tamano_pagina(tamano, orientacion)
        auto = orientacion == Orientacion.AUTO
        layout = img2pdf.get_layout_fun(pagesize, auto_orient=auto)
        return img2pdf.convert(procesadas, layout_fun=layout)
    except ArchivoInvalido:
        raise
    except Exception as exc:  # noqa: BLE001
        raise ArchivoInvalido(
            "No se pudo generar el PDF a partir de las imágenes."
        ) from exc
