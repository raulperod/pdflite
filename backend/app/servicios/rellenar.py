"""Rellenar los campos de un PDF, escribir encima y poner una firma dibujada.

Los campos se leen y se rellenan con MuPDF, pero su aspecto se dibuja aqui: el
de la biblioteca corta las letras que no son de Europa occidental y en las
listas ensena el codigo interno en vez del texto.
"""

import io
import json
import re
import unicodedata
from dataclasses import dataclass, field
from functools import wraps

import fitz
from PIL import Image
from pypdf import PdfReader

from ..config import Ajustes
from ..modelos.esquemas import CampoPDF, ParteCampo, RespuestaCampos
from ..utilidades.errores import ArchivoInvalido, ParametroInvalido
from ..utilidades.pdf_comun import (
    abrir_documento,
    abrir_lector,
    copiar_documento,
    escribir_a_bytes,
    estampar_paginas,
    medidas_vistas,
)

m = fitz.mupdf

_SOLO_LECTURA = 1
_MULTILINEA, _CLAVE, _CASILLAS = 1 << 12, 1 << 13, 1 << 24
_RADIO, _PULSADOR = 1 << 15, 1 << 16
_COMBO, _EDITABLE, _VARIAS = 1 << 17, 1 << 18, 1 << 21
_OCULTO = 2 | 32  # oculto, o sin ver en pantalla

_MAX_COSAS = 5000
_MAX_TEXTO = 5000
_MAX_OPCIONES = 50_000  # entre todas las listas
_MAX_CASILLAS = 200  # letras de un campo de casillas
_MAX_LETRA = 200.0
_LETRA_MINIMA = 4.0
_RENGLON = 1.2
_SUBIDA = 0.9465  # de lo alto del renglon a la base de la letra, como en el navegador


def _con_formulario_danado(funcion):
    """Lo que MuPDF no pueda seguir es culpa del archivo, no un fallo nuestro."""

    @wraps(funcion)
    def envuelta(*args, **kwargs):
        try:
            return funcion(*args, **kwargs)
        except (m.FzErrorBase, UnicodeError) as exc:
            raise ArchivoInvalido("El formulario de este PDF está dañado. Ábrelo en tu equipo y vuelve a guardarlo como PDF.") from exc

    return envuelta


# --------------------------------------------------------------------------
# Leer los campos
# --------------------------------------------------------------------------
@dataclass
class _Parte:
    pagina: int
    objeto: object  # el widget, en MuPDF
    caja: fitz.Rect  # en la hoja como se ve
    hoja: fitz.Rect
    estado: str | None = None  # casillas y opciones: nombre de su «si»
    clave: object = None  # ese nombre, tal como esta en el PDF: puede no ser texto valido


@dataclass
class _Campo:
    nombre: str
    tipo: str
    objeto: object  # el que lleva el nombre y el valor
    marcas: int
    partes: list[_Parte] = field(default_factory=list)

    @property
    def etiqueta(self) -> str:
        return _texto(_hereda(self.objeto, "TU")) or self.nombre

    @property
    def maximo(self) -> int | None:
        n = m.pdf_to_int(_hereda(self.partes[0].objeto, "MaxLen"))
        return n if n > 0 else None

    @property
    def solo_lectura(self) -> bool:
        # Un total que se calcula solo suele estar bloqueado; aqui no se calcula,
        # asi que hay que poder escribirlo.
        calculado = _hay(m.pdf_dict_getp(self.objeto, "AA/C"))
        return bool(self.marcas & _SOLO_LECTURA) and not calculado

    @property
    def estados(self) -> list[str]:
        return list(dict.fromkeys(p.estado for p in self.partes if p.estado))

    def opciones(self) -> list[tuple[str, str]]:
        """(lo que guarda, lo que ensena)"""
        lista = _hereda(self.objeto, "Opt")
        salida = []
        for i in range(m.pdf_array_len(lista)):
            o = m.pdf_array_get(lista, i)
            if m.pdf_is_array(o):
                salida.append((_texto(m.pdf_array_get(o, 0)), _texto(m.pdf_array_get(o, 1))))
            else:
                salida.append((_texto(o), _texto(o)))
        return salida

    def valor(self) -> str | list[str]:
        v = _hereda(self.objeto, "V")
        if self.tipo == "lista":
            if m.pdf_is_array(v):
                return [_texto(m.pdf_array_get(v, i)) for i in range(m.pdf_array_len(v))]
            return [_texto(v)] if _texto(v) else []
        if self.tipo == "texto":
            return _texto(v)
        estados = self.estados
        # Vale lo que se ve; el valor, solo si ninguna dice como se ve.
        puestos = {_nombre(m.pdf_dict_gets(p.objeto, "AS")) for p in self.partes} - {""} or {_nombre(v)}
        return next((str(i) for i, e in enumerate(estados) if e in puestos), "")


def _hay(objeto) -> bool:
    return bool(objeto.m_internal) and not m.pdf_is_null(objeto)


def _hereda(objeto, clave: str):
    return m.pdf_dict_get_inheritable(objeto, m.pdf_new_name(clave))


def _texto(objeto) -> str:
    if m.pdf_is_stream(objeto):
        texto = m.pdf_load_stream_or_string_as_utf8(objeto)
    elif m.pdf_is_name(objeto):
        texto = _nombre(objeto)
    elif m.pdf_is_string(objeto):
        texto = m.pdf_to_text_string(objeto)
    else:
        return ""
    # Medio caracter suelto no se puede mandar ni volver a guardar.
    texto = texto.encode("utf-8", "replace").decode("utf-8")
    return texto.replace("\r\n", "\n").replace("\r", "\n")


