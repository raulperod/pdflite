"""Tachar datos: lo marcado se borra del archivo, no se tapa.

La funcion de tachado de MuPDF solo limpia el dibujo de la pagina. Lo demas se
hace aqui: campos, notas y enlaces tocados, texto alternativo, adjuntos y datos
ocultos; y si se dio una palabra, tambien titulo, marcadores, capas ocultas y lo
que queda fuera del recorte. Antes de entregar se vuelve a abrir el resultado y
se comprueba: si algo sigue dentro, no se entrega.
"""

import hashlib
import io
import json
import math
import re
import unicodedata
from collections import Counter
from dataclasses import dataclass
from urllib.parse import unquote

import fitz
from PIL import Image, ImageChops, ImageDraw
from pypdf import PdfReader, PdfWriter
from pypdf.generic import ArrayObject, ByteStringObject, DictionaryObject, IndirectObject, NameObject, StreamObject, TextStringObject

from ..config import Ajustes
from ..modelos.esquemas import RespuestaBusqueda
from ..utilidades.errores import ArchivoInvalido, ParametroInvalido
from ..utilidades.pdf_comun import _datos_pagina, _podar_formas, _sin_repetidas, abrir_documento, copiar_documento, es_escaneo, escribir_a_bytes, matriz_de_giro

MAX_ZONAS = 5000
MAX_PALABRAS = 30
MAX_LETRAS = 100

# El texto tal como se dibuja: el alternativo puede decir otra cosa.
_BANDERAS = fitz.TEXT_PRESERVE_WHITESPACE | fitz.TEXT_IGNORE_ACTUALTEXT
# Una hoja donde cabe todo, tambien lo que el recorte esconde.
_HOJA_ENTERA = "[-14000 -14000 14000 14000]"


# --------------------------------------------------------------------------
# Buscar
# --------------------------------------------------------------------------
# (x0, y0, x1, y1). Los Rect de la biblioteca son lentos, y aqui se compara cada
# letra con cada zona.
_Caja = tuple[float, float, float, float]


@dataclass(slots=True)
class _Letra:
    texto: str
    caja: _Caja  # lo que ocupa el trazo, sin el aire entre renglones
    centro: tuple[float, float]
    renglon: int
    recta: bool
    torcida: bool = False  # el renglon va algo inclinado, como en un escaneo
    visible: bool = True


def _letras(pagina: fitz.Page) -> list[_Letra]:
    letras = _leer_letras(pagina, _BANDERAS)
    # Las letras Type3 son dibujos y su caja no sale de la letra: hay que medirla.
    if any(f[2] == "Type3" for f in pagina.get_fonts(full=True)):
        medidas = _leer_letras(pagina, _BANDERAS | fitz.TEXT_ACCURATE_BBOXES)
        if len(medidas) == len(letras):
            for letra, medida in zip(letras, medidas):
                a, b = letra.caja, medida.caja
                if b[2] - b[0] > 0.01 and b[3] - b[1] > 0.01:
                    letra.caja = (min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3]))
    return letras


def _leer_letras(pagina: fitz.Page, banderas: int) -> list[_Letra]:
    letras = []
    renglon = 0
    for bloque in pagina.get_text("rawdict", flags=banderas)["blocks"]:
        for linea in bloque.get("lines", ()):
            renglon += 1
            dx, dy = linea["dir"]
            recta = abs(dy) < 0.01 and dx > 0
            torcida = 0.01 <= min(abs(dx), abs(dy)) <= 0.2
            for tramo in linea["spans"]:
                alto = tramo["size"]
                visible = tramo.get("alpha", 255) != 0
                for c in tramo["chars"]:
                    x0, y0, x1, y1 = c["bbox"]
                    base = c["origin"][1]
                    arriba, abajo = base - 0.75 * alto, base + 0.22 * alto
                    # Salvo si no cuadra: letras volteadas o de medidas raras.
                    if recta and y0 - 0.3 * alto <= arriba and abajo <= y1 + 0.3 * alto and abajo - arriba >= 0.3 * (y1 - y0):
                        y0, y1 = arriba, abajo
                    elif not recta and (torcida or min(abs(dx), abs(dy)) < 0.01):
                        x0, y0, x1, y1 = _ajustar(c, tramo, dx, dy)
                    x1, y1 = max(x1, x0 + 0.05), max(y1, y0 + 0.05)
                    caja = (x0, y0, x1, y1)
                    centro = ((x0 + x1) / 2, (y0 + y1) / 2)
                    letras.append(_Letra(c["c"], caja, centro, renglon, recta, torcida, visible))
    return letras


def _ajustar(letra: dict, tramo: dict, dx: float, dy: float) -> _Caja:
    """Lo mismo que en un renglon recto, en la direccion en la que va este: de lado,
    del reves o algo torcido."""
    x0, y0, x1, y1 = letra["bbox"]
    alto = tramo["size"]
    fuente = alto * (tramo["ascender"] - tramo["descender"])
    if abs(dx) > abs(dy):
        avance = (x1 - x0 - fuente * abs(dy)) / abs(dx)
    else:
        avance = (y1 - y0 - fuente * abs(dx)) / abs(dy)
    ox, oy = letra["origin"]
    xs, ys = [], []
    for largo in (0, max(avance, 0)):
        for sube in (0.75 * alto, -0.22 * alto):  # hacia arriba es (dy, -dx)
            xs.append(ox + largo * dx + sube * dy)
            ys.append(oy + largo * dy - sube * dx)
    a = min(xs), min(ys), max(xs), max(ys)
    # Salvo si no cuadra: letras volteadas o de medidas raras.
    cabe = a[0] >= x0 - 0.3 * alto and a[1] >= y0 - 0.3 * alto and a[2] <= x1 + 0.3 * alto and a[3] <= y1 + 0.3 * alto
    return a if cabe and avance > 0 else (x0, y0, x1, y1)


def _plegar(texto: str) -> str:
    """Sin tildes ni mayusculas. Puede dar mas de una letra ("ﬁ" -> "fi")."""
    return "".join(c for c in unicodedata.normalize("NFKD", texto) if not unicodedata.combining(c)).casefold()


def _borde(letra: str, sentido: str) -> str:
    """Donde acaba una palabra: "Perez" esta entera en Contrato_Perez y Perez2024,
    y 4567 no lo esta en 14567."""
    if letra.isalpha():
        return sentido + r"[^\W\d_])"
    return sentido + r"\d)" if letra.isdigit() else ""


