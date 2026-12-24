"""Reconocer texto: añadir a un escaneo el texto que se lee en sus imagenes."""

import io
import json
import time

import fitz
import pytest
from PIL import Image, ImageFilter
from pypdf import PdfReader

from app.servicios import reconocer

FRASES = [
    "CONTRATO DE ARRENDAMIENTO de la señora María Ibáñez Peña",
    "El arrendatario José Núñez Herrera pagará la renta mensual",
    "por la cantidad de $12,750.00 dentro de los primeros días",
    "del mes, mediante depósito en la cuenta 4567 8901 indicada.",
    "Queda prohibido subarrendar o ceder este contrato sin permiso",
    "previo y por escrito de la arrendadora, señora Ibáñez.",
]
TAMANO = (612, 792)


def _hoja(frases=FRASES, giro=0, torcida=0.0, ruido=False, letra="helv", tamano=12, paso=22):
    """Una hoja escaneada: solo imagen. `giro` y `torcida`, en grados hacia la izquierda."""
    d = fitz.open()
    p = d.new_page(width=TAMANO[0], height=TAMANO[1])
    for i, frase in enumerate(frases):
        p.insert_text((70, 100 + paso * i), frase, fontsize=tamano, fontname=letra)
    pix = p.get_pixmap(dpi=200, colorspace=fitz.csGRAY)
    im = Image.frombytes("L", (pix.width, pix.height), pix.samples)
    im = im.rotate(torcida, fillcolor=255, resample=Image.BICUBIC).rotate(giro, expand=True)
    if ruido:
        im = Image.blend(im.filter(ImageFilter.GaussianBlur(0.7)), Image.effect_noise(im.size, 60), 0.15)
    b = io.BytesIO()
    im.save(b, "JPEG", quality=75)
    return b.getvalue(), im.size


def _escaneo(*hojas):
    d = fitz.open()
    for datos, (ancho, alto) in hojas:
        escala = 72 / 200
        p = d.new_page(width=ancho * escala, height=alto * escala)
        p.insert_image(p.rect, stream=datos)
    return d


@pytest.fixture
def pedir(cliente):
    def _pedir(ruta, datos, estado=200, archivos=(), **campos):
        r = cliente.post(f"/api/pdf/{ruta}", files=[("archivo", ("escaneo.pdf", datos, "application/pdf")), *archivos], data=campos)
        assert r.status_code == estado, r.text
        return r.json() if r.headers["content-type"].startswith("application/json") else r
    return _pedir


@pytest.fixture
def completo(pedir):
    """Todo el recorrido, como lo hace la pantalla."""
    def _completo(datos, **campos):
        por_leer = pedir("escaneadas", datos, **campos)["escaneadas"]
        leidas = pedir("reconocer", datos, paginas=",".join(map(str, por_leer)), **campos)["paginas"]
        return _anadir(pedir, datos, leidas, **campos).content
    return _completo


def _anadir(pedir, datos, paginas, estado=200, **campos):
    texto = json.dumps({"paginas": paginas}).encode()
    return pedir("anadir-texto", datos, estado, [("texto", ("texto.json", texto, "application/json"))], **campos)


def _texto(datos, pagina=0):
    with fitz.open(stream=datos, filetype="pdf") as d:
        return " ".join(d[pagina].get_text().split())


def _buscar(datos, texto):
    with fitz.open(stream=datos, filetype="pdf") as d:
        return d[0].search_for(texto)


def _cerca(caja, esperada, margen):
    return all(abs(a - b) <= margen for a, b in zip(caja, esperada))


SELLO = ["Documento firmado electronicamente por la autoridad", "Cadena: 8f3a9c2b7d1e6f4a5b8c9d0e1f2a3b4c5d6e7f8a", "Fecha 12/03/2026 10:45"]


