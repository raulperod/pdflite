"""Convertir cada página de un PDF en una imagen (PNG o JPG).

Devuelve una lista de (nombre, bytes); el router las empaqueta en un ZIP cuando
hay mas de una página.
"""

import io

import fitz
from PIL import Image

from ..config import Ajustes
from ..modelos.esquemas import FormatoImagen
from ..utilidades.errores import ArchivoInvalido, ContrasenaIncorrecta, LimiteExcedido, PDFCifrado
from ..utilidades.validacion import validar_numero_paginas

_DPI_MIN = 30
_DPI_MAX = 300


def _png(pix: fitz.Pixmap) -> bytes:
    """El mismo PNG que pix.tobytes("png"), pero Pillow comprime los escaneos
    bastante mas rapido y en menos espacio."""
    buffer = io.BytesIO()
    imagen = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
    imagen.save(buffer, "PNG", compress_level=6, dpi=(pix.xres, pix.yres))
    return buffer.getvalue()


def pdf_a_imagenes(
    datos: bytes,
    formato: FormatoImagen,
    ajustes: Ajustes,
    dpi: int | None = None,
    contrasena: str | None = None,
    nombre_base: str = "pagina",
) -> list[tuple[str, bytes]]:
    dpi = max(_DPI_MIN, min(_DPI_MAX, dpi or ajustes.dpi_imagenes))

    try:
        doc = fitz.open(stream=datos, filetype="pdf")
    except Exception as exc:  # noqa: BLE001
        raise ArchivoInvalido("El PDF está dañado o no se puede leer. Ábrelo en tu equipo y vuelve a guardarlo como PDF.") from exc

    salidas: list[tuple[str, bytes]] = []
    try:
        if doc.needs_pass:
            if contrasena is None:
                raise PDFCifrado(
                    "El PDF está protegido con contraseña. Indica la contraseña para continuar."
                )
            if not doc.authenticate(contrasena):
                raise ContrasenaIncorrecta("La contraseña del PDF es incorrecta.")

        validar_numero_paginas(doc.page_count, ajustes)
        if doc.page_count > ajustes.max_paginas_imagenes:
            raise LimiteExcedido(
                f"El PDF tiene {doc.page_count} páginas; para convertir a imágenes el máximo es "
                f"{ajustes.max_paginas_imagenes}. Divídelo y conviértelo por partes."
            )

        matriz = fitz.Matrix(dpi / 72, dpi / 72)
        es_png = formato == FormatoImagen.PNG
        ext = "png" if es_png else "jpg"

        for i, pagina in enumerate(doc, start=1):
            pix = pagina.get_pixmap(matrix=matriz, alpha=False)
            if es_png:
                imagen = _png(pix)
            else:
                imagen = pix.tobytes("jpeg", jpg_quality=85)
            salidas.append((f"{nombre_base}_{i:03d}.{ext}", imagen))
    finally:
        doc.close()

    return salidas