def _nombre(objeto) -> str:
    """Un nombre de PDF, que puede llevar bytes que no son texto."""
    return m.pdf_to_name(objeto) if m.pdf_is_name(objeto) else ""


def _con_nombre(widget) -> tuple[object, str]:
    """El objeto que lleva el valor (el primero con nombre) y su nombre completo."""
    duenio, nombres, objeto = None, [], widget
    for _ in range(50):
        if not _hay(objeto):
            break
        propio = m.pdf_dict_gets(objeto, "T")
        if _hay(propio):
            duenio = duenio or objeto
            nombres.append(_texto(propio))
        objeto = m.pdf_dict_gets(objeto, "Parent")
    return duenio or widget, ".".join(reversed(nombres)) or f"#{m.pdf_to_num(widget)}"


def _estado_de(widget) -> tuple[str, object]:
    """Como se llama esta casilla cuando esta marcada, y el mismo nombre en MuPDF."""
    for lugar in ("AP/N", "AP/D"):
        aspecto = m.pdf_dict_getp(widget, lugar)
        if m.pdf_is_dict(aspecto) and not m.pdf_is_stream(aspecto):
            for i in range(m.pdf_dict_len(aspecto)):
                clave = m.pdf_dict_get_key(aspecto, i)
                if _nombre(clave) != "Off":
                    return _nombre(clave), clave
    return "Yes", m.pdf_new_name("Yes")


def _oculto(doc: fitz.Document, widget) -> bool:
    """Que no se ve en la pantalla: por sus marcas o por estar en una capa apagada."""
    if m.pdf_to_int(m.pdf_dict_gets(widget, "F")) & _OCULTO:
        return True
    capa = m.pdf_dict_gets(widget, "OC")
    return _hay(capa) and bool(m.ll_pdf_is_ocg_hidden(_pdf(doc).m_internal, None, "View", capa.m_internal))


def _preparar_widgets(doc: fitz.Document) -> None:
    """Antes de abrir ninguna pagina, porque al abrirla MuPDF ya dibuja los campos
    sin dibujar: se frena lo desmedido, y a los campos escritos dentro de la lista de
    la pagina, que no se pueden cambiar desde fuera, se les da un numero."""
    pdf = _pdf(doc)
    opciones = 0
    for i in range(doc.page_count):
        lista = m.pdf_dict_gets(m.pdf_lookup_page_obj(pdf, i), "Annots")
        for j in range(m.pdf_array_len(lista)):
            widget = m.pdf_array_get(lista, j)
            if _nombre(m.pdf_dict_gets(widget, "Subtype")) != "Widget":
                continue
            opciones += m.pdf_array_len(_hereda(widget, "Opt"))
            if opciones > _MAX_OPCIONES:
                raise ArchivoInvalido("Las listas de este formulario tienen demasiadas opciones.")
            if m.pdf_to_int(_hereda(widget, "MaxLen")) > 10 * _MAX_TEXTO:
                m.pdf_dict_puts(widget, "MaxLen", m.pdf_new_int(0))
            if m.pdf_is_indirect(widget):
                continue
            propio = m.pdf_add_object(pdf, widget)
            m.pdf_array_put(lista, j, propio)
            campos = m.pdf_dict_getp(m.pdf_trailer(pdf), "Root/AcroForm/Fields")
            if m.pdf_is_array(campos) and not _hay(m.pdf_dict_gets(propio, "Parent")):
                m.pdf_array_push(campos, propio)


def _leer(doc: fitz.Document) -> list[_Campo]:
    campos: dict[str, _Campo] = {}
    if not doc.is_form_pdf:
        return []
    _preparar_widgets(doc)
    for pagina in doc:
        hoja = pagina.rect
        a_la_vista = _a_la_vista(pagina)
        # MuPDF puede enlazar los widgets sueltos que no estan en la lista de campos.
        w = m.pdf_first_widget(pagina.this if isinstance(pagina.this, m.PdfPage) else m.pdf_page_from_fz_page(pagina.this))
        while w.m_internal:
            objeto = m.pdf_annot_obj(w)
            w = m.pdf_next_widget(w)
            if _oculto(doc, objeto):
                continue
            clase = m.pdf_to_name(_hereda(objeto, "FT"))
            marcas = m.pdf_to_int(_hereda(objeto, "Ff"))
            tipo = {"Tx": "texto", "Ch": "lista", "Sig": "firma"}.get(clase)
            if clase == "Btn" and not marcas & _PULSADOR:
                tipo = "opcion" if marcas & _RADIO else "casilla"
            if tipo is None or tipo == "firma" and _hay(_hereda(objeto, "V")):
                continue
            r = m.pdf_dict_gets(objeto, "Rect")
            x0, y0, x1, y1 = (m.pdf_to_real(m.pdf_array_get(r, i)) for i in range(4))
            caja = fitz.Rect(min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1)) * a_la_vista
            caja = caja.normalize()
            if caja.is_empty or not caja.intersects(hoja):
                continue
            duenio, nombre = _con_nombre(objeto)
            campo = campos.get(nombre)
            if campo is None:
                campo = campos[nombre] = _Campo(nombre, tipo, duenio, marcas)
            elif campo.tipo != tipo:
                continue
            estado, clave = _estado_de(objeto) if tipo in ("casilla", "opcion") else (None, None)
            campo.partes.append(_Parte(pagina.number + 1, objeto, caja, hoja, estado, clave))
    return list(campos.values())


