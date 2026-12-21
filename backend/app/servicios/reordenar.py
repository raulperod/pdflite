"""Reordenar las páginas de un PDF según un nuevo orden completo.

El frontend envia el nuevo orden como lista de numeros de página (base 1)
separados por comas, ej. "3,1,2,4". Debe ser una permutacion que incluya todas
las páginas exactamente una vez.
"""

from pypdf import PdfWriter

from ..config import Ajustes
from ..utilidades.errores import ParametroInvalido
from ..utilidades.pdf_comun import abrir_lector, escribir_a_bytes


def _parsear_orden(texto: str, total: int) -> list[int]:
    if not texto or not texto.strip():
        raise ParametroInvalido("No se indicó el nuevo orden de páginas.")

    indices: list[int] = []
    for parte in texto.split(","):
        parte = parte.strip()
        if not parte:
            continue
        try:
            pagina = int(parte)
        except ValueError:
            raise ParametroInvalido(f"Valor inválido en el orden: «{parte}».")
        if pagina < 1 or pagina > total:
            raise ParametroInvalido(
                f"La página {pagina} está fuera de rango (1-{total})."
            )
        indices.append(pagina - 1)

    if sorted(indices) != list(range(total)):
        raise ParametroInvalido(
            "El nuevo orden debe incluir todas las páginas exactamente una vez."
        )
    return indices


def reordenar_paginas(
    datos: bytes,
    orden: str,
    ajustes: Ajustes,
    contrasena: str | None = None,
) -> bytes:
    lector = abrir_lector(datos, ajustes, contrasena=contrasena)
    total = len(lector.pages)
    indices = _parsear_orden(orden, total)

    escritor = PdfWriter()
    for idx in indices:
        escritor.add_page(lector.pages[idx])
    return escribir_a_bytes(escritor)