class Palabra:
    """Un texto a buscar: sin distinguir tildes ni mayusculas, aunque cambie de
    renglon o este partido con guion."""

    def __init__(self, texto: str, dentro: bool = False):
        trozos = _plegar(texto).split()
        if not trozos or len(texto) > MAX_LETRAS:
            raise ParametroInvalido(f"Escribe qué buscar (como mucho {MAX_LETRAS} letras).")
        partido = r"(?:[-\u00ad\u2010]\s*\n\s*)?"
        cuerpo = r"\s+".join(partido.join(re.escape(c) for c in t) for t in trozos)
        if not dentro:
            cuerpo = _borde(trozos[0][0], "(?<!") + cuerpo + _borde(trozos[-1][-1], "(?!")
        self._patron = re.compile(cuerpo)

    def _tramos(self, partes: list[str]) -> list[tuple[int, int]]:
        """Indices [desde, hasta) de `partes` que ocupa cada aparicion."""
        plegado, origen = [], []
        for i, parte in enumerate(partes):
            nuevo = _plegar(parte) if parte != "\n" else "\n"
            plegado.append(nuevo)
            origen += [i] * len(nuevo)
        return [(origen[m.start()], origen[m.end() - 1] + 1) for m in self._patron.finditer("".join(plegado))]

    def en_letras(self, letras: list[_Letra]) -> list[list[_Letra]]:
        partes, quien = [], []
        for i, letra in enumerate(letras):
            if i and letra.renglon != letras[i - 1].renglon:
                partes.append("\n")
                quien.append(None)
            partes.append(letra.texto)
            quien.append(letra)

        def sigue(i: int) -> bool:
            return 0 <= i < len(quien) and quien[i] is not None and not quien[i].visible and bool(quien[i].texto.strip())

        halladas = []
        for a, b in self._tramos(partes):
            # El texto invisible de un escaneo solo dice donde esta la palabra entera:
            # el sitio de cada letra es aproximado y asomaria parte de lo tachado.
            while sigue(a) and sigue(a - 1):
                a -= 1
            while sigue(b - 1) and sigue(b):
                b += 1
            halladas.append([x for x in quien[a:b] if x is not None and x.texto.strip()])
        return halladas

    def veces_en(self, texto: str) -> int:
        return len(self._tramos(list(texto)))

    def quitar_de(self, texto: str) -> str:
        letras = list(texto)
        for a, b in reversed(self._tramos(letras)):
            del letras[a:b]
        return re.sub(r"[ \t]{2,}", " ", "".join(letras)).strip()


def _cajas(aparicion: list[_Letra]) -> list[fitz.Rect]:
    """Una caja por renglon; si va torcido, varias en escalera: una sola pisaria los
    renglones de al lado."""
    cajas: list[fitz.Rect] = []
    renglon = None
    for letra in aparicion:
        caja = fitz.Rect(letra.caja)
        junta = cajas[-1] | caja if cajas and letra.renglon == renglon else None
        if junta is not None and letra.torcida:
            # A lo ancho del renglon crece lo justo.
            de_pie = junta.height > junta.width
            crece = junta.width / caja.width if de_pie else junta.height / caja.height
            if crece > 1.15:
                junta = None
        if junta is None:
            cajas.append(caja)
        else:
            cajas[-1] = junta
        renglon = letra.renglon
    return cajas


def buscar_texto(
    datos: bytes, texto: str, ajustes: Ajustes, dentro: bool = False, contrasena: str | None = None
) -> RespuestaBusqueda:
    """Donde aparece `texto`, en partes (0 a 1) de cada hoja como se ve."""
    palabra, suelta = Palabra(texto, dentro), Palabra(texto, True)
    zonas, sin_texto = [], []
    veces = todas = 0
    with abrir_documento(datos, ajustes, contrasena) as doc:
        for n, pagina in enumerate(doc, start=1):
            letras = _letras(pagina)
            if not any(x.texto.strip() for x in letras):
                if pagina.get_images():
                    sin_texto.append(n)
                continue
            if es_escaneo(pagina):  # con un folio o un sello, que si se busca
                sin_texto.append(n)
            apariciones = palabra.en_letras(letras)
            veces += len(apariciones)
            todas += len(suelta.en_letras(letras))
            hoja = pagina.rect
            for caja in (c for a in apariciones for c in _cajas(a)):
                r = (caja * matriz_de_giro(pagina)).normalize() & hoja
                if r.is_empty:
                    continue
                zonas.append([n, r.x0 / hoja.width, r.y0 / hoja.height, r.width / hoja.width, r.height / hoja.height])
            if len(zonas) > MAX_ZONAS:
                raise ParametroInvalido("Ese texto aparece demasiadas veces. Escribe algo más concreto.")
        ajenos = [str(v) for v in (doc.metadata or {}).values() if v] + [m[1] for m in doc.get_toc()]
        # Las que estan enteras se quitan sin preguntar; de las otras se avisa.
        todas += sum(suelta.veces_en(t) - palabra.veces_en(t) for t in ajenos)
    return RespuestaBusqueda(veces=veces, dentro=max(0, todas - veces), zonas=zonas, sin_texto=sin_texto)


# --------------------------------------------------------------------------
# Tachar
# --------------------------------------------------------------------------
def leer_marcas(texto: str) -> tuple[list[list[float]], list[Palabra]]:
    """{"zonas": [[pagina, x, y, ancho, alto]], "palabras": [{"texto", "dentro"}]}"""
    malo = ParametroInvalido("Las zonas para tachar no tienen el formato esperado.")
    try:
        marcas = json.loads(texto)
        zonas, palabras = marcas.get("zonas", []), marcas.get("palabras", [])
        if not isinstance(zonas, list) or not isinstance(palabras, list):
            raise malo
        for z in zonas:
            if len(z) != 5 or not all(type(v) in (int, float) and math.isfinite(v) for v in z) or type(z[0]) is not int:
                raise malo
            if not (-0.01 <= z[1] <= 1 and -0.01 <= z[2] <= 1 and 0 < z[3] <= 1.02 and 0 < z[4] <= 1.02):
                raise malo
        buscadas = [Palabra(str(p["texto"]), p.get("dentro") is True) for p in palabras]
    except (ValueError, TypeError, KeyError, AttributeError, OverflowError, RecursionError) as exc:
        raise malo from exc
    if not zonas and not buscadas:
        raise ParametroInvalido("Marca al menos una zona para tachar.")
    if len(zonas) > MAX_ZONAS or len(buscadas) > MAX_PALABRAS:
        raise ParametroInvalido("Son demasiadas zonas para tachar de una vez.")
    return zonas, buscadas


