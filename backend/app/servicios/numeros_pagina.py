"""Anadir numeros de página con posición y formato configurables.

El formato admite los marcadores {n} (número actual) y {total} (total de
páginas). Ejemplos: "{n}", "{n}/{total}", "Página {n} de {total}".
"""

import io

from pypdf import PdfReader, PdfWriter
from reportlab.pdfgen import canvas

from ..config import Ajustes
from ..modelos.esquemas import Posicion
from ..utilidades.pdf_comun import abrir_lector, escribir_a_bytes
from .marca_agua import _color, centro_dentro, semitamano_texto

_MARGEN_NUMEROS = 22.0


def _formatear(formato: str, numero: int, total: int) -> str:
    if not formato:
        formato = "{n}"
    return formato.replace("{n}", str(numero)).replace("{total}", str(total))


def agregar_numeros_pagina(
    datos: bytes,
    ajustes: Ajustes,
    posicion: Posicion,
    *,
    formato: str = "{n}",
    tamano_fuente: float = 11.0,
    color: str = "#000000",
    inicio: int = 1,
    contrasena: str | None = None,
) -> bytes:
    lector = abrir_lector(datos, ajustes, contrasena=contrasena)
    total = len(lector.pages)

    escritor = PdfWriter()
    for i, pagina in enumerate(lector.pages):
        ancho = float(pagina.mediabox.width)
        alto = float(pagina.mediabox.height)

        texto = _formatear(formato, inicio + i, inicio + total - 1)

        buffer = io.BytesIO()
        lienzo = canvas.Canvas(buffer, pagesize=(ancho, alto))
        lienzo.setFont("Helvetica", tamano_fuente)
        lienzo.setFillColor(_color(color, 1.0))

        medio_x, medio_y = semitamano_texto(texto, "Helvetica", tamano_fuente)
        cx, cy = centro_dentro(posicion, ancho, alto, medio_x, medio_y, margen=_MARGEN_NUMEROS)
        lienzo.drawCentredString(cx, cy - tamano_fuente / 3, texto)
        lienzo.save()

        overlay = PdfReader(io.BytesIO(buffer.getvalue())).pages[0]
        # pypdf 7 exige que la pagina pertenezca ya al escritor antes de fusionar.
        escritor.add_page(pagina).merge_page(overlay, over=True)

    return escribir_a_bytes(escritor)