class TestEscaneadas:
    def test_con_un_sello_largo(self, pedir):
        d = _escaneo(_hoja())
        for i, t in enumerate(SELLO):
            d[0].insert_text((60, 740 + 10 * i), t, fontsize=8)
        assert pedir("escaneadas", d.tobytes())["escaneadas"] == [1]
        r = pedir("buscar-texto", d.tobytes(), texto="Herrera")
        assert r["veces"] == 0 and r["sin_texto"] == [1]

    def test_imagen_en_tiras(self, pedir):
        im = Image.open(io.BytesIO(_hoja()[0]))
        d = fitz.open()
        p = d.new_page(width=612, height=792)
        for i in range(4):
            b = io.BytesIO()
            im.crop((0, i * 550, im.width, (i + 1) * 550)).save(b, "JPEG")
            p.insert_image((0, i * 198, 612, (i + 1) * 198), stream=b.getvalue())
        p.insert_text((500, 770), "Folio 12")
        assert pedir("escaneadas", d.tobytes())["escaneadas"] == [1]

    def test_texto_sobre_un_fondo(self, pedir, crear_imagen):
        """Un folleto con foto de fondo y su texto de verdad no es un escaneo."""
        d = fitz.open()
        p = d.new_page()
        p.insert_image(p.rect, stream=crear_imagen((230, 230, 200)))
        p.insert_textbox((60, 60, 540, 700), " ".join(FRASES * 5), fontsize=12)
        assert pedir("escaneadas", d.tobytes())["escaneadas"] == []
        assert pedir("buscar-texto", d.tobytes(), texto="Herrera")["sin_texto"] == []

    def test_solo_las_que_son_imagen(self, pedir):
        d = _escaneo(_hoja())
        d.new_page().insert_text((72, 72), "Esta ya tiene texto")
        d.new_page()  # en blanco
        r = pedir("escaneadas", d.tobytes())
        assert r == {"numero_paginas": 3, "escaneadas": [1], "firmado": False, "restringido": False}

    def test_un_folio_encima_no_la_libra(self, pedir):
        """Un escaneo con numeros de pagina añadidos sigue siendo un escaneo."""
        d = _escaneo(_hoja())
        d[0].insert_text((500, 770), "EXP-000001")
        assert pedir("escaneadas", d.tobytes())["escaneadas"] == [1]

    def test_un_logo_no_la_convierte_en_escaneo(self, pedir, crear_imagen):
        d = fitz.open()
        p = d.new_page()
        p.insert_text((72, 200), "Carta breve")
        p.insert_image((72, 72, 172, 122), stream=crear_imagen())
        assert pedir("escaneadas", d.tobytes())["escaneadas"] == []

    def test_letras_convertidas_en_trazos(self, pedir):
        d = fitz.open()
        p = d.new_page()
        p.draw_line((72, 72), (200, 90))
        assert pedir("escaneadas", d.tobytes())["escaneadas"] == [1]

    def test_ya_reconocida_no_se_repite(self, pedir, completo):
        datos = completo(_escaneo(_hoja(FRASES[:1])).tobytes())
        assert pedir("escaneadas", datos)["escaneadas"] == []

    def test_demasiadas(self, pedir, monkeypatch):
        monkeypatch.setattr(reconocer, "MAX_PAGINAS", 1)
        h = _hoja()
        assert "1 página" in pedir("escaneadas", _escaneo(h, h).tobytes(), 413)["error"]

    def test_con_contrasena(self, pedir):
        datos = _escaneo(_hoja()).tobytes(encryption=fitz.PDF_ENCRYPT_AES_256, user_pw="a", owner_pw="b")
        assert "protegido con contraseña" in pedir("escaneadas", datos, 422)["error"]
        assert pedir("escaneadas", datos, contrasena="a")["escaneadas"] == [1]