def tachar_pdf(datos: bytes, marcas: str, ajustes: Ajustes, contrasena: str | None = None) -> bytes:
    zonas, palabras = leer_marcas(marcas)
    with abrir_documento(datos, ajustes, contrasena) as doc:
        propias = [doc.page_xref(i) for i in range(doc.page_count)]
        if len(set(propias)) < len(propias):
            datos, contrasena = _con_paginas_propias(doc), None
    originales_cambiados: set[bytes] = set()
    with abrir_documento(datos, ajustes, contrasena) as doc:
        cajas = _a_coordenadas(doc, zonas)
        hojas = [doc[i].mediabox for i in range(doc.page_count)]
        preparado, originales = _destapar(doc)

    with fitz.open(stream=preparado, filetype="pdf") as doc:
        _quitar_texto_alternativo(doc, palabras)
        for i in range(doc.page_count):
            if not palabras and i not in cajas:
                continue
            pagina = doc[i]
            letras = _letras(pagina) if palabras else []
            halladas = [c for p in palabras for a in p.en_letras(letras) for c in _cajas(a)]
            if halladas:
                a_pdf = ~pagina.transformation_matrix
                cajas.setdefault(i, []).extend((c * a_pdf).normalize() for c in halladas)
            if i in cajas:
                antes = _objetos_dibujados(doc, pagina)
                _borrar(pagina, [(c * pagina.transformation_matrix).normalize() for c in cajas[i]], hojas[i] * pagina.transformation_matrix, letras or None)
                ahora = _objetos_dibujados(doc, pagina)
                originales_cambiados |= {_huella(doc.xref_stream_raw(x)) for x in antes - ahora}
        for xref, clave, valor in originales:
            doc.xref_set_key(xref, clave, valor)
        limpio = doc.tobytes(garbage=2)

    escritor = copiar_documento(PdfReader(io.BytesIO(limpio)))
    _limpiar(escritor, cajas, palabras, originales_cambiados)
    with fitz.open(stream=escribir_a_bytes(escritor), filetype="pdf") as doc:
        final = doc.tobytes(garbage=2, deflate=True)
    _comprobar(final, cajas, palabras)
    return final


def _con_paginas_propias(doc: fitz.Document) -> bytes:
    """La misma pagina puesta en dos sitios: marcar una no debe tachar la otra."""
    lector = _sin_repetidas(PdfReader(io.BytesIO(doc.tobytes(encryption=fitz.PDF_ENCRYPT_NONE))))
    lector.stream.seek(0)
    return lector.stream.read()


def _objetos_dibujados(doc: fitz.Document, pagina: fitz.Page) -> set[int]:
    """Imagenes (con su transparencia) y formas de la lista de la pagina."""
    xrefs = {f[0] for f in pagina.get_xobjects()}
    for imagen in pagina.get_images(full=True):
        xrefs |= {imagen[0], imagen[1]}
    return {x for x in xrefs if x and doc.xref_is_stream(x)}


def _huella(datos: bytes) -> bytes:
    return hashlib.sha256(datos or b"").digest()


def _a_coordenadas(doc: fitz.Document, zonas) -> dict[int, list[fitz.Rect]]:
    """De partes de la hoja como se ve a las coordenadas propias del PDF."""
    cajas: dict[int, list[fitz.Rect]] = {}
    for n, x, y, ancho, alto in zonas:
        if not 1 <= n <= doc.page_count:
            raise ParametroInvalido("Hay una zona en una página que no existe.")
        pagina = doc[n - 1]
        w, h, giro = pagina.rect.width, pagina.rect.height, pagina.rotation
        r = fitz.Rect(x * w, y * h, (x + ancho) * w, (y + alto) * h)
        r = (r * ~matriz_de_giro(pagina)).normalize()
        pagina.set_rotation(0)  # la matriz de una hoja girada incluye el giro
        r = r * ~pagina.transformation_matrix
        pagina.set_rotation(giro)
        cajas.setdefault(n - 1, []).append(r.normalize())
    return cajas


def _destapar(doc: fitz.Document, hoja_entera: bool = True) -> tuple[bytes, list[tuple[int, str, str]]]:
    """Deja a la vista todo lo que hay: capas ocultas y lo que el recorte
    esconde. Devuelve tambien como estaba, para dejarlo igual al terminar."""
    raiz = doc.pdf_catalog()
    cambios = [(raiz, "OCProperties", "null")]
    for i in range(doc.page_count):
        xref = doc.page_xref(i)
        cambios += [(xref, "Rotate", "0"), (xref, "UserUnit", "null")]
        if hoja_entera:
            cambios += [(xref, "MediaBox", _HOJA_ENTERA), (xref, "CropBox", _HOJA_ENTERA)]
    # Todas las lecturas antes que los cambios: una pagina puede repetirse.
    originales = [(xref, clave, doc.xref_get_key(xref, clave)[1]) for xref, clave, _ in cambios]
    # Marcas de tachado que otro programa dejo pendientes: no son nuestras y se
    # aplicarian con las demas.
    for pagina in doc:
        for anotacion in list(pagina.annots(types=[fitz.PDF_ANNOT_REDACT])):
            pagina.delete_annot(anotacion)
    for xref, clave, valor in cambios:
        doc.xref_set_key(xref, clave, valor)
    return doc.tobytes(encryption=fitz.PDF_ENCRYPT_NONE), originales


_ALTERNATIVO = re.compile(rb"/(?:ActualText|Alt|E)\s*(?=[(<])")
_PIEZA = re.compile(rb"/(?:ActualText|Alt|E)\s*(?=[(<])|<<|>>|\(|%[^\r\n]*|\bID\s")
_FIN_DE_IMAGEN = re.compile(rb"\sEI(?=\s|$)")
_DE_CADENA = re.compile(rb"\\.|[()]", re.S)


def _quitar_texto_alternativo(doc: fitz.Document, palabras: list[Palabra]) -> None:
    """El que va dentro del dibujo (/Span <</ActualText (...)>> BDC): dice en
    palabras lo que se tacha, y MuPDF lo conserva. Si hay palabras, tambien los
    comentarios."""
    contenidos = {x for i in range(doc.page_count) for x in doc[i].get_contents()}
    for xref in range(1, doc.xref_length()):
        if not doc.xref_is_stream(xref):
            continue
        if xref not in contenidos and doc.xref_get_key(xref, "Subtype")[1] != "/Form":
            continue
        try:
            datos = doc.xref_stream(xref)
        except Exception:  # noqa: BLE001
            continue
        if datos and (_ALTERNATIVO.search(datos) or palabras and b"%" in datos):
            nuevos = _sin_alternativo(datos)
            if nuevos != datos:
                doc.update_stream(xref, nuevos)


def _sin_alternativo(datos: bytes) -> bytes:
    """Solo dentro de un diccionario << >>: en una cadena, «/E (neto)» es texto
    que se ve."""
    salida, desde, i, nivel = [], 0, 0, 0
    while m := _PIEZA.search(datos, i):
        pieza, i = m.group(), m.end()
        if pieza == b"<<":
            nivel += 1
        elif pieza == b">>":
            nivel = max(0, nivel - 1)
        elif pieza[:1] == b"%":
            salida.append(datos[desde : m.start()])
            desde = i
        elif pieza == b"(":
            i = _fin_de_cadena(datos, m.start())
        elif pieza[:2] == b"ID":
            fin = _FIN_DE_IMAGEN.search(datos, i)
            i = fin.end() if fin else len(datos)
        elif pieza[:1] == b"/" and datos[i : i + 2] != b"<<":
            i = _fin_de_cadena(datos, i)
            if nivel:
                salida.append(datos[desde : m.start()])
                desde = i
    return b"".join([*salida, datos[desde:]])


