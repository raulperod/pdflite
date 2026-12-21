"""Utilidades de manejo de archivos: almacenamiento temporal aislado y
sanitizacion de nombres.

Cada peticion que necesite escribir en disco usa `espacio_temporal()`, un
context manager que crea una carpeta unica y la borra SIEMPRE al terminar
(exito o error), garantizando que no queden restos.
"""

import os
import re
import shutil
import tempfile
import unicodedata
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

from ..config import obtener_ajustes

_RE_NO_PERMITIDO = re.compile(r"[^A-Za-z0-9._-]+")


def sanitizar_nombre(nombre: str, por_defecto: str = "archivo") -> str:
    """Limpia un nombre de archivo para evitar path traversal y caracteres
    problematicos. Conserva solo letras ASCII, numeros, punto, guion y guion
    bajo. Nunca devuelve cadena vacia ni rutas.
    """
    if not nombre:
        return por_defecto

    # Nos quedamos solo con el nombre base (descarta cualquier ruta). Se separa
    # por "/" y por "\" a mano: en Linux os.path.basename no entiende rutas de Windows.
    nombre = re.split(r"[\\/]", nombre)[-1]

    # Normaliza acentos -> ASCII (ej. "informe año.pdf" -> "informe ano.pdf").
    nombre = unicodedata.normalize("NFKD", nombre)
    nombre = nombre.encode("ascii", "ignore").decode("ascii")

    nombre = _RE_NO_PERMITIDO.sub("_", nombre).strip("._")

    if not nombre or nombre in {".", ".."}:
        return por_defecto

    # Limita la longitud para evitar nombres absurdos.
    return nombre[:120]


def cambiar_extension(nombre: str, nueva_ext: str) -> str:
    """Devuelve el nombre base con otra extensión (nueva_ext sin punto)."""
    base = Path(sanitizar_nombre(nombre)).stem or "archivo"
    return f"{base}.{nueva_ext.lstrip('.')}"


@contextmanager
def espacio_temporal() -> Iterator[Path]:
    """Crea una carpeta temporal aislada para una peticion y la elimina al
    salir del bloque, pase lo que pase.
    """
    ajustes = obtener_ajustes()
    base = ajustes.dir_temporal or None
    if base:
        os.makedirs(base, exist_ok=True)

    ruta = Path(tempfile.mkdtemp(prefix="pdflite_", dir=base))
    try:
        yield ruta
    finally:
        shutil.rmtree(ruta, ignore_errors=True)
