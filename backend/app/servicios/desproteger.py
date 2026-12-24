"""Quitar la contraseña de un PDF (requiere la contraseña actual).

La contraseña proporcionada solo se utiliza para descifrar en memoria; nunca se
registra ni se almacena.
"""

from ..config import Ajustes
from ..utilidades.pdf_comun import abrir_lector, copiar_documento, escribir_a_bytes


def desproteger_pdf(
    datos: bytes,
    contrasena: str | None,
    ajustes: Ajustes,
) -> bytes:
    # Sin contrasena valen los PDF que solo tienen restricciones. abrir_lector descifra con la contrasena o lanza ContrasenaIncorrecta.
    lector = abrir_lector(datos, ajustes, contrasena=contrasena or None)

    escritor = copiar_documento(lector)

    # Se escribe sin llamar a encrypt() -> PDF resultante sin proteccion.
    return escribir_a_bytes(escritor)
