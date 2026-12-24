"""Dividir un PDF en varios archivos por distintos criterios.

Modos:
- rangos: un archivo por cada rango indicado ("1-3,5,8-10").
- individual: un archivo por página.
- cada_n: bloques consecutivos de N páginas.

Devuelve una lista de (nombre, bytes). El router decide si entregar un unico
PDF o un ZIP según la cantidad de salidas.
"""

import io
import math

from pypdf import PdfReader

from ..config import Ajustes
from ..modelos.esquemas import ModoDivision
from ..utilidades.errores import ParametroInvalido
from ..utilidades.pdf_comun import abrir_lector, componer, escribir_sin_restos
from ..utilidades.rangos import parsear_rangos_division


def _construir(lector, indices: list[int]) -> bytes:
    return escribir_sin_restos(componer([(lector, indices, None)]))


def _construir_todos(lector, grupos: list[list[int]]) -> list[bytes]:
    """Un PDF por grupo. Sacar cada uno recorre todos los marcadores y enlaces
    del original; con muchos, primero se parte en trozos y luego cada trozo."""
    if len(grupos) <= 16:
        return [_construir(lector, indices) for indices in grupos]
    paso = math.isqrt(len(grupos))
    partes: list[bytes] = []
    for i in range(0, len(grupos), paso):
        tanda = grupos[i : i + paso]
        juntas = sorted({indice for indices in tanda for indice in indices})
        lugar = {indice: n for n, indice in enumerate(juntas)}
        trozo = PdfReader(io.BytesIO(_construir(lector, juntas)))
        partes += [_construir(trozo, [lugar[indice] for indice in indices]) for indices in tanda]
    return partes


def dividir_pdf(
    datos: bytes,
    modo: ModoDivision,
    ajustes: Ajustes,
    rangos: str | None = None,
    cada_n: int | None = None,
    contrasena: str | None = None,
    nombre_base: str = "documento",
) -> list[tuple[str, bytes]]:
    lector = abrir_lector(datos, ajustes, contrasena=contrasena)
    total = len(lector.pages)
    grupos: list[list[int]] = []

    if modo == ModoDivision.RANGOS:
        if not rangos:
            raise ParametroInvalido("Indica los rangos a dividir (ej. 1-3,5,8-10).")
        grupos = parsear_rangos_division(rangos, total)
        nombre = "parte"

    elif modo == ModoDivision.INDIVIDUAL:
        grupos = [[i] for i in range(total)]
        nombre = "pagina"

    elif modo == ModoDivision.CADA_N:
        if not cada_n or cada_n < 1:
            raise ParametroInvalido("El valor de «cada N páginas» debe ser >= 1.")
        grupos = [list(range(inicio, min(inicio + cada_n, total))) for inicio in range(0, total, cada_n)]
        nombre = "bloque"

    if not grupos:
        raise ParametroInvalido("La división no produjo ningún archivo.")

    return [
        (f"{nombre_base}_{nombre}{i}.pdf", parte)
        for i, parte in enumerate(_construir_todos(lector, grupos), start=1)
    ]
