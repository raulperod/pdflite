"""Tachar datos: lo marcado se borra del archivo, no se tapa.

La funcion de tachado de MuPDF solo limpia el dibujo de la pagina. Lo demas se
hace aqui: campos, notas y enlaces tocados, texto alternativo, adjuntos y datos
ocultos; y si se dio una palabra, tambien titulo, marcadores, capas ocultas y lo
que queda fuera del recorte. Antes de entregar se vuelve a abrir el resultado y
se comprueba: si algo sigue dentro, no se entrega.
"""

import io
import json
import math
import re
import unicodedata
from dataclasses import dataclass

import fitz
from pypdf import PdfReader, PdfWriter
from pypdf.generic import ArrayObject, ByteStringObject, DictionaryObject, IndirectObject, NameObject, TextStringObject

from ..config import Ajustes
from ..modelos.esquemas import RespuestaBusqueda
from ..utilidades.errores import ArchivoInvalido, ParametroInvalido
from ..utilidades.pdf_comun import abrir_documento, copiar_documento, escribir_a_bytes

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


def _letras(pagina: fitz.Page) -> list[_Letra]:
    letras = []
    renglon = 0
    for bloque in pagina.get_text("rawdict", flags=_BANDERAS)["blocks"]:
        for linea in bloque.get("lines", ()):
            renglon += 1
            recta = abs(linea["dir"][1]) < 0.01 and linea["dir"][0] > 0
            for tramo in linea["spans"]:
                alto = tramo["size"]
                for c in tramo["chars"]:
                    x0, y0, x1, y1 = caja = c["bbox"]
                    if recta:
                        base = c["origin"][1]
                        x0, y0, x1, y1 = caja = (x0, base - 0.75 * alto, max(x1, x0 + 0.5), base + 0.22 * alto)
                    centro = ((x0 + x1) / 2, (y0 + y1) / 2)
                    letras.append(_Letra(c["c"], caja, centro, renglon, recta))
    return letras


def _plegar(texto: str) -> str:
    """Sin tildes ni mayusculas. Puede dar mas de una letra ("ﬁ" -> "fi")."""
    return "".join(c for c in unicodedata.normalize("NFKD", texto) if not unicodedata.combining(c)).casefold()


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
            antes = r"(?<!\w)" if re.match(r"\w", trozos[0]) else ""
            despues = r"(?!\w)" if re.search(r"\w$", trozos[-1]) else ""
            cuerpo = antes + cuerpo + despues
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
        return [[x for x in quien[a:b] if x is not None and x.texto.strip()] for a, b in self._tramos(partes)]

    def esta_en(self, texto: str) -> bool:
        return bool(self._tramos(list(texto)))

    def quitar_de(self, texto: str) -> str:
        letras = list(texto)
        for a, b in reversed(self._tramos(letras)):
            del letras[a:b]
        return re.sub(r"[ \t]{2,}", " ", "".join(letras)).strip()


def _cajas(aparicion: list[_Letra]) -> list[fitz.Rect]:
    """Una caja por renglon."""
    por_renglon: dict[int, fitz.Rect] = {}
    for letra in aparicion:
        previa = por_renglon.get(letra.renglon)
        por_renglon[letra.renglon] = fitz.Rect(letra.caja) if previa is None else previa | letra.caja
    return list(por_renglon.values())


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
            apariciones = palabra.en_letras(letras)
            veces += len(apariciones)
            todas += len(suelta.en_letras(letras))
            hoja = pagina.rect
            for caja in (c for a in apariciones for c in _cajas(a)):
                r = (caja * pagina.rotation_matrix).normalize() & hoja
                if r.is_empty:
                    continue
                zonas.append([n, r.x0 / hoja.width, r.y0 / hoja.height, r.width / hoja.width, r.height / hoja.height])
            if len(zonas) > MAX_ZONAS:
                raise ParametroInvalido("Ese texto aparece demasiadas veces. Escribe algo más concreto.")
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
    except (ValueError, TypeError, KeyError, AttributeError, RecursionError) as exc:
        raise malo from exc
    if not zonas and not buscadas:
        raise ParametroInvalido("Marca al menos una zona para tachar.")
    if len(zonas) > MAX_ZONAS or len(buscadas) > MAX_PALABRAS:
        raise ParametroInvalido("Son demasiadas zonas para tachar de una vez.")
    return zonas, buscadas


