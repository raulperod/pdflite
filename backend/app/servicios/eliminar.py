"""Eliminar páginas seleccionadas y devolver el PDF resultante."""

from pypdf import PdfWriter

from ..config import Ajustes
from ..utilidades.errores import ParametroInvalido
from ..utilidades.pdf_comun import abrir_lector, escribir_a_bytes
from ..utilidades.rangos import parsear_paginas


def eliminar_paginas(
    datos: bytes,
    paginas: str,
    ajustes: Ajustes,
    contrasena: str | None = None,
) -> bytes:
    """Devuelve un PDF sin las páginas indicadas ("1-3,5,8-10")."""
    lector = abrir_lector(datos, ajustes, contrasena=contrasena)
    total = len(lector.pages)
    a_eliminar = set(parsear_paginas(paginas, total))

    if len(a_eliminar) >= total:
        raise ParametroInvalido(
            "No se pueden eliminar todas las páginas: el PDF quedaría vacío."
        )

    escritor = PdfWriter()
    for idx in range(total):
        if idx not in a_eliminar:
            escritor.add_page(lector.pages[idx])
    return escribir_a_bytes(escritor)
