"""Insertar las páginas de un PDF dentro de otro en una posición concreta.

`posicion` es el número de página del documento base ANTES de la cual se
insertan las páginas del segundo PDF (base 1). Usar `posicion = total + 1`
(o cualquier valor mayor) equivale a anexar al final.
"""

from ..config import Ajustes
from ..utilidades.errores import ParametroInvalido
from ..utilidades.pdf_comun import abrir_lector, componer, escribir_a_bytes
from ..utilidades.validacion import validar_numero_paginas


def insertar_pdf(
    datos_base: bytes,
    datos_insertar: bytes,
    posicion: int,
    ajustes: Ajustes,
    contrasena_base: str | None = None,
    contrasena_insertar: str | None = None,
) -> bytes:
    base = abrir_lector(datos_base, ajustes, contrasena=contrasena_base)
    insertar = abrir_lector(datos_insertar, ajustes, contrasena=contrasena_insertar)

    total_base = len(base.pages)
    if posicion < 1:
        raise ParametroInvalido("La posición debe ser 1 o mayor.")

    idx = min(posicion - 1, total_base)  # permite anexar al final

    validar_numero_paginas(total_base + len(insertar.pages), ajustes)

    return escribir_a_bytes(componer([(base, None, None), (insertar, None, idx)]))