def _a_la_vista(pagina: fitz.Page) -> fitz.Matrix:
    """De las coordenadas del PDF a la hoja como se ve: con su giro, su recorte y su
    unidad. Las matrices que da PyMuPDF no cuentan con la unidad si hay giro."""
    interna = pagina.this if isinstance(pagina.this, m.PdfPage) else m.pdf_page_from_fz_page(pagina.this)
    ctm = m.FzMatrix()
    m.pdf_page_transform(interna, m.FzRect(), ctm)
    return fitz.Matrix(ctm.a, ctm.b, ctm.c, ctm.d, ctm.e, ctm.f)


def _firmado(doc: fitz.Document) -> bool:
    if not doc.is_form_pdf:
        return False
    pendientes = [m.pdf_dict_getp(m.pdf_trailer(_pdf(doc)), "Root/AcroForm/Fields")]
    vistos: set[int] = set()
    while pendientes:
        lista = pendientes.pop()
        for i in range(m.pdf_array_len(lista)):
            campo = m.pdf_array_get(lista, i)
            numero = m.pdf_to_num(campo)
            if numero and numero in vistos:
                continue
            vistos.add(numero)
            if m.pdf_to_name(_hereda(campo, "FT")) == "Sig" and _hay(_hereda(campo, "V")):
                return True
            pendientes.append(m.pdf_dict_gets(campo, "Kids"))
    return False


def _pdf(doc: fitz.Document):
    return fitz._as_pdf_document(doc)


@_con_formulario_danado
def leer_campos(datos: bytes, ajustes: Ajustes, contrasena: str | None = None) -> RespuestaCampos:
    with abrir_documento(datos, ajustes, contrasena) as doc:
        campos = []
        for c in _leer(doc):
            estados = c.estados
            campos.append(
                CampoPDF(
                    nombre=c.nombre,
                    etiqueta=c.etiqueta,
                    tipo=c.tipo,
                    valor=c.valor() if c.tipo != "firma" else "",
                    opciones=c.opciones() if c.tipo == "lista" else [],
                    multilinea=c.tipo == "texto" and bool(c.marcas & _MULTILINEA),
                    varias=c.tipo == "lista" and bool(c.marcas & _VARIAS) and not c.marcas & _COMBO,
                    editable=c.tipo == "lista" and bool(c.marcas & _COMBO and c.marcas & _EDITABLE),
                    solo_lectura=c.solo_lectura,
                    maximo=c.maximo if c.tipo == "texto" else None,
                    partes=[
                        ParteCampo(
                            pagina=p.pagina,
                            x=p.caja.x0 / p.hoja.width,
                            y=p.caja.y0 / p.hoja.height,
                            w=p.caja.width / p.hoja.width,
                            h=p.caja.height / p.hoja.height,
                            estado=str(estados.index(p.estado)) if p.estado else None,
                        )
                        for p in c.partes
                    ],
                )
            )
        return RespuestaCampos(
            campos=campos,
            hojas=[(round(p.rect.width, 2), round(p.rect.height, 2)) for p in doc],
            firmado=_firmado(doc),
            xfa=_tiene_xfa(doc),
        )


def _tiene_xfa(doc: fitz.Document) -> bool:
    return _hay(m.pdf_dict_getp(m.pdf_trailer(_pdf(doc)), "Root/AcroForm/XFA"))


# --------------------------------------------------------------------------
# La peticion
# --------------------------------------------------------------------------
@dataclass
class _Cambios:
    campos: dict
    textos: list[dict]
    palomas: list[dict]
    firmas: list[dict]


def _leer_cambios(texto: str, imagenes: int) -> _Cambios:
    malo = ParametroInvalido("No se entendió lo que hay que escribir. Recarga la página y vuelve a intentarlo.")

    def numero(cosa: dict, clave: str, minimo: float, maximo: float) -> float:
        v = cosa.get(clave)
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not minimo <= v <= maximo:
            raise malo
        return float(v)

    def lista(clave: str, *medidas: str) -> list[dict]:
        cosas = crudo.get(clave, [])
        if not isinstance(cosas, list) or len(cosas) > _MAX_COSAS:
            raise malo
        salida = []
        for cosa in cosas:
            if not isinstance(cosa, dict) or not isinstance(cosa.get("pagina"), int) or isinstance(cosa["pagina"], bool) or cosa["pagina"] < 1:
                raise malo
            limpia = {"pagina": cosa["pagina"], "x": numero(cosa, "x", -1, 1), "y": numero(cosa, "y", -1, 1)}
            limpia |= {k: numero(cosa, k, 0.001, 1) for k in medidas}
            if clave == "textos":
                if not isinstance(cosa.get("texto"), str) or not cosa["texto"].strip() or len(cosa["texto"]) > _MAX_TEXTO:
                    raise malo
                limpia["texto"] = _pegado(cosa["texto"])
            if clave == "firmas":
                n = cosa.get("imagen")
                if isinstance(n, bool) or not isinstance(n, int) or not 0 <= n < imagenes:
                    raise malo
                limpia["imagen"] = n
            salida.append(limpia)
        return salida

    try:
        crudo = json.loads(texto)
        json.dumps(crudo, ensure_ascii=False).encode()  # ni medios caracteres sueltos
    except (ValueError, RecursionError):
        raise malo from None
    if not isinstance(crudo, dict) or not isinstance(crudo.get("campos", {}), dict):
        raise malo
    return _Cambios(crudo.get("campos", {}), lista("textos", "tamano"), lista("palomas", "w", "h"), lista("firmas", "w", "h"))