def _fin_de_cadena(datos: bytes, i: int) -> int:
    """Donde acaba la cadena que empieza en `i`; si no se cierra, el final."""
    if datos[i : i + 1] == b"<":
        fin = datos.find(b">", i)
        return fin + 1 if fin >= 0 else len(datos)
    nivel = 0
    for m in _DE_CADENA.finditer(datos, i):
        if m.group() == b"(":
            nivel += 1
        elif m.group() == b")":
            nivel -= 1
            if not nivel:
                return m.end()
    return len(datos)


def _cubre(zona: _Caja, letra: _Letra) -> bool:
    """La zona tapa parte de la letra; rozarla no cuenta."""
    x0, y0, x1, y1 = letra.caja
    return (
        min(zona[3], y1) - max(zona[1], y0) > 0.15 * (y1 - y0)
        and min(zona[2], x1) - max(zona[0], x0) > 0.15 * (x1 - x0)
    )


def _tapadas(pagina: fitz.Page, zonas: list[fitz.Rect], letras: list[_Letra] | None = None) -> list[_Letra]:
    cajas = [tuple(z) for z in zonas]
    tapadas, renglon, cerca = [], None, []
    for x in _letras(pagina) if letras is None else letras:
        if x.recta and x.renglon != renglon:
            # Solo las zonas a la altura del renglon, con margen para letras de otro tamano.
            alto = 2 * (x.caja[3] - x.caja[1])
            cerca = [z for z in cajas if z[1] < x.caja[3] + alto and z[3] > x.caja[1] - alto]
            renglon, de, a = x.renglon, x.caja[1] - alto, x.caja[3] + alto
        candidatas = cerca if x.recta and x.caja[1] >= de and x.caja[3] <= a else cajas
        if candidatas and x.texto.strip() and any(_cubre(z, x) for z in candidatas):
            tapadas.append(x)
    return tapadas


def _borrar(pagina: fitz.Page, zonas: list[fitz.Rect], hoja: fitz.Rect, letras: list[_Letra] | None = None) -> None:
    # Primero las letras. MuPDF quita las que toque el rectangulo, aunque sea por
    # el aire entre renglones; por eso se le da el centro de cada una.
    for intento in range(3):
        tapadas = _tapadas(pagina, zonas, letras if intento == 0 else None)
        if not tapadas:
            break
        for r in _centros(tapadas, juntas=intento == 0):
            pagina.add_redact_annot(r, fill=False)
        pagina.apply_redactions(
            images=fitz.PDF_REDACT_IMAGE_NONE, graphics=fitz.PDF_REDACT_LINE_ART_NONE, text=fitz.PDF_REDACT_TEXT_REMOVE
        )
    dibujos = pagina.get_drawings()
    # MuPDF mide las curvas con sus puntos de apoyo, que pueden quedar fuera de la
    # zona aunque el trazo se vea entero dentro.
    enteros = [fitz.Rect(d["rect"]) for d in dibujos if _entero_en(d, zonas)]
    a_medias = [fitz.Rect(d["rect"]) for d in dibujos if _dibuja_en(d, zonas)]
    antes = _retrato(pagina, hoja) if enteros or a_medias else None
    for r in enteros:
        pagina.add_redact_annot(r + (-1, -1, 1, 1), fill=False)
    if enteros:
        pagina.apply_redactions(
            images=fitz.PDF_REDACT_IMAGE_NONE,
            graphics=fitz.PDF_REDACT_LINE_ART_REMOVE_IF_COVERED,
            text=fitz.PDF_REDACT_TEXT_NONE,
        )
    for z in zonas:
        pagina.add_redact_annot(z, fill=(0, 0, 0))
    pagina.apply_redactions(
        images=fitz.PDF_REDACT_IMAGE_PIXELS,
        graphics=fitz.PDF_REDACT_LINE_ART_REMOVE_IF_TOUCHED if a_medias else fitz.PDF_REDACT_LINE_ART_REMOVE_IF_COVERED,
        text=fitz.PDF_REDACT_TEXT_NONE,
    )
    if a_medias:
        _reponer_fondos(pagina, dibujos, zonas)
    if antes is not None and _cambio_fuera(antes, _retrato(pagina, hoja), hoja, [*zonas, *enteros, *a_medias]):
        raise ArchivoInvalido(
            "Una zona corta un dibujo (una firma, un trazo) y quitarlo estropearía lo que hay detrás. "
            "Marca el dibujo entero e inténtalo de nuevo."
        )


def _retrato(pagina: fitz.Page, hoja: fitz.Rect) -> Image.Image:
    escala = min(1.0, 1200 / max(hoja.width, hoja.height, 1))
    pix = pagina.get_pixmap(matrix=fitz.Matrix(escala, escala), clip=hoja, colorspace=fitz.csRGB, alpha=False, annots=False)
    return Image.frombytes("RGB", (pix.width, pix.height), pix.samples)


def _cambio_fuera(antes: Image.Image, ahora: Image.Image, hoja: fitz.Rect, zonas: list[fitz.Rect]) -> bool:
    """Si la hoja se ve distinta en algun sitio que nadie marco."""
    if antes.size != ahora.size:
        return True
    distinto = ImageChops.difference(antes, ahora)
    lapiz = ImageDraw.Draw(distinto)
    escala = antes.width / hoja.width
    for z in zonas:
        x0, y0, x1, y1 = ((z.x0 - hoja.x0) * escala, (z.y0 - hoja.y0) * escala, (z.x1 - hoja.x0) * escala, (z.y1 - hoja.y0) * escala)
        lapiz.rectangle((x0 - 3, y0 - 3, x1 + 3, y1 + 3), fill=(0, 0, 0))
    return any(sum(canal.histogram()[40:]) > 12 for canal in distinto.split())


def _centros(letras: list[_Letra], juntas: bool) -> list[fitz.Rect]:
    tiras: list[tuple[int, fitz.Rect]] = []
    for x in letras:
        cx, cy = x.centro
        ancho = x.caja[2] - x.caja[0]
        medio = min(0.5, ancho * 0.2)
        r = fitz.Rect(cx - medio, cy - 0.5, cx + medio, cy + 0.5)
        if juntas and x.recta and tiras and tiras[-1][0] == x.renglon:
            previa = tiras[-1][1]
            # Seguidas en el mismo renglon: una sola tira.
            if abs(previa.y0 - r.y0) < 0.1 and 0 <= r.x0 - previa.x1 < ancho * 1.5:
                previa.x1 = r.x1
                continue
        tiras.append((x.renglon, r))
    return [r for _, r in tiras]


