"""Extraer páginas concretas a un nuevo PDF."""

from pypdf import PdfWriter

from ..config import Ajustes
from ..utilidades.pdf_comun import abrir_lector, escribir_a_bytes
from ..utilidades.rangos import parsear_paginas


def extraer_paginas(
    datos: bytes,
    paginas: str,
    ajustes: Ajustes,
    contrasena: str | None = None,
) -> bytes:
    """Genera un PDF solo con las páginas indicadas ("1-3,5,8-10"), en el orden
    especificado por el usuario."""
    lector = abrir_lector(datos, ajustes, contrasena=contrasena)
    total = len(lector.pages)
    indices = parsear_paginas(paginas, total)

    escritor = PdfWriter()
    for idx in indices:
        escritor.add_page(lector.pages[idx])
    return escribir_a_bytes(escritor)
