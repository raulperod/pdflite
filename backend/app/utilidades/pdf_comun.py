"""Helpers compartidos para abrir y escribir PDFs con pypdf.

Centraliza el manejo de cifrado y la validacion del número de páginas para que
todos los servicios se comporten igual ante PDFs protegidos o demasiado grandes,
y la forma de copiar paginas sin perder marcadores, campos ni titulo.
"""

import io
import re
from collections import Counter
from typing import Callable

import fitz
from pypdf import PageObject, PdfReader, PdfWriter, Transformation
from pypdf.errors import PdfReadError
from pypdf.generic import (
    ArrayObject,
    ContentStream,
    DictionaryObject,
    IndirectObject,
    NameObject,
    NullObject,
    RectangleObject,
    StreamObject,
    TextStringObject,
)

from ..config import Ajustes
from .errores import ArchivoInvalido, ContrasenaIncorrecta, PDFCifrado

# Sus avisos citan el contenido del documento y acabarian en los registros.
fitz.TOOLS.mupdf_display_errors(False)
fitz.TOOLS.mupdf_display_warnings(False)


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


def abrir_documento(datos: bytes, ajustes: Ajustes, contrasena: str | None = None) -> fitz.Document:
    """Lo mismo que abrir_lector, con MuPDF. Hay que cerrarlo."""
    from .validacion import validar_numero_paginas

    try:
        doc = fitz.open(stream=datos, filetype="pdf")
    except Exception as exc:  # noqa: BLE001
        raise ArchivoInvalido("El PDF está dañado o no se puede leer. Ábrelo en tu equipo y vuelve a guardarlo como PDF.") from exc
    try:
        if doc.needs_pass:
            if contrasena is None:
                raise PDFCifrado(
                    "El PDF está protegido con contraseña. Indica la contraseña para continuar."
                )
            if not doc.authenticate(contrasena):
                raise ContrasenaIncorrecta("La contraseña del PDF es incorrecta.")
        validar_numero_paginas(doc.page_count, ajustes)
    except BaseException:
        doc.close()
        raise
    return doc


def matriz_de_giro(pagina: fitz.Page) -> fitz.Matrix:
    """De la hoja sin girar a como se ve. La rotation_matrix de PyMuPDF no cuenta con
    /UserUnit y manda lo de esas hojas a otro sitio."""
    ancho, alto = pagina.rect.width, pagina.rect.height
    return {
        90: fitz.Matrix(0, 1, -1, 0, ancho, 0),
        180: fitz.Matrix(-1, 0, 0, -1, ancho, alto),
        270: fitz.Matrix(0, -1, 1, 0, 0, alto),
    }.get(pagina.rotation, fitz.Matrix(1, 0, 0, 1, 0, 0))


def es_escaneo(pagina: fitz.Page) -> bool:
    """Lo que se lee en la hoja es una imagen. Un folio o un sello encima no la
    convierten en texto; el texto invisible, si: ya se reconocio."""
    hoja = pagina.rect
    lineas = [li for b in pagina.get_text("dict", flags=0)["blocks"] for li in b.get("lines", ())]
    # Por letras y no por cajas: la de una marca de agua en diagonal cubre media hoja.
    if sum(0.5 * t["size"] ** 2 * len(t["text"].strip()) for li in lineas for t in li["spans"]) > 0.08 * abs(hoja):
        return False
    # Puede ir en tiras o en mosaico.
    tapada = sum(abs(fitz.Rect(i["bbox"]) & hoja) for i in pagina.get_image_info())
    return tapada >= abs(hoja) / 2 and not any(t["type"] == 3 for t in pagina.get_texttrace())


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
    lector = _sin_repetidas(lector)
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
    partes = [(_sin_repetidas(lector), indices, posicion) for lector, indices, posicion in partes]
    try:
        escritor = PdfWriter()
        for lector, indices, posicion in partes:
            _separar_campos(escritor, lector)
            escritor.merge(posicion, lector, pages=indices)
        # Otra copia del formulario, con los valores de todas las paginas del
        # original: ya no describe este documento.
        formulario = escritor.root_object.get("/AcroForm")
        if formulario is not None:
            formulario.get_object().pop("/XFA", None)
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