def _dentro(caja, zona) -> bool:
    return zona[0] <= caja[0] and zona[1] <= caja[1] and zona[2] >= caja[2] and zona[3] >= caja[3]


def _se_tocan(a, b) -> bool:
    return a[0] < b[2] and a[2] > b[0] and a[1] < b[3] and a[3] > b[1]


def _es_marco(dibujo: dict) -> bool:
    """Rectangulo, tarjeta de esquinas redondas o elipse: lineas rectas y curvas
    que solo estan en las esquinas."""
    curvas = [i for i in dibujo["items"] if i[0] == "c"]
    if curvas:
        # Una curva suelta tambien va de esquina a esquina: tiene que ser cerrado.
        lados = [i for i in dibujo["items"] if i[0] in ("c", "l")]
        principio, final = lados[0][1], lados[-1][-1]
        cerrado = dibujo.get("closePath") or abs(principio.x - final.x) + abs(principio.y - final.y) < 0.5
        if len(lados) < 4 or not cerrado:
            return False
    x0, y0, x1, y1 = dibujo["rect"]
    holgura = 1 + (dibujo.get("width") or 0)
    for i in dibujo["items"]:
        if i[0] == "re" or i[0] == "qu" and i[1].is_rectangular:
            continue
        if i[0] == "qu":
            return False
        a, b, c, d = _limites(i[1:])
        if i[0] == "l":
            if min(c - a, d - b) > 0.5:
                return False
        elif min(abs(a - x0), abs(c - x1)) > holgura or min(abs(b - y0), abs(d - y1)) > holgura:
            return False
    return True


def _limites(puntos) -> _Caja:
    xs, ys = [p.x for p in puntos], [p.y for p in puntos]
    return min(xs), min(ys), max(xs), max(ys)


def _recorrido(dibujo: dict) -> _Caja:
    """Lo que ocupa el trazo de verdad, sin los puntos de apoyo de las curvas."""
    puntos = []
    for i in dibujo["items"]:
        if i[0] == "c":
            p, q, r, s = i[1:5]
            for n in range(13):
                t, u = n / 12, 1 - n / 12
                puntos.append(p * (u * u * u) + q * (3 * u * u * t) + r * (3 * u * t * t) + s * (t * t * t))
        elif i[0] == "l":
            puntos += i[1:3]
        else:
            q = fitz.Quad(i[1].quad) if i[0] == "re" else i[1]
            puntos += [q.ul, q.ur, q.ll, q.lr]
    return _limites(puntos)


def _entero_en(dibujo: dict, zonas: list[fitz.Rect]) -> bool:
    caja = dibujo["rect"]
    if not any(_se_tocan(caja, z) for z in zonas) or any(_dentro(caja, z) for z in zonas):
        return False
    return any(_dentro(_recorrido(dibujo), z) for z in zonas if _se_tocan(caja, z))


def _dibuja_en(dibujo: dict, zonas: list[fitz.Rect]) -> bool:
    """Un trazo que pasa por la zona y sobresale (una firma, letras convertidas en
    dibujo): hay que quitarlo entero. Las lineas de una tabla, los marcos y los
    fondos no dicen nada de lo tachado."""
    cerca = [z for z in zonas if _se_tocan(dibujo["rect"], z)]
    if not cerca or _es_marco(dibujo) or any(_dentro(_recorrido(dibujo), z) for z in cerca):
        return False
    for i in dibujo["items"]:
        if i[0] == "re" or i[0] == "qu" and i[1].is_rectangular:
            continue
        a, b, c, d = _limites(i[1:] if i[0] in ("c", "l") else (i[1].ul, i[1].ur, i[1].ll, i[1].lr))
        if i[0] == "l" and min(c - a, d - b) <= 0.5:
            continue
        if any(_se_tocan((a, b, c, d), z) for z in cerca):
            return True
    return False


def _reponer_fondos(pagina: fitz.Page, antes: list[dict], zonas: list[fitz.Rect]) -> None:
    """MuPDF quita todos los dibujos que toca la zona o ninguno. Los que no dicen
    nada (fondos y lineas) se vuelven a poner debajo. Si llevaban recorte, trama o
    algo detras no queda igual: por eso despues se compara la hoja."""

    def clave(d: dict):
        return d["type"], tuple(round(v) for v in d["rect"]), str(d.get("fill")), str(d.get("color"))

    quedan = Counter(clave(d) for d in pagina.get_drawings())
    figura = pagina.new_shape()
    hay = False
    for d in antes:
        if quedan[clave(d)] > 0:
            quedan[clave(d)] -= 1
            continue
        if _dibuja_en(d, zonas) or any(_dentro(d["rect"], z) for z in zonas):
            continue
        for i in d["items"]:
            if i[0] == "l":
                figura.draw_line(i[1], i[2])
            elif i[0] == "c":
                figura.draw_bezier(*i[1:5])
            elif i[0] == "re":
                figura.draw_rect(i[1])
            else:
                figura.draw_quad(i[1])
        figura.finish(
            fill=d.get("fill"),
            color=d.get("color"),
            width=d.get("width") or 0,
            dashes=d.get("dashes"),
            even_odd=bool(d.get("even_odd")),
            closePath=bool(d.get("closePath")),
            lineCap=max(d.get("lineCap") or (0,)),
            lineJoin=int(d.get("lineJoin") or 0),
            fill_opacity=1 if d.get("fill_opacity") is None else d["fill_opacity"],
            stroke_opacity=1 if d.get("stroke_opacity") is None else d["stroke_opacity"],
        )
        hay = True
    if hay:
        figura.commit(overlay=False)


# --------------------------------------------------------------------------
# Lo que no es dibujo
# --------------------------------------------------------------------------
# Copias, versiones de trabajo o datos que el visor no ensena.
_SOBRAN = (
    "/Metadata", "/PieceInfo", "/Thumb", "/AF", "/AA", "/EF", "/XFA", "/JS", "/OPI", "/Alternates",
    "/EmbeddedFiles", "/JavaScript", "/AlternatePresentations", "/Collection", "/Perms", "/DSS", "/SpiderInfo",
)
_DE_ESTRUCTURA = ("/Alt", "/ActualText", "/E", "/T")
# Listas cuyas claves pone cada programa: ahi "/AA" puede ser una imagen.
_CON_NOMBRES_LIBRES = (
    "/XObject", "/Font", "/ExtGState", "/ColorSpace", "/Pattern", "/Shading", "/Properties", "/CharProcs",
    "/Dests", "/RoleMap", "/ClassMap", "/Colorants",
)
# Cadenas que no son texto de nadie: letra de los campos, fechas, claves...
_NO_ES_TEXTO = (
    "/DA", "/ID", "/Registry", "/Ordering", "/CharSet", "/FontFamily", "/Panose", "/Lang", "/Lookup", "/CreationDate",
    "/ModDate", "/M", "/LastModified", "/Cert", "/ByteRange", "/OutputConditionIdentifier", "/RegistryName", "/CheckSum",
)


