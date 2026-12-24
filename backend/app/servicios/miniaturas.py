"""Generar miniaturas de las páginas para la interfaz (reordenar / rotar).

Renderiza cada página a baja resolucion con PyMuPDF y devuelve data URLs PNG en
base64, listas para usar directamente en <img src> sin endpoints adicionales.
"""

import base64

import fitz

from ..config import Ajustes
from ..modelos.esquemas import Miniatura, RespuestaMiniaturas
from ..utilidades.errores import ArchivoInvalido, ContrasenaIncorrecta, PDFCifrado
from ..utilidades.validacion import validar_numero_paginas


def generar_miniaturas(
    datos: bytes,
    ajustes: Ajustes,
    contrasena: str | None = None,
    hasta: int | None = None,
) -> RespuestaMiniaturas:
    """`hasta` limita el render a las primeras paginas (vista previa)."""
    try:
        doc = fitz.open(stream=datos, filetype="pdf")
    except Exception as exc:  # noqa: BLE001
        raise ArchivoInvalido("El PDF está dañado o no se puede leer. Ábrelo en tu equipo y vuelve a guardarlo como PDF.") from exc

    miniaturas: list[Miniatura] = []
    try:
        if doc.needs_pass:
            if contrasena is None:
                raise PDFCifrado(
                    "El PDF está protegido con contraseña. Indica la contraseña para continuar."
                )
            if not doc.authenticate(contrasena):
                raise ContrasenaIncorrecta("La contraseña del PDF es incorrecta.")

        validar_numero_paginas(doc.page_count, ajustes)
        total = doc.page_count
        restringido = bool((doc.metadata or {}).get("encryption")) and not doc.needs_pass

        if hasta is None and doc.page_count > ajustes.max_miniaturas:
            raise ArchivoInvalido(
                f"El PDF tiene demasiadas páginas para previsualizar "
                f"(máximo {ajustes.max_miniaturas})."
            )

        dpi = ajustes.dpi_miniaturas
        matriz = fitz.Matrix(dpi / 72, dpi / 72)

        for i, pagina in enumerate(doc, start=1):
            if hasta is not None and i > hasta:
                break
            pix = pagina.get_pixmap(matrix=matriz, alpha=False)
            png = pix.tobytes("png")
            data_url = "data:image/png;base64," + base64.b64encode(png).decode("ascii")
            miniaturas.append(
                Miniatura(
                    pagina=i,
                    ancho=pix.width,
                    alto=pix.height,
                    rotacion=int(pagina.rotation),
                    ancho_pt=float(pagina.rect.width),
                    alto_pt=float(pagina.rect.height),
                    imagen=data_url,
                )
            )
    finally:
        doc.close()

    return RespuestaMiniaturas(numero_paginas=total, miniaturas=miniaturas, restringido=restringido)