def _pegado(texto: str) -> str:
    """Texto pegado de otro sitio: en un Mac las tildes vienen aparte de su letra."""
    return unicodedata.normalize("NFC", texto.replace("\r\n", "\n"))


@_con_formulario_danado
def rellenar_pdf(
    datos: bytes,
    cambios: str,
    imagenes: list[bytes],
    fijar: bool,
    ajustes: Ajustes,
    contrasena: str | None = None,
) -> bytes:
    que = _leer_cambios(cambios, len(imagenes))
    with abrir_documento(datos, ajustes, contrasena) as doc:
        total = doc.page_count
        con_formulario = bool(doc.is_form_pdf)
        encima = [*que.textos, *que.palomas, *que.firmas]
        if any(c["pagina"] > total for c in encima):
            raise ParametroInvalido("Esa página no existe.")
        if not que.campos and not encima and not (fijar and con_formulario):
            raise ParametroInvalido("Todavía no has escrito nada.")
        if con_formulario:
            _preparar_widgets(doc)
        if not fijar and con_formulario:
            _despejar(doc, encima)
        if que.campos or fijar and con_formulario or _tiene_xfa(doc):
            _rellenar_campos(doc, que.campos)
            _quitar_lo_que_ya_no_vale(doc)
            if fijar and con_formulario:
                _preparar_para_fijar(doc)
                doc.bake(annots=False, widgets=True)
            # Sin contrasena, y sin los valores de antes sueltos por el archivo.
            datos, contrasena = doc.tobytes(garbage=1, deflate=True, encryption=fitz.PDF_ENCRYPT_NONE), None
    if not encima:
        return datos

    escritor = copiar_documento(abrir_lector(datos, ajustes, contrasena))
    capas = _dibujar_encima(que, [_abrir_firma(i) for i in imagenes], medidas_vistas(escritor))
    estampar_paginas(escritor, capas)
    return escribir_a_bytes(escritor)


def _despejar(doc: fitz.Document, encima: list[dict]) -> None:
    """Un campo que sigue siendo campo se pinta despues que la hoja: si tiene fondo,
    taparia lo que se le ponga encima."""
    letra = fitz.Font("helv")
    cajas: dict[int, list[fitz.Rect]] = {}
    for c in encima:
        hoja = doc[c["pagina"] - 1].rect
        if "texto" in c:
            tamano = c["tamano"] * hoja.height
            lineas = _limpio(c["texto"]).split("\n")
            w, h = max(letra.text_length(li, tamano) for li in lineas), len(lineas) * tamano * _RENGLON
        else:
            w, h = c["w"] * hoja.width, c["h"] * hoja.height
        x, y = c["x"] * hoja.width, c["y"] * hoja.height
        cajas.setdefault(c["pagina"], []).append(fitz.Rect(x, y, x + w, y + h))
    if not cajas:
        return
    for campo in _leer(doc):
        for parte in campo.partes:
            comun = [parte.caja & c for c in cajas.get(parte.pagina, []) if parte.caja.intersects(c)]
            if not any(c.width > 2 and c.height > 2 for c in comun):
                continue
            if campo.tipo == "firma":
                # Su hueco ya lo ocupa la firma dibujada.
                m.pdf_dict_dels(parte.objeto, "AP")
                m.pdf_dict_dels(parte.objeto, "MK")
            elif m.pdf_array_len(m.pdf_dict_getp(parte.objeto, "MK/BG")):
                raise ParametroInvalido(
                    f"En la página {parte.pagina} hay algo encima del campo «{campo.etiqueta}», que lo taparía. "
                    "Muévelo o activa «Que ya no se pueda cambiar»."
                )


def _preparar_para_fijar(doc: fitz.Document) -> None:
    """MuPDF dibuja tambien los campos que no se ven en pantalla, y en las paginas
    que comparten su contenido dibuja los de todas."""
    pdf = _pdf(doc)
    for i in range(doc.page_count):
        pagina = m.pdf_lookup_page_obj(pdf, i)
        lista = m.pdf_dict_gets(pagina, "Annots")
        for j in reversed(range(m.pdf_array_len(lista))):
            widget = m.pdf_array_get(lista, j)
            if _nombre(m.pdf_dict_gets(widget, "Subtype")) == "Widget" and _oculto(doc, widget):
                m.pdf_array_delete(lista, j)
        contenido = m.pdf_dict_gets(pagina, "Contents")
        if m.pdf_is_array(contenido):
            m.pdf_dict_puts(pagina, "Contents", m.pdf_copy_array(contenido))
        recursos = _hereda(pagina, "Resources")
        if m.pdf_is_dict(recursos):
            recursos = m.pdf_copy_dict(recursos)
            m.pdf_dict_puts(pagina, "Resources", recursos)
            formas = m.pdf_dict_gets(recursos, "XObject")
            if m.pdf_is_dict(formas):
                m.pdf_dict_puts(recursos, "XObject", m.pdf_copy_dict(formas))


