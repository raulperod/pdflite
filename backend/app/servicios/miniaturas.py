"""Generar miniaturas de las páginas para la interfaz (reordenar / rotar).

Renderiza cada página a baja resolucion con PyMuPDF y devuelve data URLs PNG en
base64, listas para usar directamente en <img src> sin endpoints adicionales.
"""

import base64

import fitz

from ..config import Ajustes
from ..modelos.esquemas import Miniatura, PaginaGrande, RespuestaMiniaturas, RespuestaPaginas
from ..utilidades.errores import ArchivoInvalido, ParametroInvalido
from ..utilidades.pdf_comun import abrir_documento


def generar_miniaturas(
    datos: bytes,
    ajustes: Ajustes,
    contrasena: str | None = None,
    hasta: int | None = None,
) -> RespuestaMiniaturas:
    """`hasta` limita el render a las primeras paginas (vista previa)."""
    doc = abrir_documento(datos, ajustes, contrasena)
    miniaturas: list[Miniatura] = []
    try:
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


# Paginas en grande, para marcar encima: de cinco en cinco.
PAGINAS_POR_GRUPO = 5
_ANCHO = 1100
_LADO_MAYOR = 1600


def paginas_en_grande(datos: bytes, desde: int, ajustes: Ajustes, contrasena: str | None = None) -> RespuestaPaginas:
    with abrir_documento(datos, ajustes, contrasena) as doc:
        if desde > doc.page_count:
            raise ParametroInvalido("Esa página no existe.")
        paginas = []
        for n in range(desde, min(desde + PAGINAS_POR_GRUPO, doc.page_count + 1)):
            pagina = doc[n - 1]
            ancho, alto = pagina.rect.width, pagina.rect.height
            escala = min(_ANCHO / ancho, _LADO_MAYOR / max(ancho, alto))
            pix = pagina.get_pixmap(matrix=fitz.Matrix(escala, escala), colorspace=fitz.csRGB, alpha=False)
            jpg = base64.b64encode(pix.tobytes("jpeg", jpg_quality=80)).decode("ascii")
            paginas.append(PaginaGrande(pagina=n, ancho=pix.width, alto=pix.height, imagen=f"data:image/jpeg;base64,{jpg}"))
        restringido = bool((doc.metadata or {}).get("encryption")) and not doc.needs_pass
        return RespuestaPaginas(numero_paginas=doc.page_count, paginas=paginas, restringido=restringido)
