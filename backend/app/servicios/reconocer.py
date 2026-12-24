"""Reconocer texto: añadir a un escaneo el texto que se lee en sus imagenes.

El motor es Tesseract, que viene dentro de PyMuPDF. Leer una hoja lleva segundos
y cada peticion tiene plazo, asi que va en tres pasos: que paginas son escaneos,
leerlas por tandas y poner al final todo el texto en el PDF original. El texto va
invisible, encima de lo que se ve: las imagenes no se tocan.
"""

import json
import math
import re
import time
import unicodedata
from pathlib import Path

import fitz
from PIL import Image
from pypdf import PdfReader
from reportlab.pdfbase.pdfmetrics import stringWidth

from ..config import Ajustes
from ..modelos.esquemas import PaginaLeida, RespuestaEscaneadas, RespuestaLectura
from ..utilidades.errores import ArchivoInvalido, LimiteExcedido, ParametroInvalido
from ..utilidades.pdf_comun import FUENTE_ENCIMA, abrir_documento, abrir_lector, copiar_documento, es_escaneo, escribir_a_bytes, escribir_encima, matriz_de_giro, medidas_vistas
from ..utilidades.rangos import parsear_paginas
from ..utilidades.trabajos import dejar_avance
from .rellenar import _firmado

MAX_PAGINAS = 200
# Pasado este tiempo no se empieza otra hoja. Con lo que tarda la ultima y la
# espera de turno tiene que caber en el plazo de un trabajo.
SEGUNDOS = 40

_DATOS = str(Path(__file__).resolve().parents[1] / "datos")
_PPP = 200  # con mas resolucion tarda mas y no acierta mas
_MAX_PUNTOS = 12_000_000
_MAX_PUNTOS_IMAGEN = 300_000_000  # A3 a 600 ppp en color; mas, y no cabe en memoria
_LADO_BUENO = 2200  # de una hoja carta a 200 ppp
MAX_BYTES_TEXTO = 10_000_000


# --------------------------------------------------------------------------
# Que paginas son escaneos
# --------------------------------------------------------------------------
def buscar_escaneadas(datos: bytes, ajustes: Ajustes, contrasena: str | None = None) -> RespuestaEscaneadas:
    with abrir_documento(datos, ajustes, contrasena) as doc:
        paginas = [n for n, pagina in enumerate(doc, start=1) if _es_escaneo(pagina)]
        if len(paginas) > MAX_PAGINAS:
            limite = "1 página escaneada" if MAX_PAGINAS == 1 else f"{MAX_PAGINAS} páginas escaneadas"
            raise LimiteExcedido(f"Se pueden reconocer {limite} como mucho y este PDF tiene {len(paginas)}. Divídelo en partes.")
        return RespuestaEscaneadas(
            numero_paginas=doc.page_count,
            escaneadas=paginas,
            firmado=_firmado(doc),
            restringido=bool((doc.metadata or {}).get("encryption")) and not doc.needs_pass,
        )


def _es_escaneo(pagina: fitz.Page) -> bool:
    if pagina.get_text().strip():
        return es_escaneo(pagina)
    # Sin imagenes puede ser texto convertido en trazos.
    return bool(pagina.get_images() or pagina.read_contents().strip())


# --------------------------------------------------------------------------
# Leer
# --------------------------------------------------------------------------
def leer_paginas(datos: bytes, paginas: str, ajustes: Ajustes, contrasena: str | None = None) -> RespuestaLectura:
    """Lee las que de tiempo, en orden, y siempre al menos una."""
    limite = time.monotonic() + SEGUNDOS
    leidas: list[PaginaLeida] = []
    with abrir_documento(datos, ajustes, contrasena) as doc:
        giro = 0
        for n in (i + 1 for i in parsear_paginas(paginas, doc.page_count)):
            try:
                angulo, giro, lineas = _leer_hoja(doc[n - 1], giro)
                leidas.append(PaginaLeida(pagina=n, angulo=angulo, lineas=lineas))
            except Exception:  # noqa: BLE001
                leidas.append(PaginaLeida(pagina=n, angulo=0, lineas=[], fallo=True))
            respuesta = RespuestaLectura(paginas=leidas)
            dejar_avance(respuesta)
            if time.monotonic() >= limite:
                break
    return respuesta


# (x, y, ancho, alto, texto): el principio de la palabra sobre su renglon.
_Linea = list[tuple[float, float, float, float, str]]