def _limpiar(
    escritor: PdfWriter, cajas: dict[int, list[fitz.Rect]], palabras: list[Palabra], originales: set[bytes]
) -> None:
    _dejar_solo_lo_dibujado(escritor, originales)
    _quitar_anotaciones(escritor, cajas, palabras)
    contenedores = list(_contenedores(escritor))
    libres = {
        id(c[k]) for c in contenedores if isinstance(c, DictionaryObject) for k in _CON_NOMBRES_LIBRES if k in c
    }
    # Los estados de una casilla o de un sello.
    aspectos = [c["/AP"] for c in contenedores if isinstance(c, DictionaryObject) and "/AP" in c]
    libres |= {id(a[k]) for a in aspectos if isinstance(a, DictionaryObject) for k in a}
    for contenedor in contenedores:
        if isinstance(contenedor, DictionaryObject) and id(contenedor) not in libres:
            for clave in _SOBRAN:
                contenedor.pop(clave, None)
            if "/S" in contenedor and ("/P" in contenedor or "/K" in contenedor) or "/MCID" in contenedor:
                for clave in _DE_ESTRUCTURA:
                    contenedor.pop(clave, None)
        if palabras:
            _limpiar_cadenas(contenedor, palabras)
    destinos = escritor.root_object["/Dests"] if "/Dests" in escritor.root_object else None
    if palabras and isinstance(destinos, DictionaryObject):
        for nombre in [n for n in destinos if _dice(n[1:], palabras)]:
            destinos.pop(nombre)


def _dejar_solo_lo_dibujado(escritor: PdfWriter, originales: set[bytes]) -> None:
    """MuPDF deja una copia limpia en la pagina tachada, pero el original sigue en
    el archivo si otra pagina lo tiene en su lista, aunque no lo dibuje."""
    nodos = {}
    for pagina in escritor.pages:
        propios = None
        for nodo in _cadena_de_padres(pagina):
            if propios is None and "/Resources" in nodo:
                propios = nodo.raw_get("/Resources")
            if nodo is not pagina:
                nodos[id(nodo)] = nodo
        if "/Resources" not in pagina.keys() and propios is not None:
            pagina[NameObject("/Resources")] = propios
    for nodo in nodos.values():
        nodo.pop("/Resources", None)
    formulario = escritor.root_object["/AcroForm"] if "/AcroForm" in escritor.root_object else None
    if isinstance(formulario, DictionaryObject) and isinstance(formulario.get("/DR"), (DictionaryObject, IndirectObject)):
        # Solo hacen falta las letras; la lista puede ser la misma de una pagina.
        prestados = formulario["/DR"]
        formulario[NameObject("/DR")] = DictionaryObject(
            {NameObject(k): prestados.raw_get(k) for k in prestados if k != "/XObject"}
        )

    vistos: set[int] = set()
    dudosos = [p for p in escritor.pages if not _podar_formas(p, _datos_pagina(p), vistos)]
    paginas = {id(p) for p in escritor.pages}
    for objeto in list(_contenedores(escritor)):
        # Formas, tramas, sellos y letras con lista propia, que puede ser la de una pagina.
        if not isinstance(objeto, DictionaryObject) or "/Resources" not in objeto or id(objeto) in paginas:
            continue
        if objeto.get("/Type") in ("/Page", "/Pages"):
            continue
        try:
            if isinstance(objeto, StreamObject):
                datos = objeto.get_data()
            else:
                letras = objeto["/CharProcs"] if "/CharProcs" in objeto else {}
                datos = b"\n".join(letras[k].get_data() for k in letras)
        except Exception:  # noqa: BLE001
            datos = None
        if not _podar_formas(objeto, datos, vistos):
            dudosos.append(objeto)

    # No se sabe que usan estos: valen si no tienen ninguno de los tachados.
    if originales and any(originales & {_huella(s._data) for s in _flujos_de(d)} for d in dudosos):
        raise _fallo()
    # Un original que ya no se dibuja en ninguna pagina pero al que apunta otra cosa
    # (la estructura de accesibilidad, por ejemplo): se vacia.
    dibujados = {id(s) for p in escritor.pages for s in _flujos_de(p)}
    for objeto in escritor._objects:
        if isinstance(objeto, StreamObject) and id(objeto) not in dibujados and _huella(objeto._data) in originales:
            objeto.clear()
            objeto._data = b""


def _flujos_de(duenio: DictionaryObject) -> list[StreamObject]:
    """Lo que se puede llegar a dibujar desde una pagina o una forma."""
    flujos, vistos = [], set()
    pendientes = [duenio["/Resources"]] if "/Resources" in duenio else []
    for ref in _lista(duenio, "/Annots"):
        anotacion = ref.get_object()
        if isinstance(anotacion, DictionaryObject) and "/AP" in anotacion:
            pendientes.append(anotacion["/AP"])
    while pendientes:
        objeto = pendientes.pop()
        objeto = objeto.get_object() if isinstance(objeto, IndirectObject) else objeto
        if not isinstance(objeto, (DictionaryObject, ArrayObject)) or id(objeto) in vistos:
            continue
        vistos.add(id(objeto))
        if isinstance(objeto, StreamObject):
            flujos.append(objeto)
        if isinstance(objeto, DictionaryObject):
            pendientes += [v for k, v in objeto.items() if k != "/Parent"]
        else:
            pendientes += list(objeto)
    return flujos


def _contenedores(escritor: PdfWriter):
    pendientes = [o for o in escritor._objects if isinstance(o, (DictionaryObject, ArrayObject))]
    while pendientes:
        objeto = pendientes.pop()
        yield objeto
        valores = objeto.values() if isinstance(objeto, DictionaryObject) else objeto
        pendientes += [v for v in valores if isinstance(v, (DictionaryObject, ArrayObject))]


def _cadena(valor) -> str | None:
    if isinstance(valor, TextStringObject):
        return str(valor)
    if isinstance(valor, ByteStringObject):
        return bytes(valor).decode("utf-16" if valor[:2] in (b"\xfe\xff", b"\xff\xfe") else "latin-1", "replace")
    return None


def _dice(texto: str, palabras: list[Palabra]) -> bool:
    """Tambien si va codificada, como en una direccion (Juan%20P%C3%A9rez)."""
    formas = {texto, unquote(texto).replace("+", " ")} if "%" in texto or "+" in texto else {texto}
    return any(p.veces_en(f) for f in formas for p in palabras)


def _textos(contenedor) -> list[tuple[object, str]]:
    """Las cadenas que puede haber escrito una persona, con su clave."""
    if isinstance(contenedor, ArrayObject):
        # [/Indexed base maximo colores]: la paleta de una imagen.
        if contenedor and contenedor[0] in ("/Indexed", "/I"):
            return []
        pares = enumerate(contenedor)
    else:
        pares = [(k, v) for k, v in contenedor.items() if k not in _NO_ES_TEXTO]
    return [(k, t) for k, v in pares if (t := _cadena(v)) is not None]


