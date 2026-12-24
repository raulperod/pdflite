"""Helpers compartidos para abrir y escribir PDFs con pypdf.

Centraliza el manejo de cifrado y la validacion del número de páginas para que
todos los servicios se comporten igual ante PDFs protegidos o demasiado grandes,
y la forma de copiar paginas sin perder marcadores, campos ni titulo.
"""

import io
from typing import Callable

import fitz
from pypdf import PageObject, PdfReader, PdfWriter, Transformation
from pypdf.errors import PdfReadError
from pypdf.generic import ArrayObject, DictionaryObject, IndirectObject, NameObject, NullObject, TextStringObject

from ..config import Ajustes
from .errores import ArchivoInvalido, ContrasenaIncorrecta, PDFCifrado


def abre_sin_contrasena(lector: PdfReader) -> bool:
    """El PDF esta cifrado solo para restringir (imprimir, editar...): cualquier
    visor lo abre sin pedir nada."""
    try:
        return bool(lector.is_encrypted and lector.decrypt(""))
    except Exception:  # noqa: BLE001
        return False


def abrir_lector(
    datos: bytes,
    ajustes: Ajustes,
    contrasena: str | None = None,
    permitir_cifrado: bool = False,
) -> PdfReader:
    """Crea un PdfReader desde bytes, validando integridad, cifrado y limite
    de páginas.

    - Si solo tiene restricciones se abre sin mas: el resultado sale sin ellas.
    - Si necesita contraseña y no se da: lanza PDFCifrado, salvo que
      `permitir_cifrado=True`.
    - Si la contraseña es incorrecta: lanza ContrasenaIncorrecta.
    """
    try:
        lector = PdfReader(io.BytesIO(datos))
    except (PdfReadError, Exception) as exc:  # noqa: BLE001
        raise ArchivoInvalido(
            "El PDF está dañado o no se puede leer. Ábrelo en tu equipo y vuelve a guardarlo como PDF."
        ) from exc

    if lector.is_encrypted and not abre_sin_contrasena(lector):
        if contrasena is not None:
            try:
                resultado = lector.decrypt(contrasena)
            except Exception as exc:  # noqa: BLE001
                raise ContrasenaIncorrecta(
                    "La contraseña del PDF es incorrecta."
                ) from exc
            # PasswordType.NOT_DECRYPTED == 0
            if not resultado:
                raise ContrasenaIncorrecta("La contraseña del PDF es incorrecta.")
        elif not permitir_cifrado:
            raise PDFCifrado(
                "El PDF está protegido con contraseña. Indica la contraseña para continuar."
            )

    # Validar numero de paginas (puede fallar si sigue cifrado sin contrasena).
    try:
        num = len(lector.pages)
    except Exception as exc:  # noqa: BLE001
        if lector.is_encrypted:
            raise PDFCifrado(
                "El PDF está protegido con contraseña. Indica la contraseña para continuar."
            ) from exc
        raise ArchivoInvalido("No se pudieron leer las páginas del PDF. Ábrelo en tu equipo y vuelve a guardarlo como PDF.") from exc

    from .validacion import validar_numero_paginas

    validar_numero_paginas(num, ajustes)
    return lector


def escribir_a_bytes(escritor: PdfWriter) -> bytes:
    """Serializa un PdfWriter a bytes."""
    buffer = io.BytesIO()
    escritor.write(buffer)
    return buffer.getvalue()


# --------------------------------------------------------------------------
# Copiar paginas sin perder lo demas
# --------------------------------------------------------------------------
_METADATOS = ("/Title", "/Author", "/Subject", "/Keywords")


def copiar_documento(lector: PdfReader) -> PdfWriter:
    """Copia completa: paginas, marcadores, campos, enlaces y metadatos."""
    try:
        return PdfWriter(clone_from=lector)
    except Exception:  # noqa: BLE001
        # Algo ajeno a las paginas esta roto (un indice, un formulario): al
        # menos las paginas, que es lo que se vino a cambiar.
        return _solo_paginas([(lector, None, None)])


def componer(partes: list[tuple[PdfReader, list[int] | None, int | None]]) -> PdfWriter:
    """Junta paginas de uno o varios PDF, con sus marcadores y campos.

    Cada parte es (lector, indices, posicion): `indices` None son todas las
    paginas y `posicion` None es al final. Los metadatos son los del primero.
    """
    try:
        escritor = PdfWriter()
        for lector, indices, posicion in partes:
            _separar_campos(escritor, lector)
            escritor.merge(posicion, lector, pages=indices)
    except Exception:  # noqa: BLE001
        escritor = _solo_paginas(partes)

    try:
        datos = partes[0][0].metadata or {}
        escritor.add_metadata({c: str(datos[c]) for c in _METADATOS if datos.get(c)})
    except Exception:  # noqa: BLE001
        pass
    return escritor