def tachar_pdf(datos: bytes, marcas: str, ajustes: Ajustes, contrasena: str | None = None) -> bytes:
    zonas, palabras = leer_marcas(marcas)
    with abrir_documento(datos, ajustes, contrasena) as doc:
        cajas = _a_coordenadas(doc, zonas)
        preparado, originales = _destapar(doc)

    with fitz.open(stream=preparado, filetype="pdf") as doc:
        _quitar_texto_alternativo(doc)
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
                _borrar(pagina, [(c * pagina.transformation_matrix).normalize() for c in cajas[i]])
        for xref, clave, valor in originales:
            doc.xref_set_key(xref, clave, valor)
        limpio = doc.tobytes(garbage=2)

    escritor = copiar_documento(PdfReader(io.BytesIO(limpio)))
    _limpiar(escritor, cajas, palabras)
    with fitz.open(stream=escribir_a_bytes(escritor), filetype="pdf") as doc:
        final = doc.tobytes(garbage=2, deflate=True)
    _comprobar(final, cajas, palabras)
    return final


def _a_coordenadas(doc: fitz.Document, zonas) -> dict[int, list[fitz.Rect]]:
    """De partes de la hoja como se ve a las coordenadas propias del PDF."""
    cajas: dict[int, list[fitz.Rect]] = {}
    for n, x, y, ancho, alto in zonas:
        if not 1 <= n <= doc.page_count:
            raise ParametroInvalido("Hay una zona en una página que no existe.")
        pagina = doc[n - 1]
        w, h, giro = pagina.rect.width, pagina.rect.height, pagina.rotation
        r = fitz.Rect(x * w, y * h, (x + ancho) * w, (y + alto) * h)
        r = (r * pagina.derotation_matrix).normalize()
        pagina.set_rotation(0)  # la matriz de una hoja girada incluye el giro
        r = r * ~pagina.transformation_matrix
        pagina.set_rotation(giro)
        cajas.setdefault(n - 1, []).append(r.normalize())
    return cajas


def _destapar(doc: fitz.Document) -> tuple[bytes, list[tuple[int, str, str]]]:
    """Deja a la vista todo lo que hay: capas ocultas y lo que el recorte
    esconde. Devuelve tambien como estaba, para dejarlo igual al terminar."""
    raiz = doc.pdf_catalog()
    cambios = [(raiz, "OCProperties", "null")]
    for i in range(doc.page_count):
        xref = doc.page_xref(i)
        cambios += [(xref, "MediaBox", _HOJA_ENTERA), (xref, "CropBox", "null"), (xref, "Rotate", "0")]
    # Todas las lecturas antes que los cambios: una pagina puede repetirse.
    originales = [(xref, clave, doc.xref_get_key(xref, clave)[1]) for xref, clave, _ in cambios]
    # Marcas de tachado que otro programa dejo pendientes: no son nuestras y se
    # aplicarian con las demas.
    for pagina in doc:
        for anotacion in list(pagina.annots(types=[fitz.PDF_ANNOT_REDACT])):
            pagina.delete_annot(anotacion)
    for xref, clave, valor in cambios:
        doc.xref_set_key(xref, clave, valor)
    # Sin este tope, el recorte heredado volveria a aplicarse.
    for i in range(doc.page_count):
        doc.xref_set_key(doc.page_xref(i), "CropBox", _HOJA_ENTERA)
    return doc.tobytes(encryption=fitz.PDF_ENCRYPT_NONE), originales


_ALTERNATIVO = re.compile(rb"/(?:ActualText|Alt|E)\s*(?=[(<])")


def _quitar_texto_alternativo(doc: fitz.Document) -> None:
    """El que va dentro del dibujo (/Span <</ActualText (...)>> BDC): dice en
    palabras lo que se tacha, y MuPDF lo conserva."""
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
        if datos and _ALTERNATIVO.search(datos):
            doc.update_stream(xref, _sin_alternativo(datos))


def _sin_alternativo(datos: bytes) -> bytes:
    salida, desde = [], 0
    for m in _ALTERNATIVO.finditer(datos):
        if m.start() < desde or datos[m.end() : m.end() + 2] == b"<<":
            continue
        fin = _fin_de_cadena(datos, m.end())
        if fin is None:
            continue
        salida.append(datos[desde : m.start()])
        desde = fin
    return b"".join([*salida, datos[desde:]])


def _fin_de_cadena(datos: bytes, i: int) -> int | None:
    if datos[i : i + 1] == b"<":
        fin = datos.find(b">", i)
        return fin + 1 if fin >= 0 else None
    nivel = 0
    while i < len(datos):
        c = datos[i]
        if c == 0x5C:  # la barra protege lo siguiente
            i += 1
        elif c == 0x28:
            nivel += 1
        elif c == 0x29:
            nivel -= 1
            if not nivel:
                return i + 1
        i += 1
    return None