# --------------------------------------------------------------------------
# Rellenar
# --------------------------------------------------------------------------
def _rellenar_campos(doc: fitz.Document, valores: dict) -> None:
    pdf = _pdf(doc)
    campos = {c.nombre: c for c in _leer(doc)}
    letras = _Letras(pdf)
    for nombre, valor in valores.items():
        campo = campos.get(nombre)
        if campo is None or campo.tipo == "firma" or campo.solo_lectura:
            raise ParametroInvalido("Uno de los campos ya no está en el PDF o no se puede cambiar. Vuelve a abrir el archivo.")
        _poner(pdf, campo, valor)
        if campo.tipo in ("texto", "lista"):
            for parte in campo.partes:
                _dibujar_campo(pdf, campo, parte, letras)
    # Los que su autor dejo sin dibujar: al fijarlos desaparecerian.
    formulario = m.pdf_dict_getp(m.pdf_trailer(pdf), "Root/AcroForm")
    todos = m.pdf_to_bool(m.pdf_dict_gets(formulario, "NeedAppearances"))
    for campo in campos.values():
        if campo.nombre in valores or campo.tipo not in ("texto", "lista") or not campo.valor():
            continue
        for parte in campo.partes:
            if todos or not _hay(m.pdf_dict_getp(parte.objeto, "AP/N")):
                try:
                    _dibujar_campo(pdf, campo, parte, letras)
                except ParametroInvalido:
                    pass  # no lo ha tocado nadie: se queda como venia


def _poner(pdf, campo: _Campo, valor) -> None:
    malo = ParametroInvalido(f"Lo que has puesto en «{campo.etiqueta}» no es válido.")
    objeto = campo.objeto

    def guardar(clave: str, nuevo) -> None:
        # Los de la misma familia pueden llevar su propia copia del valor.
        for o in [objeto, *(p.objeto for p in campo.partes)]:
            if clave != "V" or o is objeto or _hay(m.pdf_dict_gets(o, clave)):
                m.pdf_dict_puts(o, clave, nuevo)

    for o in [objeto, *(p.objeto for p in campo.partes)]:
        m.pdf_dict_dels(o, "RV")  # el mismo texto, con formato
    if campo.tipo == "texto":
        if not isinstance(valor, str) or len(valor) > _MAX_TEXTO:
            raise malo
        valor = _pegado(valor)
        if campo.maximo and len(valor) > campo.maximo:
            raise ParametroInvalido(f"En «{campo.etiqueta}» caben {campo.maximo} letras.")
        guardar("V", m.pdf_new_text_string(valor))
    elif campo.tipo == "lista":
        if not isinstance(valor, list) or not all(isinstance(v, str) for v in valor):
            raise malo
        guardados = [o[0] for o in campo.opciones()]
        libre = campo.marcas & _COMBO and campo.marcas & _EDITABLE
        varias = campo.marcas & _VARIAS and not campo.marcas & _COMBO
        if len(valor) > 1 and not varias or not libre and any(v not in guardados for v in valor) or any(len(v) > _MAX_TEXTO for v in valor):
            raise malo
        if len(valor) == 1:
            guardar("V", m.pdf_new_text_string(valor[0]))
        else:
            nuevo = m.pdf_new_array(pdf, len(valor))
            for v in valor:
                m.pdf_array_push(nuevo, m.pdf_new_text_string(v))
            guardar("V", nuevo if valor else m.pdf_new_text_string(""))
        indices = m.pdf_new_array(pdf, len(valor))
        for i in sorted(guardados.index(v) for v in valor if v in guardados):
            m.pdf_array_push_int(indices, i)
        m.pdf_dict_puts(objeto, "I", indices)
    else:
        estados = {str(i): e for i, e in enumerate(campo.estados)}
        if not isinstance(valor, str) or valor and valor not in estados:
            raise malo
        apagado = m.pdf_new_name("Off")
        puestas = [p for p in campo.partes if valor and p.estado == estados[valor]]
        guardar("V", puestas[0].clave if puestas else apagado)
        for p in campo.partes:
            m.pdf_dict_puts(p.objeto, "AS", apagado)
        for p in puestas:
            m.pdf_dict_puts(p.objeto, "AS", p.clave)
            aspecto = m.pdf_dict_getp(p.objeto, "AP/N")
            if not m.pdf_is_dict(aspecto) or not _hay(m.pdf_dict_get(aspecto, p.clave)):
                _dibujar_casilla(pdf, p)


def _quitar_lo_que_ya_no_vale(doc: fitz.Document) -> None:
    raiz = m.pdf_dict_gets(m.pdf_trailer(_pdf(doc)), "Root")
    formulario = m.pdf_dict_gets(raiz, "AcroForm")
    # Con otra copia de los datos dentro, Acrobat ensenaria esa.
    m.pdf_dict_dels(formulario, "XFA")
    m.pdf_dict_dels(formulario, "NeedAppearances")
    # Permisos firmados por Adobe: con el archivo cambiado, no dejan abrirlo bien.
    m.pdf_dict_dels(raiz, "Perms")


# --------------------------------------------------------------------------
# Dibujar
# --------------------------------------------------------------------------
class _Letras:
    """Las tres familias de siempre, metidas en el archivo solo si se usan."""

    def __init__(self, pdf):
        self.pdf = pdf
        self.fuentes: dict[str, tuple[fitz.Font, object]] = {}

    def __getitem__(self, familia: str) -> tuple[fitz.Font, object]:
        if familia not in self.fuentes:
            fuente = fitz.Font(familia)
            self.fuentes[familia] = fuente, m.pdf_add_cid_font(self.pdf, fuente.this)
        return self.fuentes[familia]


def _codigos(fuente: fitz.Font, texto: str) -> str:
    salida = []
    for c in texto:
        codigo = fuente.has_glyph(ord(c))
        if not codigo:
            raise ParametroInvalido(f"No se puede escribir «{c}» en el PDF. Quítalo o cámbialo por otro.")
        salida.append(f"{codigo:04x}")
    return "".join(salida)


def _ancho(fuente: fitz.Font, texto: str, tamano: float) -> float:
    return fuente.text_length(texto, tamano)