def _limpiar_cadenas(contenedor, palabras: list[Palabra]) -> None:
    for clave, texto in _textos(contenedor):
        if not _dice(texto, palabras):
            continue
        for p in palabras:
            texto = p.quitar_de(texto)
        if _dice(texto, palabras):
            texto = ""
        contenedor[NameObject(clave) if isinstance(contenedor, DictionaryObject) else clave] = TextStringObject(texto)
    if isinstance(contenedor, DictionaryObject):
        # Un destino por su nombre.
        for clave in ("/Dest", "/D"):
            if isinstance(contenedor.get(clave), NameObject) and _dice(contenedor[clave][1:], palabras):
                contenedor.pop(clave)


def _lista(objeto, clave: str) -> ArrayObject:
    valor = objeto[clave] if isinstance(objeto, DictionaryObject) and clave in objeto else None
    return valor if isinstance(valor, ArrayObject) else ArrayObject()


def _cadena_de_padres(objeto: DictionaryObject) -> list[DictionaryObject]:
    cadena = [objeto]
    while "/Parent" in cadena[-1] and len(cadena) < 50:
        padre = cadena[-1]["/Parent"]
        if not isinstance(padre, DictionaryObject) or any(padre is c for c in cadena):
            break
        cadena.append(padre)
    return cadena


def _oculta(anotacion: DictionaryObject) -> bool:
    try:
        return bool(int(anotacion["/F"]) & (2 | 32)) if "/F" in anotacion else False
    except (TypeError, ValueError):
        return False


def _quitar_anotaciones(escritor: PdfWriter, cajas: dict[int, list[fitz.Rect]], palabras: list[Palabra]) -> None:
    """Campos, notas y enlaces que toca una zona o que dicen la palabra."""

    def dice(objeto) -> bool:
        if isinstance(objeto, ArrayObject):
            return any(dice(o.get_object()) for o in objeto)
        texto = objeto[1:] if isinstance(objeto, NameObject) else _cadena(objeto)
        return texto is not None and _dice(texto, palabras)

    def sobra(a: DictionaryObject, zonas: list[fitz.Rect]) -> bool:
        if a.get("/Subtype") == "/FileAttachment":
            return True
        try:
            x0, y0, x1, y1 = (float(v) for v in a["/Rect"])
            r = fitz.Rect(min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1))
            if any(_se_tocan(z, r) for z in zonas):
                return True
        except Exception:  # noqa: BLE001
            pass
        if not palabras:
            return False
        if _oculta(a):  # no se puede saber que ensena
            return True
        accion = a["/A"] if "/A" in a else None
        valores = [a[c] for c in ("/Contents", "/RC") if c in a]
        if isinstance(accion, DictionaryObject) and "/URI" in accion:
            valores.append(accion["/URI"])
        if a.get("/Subtype") == "/Widget":
            valores += [c[k] for c in _cadena_de_padres(a) for k in ("/V", "/DV", "/RV") if k in c]
            aspecto = a["/AP"]["/N"] if "/AP" in a and "/N" in a["/AP"] else None
            if isinstance(aspecto, DictionaryObject) and not isinstance(aspecto, StreamObject):
                valores += [NameObject(k) for k in aspecto]  # como se llama cada opcion
        return any(dice(v) for v in valores)

    todas = [
        (pagina, [(ref, ref.get_object()) for ref in _lista(pagina, "/Annots")], cajas.get(i, []))
        for i, pagina in enumerate(escritor.pages)
    ]
    todas = [(p, [(r, a) for r, a in lista if isinstance(a, DictionaryObject)], z) for p, lista, z in todas]
    fuera: set[int] = set()  # id() de cada diccionario: algunas no tienen numero
    grupos: set[int] = set()
    for _, lista, zonas in todas:
        for _, a in lista:
            if not sobra(a, zonas):
                continue
            fuera.add(id(a))
            cadena = _cadena_de_padres(a)
            # En casillas y opciones, el campo dice cual estaba elegida.
            if a.get("/Subtype") == "/Widget" and len(cadena) > 1 and any(c.get("/FT") == "/Btn" for c in cadena):
                grupos.add(id(cadena[1]))
    # Si las otras partes de un campo estan ocultas, su valor ya no se ve en ningun
    # sitio: se va con ellas.
    hermanas: dict[int, list[DictionaryObject]] = {}
    for _, lista, _ in todas:
        for _, a in lista:
            if a.get("/Subtype") == "/Widget" and "/Parent" in a:
                hermanas.setdefault(id(a["/Parent"]), []).append(a)
    for padre, partes in hermanas.items():
        if any(id(a) in fuera for a in partes) and all(id(a) in fuera or _oculta(a) for a in partes):
            grupos.add(padre)
    for _, lista, _ in todas:
        for _, a in lista:
            if "/Parent" in a and id(a["/Parent"]) in grupos:
                fuera.add(id(a))
    # Las ventanas y respuestas de una nota que se va, con ella.
    cambio = True
    while cambio:
        cambio = False
        for _, lista, _ in todas:
            for _, a in lista:
                if id(a) in fuera:
                    continue
                de = [a[c] for c in ("/IRT", "/Parent") if c in a and (c == "/IRT" or a.get("/Subtype") == "/Popup")]
                if any(id(d) in fuera for d in de):
                    fuera.add(id(a))
                    cambio = True

    # Las que no estan en ninguna pagina: nadie las ve, pero guardan su valor.
    puestas = {id(a) for _, lista, _ in todas for _, a in lista}
    quitadas = [a for _, lista, _ in todas for _, a in lista if id(a) in fuera]
    for objeto in _contenedores(escritor):
        if isinstance(objeto, DictionaryObject) and "/Subtype" in objeto and id(objeto) not in puestas:
            if "/Rect" in objeto or objeto["/Subtype"] == "/Widget":
                fuera.add(id(objeto))
                quitadas.append(objeto)
    if palabras:
        for _, lista, _ in todas:
            for _, a in lista:
                if "/AP" in a and isinstance(a["/AP"], DictionaryObject):
                    for clave in ("/D", "/R"):  # al pulsar y al pasar por encima
                        a["/AP"].pop(clave, None)

    if fuera:
        for pagina, lista, _ in todas:
            if any(id(a) in fuera for _, a in lista):
                pagina[NameObject("/Annots")] = ArrayObject(r for r, a in lista if id(a) not in fuera)

    raiz = escritor.root_object
    formulario = raiz["/AcroForm"] if "/AcroForm" in raiz else None
    if isinstance(formulario, DictionaryObject):
        formulario.pop("/CO", None)
        if fuera:
            formulario[NameObject("/Fields")] = _podar_campos(_lista(formulario, "/Fields"), fuera, set(), quitadas)
    # Vaciar y no solo soltar: la estructura de accesibilidad o una accion pueden
    # seguir apuntando a ellas.
    for objeto in quitadas:
        objeto.clear()