def _cubre(zona: _Caja, letra: _Letra) -> bool:
    """La zona tapa parte de la letra; rozarla no cuenta."""
    x0, y0, x1, y1 = letra.caja
    return (
        min(zona[3], y1) - max(zona[1], y0) > 0.15 * (y1 - y0)
        and min(zona[2], x1) - max(zona[0], x0) > 0.15 * (x1 - x0)
    )


def _tapadas(pagina: fitz.Page, zonas: list[fitz.Rect]) -> list[_Letra]:
    cajas = [tuple(z) for z in zonas]
    return [x for x in _letras(pagina) if x.texto.strip() and any(_cubre(z, x) for z in cajas)]


def _borrar(pagina: fitz.Page, zonas: list[fitz.Rect]) -> None:
    # Primero las letras. MuPDF quita las que toque el rectangulo, aunque sea por
    # el aire entre renglones; por eso se le da el centro de cada una.
    for intento in range(3):
        tapadas = _tapadas(pagina, zonas)
        if not tapadas:
            break
        for r in _centros(tapadas, juntas=intento == 0):
            pagina.add_redact_annot(r, fill=False)
        pagina.apply_redactions(
            images=fitz.PDF_REDACT_IMAGE_NONE, graphics=fitz.PDF_REDACT_LINE_ART_NONE, text=fitz.PDF_REDACT_TEXT_REMOVE
        )
    trazos = (
        fitz.PDF_REDACT_LINE_ART_REMOVE_IF_TOUCHED
        if _hay_trazo_a_medias(pagina, zonas)
        else fitz.PDF_REDACT_LINE_ART_REMOVE_IF_COVERED
    )
    for z in zonas:
        pagina.add_redact_annot(z, fill=(0, 0, 0))
    pagina.apply_redactions(images=fitz.PDF_REDACT_IMAGE_PIXELS, graphics=trazos, text=fitz.PDF_REDACT_TEXT_NONE)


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


def _hay_trazo_a_medias(pagina: fitz.Page, zonas: list[fitz.Rect]) -> bool:
    """Un dibujo que no sea un marco o un fondo (una firma, letras convertidas en
    trazos) se quita entero aunque sobresalga. Las lineas de una tabla no."""
    for d in pagina.get_drawings():
        caja = d["rect"]
        if not any(z.x0 < caja.x1 and z.x1 > caja.x0 and z.y0 < caja.y1 and z.y1 > caja.y0 for z in zonas):
            continue
        for i in d["items"]:
            if i[0] == "c" or i[0] == "l" and min(abs(i[1].x - i[2].x), abs(i[1].y - i[2].y)) > 0.5:
                return True
            if i[0] == "qu" and not i[1].is_rectangular:
                return True
    return False


# --------------------------------------------------------------------------
# Lo que no es dibujo
# --------------------------------------------------------------------------
# Copias, versiones de trabajo o datos que el visor no ensena.
_SOBRAN = (
    "/Metadata", "/PieceInfo", "/Thumb", "/AF", "/AA", "/EF", "/XFA", "/JS", "/OPI", "/Alternates",
    "/EmbeddedFiles", "/JavaScript", "/AlternatePresentations", "/Collection", "/Perms", "/DSS", "/SpiderInfo",
)
_DE_ESTRUCTURA = ("/Alt", "/ActualText", "/E", "/T")


def _limpiar(escritor: PdfWriter, cajas: dict[int, list[fitz.Rect]], palabras: list[Palabra]) -> None:
    _quitar_anotaciones(escritor, cajas, palabras)
    for contenedor in _contenedores(escritor):
        if isinstance(contenedor, DictionaryObject):
            for clave in _SOBRAN:
                contenedor.pop(clave, None)
            if "/S" in contenedor and ("/P" in contenedor or "/K" in contenedor):
                for clave in _DE_ESTRUCTURA:
                    contenedor.pop(clave, None)
            elif "/MCID" in contenedor:
                for clave in _DE_ESTRUCTURA:
                    contenedor.pop(clave, None)
        if palabras:
            _limpiar_cadenas(contenedor, palabras)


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


def _limpiar_cadenas(contenedor, palabras: list[Palabra]) -> None:
    pares = list(contenedor.items() if isinstance(contenedor, DictionaryObject) else enumerate(contenedor))
    for clave, valor in pares:
        texto = _cadena(valor)
        if texto is None or not any(p.esta_en(texto) for p in palabras):
            continue
        for p in palabras:
            texto = p.quitar_de(texto)
        contenedor[NameObject(clave) if isinstance(contenedor, DictionaryObject) else clave] = TextStringObject(texto)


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


