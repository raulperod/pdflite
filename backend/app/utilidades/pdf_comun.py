"""Helpers compartidos para abrir y escribir PDFs con pypdf.

Centraliza el manejo de cifrado y la validacion del número de páginas para que
todos los servicios se comporten igual ante PDFs protegidos o demasiado grandes.
"""

import io

from pypdf import PdfReader, PdfWriter
from pypdf.errors import PdfReadError

from ..config import Ajustes
from .errores import ArchivoInvalido, ContrasenaIncorrecta, PDFCifrado


def abrir_lector(
    datos: bytes,
    ajustes: Ajustes,
    contrasena: str | None = None,
    permitir_cifrado: bool = False,
) -> PdfReader:
    """Crea un PdfReader desde bytes, validando integridad, cifrado y limite
    de páginas.

    - Si el PDF está cifrado y no se da contraseña: lanza PDFCifrado, salvo que
      `permitir_cifrado=True` (ej. el endpoint de info, que solo lee metadatos).
    - Si la contraseña es incorrecta: lanza ContrasenaIncorrecta.
    """
    try:
        lector = PdfReader(io.BytesIO(datos))
    except (PdfReadError, Exception) as exc:  # noqa: BLE001
        raise ArchivoInvalido(
            "El PDF está dañado o no se puede leer. Ábrelo en tu equipo y vuelve a guardarlo como PDF."
        ) from exc

    if lector.is_encrypted:
        if contrasena is not None:
            try:
                resultado = lector.decrypt(contrasena)
            except Exception as exc:  # noqa: BLE001
                raise ContrasenaIncorrecta(
                    "La contraseña del PDF es incorrecta."
                ) from exc
            # PasswordType.NOT_DECRYPTED == 0
            if not resultado:
                raise ContrasenaIncorrecta("La contraseña del PDF es incorrecta.")
        elif not permitir_cifrado:
            raise PDFCifrado(
                "El PDF está protegido con contraseña. Indica la contraseña para continuar."
            )

    # Validar numero de paginas (puede fallar si sigue cifrado sin contrasena).
    try:
        num = len(lector.pages)
    except Exception as exc:  # noqa: BLE001
        if lector.is_encrypted:
            raise PDFCifrado(
                "El PDF está protegido con contraseña. Indica la contraseña para continuar."
            ) from exc
        raise ArchivoInvalido("No se pudieron leer las páginas del PDF. Ábrelo en tu equipo y vuelve a guardarlo como PDF.") from exc

    from .validacion import validar_numero_paginas

    validar_numero_paginas(num, ajustes)
    return lector


def escribir_a_bytes(escritor: PdfWriter) -> bytes:
    """Serializa un PdfWriter a bytes."""
    buffer = io.BytesIO()
    escritor.write(buffer)
    return buffer.getvalue()
