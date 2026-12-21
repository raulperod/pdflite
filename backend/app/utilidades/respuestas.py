"""Construccion de respuestas binarias (PDF, imagen, ZIP) para descarga."""

import io
import zipfile
from dataclasses import dataclass, field

from fastapi import Response


def _cabeceras(nombre: str, extra: dict[str, str] | None = None) -> dict[str, str]:
    # Comillas para nombres con espacios; el nombre ya viene sanitizado.
    cab = {"Content-Disposition": f'attachment; filename="{nombre}"'}
    if extra:
        cab.update(extra)
    return cab


def _paginas_pdf(datos: bytes) -> int | None:
    """Paginas del PDF resultante, para el albaran. None si no se pueden leer
    (por ejemplo, un PDF recien cifrado)."""
    try:
        from pypdf import PdfReader

        lector = PdfReader(io.BytesIO(datos))
        if lector.is_encrypted:
            return None
        return len(lector.pages)
    except Exception:  # noqa: BLE001
        return None


@dataclass(frozen=True)
class Salida:
    """Resultado listo para enviar. Pasa del proceso de trabajo a la web."""

    datos: bytes
    nombre: str
    media_type: str
    cabeceras: dict[str, str] = field(default_factory=dict)


def responder(salida: Salida) -> Response:
    return Response(
        content=salida.datos,
        media_type=salida.media_type,
        headers=_cabeceras(salida.nombre, salida.cabeceras),
    )


def preparar_pdf(datos: bytes, nombre: str) -> Salida:
    paginas = _paginas_pdf(datos)
    return Salida(datos, nombre, "application/pdf", {"X-PDFLITE-Paginas": str(paginas)} if paginas else {})


def crear_zip(archivos: list[tuple[str, bytes]]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as zf:
        usados: dict[str, int] = {}
        for nombre, datos in archivos:
            # Evita colisiones de nombre dentro del ZIP.
            if nombre in usados:
                usados[nombre] += 1
                raiz, _, ext = nombre.rpartition(".")
                nombre = f"{raiz}_{usados[nombre]}.{ext}" if raiz else f"{nombre}_{usados[nombre]}"
            else:
                usados[nombre] = 0
            zf.writestr(nombre, datos)
    return buffer.getvalue()


def preparar_multiple(
    salidas: list[tuple[str, bytes]],
    nombre_zip: str,
    media_type_unico: str = "application/pdf",
) -> Salida:
    """Si hay una sola salida la devuelve directamente; si hay varias, las
    empaqueta en un ZIP (según el requisito de generar ZIP automaticamente)."""
    if len(salidas) == 1:
        nombre, datos = salidas[0]
        if media_type_unico == "application/pdf":
            return preparar_pdf(datos, nombre)
        return Salida(datos, nombre, media_type_unico)
    return Salida(crear_zip(salidas), nombre_zip, "application/zip", {"X-PDFLITE-Archivos": str(len(salidas))})