def _sin_repetidas(lector: PdfReader) -> PdfReader:
    """Hay PDF que ponen la misma pagina en varios sitios. Cada una pasa a ser
    la suya, para poder girar o copiar una sin tocar las otras."""
    refs = [p.indirect_reference.idnum for p in lector.pages if p.indirect_reference is not None]
    if len(set(refs)) == len(refs):
        return lector
    try:
        escritor = PdfWriter(clone_from=lector)
        vistas: set[int] = set()

        def recorrer(nodo: DictionaryObject) -> None:
            hijos = _lista(nodo, "/Kids")
            for i, ref in enumerate(hijos):
                hijo = ref.get_object()
                if "/Kids" in hijo:
                    recorrer(hijo)
                elif ref.idnum in vistas:
                    hijos[i] = _duplicar_pagina(escritor, hijo)
                else:
                    vistas.add(ref.idnum)

        recorrer(escritor.root_object["/Pages"])
        return PdfReader(io.BytesIO(escribir_a_bytes(escritor)))
    except Exception:  # noqa: BLE001
        return lector


def _duplicar_pagina(escritor: PdfWriter, pagina: DictionaryObject) -> IndirectObject:
    def copia(objeto: DictionaryObject) -> DictionaryObject:
        return DictionaryObject({NameObject(k): objeto.raw_get(k) for k in objeto})

    nueva = copia(pagina)
    ref_nueva = escritor._add_object(nueva)
    anotaciones = ArrayObject()
    for ref in _lista(pagina, "/Annots"):
        original = ref.get_object()
        if not isinstance(original, DictionaryObject):
            continue
        anotacion = copia(original)
        anotacion[NameObject("/P")] = ref_nueva
        ref_anotacion = escritor._add_object(anotacion)
        anotaciones.append(ref_anotacion)
        # Una casilla mas del mismo campo.
        if "/Parent" in original and isinstance(original["/Parent"], DictionaryObject):
            _lista(original["/Parent"], "/Kids").append(ref_anotacion)
        elif "/T" in original and original.get("/Subtype") == "/Widget" and "/AcroForm" in escritor.root_object:
            _lista(escritor.root_object["/AcroForm"], "/Fields").append(ref_anotacion)
    if "/Annots" in pagina:
        nueva[NameObject("/Annots")] = anotaciones
    return ref_nueva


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
    debe seguir dentro del archivo porque otra pagina la enlace, comparta un
    campo con ella o use la misma lista de imagenes."""
    paginas = {p.indirect_reference.idnum for p in escritor.pages}
    anotaciones, campos = set(), set()
    for pagina in escritor.pages:
        for ref in _lista(pagina, "/Annots"):
            if isinstance(ref, IndirectObject):
                anotaciones.add(ref.idnum)
            # Los campos de los que cuelga lo que se ve.
            campo = ref.get_object()
            while isinstance(campo, DictionaryObject) and "/Parent" in campo:
                padre = campo.raw_get("/Parent")
                if not isinstance(padre, IndirectObject) or padre.idnum in campos:
                    break
                campos.add(padre.idnum)
                campo = padre.get_object()
        _podar_formas(pagina, _datos_pagina(pagina), set())

    def sobra(valor) -> bool:
        if not isinstance(valor, IndirectObject):
            return False
        objeto = valor.get_object()
        if not isinstance(objeto, DictionaryObject):
            return False
        if "/Subtype" in objeto:
            return ("/Rect" in objeto or objeto["/Subtype"] == "/Widget") and valor.idnum not in anotaciones
        if "/Kids" in objeto:  # un campo con partes; las demas listas no llevan /T
            return "/T" in objeto and valor.idnum not in campos
        # Hay paginas a las que les falta el /Type.
        tipo = objeto["/Type"] if "/Type" in objeto else None
        es_pagina = tipo == "/Page" or tipo is None and (
            "/MediaBox" in objeto or ("/Contents" in objeto and "/Parent" in objeto)
        )
        return es_pagina and valor.idnum not in paginas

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

    # Lo que ya nadie usa, fuera. Con 3 ademas busca objetos iguales, y su
    # tiempo crece con el cuadrado de los objetos.
    with fitz.open(stream=escribir_a_bytes(escritor), filetype="pdf") as doc:
        return doc.tobytes(garbage=2)


def _lista(objeto: DictionaryObject, clave: str) -> ArrayObject:
    lista = objeto.get(clave)
    lista = lista.get_object() if lista is not None else None
    return lista if isinstance(lista, ArrayObject) else ArrayObject()


def _datos_pagina(pagina: PageObject) -> bytes | None:
    try:
        contenido = pagina.get_contents()
        return contenido.get_data() if contenido is not None else b""
    except Exception:  # noqa: BLE001
        return None


def _dibujos_sin_recursos(duenio: DictionaryObject, recursos: DictionaryObject) -> list[bytes] | None:
    """Letras, tramas, mascaras y sellos sin lista propia: usan la de la pagina.
    None si alguno no se puede leer."""

    def diccionario(objeto, clave: str) -> DictionaryObject:
        valor = objeto[clave] if isinstance(objeto, DictionaryObject) and clave in objeto else None
        return valor if isinstance(valor, DictionaryObject) else DictionaryObject()

    dibujos = []
    for fuente in (diccionario(recursos, "/Font")[k] for k in diccionario(recursos, "/Font")):
        if isinstance(fuente, DictionaryObject) and fuente.get("/Subtype") == "/Type3" and "/Resources" not in fuente:
            letras = diccionario(fuente, "/CharProcs")
            dibujos += [letras[k] for k in letras]
    tramas = diccionario(recursos, "/Pattern")
    dibujos += [tramas[k] for k in tramas]
    estados = diccionario(recursos, "/ExtGState")
    dibujos += [diccionario(estados[k], "/SMask").get("/G") for k in estados]
    for ref in _lista(duenio, "/Annots"):
        aspectos = diccionario(ref.get_object(), "/AP")
        for aspecto in (aspectos[k] for k in aspectos):
            if isinstance(aspecto, StreamObject):
                dibujos.append(aspecto)
            elif isinstance(aspecto, DictionaryObject):
                dibujos += [aspecto[k] for k in aspecto]
    datos = []
    for dibujo in dibujos:
        dibujo = dibujo.get_object() if dibujo is not None else None
        if isinstance(dibujo, StreamObject) and "/Resources" not in dibujo:
            try:
                datos.append(dibujo.get_data())
            except Exception:  # noqa: BLE001
                return None
    return datos


def _podar_formas(duenio: DictionaryObject, datos: bytes | None, vistos: set[int]) -> bool:
    """Deja en los recursos de `duenio` solo las imagenes y formas que usa
    `datos`. Muchos programas ponen las de todas las paginas en una sola lista.
    Ante la duda no quita nada y devuelve False: perder una imagen es peor."""
    recursos = duenio.get("/Resources")
    recursos = recursos.get_object() if recursos is not None else None
    formas = recursos.get("/XObject") if isinstance(recursos, DictionaryObject) else None
    formas = formas.get_object() if formas is not None else None
    if not isinstance(formas, DictionaryObject) or not formas:
        return True
    if datos is None:
        return False
    prestados = _dibujos_sin_recursos(duenio, recursos)
    if prestados is None:
        return False

    seguro = True
    usadas: dict[str, object] = {}
    pendientes = [datos, *prestados]
    while pendientes:
        nombres = {NameObject.unnumber(n) for n in _NOMBRE.findall(pendientes.pop())}
        for clave in formas:
            if clave in usadas or not any(clave.encode(c, "replace") in nombres for c in NameObject.CHARSETS):
                continue
            usadas[clave] = ref = formas.raw_get(clave)
            forma = ref.get_object()
            if not isinstance(forma, StreamObject) or forma.get("/Subtype") != "/Form":
                continue
            try:
                interior = forma.get_data()
            except Exception:  # noqa: BLE001
                return False
            if "/Resources" not in forma:
                pendientes.append(interior)
            elif not isinstance(ref, IndirectObject) or ref.idnum not in vistos:
                if isinstance(ref, IndirectObject):
                    vistos.add(ref.idnum)
                seguro = _podar_formas(forma, interior, vistos) and seguro

    if len(usadas) < len(formas):
        propios = DictionaryObject({NameObject(k): recursos.raw_get(k) for k in recursos})
        propios[NameObject("/XObject")] = DictionaryObject({NameObject(k): v for k, v in usadas.items()})
        duenio[NameObject("/Resources")] = propios
    return seguro


_NOMBRE = re.compile(rb"/[^\x00\t\n\f\r ()<>\[\]{}/%]*")


# --------------------------------------------------------------------------
# Dibujar encima
# --------------------------------------------------------------------------
def estampar(escritor: PdfWriter, dibujar: Callable[[int, float, float], bytes]) -> None:
    """Pone encima de cada pagina lo que haga `dibujar(indice, ancho, alto)`,
    que recibe las medidas de la hoja como se ve: con su giro y su recorte.
    Devuelve un PDF de una pagina de ese tamano."""
    _separar_contenidos(escritor)
    for i, pagina in enumerate(escritor.pages):
        ancho, alto, _ = _como_se_ve(pagina)
        _poner_encima(pagina, PdfReader(io.BytesIO(dibujar(i, ancho, alto))).pages[0])


def medidas_vistas(escritor: PdfWriter) -> list[tuple[float, float]]:
    """Ancho y alto de cada hoja como se ve."""
    return [_como_se_ve(pagina)[:2] for pagina in escritor.pages]


def estampar_paginas(escritor: PdfWriter, capas: dict[int, PageObject]) -> None:
    """Pone cada capa encima de su pagina; las demas no se tocan. La capa mide lo
    que dice medidas_vistas."""
    _separar_contenidos(escritor)
    for i, capa in capas.items():
        _poner_encima(escritor.pages[i], capa)


FUENTE_ENCIMA = "PDFLITE-Helvetica"


def escribir_encima(escritor: PdfWriter, textos: dict[int, bytes]) -> None:
    """Anade ordenes de dibujo al final de cada pagina, en las medidas de medidas_vistas
    y con FUENTE_ENCIMA. A diferencia de estampar_paginas no rehace el contenido que
    habia: mucho mas rapido, y vale para cientos de paginas llenas."""
    fuente = escritor._add_object(DictionaryObject({
        NameObject("/Type"): NameObject("/Font"),
        NameObject("/Subtype"): NameObject("/Type1"),
        NameObject("/BaseFont"): NameObject("/Helvetica"),
        NameObject("/Encoding"): NameObject("/WinAnsiEncoding"),
    }))

    def corriente(datos: bytes) -> IndirectObject:
        objeto = StreamObject()
        objeto.set_data(datos)
        return escritor._add_object(objeto.flate_encode())

    for i, ordenes in textos.items():
        pagina = escritor.pages[i]
        cm = " ".join(f"{v:.5f}" for v in _como_se_ve(pagina)[2].ctm)
        faltan, sobran = _estados_sueltos(pagina, escritor)
        antes = []
        if "/Contents" in pagina:
            contenido = pagina.raw_get("/Contents")
            antes = list(contenido.get_object()) if isinstance(contenido.get_object(), ArrayObject) else [contenido]
        pagina[NameObject("/Contents")] = ArrayObject([
            corriente(b"q\n" * (1 + faltan)),
            *antes,
            corriente(b"\nQ" * (1 + sobran) + f"\nq {cm} cm\n".encode() + ordenes + b"\nQ"),
        ])
        # Copia propia: la lista puede ser de varias paginas, o heredada.
        recursos = _copia(_heredado(pagina, "/Resources"))
        fuentes = _copia(recursos.get("/Font"))
        fuentes[NameObject("/" + FUENTE_ENCIMA)] = fuente
        recursos[NameObject("/Font")] = fuentes
        pagina[NameObject("/Resources")] = recursos


def _copia(objeto) -> DictionaryObject:
    objeto = objeto.get_object() if objeto is not None else None
    return DictionaryObject({NameObject(k): objeto.raw_get(k) for k in objeto}) if isinstance(objeto, DictionaryObject) else DictionaryObject()


def _heredado(pagina: DictionaryObject, clave: str):
    for _ in range(50):
        valor = pagina.get(clave)
        valor = valor.get_object() if valor is not None else None
        if valor is not None and not isinstance(valor, NullObject):
            return valor
        pagina = pagina.get("/Parent")
        pagina = pagina.get_object() if pagina is not None else None
        if not isinstance(pagina, DictionaryObject):
            break
    return None


def _estados_sueltos(pagina: PageObject, escritor: PdfWriter) -> tuple[int, int]:
    """Los `q` que faltan al principio y los `Q` que faltan al final para que lo que
    se dibuje despues no herede su escala ni su recorte."""
    nivel = minimo = 0
    try:
        for _, orden in ContentStream(pagina.get_contents(), escritor).operations:
            nivel += (orden == b"q") - (orden == b"Q")
            minimo = min(minimo, nivel)
    except Exception:  # noqa: BLE001
        return 0, 0
    return -minimo, nivel - minimo


def _poner_encima(pagina: PageObject, capa: PageObject) -> None:
    pagina.merge_transformed_page(capa, _como_se_ve(pagina)[2], over=True)


def _como_se_ve(pagina: PageObject) -> tuple[float, float, Transformation]:
    """Medidas de la hoja como se ve, y como pasar de ella a las coordenadas de la
    pagina sin girar."""
    izquierda, abajo, derecha, arriba = _hoja_visible(pagina)
    ancho, alto = derecha - izquierda, arriba - abajo
    try:
        giro = int(pagina.rotation) % 360
    except (TypeError, ValueError):
        giro = 0
    visto = (alto, ancho) if giro in (90, 270) else (ancho, alto)
    a, b, c, d, x, y = {
        90: (0, 1, -1, 0, ancho, 0),
        180: (-1, 0, 0, -1, ancho, alto),
        270: (0, -1, 1, 0, 0, alto),
    }.get(giro, (1, 0, 0, 1, 0, 0))
    return *visto, Transformation((a, b, c, d, x + izquierda, y + abajo))


def _hoja_visible(pagina: PageObject) -> tuple[float, float, float, float]:
    """(izquierda, abajo, derecha, arriba) de lo que ensenan los visores: el
    recorte, sin lo que se salga de la hoja."""

    def leer(nombre: str):
        try:
            x1, y1, x2, y2 = (float(n) for n in getattr(pagina, nombre))
        except Exception:  # noqa: BLE001
            return None
        caja = min(x1, x2), min(y1, y2), max(x1, x2), max(y1, y2)
        return caja if caja[2] > caja[0] and caja[3] > caja[1] else None

    hoja = leer("mediabox") or (0.0, 0.0, 612.0, 792.0)
    recorte = leer("cropbox")
    if recorte:
        comun = max(hoja[0], recorte[0]), max(hoja[1], recorte[1]), min(hoja[2], recorte[2]), min(hoja[3], recorte[3])
        if comun[2] > comun[0] and comun[3] > comun[1]:
            return comun
    # Un recorte que no deja ver nada: unos visores lo ignoran y otros ensenan
    # la hoja en blanco.
    pagina[NameObject("/CropBox")] = RectangleObject(hoja)
    return hoja


def _separar_contenidos(escritor: PdfWriter) -> None:
    """Si varias paginas usan el mismo contenido, dibujar en una dibujaria en
    todas: a esas les da su propia copia."""
    por_pagina = []
    veces: Counter[int] = Counter()
    for pagina in escritor.pages:
        refs = set()
        if "/Contents" in pagina:
            contenido = pagina.raw_get("/Contents")
            partes = [contenido, *_lista(pagina, "/Contents")]
            refs = {r.idnum for r in partes if isinstance(r, IndirectObject)}
        por_pagina.append((pagina, refs))
        veces.update(refs)
    copias = []
    for pagina, refs in por_pagina:
        if any(veces[r] > 1 for r in refs):
            copias.append((pagina, pagina.get_contents()))
    for pagina, contenido in copias:
        if contenido is not None:
            pagina[NameObject("/Contents")] = escritor._add_object(contenido)
