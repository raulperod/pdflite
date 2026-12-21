"""Parseo de especificaciones de páginas tipo "1-3,5,8-10".

Las páginas se expresan en base 1 de cara al usuario. Estas funciones
devuelven indices en base 0 para usar directamente con pypdf.
"""

from .errores import ParametroInvalido


def parsear_paginas(texto: str, total_paginas: int) -> list[int]:
    """Convierte "1-3,5,8-10" en una lista de indices base 0, sin duplicados y
    en el orden indicado por el usuario.

    Valida que cada página este dentro de [1, total_paginas].
    """
    if not texto or not texto.strip():
        raise ParametroInvalido("No se indicaron páginas.")

    indices: list[int] = []
    vistos: set[int] = set()

    for parte in texto.split(","):
        parte = parte.strip()
        if not parte:
            continue

        if "-" in parte:
            extremos = parte.split("-")
            if len(extremos) != 2:
                raise ParametroInvalido(f"Rango inválido: «{parte}».")
            inicio_txt, fin_txt = extremos[0].strip(), extremos[1].strip()
            inicio = _a_entero(inicio_txt, parte)
            fin = _a_entero(fin_txt, parte)
            if inicio > fin:
                inicio, fin = fin, inicio
            _validar_rango(inicio, total_paginas)
            _validar_rango(fin, total_paginas)
            for pagina in range(inicio, fin + 1):
                idx = pagina - 1
                if idx not in vistos:
                    vistos.add(idx)
                    indices.append(idx)
        else:
            pagina = _a_entero(parte, parte)
            _validar_rango(pagina, total_paginas)
            idx = pagina - 1
            if idx not in vistos:
                vistos.add(idx)
                indices.append(idx)

    if not indices:
        raise ParametroInvalido("No se obtuvo ninguna página válida.")

    return indices


def parsear_rangos_division(texto: str, total_paginas: int) -> list[list[int]]:
    """Para dividir por rangos: "1-3,5,8-10" produce un grupo (archivo) por
    cada elemento separado por coma. Cada grupo es una lista de indices base 0.
    """
    if not texto or not texto.strip():
        raise ParametroInvalido("No se indicaron rangos.")

    grupos: list[list[int]] = []
    for parte in texto.split(","):
        parte = parte.strip()
        if not parte:
            continue
        if "-" in parte:
            extremos = parte.split("-")
            if len(extremos) != 2:
                raise ParametroInvalido(f"Rango inválido: «{parte}».")
            inicio = _a_entero(extremos[0].strip(), parte)
            fin = _a_entero(extremos[1].strip(), parte)
            if inicio > fin:
                inicio, fin = fin, inicio
            _validar_rango(inicio, total_paginas)
            _validar_rango(fin, total_paginas)
            grupos.append([p - 1 for p in range(inicio, fin + 1)])
        else:
            pagina = _a_entero(parte, parte)
            _validar_rango(pagina, total_paginas)
            grupos.append([pagina - 1])

    if not grupos:
        raise ParametroInvalido("No se obtuvo ningún rango válido.")

    return grupos


def _a_entero(texto: str, contexto: str) -> int:
    try:
        valor = int(texto)
    except (ValueError, TypeError):
        raise ParametroInvalido(f"Número de página inválido en «{contexto}».")
    return valor


def _validar_rango(pagina: int, total_paginas: int) -> None:
    if pagina < 1 or pagina > total_paginas:
        raise ParametroInvalido(
            f"La página {pagina} está fuera de rango (1-{total_paginas})."
        )