def _primero_que_no_cabe(fuente: fitz.Font, texto: str, tamano: float, ancho: float) -> int:
    """Cuantas letras caben, buscando por mitades; una al menos."""
    a, b = 1, len(texto)
    while a < b:
        medio = (a + b + 1) // 2
        if _ancho(fuente, texto[:medio], tamano) <= ancho:
            a = medio
        else:
            b = medio - 1
    return a


_DA = re.compile(r"/(\S+)\s+(-?[\d.]+)\s+Tf")
_COLOR = re.compile(r"((?:-?[\d.]+\s+){1,4})(g|rg|k)\b")


def _estilo(campo: _Campo, parte: _Parte, pdf) -> tuple[str, float, str]:
    """(familia, tamano o 0, color) que pide el campo."""
    da = _hereda(parte.objeto, "DA")
    if not _hay(da):
        da = m.pdf_dict_getp(m.pdf_trailer(pdf), "Root/AcroForm/DA")
    texto = _texto(da)
    letra, color = _DA.search(texto), _COLOR.search(texto)
    nombre = letra[1].lower() if letra else ""
    familia = "cour" if "cour" in nombre or nombre.startswith("co") else "tiro" if nombre.startswith("ti") else "helv"
    if "bo" in nombre:
        familia = {"cour": "cobo", "tiro": "tibo", "helv": "hebo"}[familia]
    try:
        tamano = abs(float(letra[2])) if letra else 0.0
    except ValueError:
        tamano = 0.0
    tamano = min(tamano, _MAX_LETRA)
    pide = {"g": 1, "rg": 3, "k": 4}
    vale = color and len(color[1].split()) == pide[color[2]]
    return familia, tamano, f"{color[1].strip()} {color[2]}" if vale else "0 g"


def _renglones(fuente: fitz.Font, texto: str, tamano: float, ancho: float) -> list[str]:
    salida = []
    for parrafo in texto.split("\n"):
        linea, llevo = "", 0.0
        for palabra in re.findall(r"\S+\s*|\s+", parrafo) or [""]:
            if linea and llevo + _ancho(fuente, palabra.rstrip(), tamano) > ancho:
                salida.append(linea.rstrip())
                linea, llevo = "", 0.0
            while _ancho(fuente, palabra.rstrip(), tamano) > ancho and len(palabra) > 1:
                n = _primero_que_no_cabe(fuente, palabra, tamano, ancho)
                salida.append(palabra[:n])
                palabra = palabra[n:]
            linea += palabra
            llevo += _ancho(fuente, palabra, tamano)
        salida.append(linea.rstrip())
    return salida


def _limpio(texto: str) -> str:
    return texto.replace("\t", "    ")


def _dibujar_campo(pdf, campo: _Campo, parte: _Parte, letras: _Letras) -> None:
    ancho, alto, matriz, giro = _marco(parte)
    familia, pedido, color = _estilo(campo, parte, pdf)
    fuente, objeto_fuente = letras[familia]
    borde = _borde(parte)
    margen = max(2.0, 2 * borde)
    util_w, util_h = max(ancho - 2 * margen, 1.0), max(alto - 2 * borde, 1.0)
    ops = [_fondo(parte, ancho, alto, borde), "/Tx BMC q", f"{borde:g} {borde:g} {ancho - 2 * borde:g} {alto - 2 * borde:g} re W n"]
    valor = campo.valor()
    if sum(map(len, valor)) > _MAX_TEXTO:
        raise ParametroInvalido(f"«{campo.etiqueta}» lleva demasiado texto.")
    lineas: list[tuple[float, float, str]] = []  # x, base, texto
    tamano = pedido or 12.0
    minimo = min(_LETRA_MINIMA, tamano)
    no_cabe = ParametroInvalido(f"Lo que has escrito en «{campo.etiqueta}» no cabe en su hueco. Acórtalo.")
    lado = m.pdf_to_int(_hereda(parte.objeto, "Q"))

    def colocar(texto: str) -> float:
        libre = ancho - _ancho(fuente, texto, tamano)
        return {1: libre / 2, 2: libre - margen}.get(lado, margen)

    if campo.tipo == "lista" and not campo.marcas & _COMBO:
        opciones = campo.opciones()
        tamano = min(tamano, max(util_h / _RENGLON, minimo))
        paso, caben = tamano * _RENGLON, max(int(util_h / (tamano * _RENGLON)), 1)
        elegidas = [i for i, o in enumerate(opciones) if o[0] in valor]
        if elegidas and elegidas[-1] - elegidas[0] >= caben:
            # No se verian todas: se ensenan solo las elegidas.
            opciones, elegidas = [opciones[i] for i in elegidas], list(range(len(elegidas)))
            tamano = min(tamano, util_h / (len(opciones) * _RENGLON))
            if tamano < minimo:
                raise ParametroInvalido(f"Las opciones elegidas en «{campo.etiqueta}» no caben en su hueco.")
            paso, caben = tamano * _RENGLON, len(opciones)
        primera = max(0, min(elegidas[0], len(opciones) - caben)) if elegidas and elegidas[0] >= caben else 0
        for n, (_, ensena) in enumerate(opciones[primera : primera + caben + 1]):
            arriba = alto - borde - n * paso
            if primera + n in elegidas:
                ops.append(f"0.6 0.75 0.85 rg {borde:g} {arriba - paso:g} {ancho - 2 * borde:g} {paso:g} re f")
            lineas.append((margen, arriba - tamano * _SUBIDA, _limpio(ensena)))
    else:
        if campo.tipo == "lista":
            ensenan = dict(campo.opciones())
            texto = ensenan.get(valor[0], valor[0]) if valor else ""
        else:
            texto = "*" * len(valor) if campo.marcas & _CLAVE else valor
        texto = _limpio(texto)
        casillas = campo.maximo if (campo.maximo or 0) <= _MAX_CASILLAS and campo.tipo == "texto" and campo.marcas & _CASILLAS and not campo.marcas & (_MULTILINEA | _CLAVE) else None
        if campo.tipo == "texto" and campo.marcas & _MULTILINEA:
            while True:
                partido = _renglones(fuente, texto, tamano, util_w)
                if len(partido) * tamano * _RENGLON <= util_h + 0.2 * tamano:
                    break
                if tamano <= minimo:
                    raise no_cabe
                tamano = max(min(tamano * 0.94, util_h / _RENGLON), minimo)
            lineas = [(colocar(t), alto - margen - tamano * (_SUBIDA + n * _RENGLON), t) for n, t in enumerate(partido)]
        else:
            texto = " ".join(texto.split("\n"))
            tamano = max(min(tamano, util_h / 1.1), minimo)
            base = (alto - tamano * 0.72) / 2
            if casillas:
                hueco = ancho / casillas
                rayas = " ".join(f"{i * hueco:.3f} 0 m {i * hueco:.3f} {alto:g} l" for i in range(1, casillas))
                if linea := _color_de(parte, "BC", {1: "G", 3: "RG", 4: "K"}) if borde else "":
                    ops.append(f"{linea} {borde:g} w {rayas} S")
                tamano = max(min(tamano, hueco / 0.75), minimo)
                lineas = [((i + 0.5) * hueco - _ancho(fuente, c, tamano) / 2, base, c) for i, c in enumerate(texto)]
            else:
                largo = _ancho(fuente, texto, tamano)
                if largo > util_w:
                    tamano *= util_w / largo
                    if tamano < minimo:
                        raise no_cabe
                    base = (alto - tamano * 0.72) / 2
                lineas = [(colocar(texto), base, texto)]
    ops.append(f"BT /L {tamano:.3f} Tf {color}")
    ops += [f"1 0 0 1 {x:.3f} {y:.3f} Tm <{_codigos(fuente, t)}> Tj" for x, y, t in lineas if t]
    ops.append("ET Q EMC")
    recursos = m.pdf_new_dict(pdf, 1)
    fuentes = m.pdf_new_dict(pdf, 1)
    m.pdf_dict_puts(fuentes, "L", objeto_fuente)
    m.pdf_dict_puts(recursos, "Font", fuentes)
    aspecto = m.pdf_new_dict(pdf, 1)
    m.pdf_dict_puts(aspecto, "N", _forma(pdf, ancho, alto, matriz, recursos, " ".join(ops)))
    m.pdf_dict_puts(parte.objeto, "AP", aspecto)


