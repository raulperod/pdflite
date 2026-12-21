"""Editar los metadatos de un PDF (titulo, autor, asunto, palabras clave).

Conserva el resto del documento clonandolo y solo actualiza los campos
indicados (un campo vacío borra ese metadato).
"""

from pypdf import PdfWriter

from ..config import Ajustes
from ..utilidades.pdf_comun import abrir_lector, escribir_a_bytes


def editar_metadatos(
    datos: bytes,
    ajustes: Ajustes,
    *,
    titulo: str | None = None,
    autor: str | None = None,
    asunto: str | None = None,
    palabras_clave: str | None = None,
    contrasena: str | None = None,
) -> bytes:
    lector = abrir_lector(datos, ajustes, contrasena=contrasena)
    escritor = PdfWriter(clone_from=lector)

    nuevos: dict[str, str] = {}
    if titulo is not None:
        nuevos["/Title"] = titulo
    if autor is not None:
        nuevos["/Author"] = autor
    if asunto is not None:
        nuevos["/Subject"] = asunto
    if palabras_clave is not None:
        nuevos["/Keywords"] = palabras_clave

    if nuevos:
        escritor.add_metadata(nuevos)

    return escribir_a_bytes(escritor)
