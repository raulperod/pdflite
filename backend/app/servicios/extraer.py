"""Extraer páginas concretas a un nuevo PDF."""

from ..config import Ajustes
from ..utilidades.pdf_comun import abrir_lector, componer, escribir_sin_restos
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

    return escribir_sin_restos(componer([(lector, indices, None)]))