def _solo_paginas(partes) -> PdfWriter:
    escritor = PdfWriter()
    for lector, indices, posicion in partes:
        for n, i in enumerate(range(len(lector.pages)) if indices is None else indices):
            if posicion is None:
                escritor.add_page(lector.pages[i])
            else:
                escritor.insert_page(lector.pages[i], posicion + n)
    return escritor


def _campos(raiz) -> list[DictionaryObject]:
    formulario = raiz.get("/AcroForm")
    formulario = formulario.get_object() if formulario is not None else None
    lista = formulario.get("/Fields") if isinstance(formulario, DictionaryObject) else None
    lista = lista.get_object() if lista is not None else None
    if not isinstance(lista, ArrayObject):
        return []
    return [c for c in (r.get_object() for r in lista) if isinstance(c, DictionaryObject)]


def _separar_campos(escritor: PdfWriter, lector: PdfReader) -> None:
    """Dos campos con el mismo nombre son, para un PDF, el mismo campo con el
    mismo valor. A los que ya existen en `escritor` se les cambia el nombre."""
    usados = {str(c["/T"]) for c in _campos(escritor.root_object) if "/T" in c}
    nuevos = [c for c in _campos(lector.root_object) if "/T" in c]
    propios = {str(c["/T"]) for c in nuevos}
    for campo in nuevos:
        nombre = str(campo["/T"])
        if nombre not in usados:
            continue
        n = 2
        while f"{nombre}_{n}" in usados | propios:
            n += 1
        campo[NameObject("/T")] = TextStringObject(f"{nombre}_{n}")
        propios.add(f"{nombre}_{n}")


def escribir_sin_restos(escritor: PdfWriter) -> bytes:
    """Como escribir_a_bytes, para cuando se quitaron paginas: su contenido no
    debe seguir dentro del archivo porque otra pagina la enlace o comparta un
    campo con ella."""
    paginas = {p.indirect_reference.idnum for p in escritor.pages}
    visibles = set()
    for pagina in escritor.pages:
        anotaciones = pagina.get("/Annots")
        anotaciones = anotaciones.get_object() if anotaciones is not None else None
        if isinstance(anotaciones, ArrayObject):
            visibles |= {a.idnum for a in anotaciones if isinstance(a, IndirectObject)}

    def sobra(valor) -> bool:
        if not isinstance(valor, IndirectObject):
            return False
        objeto = valor.get_object()
        if not isinstance(objeto, DictionaryObject):
            return False
        return (objeto.get("/Type") == "/Page" and valor.idnum not in paginas) or (
            objeto.get("/Subtype") == "/Widget" and valor.idnum not in visibles
        )

    pendientes = [o for o in escritor._objects if o is not None]
    while pendientes:
        objeto = pendientes.pop()
        if isinstance(objeto, DictionaryObject):
            for clave, valor in list(objeto.items()):
                if sobra(valor):
                    objeto[NameObject(clave)] = NullObject()
                elif isinstance(valor, (DictionaryObject, ArrayObject)):
                    pendientes.append(valor)
        elif isinstance(objeto, ArrayObject):
            for i, valor in enumerate(objeto):
                if sobra(valor):
                    objeto[i] = NullObject()
                elif isinstance(valor, (DictionaryObject, ArrayObject)):
                    pendientes.append(valor)

    # Lo que ya nadie usa, fuera.
    with fitz.open(stream=escribir_a_bytes(escritor), filetype="pdf") as doc:
        return doc.tobytes(garbage=3)


# --------------------------------------------------------------------------
# Dibujar encima
# --------------------------------------------------------------------------
def estampar(pagina: PageObject, dibujar: Callable[[float, float], bytes]) -> None:
    """Pone encima de `pagina` (ya en su escritor) lo que haga
    `dibujar(ancho, alto)`, que recibe las medidas de la hoja como se ve: con su
    giro y su recorte. Devuelve un PDF de una pagina de ese tamano."""
    caja = pagina.cropbox
    ancho, alto = float(caja.width), float(caja.height)
    giro = pagina.rotation % 360
    capa = PdfReader(io.BytesIO(dibujar(*((alto, ancho) if giro in (90, 270) else (ancho, alto))))).pages[0]
    # De la hoja como se ve a las coordenadas de la pagina sin girar.
    a, b, c, d, x, y = {
        90: (0, 1, -1, 0, ancho, 0),
        180: (-1, 0, 0, -1, ancho, alto),
        270: (0, -1, 1, 0, 0, alto),
    }.get(giro, (1, 0, 0, 1, 0, 0))
    matriz = Transformation((a, b, c, d, x + float(caja.left), y + float(caja.bottom)))
    pagina.merge_transformed_page(capa, matriz, over=True)