def _dibujar_casilla(pdf, parte: _Parte) -> None:
    """Una casilla que su autor dejo sin dibujar."""
    ancho, alto, matriz, _ = _marco(parte)
    aspecto = m.pdf_dict_gets(parte.objeto, "AP")
    if not m.pdf_is_dict(aspecto):
        aspecto = m.pdf_new_dict(pdf, 1)
        m.pdf_dict_puts(parte.objeto, "AP", aspecto)
    normal = m.pdf_dict_gets(aspecto, "N")
    if not m.pdf_is_dict(normal) or m.pdf_is_stream(normal):
        normal = m.pdf_new_dict(pdf, 2)
        m.pdf_dict_puts(aspecto, "N", normal)
    dibujo = _fondo(parte, ancho, alto, _borde(parte)) + " " + _paloma(0, 0, ancho, alto)
    m.pdf_dict_put(normal, parte.clave, _forma(pdf, ancho, alto, matriz, m.pdf_new_dict(pdf, 1), dibujo))


def _forma(pdf, ancho: float, alto: float, matriz, recursos, dibujo: str):
    datos = m.fz_new_buffer_from_copied_data(dibujo.encode("ascii"))
    return m.pdf_new_xobject(pdf, m.FzRect(0, 0, ancho, alto), m.FzMatrix(*matriz), recursos, datos)


def _marco(parte: _Parte) -> tuple[float, float, tuple, int]:
    """Ancho y alto del campo leido derecho, y como se gira para ponerlo."""
    r = m.pdf_dict_gets(parte.objeto, "Rect")
    x0, y0, x1, y1 = (m.pdf_to_real(m.pdf_array_get(r, i)) for i in range(4))
    w, h = abs(x1 - x0), abs(y1 - y0)
    giro = m.pdf_to_int(m.pdf_dict_getp(parte.objeto, "MK/R")) % 360
    if giro == 90:
        return h, w, (0, 1, -1, 0, w, 0), giro
    if giro == 180:
        return w, h, (-1, 0, 0, -1, w, h), giro
    if giro == 270:
        return h, w, (0, -1, 1, 0, 0, h), giro
    return w, h, (1, 0, 0, 1, 0, 0), 0


def _borde(parte: _Parte) -> float:
    if not m.pdf_array_len(m.pdf_dict_getp(parte.objeto, "MK/BC")):
        return 0.0
    grosor = m.pdf_dict_getp(parte.objeto, "BS/W")
    return min(max(m.pdf_to_real(grosor), 0.0), 10.0) if _hay(grosor) else 1.0


