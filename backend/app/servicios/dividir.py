"""Dividir un PDF en varios archivos por distintos criterios.

Modos:
- rangos: un archivo por cada rango indicado ("1-3,5,8-10").
- individual: un archivo por página.
- cada_n: bloques consecutivos de N páginas.

Devuelve una lista de (nombre, bytes). El router decide si entregar un unico
PDF o un ZIP según la cantidad de salidas.
"""

from pypdf import PdfWriter

from ..config import Ajustes
from ..modelos.esquemas import ModoDivision
from ..utilidades.errores import ParametroInvalido
from ..utilidades.pdf_comun import abrir_lector, escribir_a_bytes
from ..utilidades.rangos import parsear_rangos_division


def _construir(lector, indices: list[int]) -> bytes:
    escritor = PdfWriter()
    for idx in indices:
        escritor.add_page(lector.pages[idx])
    return escribir_a_bytes(escritor)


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
    salidas: list[tuple[str, bytes]] = []

    if modo == ModoDivision.RANGOS:
        if not rangos:
            raise ParametroInvalido("Indica los rangos a dividir (ej. 1-3,5,8-10).")
        grupos = parsear_rangos_division(rangos, total)
        for i, indices in enumerate(grupos, start=1):
            salidas.append((f"{nombre_base}_parte{i}.pdf", _construir(lector, indices)))

    elif modo == ModoDivision.INDIVIDUAL:
        for i in range(total):
            salidas.append(
                (f"{nombre_base}_pagina{i + 1}.pdf", _construir(lector, [i]))
            )

    elif modo == ModoDivision.CADA_N:
        if not cada_n or cada_n < 1:
            raise ParametroInvalido("El valor de «cada N páginas» debe ser >= 1.")
        bloque = 1
        for inicio in range(0, total, cada_n):
            indices = list(range(inicio, min(inicio + cada_n, total)))
            salidas.append(
                (f"{nombre_base}_bloque{bloque}.pdf", _construir(lector, indices))
            )
            bloque += 1

    if not salidas:
        raise ParametroInvalido("La división no produjo ningún archivo.")

    return salidas