class TestLeer:
    def test_se_puede_buscar_y_copiar(self, completo):
        datos = completo(_escaneo(_hoja()).tobytes())
        texto = _texto(datos)
        for frase in FRASES:
            assert frase in texto
        # El texto cae encima de lo que se ve.
        with fitz.open(stream=datos, filetype="pdf") as d:
            palabra = next(w for w in d[0].get_text("words") if w[4] == "arrendatario")
        assert _cerca(palabra[:4], (84, 112, 151, 125), 4)

    def test_la_hoja_se_ve_igual(self, completo):
        antes = _escaneo(_hoja()).tobytes()
        despues = completo(antes)
        with fitz.open(stream=antes, filetype="pdf") as a, fitz.open(stream=despues, filetype="pdf") as b:
            assert a[0].get_pixmap(dpi=100).samples == b[0].get_pixmap(dpi=100).samples
            assert a.extract_image(a[0].get_images()[0][0])["image"] == b.extract_image(b[0].get_images()[0][0])["image"]
        assert len(despues) - len(antes) < 20_000

    @pytest.mark.parametrize("giro", [90, 180, 270])
    def test_hoja_girada(self, completo, giro):
        datos = completo(_escaneo(_hoja(giro=giro)).tobytes())
        texto = _texto(datos)
        assert sum(f in texto for f in FRASES) >= 5
        with fitz.open(stream=datos, filetype="pdf") as d:
            assert d[0].rotation == 0
            linea = next(l for b in d[0].get_text("dict")["blocks"] for l in b.get("lines", ()))
            ancho, alto = d[0].rect.width, d[0].rect.height
            caja = d[0].search_for("CONTRATO")[0]
        # El texto va en la direccion en la que se lee la hoja.
        assert _cerca(linea["dir"], {90: (0, -1), 180: (-1, 0), 270: (0, 1)}[giro], 0.02)
        x0, y0, x1, y1 = 70, 91, 140, 101
        visto = {90: (y0, alto - x1, y1, alto - x0), 180: (ancho - x1, alto - y1, ancho - x0, alto - y0), 270: (ancho - y1, x0, ancho - y0, x1)}[giro]
        assert _cerca(caja, visto, 6)

    @pytest.mark.parametrize("giro", [90, 180, 270])
    def test_pagina_con_giro_propio_y_recorte(self, completo, giro):
        """El visor ya la endereza: se lee como se ve."""
        d = _escaneo(_hoja(giro=giro))
        d[0].set_rotation(giro)
        d[0].set_cropbox(fitz.Rect(10, 20, d[0].mediabox.width, d[0].mediabox.height))
        datos = completo(d.tobytes())
        assert sum(f in _texto(datos) for f in FRASES) >= 5
        with fitz.open(stream=datos, filetype="pdf") as s:
            p = s[0]
            caja = p.search_for("CONTRATO")[0] * p.rotation_matrix
            pix = p.get_pixmap(dpi=72, clip=caja.normalize(), colorspace=fitz.csGRAY)
            assert min(pix.samples) < 120 and caja.normalize().width > 50

    @pytest.mark.parametrize("torcida", [-3, 2])
    def test_torcida(self, completo, torcida):
        """Cada palabra cae en su sitio y no pisa los renglones vecinos."""
        datos = completo(_escaneo(_hoja(torcida=torcida, ruido=True)).tobytes())
        texto = _texto(datos)
        assert sum(p in texto.split() for p in " ".join(FRASES).split()) >= 45
        with fitz.open(stream=datos, filetype="pdf") as d:
            altos = [w[3] - w[1] for w in d[0].get_text("words") if len(w[4]) < 8]
        assert max(altos) < 24

    def test_hoja_en_blanco_o_foto(self, pedir, crear_imagen):
        d = fitz.open()
        for color in ((255, 255, 255), (30, 90, 160)):
            p = d.new_page()
            p.insert_image(p.rect, stream=crear_imagen(color))
        r = pedir("reconocer", d.tobytes(), paginas="1,2")
        assert [(p["pagina"], p["lineas"]) for p in r["paginas"]] == [(1, []), (2, [])]

    def test_no_repite_lo_que_ya_tenia_texto(self, completo):
        d = _escaneo(_hoja())
        d[0].insert_text((70, 100), FRASES[0], fontsize=12, fontname="helv")
        texto = _texto(completo(d.tobytes()))
        assert texto.count("CONTRATO") == 1 and FRASES[1] in texto

    def test_por_tandas(self, pedir, monkeypatch):
        """Entrega lo leido y la pantalla pide el resto."""
        monkeypatch.setattr(reconocer, "SEGUNDOS", 0)
        h = _hoja(FRASES[:2])
        r = pedir("reconocer", _escaneo(h, h, h).tobytes(), paginas="2,3")
        assert [p["pagina"] for p in r["paginas"]] == [2]

    def test_guarda_el_avance(self, monkeypatch, ajustes):
        """Si se agota el plazo, vale lo leido hasta entonces."""
        avances = []
        monkeypatch.setattr(reconocer, "dejar_avance", lambda v: avances.append([p.pagina for p in v.paginas]))
        h = _hoja(FRASES[:1])
        reconocer.leer_paginas(_escaneo(h, h).tobytes(), "1,2", ajustes)
        assert avances == [[1], [1, 2]]

    def test_una_hoja_que_no_se_puede_leer(self, pedir, monkeypatch):
        def falla(*_):
            raise RuntimeError("x")
        monkeypatch.setattr(reconocer, "_leer_hoja", falla)
        r = pedir("reconocer", _escaneo(_hoja()).tobytes(), paginas="1")
        assert r["paginas"] == [{"pagina": 1, "angulo": 0, "lineas": [], "fallo": True}]

    @pytest.mark.parametrize("paginas", ["9", "x", "", "0"])
    def test_paginas_malas(self, pedir, paginas):
        assert pedir("reconocer", _escaneo(_hoja()).tobytes(), 422 if not paginas else 400, paginas=paginas)

    def test_hoja_enorme_no_agota_la_memoria(self, pedir):
        d = fitz.open()
        p = d.new_page(width=14000, height=14000)
        p.insert_image(p.rect, stream=_hoja()[0])
        t = time.time()
        assert pedir("reconocer", d.tobytes(), paginas="1")["paginas"][0]["pagina"] == 1
        assert time.time() - t < 20

    def test_en_su_proceso(self, cliente_real):
        r = cliente_real.post(
            "/api/pdf/reconocer", files={"archivo": ("a.pdf", _escaneo(_hoja()).tobytes(), "application/pdf")}, data={"paginas": "1"}
        )
        assert r.status_code == 200 and r.json()["paginas"][0]["lineas"]


    @pytest.mark.parametrize("giro", [0, 90])
    @pytest.mark.parametrize("fila", ["{0:02}/03/2026   {1:,.2f}   {2:,.2f}   {3:,.2f}", "{0:06}   {1:.2f}   {2:.2f}   {3:.2f}", "{0:03}   {1:.0f}   {2:.0f}   {3:.0f}"])
    def test_hoja_de_numeros(self, completo, giro, fila):
        """Un balance: casi nada son palabras, y derecho se lee perfecto."""
        filas = [fila.format(i + 1, 1234.5 * (i + 3), 987.65 * (i + 7), (i + 11) * 4321.1) for i in range(20)]
        texto = _texto(completo(_escaneo(_hoja(filas, giro=giro)).tobytes())).split()
        assert sum(n in texto for f in filas for n in f.split()) >= 76

    def test_hoja_de_siglas(self, completo):
        """No son palabras, pero tampoco basura."""
        filas = ["HMO  MEX  GDL  TIJ  MTY  CUN", "LAX  PHX  DFW  JFK  ORD  MIA", "BCN  LHR  CDG  FRA  AMS  FCO"] * 3
        texto = _texto(completo(_escaneo(_hoja(filas)).tobytes())).split()
        assert sum(s in texto for f in filas for s in f.split()) >= 48

    def test_garabatos(self, pedir):
        """De un dibujo no sale texto."""
        import random

        azar = random.Random(4)
        d = fitz.open()
        p = d.new_page()
        for _ in range(60):
            x, y = azar.uniform(60, 500), azar.uniform(60, 700)
            p.draw_bezier((x, y), (x + azar.uniform(-40, 60), y - 30), (x + 20, y + azar.uniform(-30, 40)), (x + 50, y + 8), width=1.5)
        lineas = pedir("reconocer", d.tobytes(), paginas="1")["paginas"][0]["lineas"]
        assert lineas == []

    @pytest.mark.parametrize("giro", [90, 180, 270])
    @pytest.mark.parametrize("frases", [["ANEXO 1"], ["CONTRATO DE", "ARRENDAMIENTO"], ["RECIBO DE PAGO", "Total: 450"]])
    def test_poco_texto_de_lado(self, completo, frases, giro):
        assert _texto(completo(_escaneo(_hoja(frases, giro=giro, tamano=16)).tobytes())) == " ".join(frases)

    def test_marca_de_agua_en_diagonal(self, completo, ajustes):
        """La caja de una palabra inclinada cubre media hoja: no puede tapar lo leido."""
        from app.modelos.esquemas import Posicion, TipoMarca
        from app.servicios.marca_agua import agregar_marca_agua

        limpio = _escaneo(_hoja([FRASES[1]] * 25)).tobytes()
        con_marca = agregar_marca_agua(limpio, tipo=TipoMarca.TEXTO, texto="BORRADOR", posicion=Posicion.CENTRO, opacidad=0.15, tamano_fuente=48, rotacion=45, ajustes=ajustes)
        assert _texto(completo(con_marca)).count("Herrera") >= 24

    @pytest.mark.parametrize("giro", [0, 90])
    def test_unidad_mayor(self, pedir, completo, giro):
        """/UserUnit: los planos grandes miden en unidades de mas de un punto."""
        d = _escaneo(_hoja())
        d.xref_set_key(d[0].xref, "UserUnit", "2")
        d[0].set_rotation(giro)
        datos = completo(d.tobytes())
        r = pedir("buscar-texto", datos, texto="ARRENDAMIENTO")
        (_, x, y, ancho, alto), = r["zonas"]
        if not giro:
            assert abs(x - (70 + fitz.get_text_length("CONTRATO DE ", "helv", 12)) / 612) < 0.01 and abs(y - 91 / 792) < 0.01
        with fitz.open(stream=datos, filetype="pdf") as s:
            p = s[0]
            w, h = p.rect.width, p.rect.height
            pix = p.get_pixmap(clip=(x * w, y * h, (x + ancho) * w, (y + alto) * h), colorspace=fitz.csGRAY)
        assert min(pix.samples) < 100

    def test_medidas_reducidas(self, completo):
        """La hoja dice medir un cuarto, pero la imagen tiene toda su resolucion."""
        datos, _ = _hoja()
        d = fitz.open()
        p = d.new_page(width=153, height=198)
        p.insert_image(p.rect, stream=datos)
        assert sum(f in _texto(completo(d.tobytes())) for f in FRASES) >= 5

    def test_imagen_descomunal(self, pedir):
        """Ocuparia casi un giga: esa hoja se salta y no arrastra a las demas."""
        b = io.BytesIO()
        Image.new("RGB", (11000, 11000), "white").save(b, "PNG")
        d = _escaneo(_hoja(FRASES[:1]))
        p = d.new_page()
        p.insert_image(p.rect, stream=b.getvalue())
        r = pedir("reconocer", d.tobytes(deflate=True), paginas="2,1")["paginas"]
        assert [(p["pagina"], p["fallo"], bool(p["lineas"])) for p in r] == [(2, True, False), (1, False, True)]


