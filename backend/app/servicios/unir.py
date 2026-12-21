"""Unir varios PDFs en uno solo, respetando el orden recibido.

Opcionalmente acepta una lista de rotaciones (una por página del documento final
concatenado) para girar páginas individuales durante la union.
"""

from pypdf import PdfWriter

from ..config import Ajustes
from ..utilidades.errores import ArchivoInvalido, ParametroInvalido
from ..utilidades.pdf_comun import abrir_lector, escribir_a_bytes
from ..utilidades.validacion import validar_numero_paginas


def unir_pdfs(
    lista_datos: list[bytes],
    ajustes: Ajustes,
    rotaciones: list[int] | None = None,
    contrasenas: list[str | None] | None = None,
) -> bytes:
    """Combina los PDFs (en el orden dado) en un unico documento.

    `lista_datos` ya viene en el orden final deseado (el frontend reordena por
    drag & drop antes de subir).

    `rotaciones`, si se indica, es una lista de angulos (0/90/180/270) con un
    valor por cada página del documento final concatenado, en el mismo orden.
    """
    if len(lista_datos) < 2:
        raise ArchivoInvalido("Se necesitan al menos 2 PDFs para unir.")

    claves = contrasenas or [None] * len(lista_datos)
    lectores = [abrir_lector(datos, ajustes, contrasena=clave) for datos, clave in zip(lista_datos, claves)]
    total_paginas = sum(len(lector.pages) for lector in lectores)
    validar_numero_paginas(total_paginas, ajustes)

    if rotaciones and len(rotaciones) != total_paginas:
        raise ParametroInvalido(
            "El número de rotaciones no coincide con el total de páginas a unir."
        )

    escritor = PdfWriter()
    indice = 0
    for lector in lectores:
        for pagina in lector.pages:
            if rotaciones:
                angulo = rotaciones[indice]
                if angulo:
                    pagina.rotate(angulo)
            escritor.add_page(pagina)
            indice += 1

    return escribir_a_bytes(escritor)
