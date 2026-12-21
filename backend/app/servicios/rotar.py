"""Rotar páginas individuales o todas (90, 180 o 270 grados, en sentido horario)."""

from pypdf import PdfWriter

from ..config import Ajustes
from ..modelos.esquemas import Rotacion
from ..utilidades.pdf_comun import abrir_lector, escribir_a_bytes
from ..utilidades.rangos import parsear_paginas


def rotar_paginas(
    datos: bytes,
    grados: Rotacion,
    ajustes: Ajustes,
    paginas: str | None = None,
    contrasena: str | None = None,
) -> bytes:
    """Rota las páginas indicadas. Si `paginas` está vacío (o es 'todas'),
    rota todas las páginas del documento."""
    lector = abrir_lector(datos, ajustes, contrasena=contrasena)
    total = len(lector.pages)

    if not paginas or paginas.strip().lower() in {"todas", "all", "*"}:
        objetivo = set(range(total))
    else:
        objetivo = set(parsear_paginas(paginas, total))

    escritor = PdfWriter()
    for idx in range(total):
        pagina = lector.pages[idx]
        if idx in objetivo:
            pagina.rotate(int(grados))
        escritor.add_page(pagina)
    return escribir_a_bytes(escritor)