def _podar_campos(campos: ArrayObject, fuera: set[int], vistos: set[int], quitadas: list) -> ArrayObject:
    quedan = ArrayObject()
    for ref in campos:
        campo = ref.get_object()
        if not isinstance(campo, DictionaryObject) or id(campo) in fuera or id(campo) in vistos:
            continue
        vistos.add(id(campo))
        hijos = _lista(campo, "/Kids")
        if hijos:
            hijos = _podar_campos(hijos, fuera, vistos, quitadas)
            if not hijos:
                quitadas.append(campo)
                continue
            campo[NameObject("/Kids")] = hijos
        quedan.append(ref)
    return quedan


# --------------------------------------------------------------------------
# Comprobar
# --------------------------------------------------------------------------
def _fallo() -> ArchivoInvalido:
    return ArchivoInvalido(
        "No se pudo borrar del todo lo marcado, así que no se entrega el archivo. "
        "Marca una zona un poco más grande o convierte antes esas páginas a imagen."
    )


def _comprobar(final: bytes, cajas: dict[int, list[fitz.Rect]], palabras: list[Palabra]) -> None:
    with fitz.open(stream=final, filetype="pdf") as doc:
        destapado, _ = _destapar(doc)
    if cajas:
        # Las imagenes, en la hoja de verdad: en una enorme, un degradado no cabe.
        with fitz.open(stream=final, filetype="pdf") as doc:
            medido, _ = _destapar(doc, hoja_entera=False)
        with fitz.open(stream=medido, filetype="pdf") as doc:
            for i, zonas in cajas.items():
                pagina = doc[i]
                if _imagen_con_restos(doc, pagina, [(c * pagina.transformation_matrix).normalize() for c in zonas]):
                    raise _fallo()
    with fitz.open(stream=destapado, filetype="pdf") as doc:
        for i in range(doc.page_count):
            if i not in cajas and not palabras:
                continue
            pagina = doc[i]
            zonas = [(c * pagina.transformation_matrix).normalize() for c in cajas.get(i, [])]
            letras = _letras(pagina)
            if zonas and _tapadas(pagina, zonas, letras):
                raise _fallo()
            if any(p.en_letras(letras) for p in palabras):
                raise _fallo()
    if palabras:
        for contenedor in _contenedores(PdfWriter(clone_from=PdfReader(io.BytesIO(final)))):
            if any(_dice(texto, palabras) for _, texto in _textos(contenedor)):
                raise _fallo()


def _imagen_con_restos(doc: fitz.Document, pagina: fitz.Page, zonas: list[fitz.Rect]) -> bool:
    """Donde habia zona, cada imagen (y su transparencia) debe ser de un color."""
    sueltas = None
    for info in pagina.get_image_info(xrefs=True):
        tocadas = [z & fitz.Rect(info["bbox"]) for z in zonas if z.intersects(info["bbox"])]
        if not tocadas:
            continue
        a_unidad = ~fitz.Matrix(info["transform"])
        try:
            if info["xref"]:
                mascara = doc.xref_get_key(info["xref"], "SMask")
                imagenes = [fitz.Pixmap(doc, info["xref"])]
                if mascara[0] == "xref":
                    imagenes.append(fitz.Pixmap(doc, int(mascara[1].split()[0])))
            else:
                # Sin numero: va dentro del dibujo, de una trama o de una mascara.
                if sueltas is None:
                    bloques = pagina.get_text("dict", flags=fitz.TEXT_PRESERVE_IMAGES)["blocks"]
                    sueltas = {b["number"]: b for b in bloques if b["type"] == 1}
                bloque = sueltas[info["number"]]
                imagenes = [fitz.Pixmap(bloque["image"])]
                if bloque.get("mask"):
                    imagenes.append(fitz.Pixmap(bloque["mask"]))
        except Exception:  # noqa: BLE001
            return True  # no se puede mirar: no se puede asegurar
        for pix in imagenes:
            # El borde de la zona puede partir un pixel.
            margen = 2 * max(info["bbox"][2] - info["bbox"][0], info["bbox"][3] - info["bbox"][1]) / min(pix.width, pix.height)
            for z in tocadas:
                dentro = fitz.Rect(z.x0 + margen, z.y0 + margen, z.x1 - margen, z.y1 - margen)
                if dentro.is_empty:
                    continue
                colores = set()
                for a in range(41):
                    for b in range(41):
                        p = fitz.Point(dentro.x0 + dentro.width * a / 40, dentro.y0 + dentro.height * b / 40) * a_unidad
                        x, y = int(p.x * pix.width), int(p.y * pix.height)
                        if 0 <= x < pix.width and 0 <= y < pix.height:
                            colores.add(pix.pixel(x, y))
                # Sin numero tambien salen los degradados, que no dicen nada.
                if len(colores) > 1 and (info["xref"] or _con_imagenes_escondidas(doc, pagina)):
                    return True
    return False


_REF = re.compile(r"(\d+) 0 R")
_HACIA_ARRIBA = re.compile(r"/Parent \d+ 0 R")


def _con_imagenes_escondidas(doc: fitz.Document, pagina: fitz.Page) -> bool:
    """Si la pagina tiene tramas o mascaras con imagenes, que MuPDF no toca, o
    imagenes escritas dentro del propio dibujo."""

    def alcanza(xrefs) -> dict[int, str]:
        vistos: dict[int, str] = {}
        pendientes = list(xrefs)
        while pendientes:
            x = pendientes.pop()
            if x in vistos or not 0 < x < doc.xref_length():
                continue
            vistos[x] = _HACIA_ARRIBA.sub("", doc.xref_object(x, compressed=True))
            pendientes += map(int, _REF.findall(vistos[x]))
        return vistos

    def con_imagen(x: int, texto: str) -> bool:
        if re.search(r"/Subtype ?/Image", texto):
            return True
        return doc.xref_is_stream(x) and bool(re.search(rb"\bBI\s.*?\bID\s", doc.xref_stream(x) or b"", re.S))

    lista = doc.xref_get_key(pagina.xref, "Resources")[1]
    todo = alcanza(map(int, _REF.findall(lista)))
    raices = {x for x, texto in todo.items() if re.search(r"/PatternType 1\b", texto)}
    for texto in [lista, *todo.values()]:
        raices |= {int(m) for m in re.findall(r"/G (\d+) 0 R", texto)}
    if any(con_imagen(x, texto) for x, texto in alcanza(raices).items()):
        return True
    return any(con_imagen(x, "") for x in pagina.get_contents()) or any(
        con_imagen(x, "") for x, texto in todo.items() if re.search(r"/Subtype ?/Form", texto)
    )
