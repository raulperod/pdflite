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
from reportlab.pdfbase.pdfmetrics import stringWidth

from ..config import Ajustes
from ..modelos.esquemas import PaginaLeida, RespuestaEscaneadas, RespuestaLectura
from ..utilidades.errores import LimiteExcedido, ParametroInvalido
from ..utilidades.pdf_comun import FUENTE_ENCIMA, abrir_documento, abrir_lector, copiar_documento, escribir_a_bytes, escribir_encima, medidas_vistas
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
_POCAS_LETRAS = 100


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
    letras = len("".join(pagina.get_text().split()))
    if letras >= _POCAS_LETRAS:
        return False
    if not letras:
        # Sin imagenes puede ser texto convertido en trazos.
        return bool(pagina.get_images() or pagina.read_contents().strip())
    # Un folio o un sello encima de un escaneo no lo convierten en texto; el texto
    # invisible es que ya se reconocio.
    hoja = abs(pagina.rect)
    tapada = max((abs(fitz.Rect(i["bbox"]) & pagina.rect) for i in pagina.get_image_info()), default=0)
    return tapada >= hoja / 2 and not any(t["type"] == 3 for t in pagina.get_texttrace())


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
    escala = min(_PPP / 72, math.sqrt(_MAX_PUNTOS / (ancho * alto)))
    pix = pagina.get_pixmap(matrix=fitz.Matrix(escala, escala), colorspace=fitz.csGRAY, alpha=False)
    hoja = Image.frombytes("L", (pix.width, pix.height), pix.samples)
    oscuro, claro = hoja.getextrema()
    if claro - oscuro < 30:
        return 0, giro, []

    renglones, enderezar = _leer(hoja, giro)
    bien, todas = _con_sentido(renglones)
    if bien < 0.45 * todas or not todas:
        # O esta girada o es una tabla de numeros. A media resolucion basta para saberlo.
        media = hoja.resize((max(1, hoja.width // 2), max(1, hoja.height // 2)), Image.BOX)
        otros = {g: _con_sentido(_leer(media, g)[0])[0] for g in (0, 90, 180, 270) if g != giro}
        mejor = max(otros, key=otros.get)
        if otros[mejor] > max(3, 1.3 * bien):
            giro = mejor
            renglones, enderezar = _leer(hoja, giro)

    # De la imagen enderezada a la hoja como se ve: giro alrededor del centro.
    total = math.radians(giro + enderezar)
    coseno, seno = math.cos(total), math.sin(total)
    lado = _girar(hoja, giro + enderezar).size
    ya = [w[:4] for w in pagina.get_text("words")] if pagina.rotation == 0 else [
        tuple((fitz.Rect(w[:4]) * pagina.rotation_matrix).normalize()) for w in pagina.get_text("words")
    ]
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
            linea.append((round(x, 2), round(y, 2), round(max(largo, 0.1), 2), round(max(tamano, 0.1), 2), texto))
        if linea:
            lineas.append(linea)
    angulo = (-(giro + enderezar) + 180) % 360 - 180
    return round(angulo, 2), giro, lineas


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
    mejor = max((g / 2 for g in range(-10, 11)), key=contraste)
    mejor = max((mejor + d / 10 for d in range(-4, 5)), key=contraste)
    return round(mejor, 1) if abs(mejor) >= 0.2 and contraste(mejor) > 1.1 * recta else 0


_PALABRA = re.compile(r"[^\W\d_]{4,}")


def _con_sentido(renglones: list[_Linea]) -> tuple[int, int]:
    """Cuantas parecen palabras, y cuantas hay. Una hoja leida del reves da letras sueltas."""
    todas = [w[4].strip(".,;:()\"'") for r in renglones for w in r]
    bien = [
        t for t in todas
        if _PALABRA.fullmatch(t) and (t.isupper() or t[1:].islower()) and re.search("[aeiouáéíóú]", t.lower())
    ]
    return len(bien), len(todas)


# --------------------------------------------------------------------------
# Poner el texto
# --------------------------------------------------------------------------
def anadir_texto(datos: bytes, texto: bytes, ajustes: Ajustes, contrasena: str | None = None) -> bytes:
    lector = abrir_lector(datos, ajustes, contrasena)
    paginas = _leer_peticion(texto, len(lector.pages))
    if not any(lineas for _, lineas in paginas.values()):
        raise ParametroInvalido("No se encontró texto que añadir a este PDF.")
    escritor = copiar_documento(lector)
    medidas = medidas_vistas(escritor)
    escribir_encima(escritor, {n - 1: _dibujar(medidas[n - 1][1], angulo, lineas) for n, (angulo, lineas) in paginas.items() if lineas})
    return escribir_a_bytes(escritor)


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