def _quitar_anotaciones(escritor: PdfWriter, cajas: dict[int, list[fitz.Rect]], palabras: list[Palabra]) -> None:
    """Campos, notas y enlaces que toca una zona o que dicen la palabra."""

    def dice(objeto) -> bool:
        if isinstance(objeto, ArrayObject):
            return any(dice(o.get_object()) for o in objeto)
        texto = _cadena(objeto)
        return texto is not None and any(p.esta_en(texto) for p in palabras)

    def sobra(a: DictionaryObject, zonas: list[fitz.Rect]) -> bool:
        if a.get("/Subtype") == "/FileAttachment":
            return True
        try:
            x0, y0, x1, y1 = (float(v) for v in a["/Rect"])
            r = fitz.Rect(min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1))
            if any(z.x0 < r.x1 and z.x1 > r.x0 and z.y0 < r.y1 and z.y1 > r.y0 for z in zonas):
                return True
        except Exception:  # noqa: BLE001
            pass
        if not palabras:
            return False
        accion = a["/A"] if "/A" in a else None
        valores = [a[c] for c in ("/Contents", "/RC") if c in a]
        if isinstance(accion, DictionaryObject) and "/URI" in accion:
            valores.append(accion["/URI"])
        if a.get("/Subtype") == "/Widget":
            valores += [c[k] for c in _cadena_de_padres(a) for k in ("/V", "/DV", "/RV") if k in c]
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

    if fuera:
        for pagina, lista, _ in todas:
            if any(id(a) in fuera for _, a in lista):
                pagina[NameObject("/Annots")] = ArrayObject(r for r, a in lista if id(a) not in fuera)

    raiz = escritor.root_object
    formulario = raiz["/AcroForm"] if "/AcroForm" in raiz else None
    if isinstance(formulario, DictionaryObject):
        formulario.pop("/CO", None)
        if fuera:
            formulario[NameObject("/Fields")] = _podar_campos(_lista(formulario, "/Fields"), fuera, set())


def _podar_campos(campos: ArrayObject, fuera: set[int], vistos: set[int]) -> ArrayObject:
    quedan = ArrayObject()
    for ref in campos:
        campo = ref.get_object()
        if not isinstance(campo, DictionaryObject) or id(campo) in fuera or id(campo) in vistos:
            continue
        vistos.add(id(campo))
        hijos = _lista(campo, "/Kids")
        if hijos:
            hijos = _podar_campos(hijos, fuera, vistos)
            if not hijos:
                continue
            campo[NameObject("/Kids")] = hijos
        quedan.append(ref)
    return quedan


# --------------------------------------------------------------------------
# Comprobar
# --------------------------------------------------------------------------
def _comprobar(final: bytes, cajas: dict[int, list[fitz.Rect]], palabras: list[Palabra]) -> None:
    fallo = ArchivoInvalido(
        "No se pudo borrar del todo lo marcado, así que no se entrega el archivo. "
        "Marca una zona un poco más grande o convierte antes esas páginas a imagen."
    )
    with fitz.open(stream=final, filetype="pdf") as doc:
        destapado, _ = _destapar(doc)
    with fitz.open(stream=destapado, filetype="pdf") as doc:
        for i in range(doc.page_count):
            if i not in cajas and not palabras:
                continue
            pagina = doc[i]
            zonas = [(c * pagina.transformation_matrix).normalize() for c in cajas.get(i, [])]
            if zonas and (_tapadas(pagina, zonas) or _imagen_con_restos(doc, pagina, zonas)):
                raise fallo
            if palabras:
                letras = _letras(pagina)
                if any(p.en_letras(letras) for p in palabras):
                    raise fallo
    if palabras:
        for contenedor in _contenedores(PdfWriter(clone_from=PdfReader(io.BytesIO(final)))):
            valores = contenedor.values() if isinstance(contenedor, DictionaryObject) else contenedor
            for texto in filter(None, map(_cadena, valores)):
                if any(p.esta_en(texto) for p in palabras):
                    raise fallo


def _imagen_con_restos(doc: fitz.Document, pagina: fitz.Page, zonas: list[fitz.Rect]) -> bool:
    """Donde habia zona, cada imagen (y su transparencia) debe ser de un color."""
    for info in pagina.get_image_info(xrefs=True):
        tocadas = [z & fitz.Rect(info["bbox"]) for z in zonas if z.intersects(info["bbox"])]
        if not tocadas or not info["xref"]:
            continue
        mascara = doc.xref_get_key(info["xref"], "SMask")
        xrefs = [info["xref"], *([int(mascara[1].split()[0])] if mascara[0] == "xref" else [])]
        a_unidad = ~fitz.Matrix(info["transform"])
        for xref in xrefs:
            try:
                pix = fitz.Pixmap(doc, xref)
            except Exception:  # noqa: BLE001
                return True  # no se puede mirar: no se puede asegurar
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
                if len(colores) > 1:
                    return True
    return False
