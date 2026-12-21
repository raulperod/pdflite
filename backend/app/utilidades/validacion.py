"""Validacion de archivos subidos: número, tamaño y tipo real (magic bytes).

Nunca confiamos en la extensión ni en el Content-Type declarado por el
cliente: leemos los primeros bytes y comprobamos la firma del archivo.
"""

from typing import Iterable

from fastapi import UploadFile

from ..config import Ajustes
from .errores import ArchivoInvalido, LimiteExcedido

# Firmas (magic bytes) por tipo.
_FIRMA_PDF = b"%PDF-"
_FIRMA_JPEG = b"\xff\xd8\xff"
_FIRMA_PNG = b"\x89PNG\r\n\x1a\n"
# WEBP: "RIFF" .... "WEBP" (bytes 0-3 y 8-11)


def _es_pdf(datos: bytes) -> bool:
    # Algunos PDFs llevan basura/BOM antes de la cabecera; buscamos en el inicio.
    return _FIRMA_PDF in datos[:1024]


def detectar_tipo_imagen(datos: bytes) -> str | None:
    """Devuelve 'jpeg', 'png' o 'webp' según la firma, o None si no es imagen
    soportada."""
    if datos[:3] == _FIRMA_JPEG:
        return "jpeg"
    if datos[:8] == _FIRMA_PNG:
        return "png"
    if datos[:4] == b"RIFF" and datos[8:12] == b"WEBP":
        return "webp"
    return None


def validar_numero_archivos(cantidad: int, ajustes: Ajustes, minimo: int = 1) -> None:
    if cantidad < minimo:
        raise ArchivoInvalido(
            ("Falta el archivo." if minimo == 1 else f"Hacen falta al menos {minimo} archivos; has añadido {cantidad}.")
        )
    if cantidad > ajustes.max_archivos:
        raise LimiteExcedido(
            f"Demasiados archivos: máximo permitido {ajustes.max_archivos}."
        )


async def leer_archivo(archivo: UploadFile, ajustes: Ajustes) -> bytes:
    """Lee un UploadFile en memoria respetando el limite por archivo.

    Lee en bloques y aborta en cuanto se supera el límite, sin cargar de golpe
    un archivo gigante.
    """
    limite = ajustes.max_tamano_archivo_bytes
    trozos: list[bytes] = []
    total = 0
    while True:
        trozo = await archivo.read(1024 * 1024)  # 1 MB
        if not trozo:
            break
        total += len(trozo)
        if total > limite:
            raise LimiteExcedido(
                f"El archivo «{archivo.filename}» supera el límite de "
                f"{ajustes.max_tamano_archivo_mb} MB."
            )
        trozos.append(trozo)

    if total == 0:
        raise ArchivoInvalido(f"El archivo «{archivo.filename}» está vacío.")

    return b"".join(trozos)


async def leer_pdf(archivo: UploadFile, ajustes: Ajustes) -> bytes:
    """Lee y válida que el archivo sea un PDF real."""
    datos = await leer_archivo(archivo, ajustes)
    if not _es_pdf(datos):
        raise ArchivoInvalido(
            f"«{archivo.filename}» no es un PDF válido. Elige el archivo original o vuelve a exportarlo como PDF."
        )
    return datos


async def leer_imagen(archivo: UploadFile, ajustes: Ajustes) -> tuple[bytes, str]:
    """Lee y válida que el archivo sea una imagen soportada.

    Devuelve (datos, tipo) donde tipo es 'jpeg' | 'png' | 'webp'.
    """
    datos = await leer_archivo(archivo, ajustes)
    tipo = detectar_tipo_imagen(datos)
    if tipo is None:
        raise ArchivoInvalido(
            f"«{archivo.filename}» no es una imagen soportada. Usa JPG, PNG o WEBP."
        )
    return datos, tipo


def validar_tamano_total(tamanos: Iterable[int], ajustes: Ajustes) -> None:
    total = sum(tamanos)
    if total > ajustes.max_tamano_total_bytes:
        raise LimiteExcedido(
            f"El tamaño total supera el límite de {ajustes.max_tamano_total_mb} MB."
        )


def validar_numero_paginas(num_paginas: int, ajustes: Ajustes) -> None:
    if num_paginas > ajustes.max_paginas:
        raise LimiteExcedido(
            f"El PDF tiene {num_paginas} páginas; el máximo permitido es "
            f"{ajustes.max_paginas}."
        )