class TestAnadir:
    def test_conserva_lo_demas(self, pedir):
        d = _escaneo(_hoja(), _hoja())
        d.set_toc([[1, "Anexo", 2]])
        d.set_metadata({"title": "Expediente"})
        r = _anadir(pedir, d.tobytes(), [{"pagina": 1, "angulo": 0, "lineas": [[[70, 100, 50, 12, "hola"], [125, 100, 40, 12, "señor"]]]}])
        assert 'filename="escaneo_con_texto.pdf"' in r.headers["content-disposition"]
        with fitz.open(stream=r.content, filetype="pdf") as s:
            assert s.page_count == 2 and s.get_toc() == [[1, "Anexo", 2]] and s.metadata["title"] == "Expediente"
            assert s[0].get_text().strip() == "hola señor" and s[1].get_text().strip() == ""
            a, b = (w[:4] for w in s[0].get_text("words"))
            assert abs(a[0] - 70) < 1 and abs(a[2] - 120) < 1 and abs(b[0] - 125) < 1
        assert PdfReader(io.BytesIO(r.content)).pages[0].extract_text().split() == ["hola", "señor"]

    @pytest.mark.parametrize("contenido", [b"q 0.1 0 0 0.1 0 0 cm", b"Q Q 1 0 0 1 0 0 cm", b"0.5 0 0 0.5 9 9 cm 3 Tc 50 Tw", b""])
    def test_contenido_descuidado(self, pedir, contenido):
        """La escala que deje puesta la pagina no mueve el texto."""
        d = fitz.open()
        p = d.new_page()
        p.insert_text((72, 72), " ")
        d.update_stream(p.get_contents()[0], contenido or b" ")
        r = _anadir(pedir, d.tobytes(), [{"pagina": 1, "angulo": 0, "lineas": [[[70, 100, 50, 12, "a(b)\\c"]]]}])
        with fitz.open(stream=r.content, filetype="pdf") as s:
            (x0, y0, x1, y1, palabra, *_), = s[0].get_text("words")
        assert palabra == "a(b)\\c" and _cerca((x0, y0, x1, y1), (70, 90, 120, 103), 5)

    def test_paginas_que_comparten_todo(self, pedir):
        """Mismo contenido y mismos recursos, estos heredados: cada una con su texto."""
        d = _escaneo(_hoja(), _hoja())
        a, b = d[0].xref, d[1].xref
        padre = int(d.xref_get_key(a, "Parent")[1].split()[0])
        d.xref_set_key(padre, "Resources", d.xref_get_key(a, "Resources")[1])
        for x in (a, b):
            d.xref_set_key(x, "Resources", "null")
        d.xref_set_key(b, "Contents", d.xref_get_key(a, "Contents")[1])
        antes = d.tobytes()
        r = _anadir(pedir, antes, [{"pagina": n, "angulo": 0, "lineas": [[[70, 100, 50, 12, t]]]} for n, t in ((1, "uno"), (2, "dos"))])
        with fitz.open(stream=r.content, filetype="pdf") as s, fitz.open(stream=antes, filetype="pdf") as o:
            assert [p.get_text().strip() for p in s] == ["uno", "dos"]
            assert min(o[1].get_pixmap().samples) < 100 and s[1].get_pixmap().samples == o[1].get_pixmap().samples

    def test_letras_raras(self, pedir):
        linea = [[70, 100, 50, 12, "«€”—"], [140, 100, 50, 12, "Ωfi你"], [200, 100, 50, 12, "ﬁn"]]
        r = _anadir(pedir, _escaneo(_hoja()).tobytes(), [{"pagina": 1, "angulo": 0, "lineas": [linea]}])
        assert _texto(r.content).split()[0] == "«€”—" and "fin" in _texto(r.content)

    @pytest.mark.parametrize("paginas", [
        None, 5, [5], [{}], [{"pagina": 9, "angulo": 0, "lineas": []}], [{"pagina": True, "angulo": 0, "lineas": []}],
        [{"pagina": 1, "angulo": "x", "lineas": []}], [{"pagina": 1, "angulo": 0, "lineas": [[[1, 2, 3, "a"]]]}],
        [{"pagina": 1, "angulo": 0, "lineas": [[[1, 2, 3, 0, "a"]]]}], [{"pagina": 1, "angulo": 0, "lineas": [[[float("nan"), 2, 3, 4, "a"]]]}],
        [{"pagina": 1, "angulo": 0, "lineas": [[[1, 2, 3, 4, 5]]]}], [{"pagina": 1, "angulo": 0, "lineas": [[[1e300, 2, 3, 4, "a"]]]}],
    ])
    def test_texto_malo(self, pedir, paginas):
        r = _anadir(pedir, _escaneo(_hoja()).tobytes(), paginas, 400)
        assert "formato" in r["error"]

    def test_no_es_json(self, pedir):
        for malo in (b"\xff\xfe", b"{", b"[" * 100_000):
            pedir("anadir-texto", _escaneo(_hoja()).tobytes(), 400, [("texto", ("t", malo, "application/json"))])

    def test_demasiado_texto(self, pedir, monkeypatch):
        monkeypatch.setattr("app.rutas.pdf.reconocer.MAX_BYTES_TEXTO", 100)
        r = _anadir(pedir, _escaneo(_hoja()).tobytes(), [{"pagina": 1, "angulo": 0, "lineas": [[[1, 1, 9, 9, "x" * 90]]]}], 413)
        assert "Divídelo" in r["error"]

    @pytest.mark.parametrize("dano", ["cortado", "indice"])
    def test_pdf_algo_danado(self, completo, dano):
        """Si se pudo leer, tambien se entrega."""
        datos = _escaneo(_hoja()).tobytes()
        datos = datos[: datos.rindex(b"xref")] if dano == "cortado" else datos.replace(b"startxref", b"startxxxx")
        assert "CONTRATO" in _texto(completo(datos))

    def test_quita_los_permisos_de_una_firma(self, pedir):
        d = _escaneo(_hoja())
        d.xref_set_key(d.pdf_catalog(), "Perms", "<</DocMDP null/UR3 <</Type/Sig>>>>")
        r = _anadir(pedir, d.tobytes(), [{"pagina": 1, "angulo": 0, "lineas": [[[70, 100, 50, 12, "hola"]]]}])
        with fitz.open(stream=r.content, filetype="pdf") as s:
            assert s.xref_get_key(s.pdf_catalog(), "Perms")[0] == "null"

    def test_nada_que_anadir(self, pedir):
        r = _anadir(pedir, _escaneo(_hoja()).tobytes(), [{"pagina": 1, "angulo": 0, "lineas": []}], 400)
        assert "No se encontró texto" in r["error"]

    def test_mucho_texto(self, pedir):
        """200 hojas llenas: mas de lo que cabe en un campo de formulario."""
        d = fitz.open()
        for _ in range(200):
            d.new_page()
        lineas = [[[60 + 40 * i, 60 + 14 * n, 35, 10, "palabra"] for i in range(12)] for n in range(45)]
        t = time.time()
        r = _anadir(pedir, d.tobytes(), [{"pagina": n, "angulo": 0, "lineas": lineas} for n in range(1, 201)])
        assert time.time() - t < 40 and len(r.content) < 8_000_000