def _leer_hoja(pagina: fitz.Page, giro: int) -> tuple[float, int, list[_Linea]]:
    """Angulo del texto (grados hacia la izquierda), giro de la hoja y renglones,
    en puntos de la hoja como se ve. Se prueba primero con `giro`, el de la hoja
    anterior."""
    ancho, alto = pagina.rect.width, pagina.rect.height
    escala = min(_escala(pagina), math.sqrt(_MAX_PUNTOS / (ancho * alto)))
    pix = pagina.get_pixmap(matrix=fitz.Matrix(escala, escala), colorspace=fitz.csGRAY, alpha=False)
    hoja = Image.frombytes("L", (pix.width, pix.height), pix.samples)
    oscuro, claro = hoja.getextrema()
    if claro - oscuro < 30:
        return 0, giro, []

    renglones, enderezar = _leer(hoja, giro)
    legible = _legible(renglones)
    if legible < 0.75:
        # Puede estar girada. A media resolucion basta para saberlo.
        media = hoja.resize((max(1, hoja.width // 2), max(1, hoja.height // 2)), Image.BOX)
        otros = {g: _legible(_leer(media, g)[0]) for g in (0, 90, 180, 270) if g != giro}
        mejor = max(otros, key=otros.get)
        if otros[mejor] > max(0.3, 1.3 * legible):
            giro = mejor
            renglones, enderezar = _leer(hoja, giro)
            legible = _legible(renglones)
    if legible < 0.12 and _es_ruido(renglones):  # letra a mano, un dibujo: seria basura
        return 0, giro, []

    # De la imagen enderezada a la hoja como se ve: giro alrededor del centro.
    total = math.radians(giro + enderezar)
    coseno, seno = math.cos(total), math.sin(total)
    lado = _girar(hoja, giro + enderezar).size
    ya = _ya_escrito(pagina)
    # En las unidades de la pagina, que con /UserUnit no son puntos.
    unidad = _unidad(pagina)
    lineas = []
    for renglon in renglones:
        linea = []
        for x0, y0, x1, y1, texto in renglon:
            # Como si llenara de lo alto de la letra a lo bajo: 0.75 y 0.22 de su tamano.
            tamano = (y1 - y0) / 0.97
            dx, dy = x0 - lado[0] / 2, y0 + 0.75 * tamano - lado[1] / 2
            x = (dx * coseno - dy * seno + hoja.width / 2) / escala
            y = (dx * seno + dy * coseno + hoja.height / 2) / escala
            largo, tamano = (x1 - x0) / escala, tamano / escala
            # El centro de la palabra: si ahi ya habia texto, no se repite.
            cx = x + largo / 2 * coseno + 0.3 * tamano * seno
            cy = y + largo / 2 * seno - 0.3 * tamano * coseno
            if any(a <= cx <= c and b <= cy <= d for a, b, c, d in ya):
                continue
            linea.append((*(round(v / unidad, 2) for v in (x, y)), *(round(max(v / unidad, 0.1), 2) for v in (largo, tamano)), texto))
        if linea:
            lineas.append(linea)
    angulo = (-(giro + enderezar) + 180) % 360 - 180
    return round(angulo, 2), giro, lineas


def _escala(pagina: fitz.Page) -> float:
    """200 ppp, o mas si la hoja dice medir poco y la imagen da para ello."""
    propia = 0.0
    for i in pagina.get_image_info():
        if i["width"] * i["height"] * max(1, i["colorspace"]) > _MAX_PUNTOS_IMAGEN:
            raise MemoryError
        caja = fitz.Rect(i["bbox"])
        if caja.width > 0 and caja.height > 0:
            propia = max(propia, max(i["width"], i["height"]) / max(caja.width, caja.height))
    return max(_PPP / 72, min(propia, _LADO_BUENO / max(pagina.rect.width, pagina.rect.height)))


def _unidad(pagina: fitz.Page) -> float:
    try:
        return float(pagina.parent.xref_get_key(pagina.xref, "UserUnit")[1])
    except ValueError:
        return 1.0


def _ya_escrito(pagina: fitz.Page) -> list[tuple[float, float, float, float]]:
    """Donde hay ya texto de verdad. Sin el inclinado: la caja de una marca de agua en
    diagonal cubre media hoja."""
    cajas = []
    for bloque in pagina.get_text("dict")["blocks"]:
        for linea in bloque.get("lines", ()):
            if min(abs(v) for v in linea["dir"]) < 0.05:
                cajas += [tuple((fitz.Rect(t["bbox"]) * matriz_de_giro(pagina)).normalize()) for t in linea["spans"] if t["text"].strip()]
    return cajas


def _girar(hoja: Image.Image, grados: float) -> Image.Image:
    return hoja.rotate(grados, expand=True, fillcolor=255, resample=Image.BICUBIC) if grados else hoja


def _leer(hoja: Image.Image, giro: int) -> tuple[list[_Linea], float]:
    """Renglones en puntos de imagen (x0, y0, x1, y1, texto) y lo que hubo que
    enderezar. El motor da el alto del renglon entero: en una hoja torcida, sin
    enderezar, cada palabra taparia los renglones de al lado."""
    girada = _girar(hoja, giro)
    enderezar = _inclinacion(girada)
    if enderezar:
        girada = _girar(hoja, giro + enderezar)
    # En color: con una imagen gris el motor no encuentra nada y no da error.
    color = girada.convert("RGB")
    pix = fitz.Pixmap(fitz.csRGB, color.width, color.height, color.tobytes(), 0)
    pix.set_dpi(_PPP, _PPP)
    pdf = pix.pdfocr_tobytes(compress=False, language="spa", tessdata=_DATOS)
    k = _PPP / 72
    renglones: dict[tuple[int, int], _Linea] = {}
    with fitz.open(stream=pdf, filetype="pdf") as doc:
        for x0, y0, x1, y1, texto, bloque, linea, _ in doc[0].get_text("words"):
            renglones.setdefault((bloque, linea), []).append((x0 * k, y0 * k, x1 * k, y1 * k, texto))
    return list(renglones.values()), enderezar


def _inclinacion(hoja: Image.Image) -> float:
    """Grados que hay que girar la hoja para que los renglones queden rectos: con
    ellos rectos, las filas de la imagen alternan mas entre letra y blanco."""
    pequena = hoja.copy()
    pequena.thumbnail((700, 900), Image.BOX)
    pequena = Image.eval(pequena, lambda v: 255 - v)

    def contraste(grados: float) -> float:
        # En decimales: la media de una fila cambia muy poco.
        filas = list(pequena.rotate(grados, resample=Image.BILINEAR).convert("F").resize((1, pequena.height), Image.BOX).getdata())
        return sum((a - b) ** 2 for a, b in zip(filas, filas[1:]))

    recta = contraste(0)
    mejor = max((g / 2 for g in range(-16, 17)), key=contraste)
    mejor = max((mejor + d / 10 for d in range(-4, 5)), key=contraste)
    return round(mejor, 1) if abs(mejor) >= 0.2 and contraste(mejor) > 1.1 * recta else 0


_CORTAS = set("a al con de del el en es la las lo los mi no o para por que se si sin son su sus un una y".split())
_CIFRA = re.compile(r"[-+]?[$€]?\d{1,3}(?:[,. ]\d{3})*(?:[.,]\d{1,2})?%?|[-+]?[$€]?\d+[.,]\d{2}|\d{1,4}([/:-])\d{2}(?:\1\d{2,4})?")
_CLAVE = re.compile(r"(?=(?:.*\d){3})[A-Z\d/-]{6,}")  # folios, RFC, placas
_IMPOSIBLE = re.compile(r"[^aeiouáéíóúü\W\d]{5}|(.)\1\1|[bfghjkpqvwñ]$")


def _legible(renglones: list[_Linea]) -> float:
    """Que parte de las letras forma palabras, cifras o claves creibles (0 a 1). Una
    hoja leida de lado o del reves da letras sueltas."""
    bien = todas = 0
    for texto in (w[4].strip(".,;:()[]\"'«»“”") for r in renglones for w in r):
        n = len(texto) or 1
        minusculas = texto.lower()
        vale: object
        if n == 1 and texto.isdigit():
            continue  # no dice nada
        if n > 1 and not re.search(r"[^\d.,:/%$€+-]", texto) and not _CIFRA.fullmatch(texto):
            vale = 0.5  # de lado, el motor tambien ve ristras de numeros
        elif n == 3 and texto.isalpha() and texto.isupper() and minusculas not in _CORTAS:
            vale = 0.5  # unas siglas
        elif texto.isalpha() and (texto.isupper() or texto[1:].islower()):
            vale = minusculas in _CORTAS or n >= 4 and re.search("[aeiouáéíóú]", minusculas) and not _IMPOSIBLE.search(minusculas)
        else:
            vale = _CIFRA.fullmatch(texto) or _CLAVE.fullmatch(texto)
        todas += n
        bien += n * (vale if isinstance(vale, float) else bool(vale))
    # Entre mucho ruido, lo que parece una palabra suele ser casualidad.
    return bien / todas * (0.3 if _es_ruido(renglones) else 1) if todas else 0


def _es_ruido(renglones: list[_Linea]) -> bool:
    """Casi todo son signos y letras sueltas. Una lista de siglas no lo es."""
    textos = [w[4].strip(".,;:()[]\"'«»“”") for r in renglones for w in r]
    buenos = sum(t.lower() in _CORTAS or len(t) >= 3 and re.fullmatch(r"[\w.,:/$%-]+", t) is not None for t in textos)
    return buenos < 0.5 * len(textos)


# --------------------------------------------------------------------------
# Poner el texto
# --------------------------------------------------------------------------
def anadir_texto(datos: bytes, texto: bytes, ajustes: Ajustes, contrasena: str | None = None) -> bytes:
    if len(texto) > MAX_BYTES_TEXTO:
        raise LimiteExcedido("Este PDF tiene demasiado texto para añadirlo de una vez. Divídelo en partes.")
    lector = _abrir_o_reparar(datos, ajustes, contrasena)
    paginas = _leer_peticion(texto, len(lector.pages))
    if not any(lineas for _, lineas in paginas.values()):
        raise ParametroInvalido("No se encontró texto que añadir a este PDF.")
    escritor = copiar_documento(lector)
    medidas = medidas_vistas(escritor)
    escribir_encima(escritor, {n - 1: _dibujar(medidas[n - 1][1], angulo, lineas) for n, (angulo, lineas) in paginas.items() if lineas})
    # La firma que daba permisos ya no vale; con ella Adobe puede rechazar el archivo.
    escritor.root_object.pop("/Perms", None)
    return escribir_a_bytes(escritor)


def _abrir_o_reparar(datos: bytes, ajustes: Ajustes, contrasena: str | None) -> PdfReader:
    """Se lee con MuPDF, que perdona mas que pypdf: lo que se pudo leer se entrega."""
    try:
        return abrir_lector(datos, ajustes, contrasena)
    except ArchivoInvalido:
        with abrir_documento(datos, ajustes, contrasena) as doc:
            return abrir_lector(doc.tobytes(garbage=1, encryption=fitz.PDF_ENCRYPT_NONE), ajustes)


def _leer_peticion(texto: bytes, total: int) -> dict[int, tuple[float, list[_Linea]]]:
    """{"paginas": [{"pagina", "angulo", "lineas": [[[x, y, ancho, alto, texto]]]}]}"""
    malo = ParametroInvalido("El texto para añadir no tiene el formato esperado.")

    def numero(v) -> float:
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not abs(v) <= 20_000:
            raise malo
        return float(v)

    try:
        paginas = {}
        for p in json.loads(texto)["paginas"]:
            n = p["pagina"]
            if type(n) is not int or not 1 <= n <= total:
                raise malo
            lineas = []
            for linea in p["lineas"]:
                palabras = []
                for x, y, ancho, alto, palabra in linea:
                    if not isinstance(palabra, str) or not palabra.strip() or numero(ancho) <= 0 or numero(alto) <= 0:
                        raise malo
                    palabras.append((numero(x), numero(y), float(ancho), float(alto), palabra[:200]))
                lineas.append(palabras)
            paginas[n] = (numero(p["angulo"]), lineas)
        return paginas
    except (ValueError, TypeError, KeyError, AttributeError, RecursionError) as exc:
        raise malo from exc


_FUENTE = "Helvetica"


def _dibujar(alto: float, angulo: float, lineas: list[_Linea]) -> bytes:
    """El texto invisible, cada palabra del ancho de la que se ve."""
    coseno, seno = math.cos(math.radians(angulo)), math.sin(math.radians(angulo))
    giro = " ".join(f"{v:.5f}" for v in (coseno, seno, -seno, coseno))
    partes = [b"BT 3 Tr"]
    puesto = None

    def poner(x: float, y: float, largo: float, tamano: float, texto: str) -> None:
        nonlocal puesto
        natural = stringWidth(texto, _FUENTE, tamano)
        if tamano != puesto:
            partes.append(b"/%s %.2f Tf" % (FUENTE_ENCIMA.encode(), tamano))
            puesto = tamano
        letras = re.sub(rb"([\\()\r\n])", rb"\\\1", texto.encode("cp1252"))
        partes.append(f"{giro} {x:.2f} {alto - y:.2f} Tm {100 * largo / natural:.2f} Tz ".encode() + b"(" + letras + b") Tj")

    for linea in lineas:
        for i, (x, y, largo, tamano, palabra) in enumerate(linea):
            poner(x, y, largo, tamano, _solo_latinas(palabra))
            if i + 1 < len(linea):  # el espacio llena el hueco hasta la siguiente
                fx, fy = x + largo * coseno, y - largo * seno
                hueco = (linea[i + 1][0] - fx) * coseno - (linea[i + 1][1] - fy) * seno
                poner(fx, fy, max(hueco, 0.05), tamano, " ")
    return b"\n".join([*partes, b"ET"])


def _solo_latinas(texto: str) -> str:
    """Lo que tiene la fuente: todas las letras que da el motor en español."""
    partes = []
    for c in texto:
        for d in (c, unicodedata.normalize("NFKD", c)):
            try:
                d.encode("cp1252")
            except UnicodeEncodeError:
                continue
            partes.append(d)
            break
        else:
            partes.append("?")
    return "".join(partes)
