"""Comprimir un PDF con niveles seleccionables (baja / media / alta).

Usa PyMuPDF. La compresión "baja" es solo estructural (sin perdida de calidad
de imagen); "media" y "alta" recomprimen y reducen la resolucion de las
imágenes para ganar mas espacio a costa de calidad.
"""

import fitz

from ..config import Ajustes
from ..modelos.esquemas import NivelCompresion
from ..utilidades.errores import ArchivoInvalido, ContrasenaIncorrecta, PDFCifrado
from ..utilidades.validacion import validar_numero_paginas

# Parametros por nivel: (dpi_umbral, dpi_objetivo, calidad_jpeg)
# dpi_objetivo = 0 -> no se remuestrea la imagen.
_PERFILES = {
    NivelCompresion.BAJA: (0, 0, 0),
    NivelCompresion.MEDIA: (150, 120, 70),
    NivelCompresion.ALTA: (120, 96, 45),
}


def comprimir_pdf(
    datos: bytes,
    nivel: NivelCompresion,
    ajustes: Ajustes,
    contrasena: str | None = None,
) -> bytes:
    try:
        doc = fitz.open(stream=datos, filetype="pdf")
    except Exception as exc:  # noqa: BLE001
        raise ArchivoInvalido("El PDF está dañado o no se puede leer. Ábrelo en tu equipo y vuelve a guardarlo como PDF.") from exc

    # Cifrado sin pedir contrasena: solo restringe imprimir, editar...
    restringido = bool((doc.metadata or {}).get("encryption")) and not doc.needs_pass

    try:
        if doc.needs_pass:
            if contrasena is None:
                raise PDFCifrado(
                    "El PDF está protegido con contraseña. Indica la contraseña para continuar."
                )
            if not doc.authenticate(contrasena):
                raise ContrasenaIncorrecta("La contraseña del PDF es incorrecta.")

        validar_numero_paginas(doc.page_count, ajustes)

        dpi_umbral, dpi_objetivo, calidad = _PERFILES[nivel]

        # Recompresion de imagenes solo en niveles media/alta.
        if dpi_objetivo > 0:
            try:
                doc.rewrite_images(
                    dpi_threshold=dpi_umbral,
                    dpi_target=dpi_objetivo,
                    quality=calidad,
                    lossy=True,
                    lossless=True,
                )
            except Exception:  # noqa: BLE001
                # Si la recompresion de imagenes falla, seguimos con la
                # compresion estructural (mejor algo que nada).
                pass

        try:
            doc.subset_fonts()
        except Exception:  # noqa: BLE001
            pass

        comprimido = doc.tobytes(
            garbage=4,
            deflate=True,
            deflate_images=True,
            deflate_fonts=True,
            clean=True,
            use_objstms=1,
        )
    finally:
        doc.close()

    # Si por lo que sea el resultado es mayor que el original, devolvemos el
    # original para no "comprimir" haciendo el archivo mas grande (salvo que tenga
    # restricciones: se avisa de que el resultado sale sin ellas).
    if len(comprimido) >= len(datos) and not restringido:
        return datos
    return comprimido