def _color_de(parte: _Parte, clave: str, ops: dict[int, str]) -> str:
    c = m.pdf_dict_getp(parte.objeto, f"MK/{clave}")
    n = m.pdf_array_len(c)
    return " ".join(f"{m.pdf_to_real(m.pdf_array_get(c, i)):g}" for i in range(n)) + f" {ops[n]}" if n in ops else ""


def _fondo(parte: _Parte, ancho: float, alto: float, borde: float) -> str:
    fondo = _color_de(parte, "BG", {1: "g", 3: "rg", 4: "k"})
    linea = _color_de(parte, "BC", {1: "G", 3: "RG", 4: "K"}) if borde else ""
    salida = "q "
    if fondo:
        salida += f"{fondo} 0 0 {ancho:g} {alto:g} re f "
    if linea:
        salida += f"{linea} {borde:g} w {borde / 2:g} {borde / 2:g} {ancho - borde:g} {alto - borde:g} re S "
    return salida + "Q"


def _paloma(x: float, y: float, w: float, h: float) -> str:
    """Un ✓ dentro de esa caja, medida desde abajo."""
    lado = min(w, h)
    x, y = x + (w - lado) / 2, y + (h - lado) / 2
    a, b, c = ((x + lado * i, y + lado * j) for i, j in ((0.18, 0.5), (0.4, 0.25), (0.82, 0.78)))
    return f"q 0 G {lado * 0.11:.3f} w 1 J 1 j {a[0]:.3f} {a[1]:.3f} m {b[0]:.3f} {b[1]:.3f} l {c[0]:.3f} {c[1]:.3f} l S Q"


# --------------------------------------------------------------------------
# Escribir encima
# --------------------------------------------------------------------------
_LADO_FIRMA = 1600


def _abrir_firma(datos: bytes) -> bytes:
    """La imagen, sin sus datos ocultos (lugar, camara) y sin mas tamano del util."""
    try:
        with Image.open(io.BytesIO(datos)) as im:
            if im.width * im.height > 50_000_000:
                raise ValueError
            im = im.convert("RGBA")
        im.thumbnail((_LADO_FIRMA, _LADO_FIRMA))
        limpia = Image.new("RGBA", im.size)
        limpia.paste(im)
        salida = io.BytesIO()
        limpia.save(salida, "PNG")
        return salida.getvalue()
    except Exception as exc:  # noqa: BLE001
        raise ParametroInvalido("La imagen de la firma no se puede leer. Prueba con otra foto.") from exc


def _dibujar_encima(que: _Cambios, imagenes: list[bytes], medidas: list[tuple[float, float]]) -> dict[int, object]:
    """Una hoja transparente por cada pagina con algo escrito. Van todas en el
    mismo PDF para que la firma y las letras esten una sola vez."""
    paginas = sorted({c["pagina"] - 1 for c in [*que.textos, *que.palomas, *que.firmas]})
    with fitz.open() as doc:
        for n in paginas:
            doc.new_page(width=medidas[n][0], height=medidas[n][1])
        hojas = {n: doc[i] for i, n in enumerate(paginas)}
        letra, objeto_letra = _Letras(_pdf(doc))["helv"] if que.textos else (None, None)
        # La biblioteca mete cada imagen en una hoja de paso; de ahi se usa su numero.
        paso = doc.new_page()
        puestas = {n: paso.insert_image(paso.rect, stream=imagenes[n]) for n in sorted({f["imagen"] for f in que.firmas})}
        doc.delete_page(-1)
        hojas = {n: doc[i] for i, n in enumerate(paginas)}
        for n, pagina in hojas.items():
            w, h = pagina.rect.width, pagina.rect.height
            firmas = [f for f in que.firmas if f["pagina"] - 1 == n]
            for i in {f["imagen"] for f in firmas}:
                m.pdf_dict_putp(m.pdf_lookup_page_obj(_pdf(doc), pagina.number), f"Resources/XObject/F{i}", m.pdf_new_indirect(_pdf(doc), puestas[i], 0))
            ops = [
                f"q {f['w'] * w:.3f} 0 0 {f['h'] * h:.3f} {f['x'] * w:.3f} {h - (f['y'] + f['h']) * h:.3f} cm /F{f['imagen']} Do Q" for f in firmas
            ] + [
                _paloma(p["x"] * w, h - (p["y"] + p["h"]) * h, p["w"] * w, p["h"] * h)
                for p in que.palomas if p["pagina"] - 1 == n
            ]
            textos = [t for t in que.textos if t["pagina"] - 1 == n]
            for t in textos:
                tamano = t["tamano"] * h
                ops.append(f"BT 0 g /L {tamano:.3f} Tf")
                for i, linea in enumerate(_limpio(t["texto"]).split("\n")):
                    base = h - t["y"] * h - tamano * (_SUBIDA + i * _RENGLON)
                    if linea:
                        ops.append(f"1 0 0 1 {t['x'] * w:.3f} {base:.3f} Tm <{_codigos(letra, linea)}> Tj")
                ops.append("ET")
            if textos:
                m.pdf_dict_putp(m.pdf_lookup_page_obj(_pdf(doc), pagina.number), "Resources/Font/L", objeto_letra)
            if ops:
                contenido = doc.get_new_xref()
                doc.update_object(contenido, "<<>>")
                doc.update_stream(contenido, " ".join(ops).encode("ascii"))
                anteriores = "".join(f"{x} 0 R " for x in pagina.get_contents())
                doc.xref_set_key(pagina.xref, "Contents", f"[{anteriores}{contenido} 0 R]")
        capas = PdfReader(io.BytesIO(doc.tobytes(deflate=True)))
    return dict(zip(paginas, capas.pages))
