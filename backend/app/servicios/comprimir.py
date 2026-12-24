"""Comprimir un PDF con niveles seleccionables (baja / media / alta) o hasta que
pese menos de un tamano dado.

Usa PyMuPDF. La compresión "baja" es solo estructural (sin perdida de calidad
de imagen); "media" y "alta" recomprimen y reducen la resolucion de las
imágenes para ganar mas espacio a costa de calidad.
"""

import math
import time
from typing import Callable

import fitz

from ..config import Ajustes
from ..modelos.esquemas import NivelCompresion
from ..utilidades.errores import ArchivoInvalido, ContrasenaIncorrecta, ParametroInvalido, PDFCifrado
from ..utilidades.validacion import validar_numero_paginas

# Parametros por nivel: (dpi_umbral, dpi_objetivo, calidad_jpeg)
# dpi_objetivo = 0 -> no se remuestrea la imagen.
_PERFILES = {
    NivelCompresion.BAJA: (0, 0, 0),
    NivelCompresion.MEDIA: (150, 120, 70),
    NivelCompresion.ALTA: (120, 96, 45),
}

# Para llegar a un tamano, de menos a mas perdida. Los dos ultimos solo se usan
# aqui: el texto escaneado aun se lee, pero las fotos quedan pobres.
_HASTA_OBJETIVO = (*_PERFILES.values(), (100, 80, 35), (80, 65, 25))
# Parte del plazo del trabajo que se puede gastar en pruebas.
_PLAZO_PRUEBAS = 0.7


def comprimir_pdf(
    datos: bytes,
    nivel: NivelCompresion,
    ajustes: Ajustes,
    contrasena: str | None = None,
    objetivo_mb: float | None = None,
    al_mejorar: Callable[[bytes], None] | None = None,
) -> bytes:
    """`al_mejorar` recibe cada intento que aun no llega al tamano pedido pero
    es el mejor hasta ahora: el siguiente podria no terminar a tiempo."""
    if nivel != NivelCompresion.OBJETIVO:
        return _probar(datos, _PERFILES[nivel], ajustes, contrasena)

    if objetivo_mb is None or not math.isfinite(objetivo_mb) or objetivo_mb <= 0:
        raise ParametroInvalido("Indica cuántos MB debe pesar como máximo (por ejemplo, 10).")
    maximo = objetivo_mb * 1024 * 1024
    inicio = time.monotonic()
    mejor = b""
    for perfil in _HASTA_OBJETIVO:
        antes = time.monotonic()
        intento = _probar(datos, perfil, ajustes, contrasena)
        mejora = not mejor or len(intento) < len(mejor)
        if mejora:
            mejor = intento
        ahora = time.monotonic()
        # Sin tiempo para otra: mas vale entregar lo conseguido que nada.
        sin_tiempo = ahora - inicio + 1.5 * (ahora - antes) > ajustes.segundos_por_trabajo * _PLAZO_PRUEBAS
        if len(mejor) <= maximo or sin_tiempo:
            break
        if mejora and al_mejorar:
            al_mejorar(mejor)
    return mejor


def _probar(datos: bytes, perfil: tuple[int, int, int], ajustes: Ajustes, contrasena: str | None) -> bytes:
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

        dpi_umbral, dpi_objetivo, calidad = perfil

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
