"""Obtener información y metadatos de un PDF.

Tolera PDFs cifrados: informa de que estan protegidos aunque no se pueda leer
su contenido sin contraseña.
"""

import io

from pypdf import PdfReader

from ..config import Ajustes
from ..modelos.esquemas import InfoPDF
from ..utilidades.errores import ArchivoInvalido
from ..utilidades.pdf_comun import abre_sin_contrasena


def _legible(num_bytes: int) -> str:
    tamano = float(num_bytes)
    for unidad in ("B", "KB", "MB", "GB"):
        if tamano < 1024 or unidad == "GB":
            if unidad == "B":
                return f"{int(tamano)} {unidad}"
            return f"{tamano:.2f} {unidad}"
        tamano /= 1024
    return f"{tamano:.2f} GB"


def _fecha(valor) -> str | None:
    if not valor:
        return None
    try:
        return valor.isoformat()
    except AttributeError:
        return str(valor)


def obtener_info(
    datos: bytes,
    nombre: str,
    ajustes: Ajustes,
    contrasena: str | None = None,
) -> InfoPDF:
    try:
        lector = PdfReader(io.BytesIO(datos))
    except Exception as exc:  # noqa: BLE001
        raise ArchivoInvalido("El PDF está dañado o no se puede leer. Ábrelo en tu equipo y vuelve a guardarlo como PDF.") from exc

    cifrado = bool(lector.is_encrypted)
    restringido = cifrado and abre_sin_contrasena(lector)
    if cifrado and not restringido and contrasena is not None:
        try:
            lector.decrypt(contrasena)
        except Exception:  # noqa: BLE001
            pass

    info = InfoPDF(
        nombre=nombre,
        tamano_bytes=len(datos),
        tamano_legible=_legible(len(datos)),
        cifrado=cifrado,
        pide_contrasena=cifrado and not restringido,
        restringido=restringido,
    )

    # El numero de paginas y los metadatos pueden no estar disponibles si sigue
    # cifrado sin contrasena valida.
    try:
        info.numero_paginas = len(lector.pages)
    except Exception:  # noqa: BLE001
        info.numero_paginas = None

    try:
        meta = lector.metadata
    except Exception:  # noqa: BLE001
        meta = None

    if meta:
        info.titulo = meta.title
        info.autor = meta.author
        info.asunto = meta.subject
        info.creador = meta.creator
        info.productor = meta.producer
        try:
            info.palabras_clave = meta.get("/Keywords")
        except Exception:  # noqa: BLE001
            info.palabras_clave = None
        info.fecha_creacion = _fecha(getattr(meta, "creation_date", None))
        info.fecha_modificacion = _fecha(getattr(meta, "modification_date", None))

    return info