def _tachar(pedir, datos, palabra):
    marcas = json.dumps({"palabras": [{"texto": palabra, "dentro": False}]})
    return pedir("tachar", datos, marcas=marcas).content


class TestTacharLoReconocido:
    @pytest.mark.parametrize("frase, palabra, caja", [
        # Donde esta de verdad en la hoja, con letra de maquina de 7.2 puntos.
        ("Folio WWMM-1234567 emitido", "1234567", (149.2, 199.6)),
        ("Paciente:Ismael.Millan ingresa", "Ismael", (134.8, 178)),
        ("Cuenta WWWWWWW-iiiiii activa", "iiiiii", (178, 221.2)),
    ])
    def test_dato_pegado_a_otro(self, completo, pedir, frase, palabra, caja):
        """El motor da el sitio de la palabra entera, no el de cada letra."""
        datos = _tachar(pedir, completo(_escaneo(_hoja([frase, *FRASES], letra="cour")).tobytes()), palabra)
        with fitz.open(stream=datos, filetype="pdf") as d:
            pix = d[0].get_pixmap(dpi=144, colorspace=fitz.csGRAY, clip=(caja[0] + 1.5, 92.5, caja[1] - 1.5, 100))
            assert max(pix.samples) < 40  # todo negro
        assert frase.split()[-1] in _texto(datos)

    @pytest.mark.parametrize("giro, torcida", [(0, 0), (90, 0), (180, 0), (270, 0), (0, 1.5), (0, -3), (90, 2)])
    def test_no_borra_los_renglones_de_al_lado(self, completo, pedir, giro, torcida):
        frases = [
            "Comparece ante esta oficina el ciudadano Alberto",
            "Ernesto Mendoza Rivera con domicilio en la calle",
            "Juan Carlos sobre la avenida Reforma entre las dos",
            "esquinas del mercado municipal del centro de Sonora",
        ]
        antes = completo(_escaneo(_hoja(frases, giro=giro, torcida=torcida, paso=13.8)).tobytes())
        despues = _tachar(pedir, antes, "Mendoza Rivera")
        assert sorted(_texto(despues).split()) == sorted(w for w in _texto(antes).split() if w not in ("Mendoza", "Rivera"))

    def test_se_busca_y_se_borra(self, completo, pedir, cliente):
        datos = completo(_escaneo(_hoja(torcida=1.5)).tobytes())
        r = pedir("buscar-texto", datos, texto="Núñez Herrera")
        assert r["veces"] == 1 and r["sin_texto"] == []
        marcas = json.dumps({"palabras": [{"texto": "Núñez Herrera", "dentro": False}]})
        tachado = pedir("tachar", datos, marcas=marcas).content
        assert "Herrera" not in _texto(tachado) and "arrendatario" in _texto(tachado)
        # Tampoco se lee ya en la imagen, y el resto si.
        with fitz.open(stream=tachado, filetype="pdf") as d:
            limpio = fitz.open()
            pix = d[0].get_pixmap(dpi=200)
            limpio.new_page(width=612, height=792).insert_image((0, 0, 612, 792), pixmap=pix)
        lineas = pedir("reconocer", limpio.tobytes(), paginas="1")["paginas"][0]["lineas"]
        leido = " ".join(w[4] for l in lineas for w in l)
        assert "errera" not in leido and "Núñ" not in leido
        assert "mensual" in leido and "CONTRATO" in leido and "12,750.00" in leido
