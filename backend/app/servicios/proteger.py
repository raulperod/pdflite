"""Proteger un PDF con contraseña de apertura (cifrado AES-256).

La contraseña se usa solo en memoria durante el cifrado; nunca se registra ni
se almacena.
"""

from ..config import Ajustes
from ..utilidades.errores import ParametroInvalido
from ..utilidades.pdf_comun import abrir_lector, copiar_documento, escribir_a_bytes


def proteger_pdf(
    datos: bytes,
    contrasena: str,
    ajustes: Ajustes,
) -> bytes:
    if not contrasena:
        raise ParametroInvalido("Debes indicar una contraseña.")

    # Si el PDF ya esta cifrado, abrir_lector lanzara PDFCifrado pidiendo quitar
    # la proteccion antes de volver a cifrar.
    lector = abrir_lector(datos, ajustes)

    escritor = copiar_documento(lector)

    escritor.encrypt(user_password=contrasena, algorithm="AES-256")
    return escribir_a_bytes(escritor)
