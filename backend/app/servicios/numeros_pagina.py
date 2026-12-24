"""Anadir numeros de página con posición y formato configurables.

El formato admite los marcadores {n} (número actual) y {total} (total de
páginas). Ejemplos: "{n}", "{n}/{total}", "Página {n} de {total}".

Para foliar, `cifras` rellena el número con ceros y `prefijo` y `sufijo` se
escriben tal cual a sus lados: "EXP-000123".
"""

import io

from reportlab.pdfgen import canvas

from ..config import Ajustes
from ..modelos.esquemas import Posicion
from ..utilidades.pdf_comun import abrir_lector, copiar_documento, escribir_a_bytes, estampar
from .marca_agua import _color, centro_dentro, semitamano_texto, validar_letras

_MARGEN_NUMEROS = 22.0


def _formatear(formato: str, numero: int, total: int, cifras: int = 1) -> str:
    if not formato:
        formato = "{n}"
    return formato.replace("{n}", str(numero).zfill(cifras)).replace("{total}", str(total))


def agregar_numeros_pagina(
    datos: bytes,
    ajustes: Ajustes,
    posicion: Posicion,
    *,
    formato: str = "{n}",
    tamano_fuente: float = 11.0,
    color: str = "#000000",
    inicio: int = 1,
    total: int | None = None,
    cifras: int = 1,
    prefijo: str = "",
    sufijo: str = "",
    contrasena: str | None = None,
) -> bytes:
    validar_letras(prefijo + formato + sufijo, "Helvetica")
    lector = abrir_lector(datos, ajustes, contrasena=contrasena)
    # Si el documento es parte de otro mayor, el total lo dice quien lo pide.
    total = inicio + len(lector.pages) - 1 if total is None else total

    def dibujar(indice: int, ancho: float, alto: float) -> bytes:
        texto = prefijo + _formatear(formato, inicio + indice, total, cifras) + sufijo
        buffer = io.BytesIO()
        lienzo = canvas.Canvas(buffer, pagesize=(ancho, alto))
        lienzo.setFont("Helvetica", tamano_fuente)
        lienzo.setFillColor(_color(color, 1.0))

        medio_x, medio_y = semitamano_texto(texto, "Helvetica", tamano_fuente)
        cx, cy = centro_dentro(posicion, ancho, alto, medio_x, medio_y, margen=_MARGEN_NUMEROS)
        lienzo.drawCentredString(cx, cy - tamano_fuente / 3, texto)
        lienzo.save()
        return buffer.getvalue()

    escritor = copiar_documento(lector)
    estampar(escritor, dibujar)
    return escribir_a_bytes(escritor)
