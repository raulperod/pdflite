"""Quitar la contraseña de un PDF (requiere la contraseña actual).

La contraseña proporcionada solo se utiliza para descifrar en memoria; nunca se
registra ni se almacena.
"""

from pypdf import PdfWriter

from ..config import Ajustes
from ..utilidades.errores import ParametroInvalido
from ..utilidades.pdf_comun import abrir_lector, escribir_a_bytes


def desproteger_pdf(
    datos: bytes,
    contrasena: str,
    ajustes: Ajustes,
) -> bytes:
    if not contrasena:
        raise ParametroInvalido("Debes indicar la contraseña actual del PDF.")

    # abrir_lector descifra con la contrasena o lanza ContrasenaIncorrecta.
    lector = abrir_lector(datos, ajustes, contrasena=contrasena)

    escritor = PdfWriter()
    for pagina in lector.pages:
        escritor.add_page(pagina)

    # Se escribe sin llamar a encrypt() -> PDF resultante sin proteccion.
    return escribir_a_bytes(escritor)
