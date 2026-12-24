"""Rellenar campos, escribir encima y firmar."""

import io
import json

import fitz
import pytest
from PIL import Image, ImageDraw
from pypdf import PdfReader
from reportlab.pdfgen import canvas

from app.servicios.proteger import proteger_pdf


def _formulario():
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=(600, 800))
    c.drawString(20, 770, "Solicitud")
    f = c.acroForm
    comun = {"borderWidth": 1, "fontSize": 11}
    f.textfield(name="nombre", tooltip="Nombre completo", x=50, y=700, width=250, height=22, value="viejo", **comun)
    f.textfield(name="notas", x=50, y=600, width=250, height=80, maxlen=1000, fieldFlags="multiline", **comun)
    f.textfield(name="rfc", x=50, y=560, width=250, height=22, maxlen=10, fieldFlags="comb", **comun)
    f.textfield(name="fija", x=50, y=520, width=250, height=22, value="no tocar", fieldFlags="readOnly", **comun)
    f.checkbox(name="acepto", x=50, y=480, size=20)
    f.radio(name="pago", value="efectivo", x=50, y=450, selected=False)
    f.radio(name="pago", value="tarjeta", x=90, y=450, selected=False)
    f.choice(name="estado", value="Uno", options=[("Uno", "1"), ("Dos", "2")], x=50, y=410, width=100, height=22)
    f.listbox(name="meses", value="Enero", options=["Enero", "Febrero", "Marzo"], x=50, y=340, width=100, height=50, fieldFlags="multiSelect")
    c.save()
    return buf.getvalue()


def _png(color=(20, 40, 160, 255), tamano=(400, 160)):
    im = Image.new("RGBA", tamano, (0, 0, 0, 0))
    ImageDraw.Draw(im).rectangle((0, 0, tamano[0], tamano[1] // 2), fill=color)
    buf = io.BytesIO()
    im.save(buf, "PNG")
    return buf.getvalue()


@pytest.fixture
def campos(cliente):
    def pedir(datos, **mas):
        r = cliente.post("/api/pdf/campos", files={"archivo": ("a.pdf", datos)}, data=mas)
        assert r.status_code == 200, r.text
        return r.json()

    return pedir


@pytest.fixture
def rellenar(cliente):
    def pedir(datos, imagenes=(), fijar=True, contrasena=None, **cambios):
        archivos = [("archivo", ("solicitud.pdf", datos))] + [("imagenes", (f"f{i}.png", f)) for i, f in enumerate(imagenes)]
        mas = {"contrasena": contrasena} if contrasena else {}
        return cliente.post("/api/pdf/rellenar", files=archivos, data={"cambios": json.dumps(cambios), "fijar": str(fijar), **mas})

    return pedir


def _abrir(r):
    assert r.status_code == 200, r.text
    return fitz.open(stream=r.content)


def _pixel(pagina, x, y):
    """Color en puntos de la hoja, desde arriba a la izquierda."""
    return pagina.get_pixmap().pixel(int(x), int(y))


def _oscuro(pagina, caja):
    pix = pagina.get_pixmap(dpi=144, clip=fitz.Rect(caja), alpha=False, colorspace=fitz.csGRAY)
    return min(pix.samples)


def _firmar(rellenar, datos, imagen, paginas, x=0.2, y=0.7, w=0.4, h=0.2):
    return rellenar(datos, [imagen], firmas=[{"pagina": n, "x": x, "y": y, "w": w, "h": h, "imagen": 0} for n in paginas])


def _escribir(rellenar, datos, imagen):
    return rellenar(
        datos, [imagen],
        textos=[{"pagina": 2, "x": 0.1, "y": 0.2, "tamano": 0.03, "texto": "Hermosillo, 5 de mayo\nŁódź"}],
        palomas=[{"pagina": 2, "x": 0.5, "y": 0.5, "w": 0.05, "h": 0.05}],
        firmas=[{"pagina": 2, "x": 0.2, "y": 0.7, "w": 0.4, "h": 0.2, "imagen": 0}],
    )


class TestLeerCampos:
    def test_todos_los_tipos(self, campos):
        r = campos(_formulario())
        c = {x["nombre"]: x for x in r["campos"]}
        assert {n: x["tipo"] for n, x in c.items()} == {
            "nombre": "texto", "notas": "texto", "rfc": "texto", "fija": "texto",
            "acepto": "casilla", "pago": "opcion", "estado": "lista", "meses": "lista",
        }
        assert c["nombre"]["valor"] == "viejo" and c["nombre"]["etiqueta"] == "Nombre completo"
        assert c["notas"]["multilinea"] and c["rfc"]["maximo"] == 10 and c["fija"]["solo_lectura"]
        assert c["acepto"]["valor"] == "" and len(c["pago"]["partes"]) == 2
        assert len({p["estado"] for p in c["pago"]["partes"]}) == 2
        assert c["estado"]["opciones"] == [["1", "Uno"], ["2", "Dos"]] and c["estado"]["valor"] == ["1"]
        assert c["meses"]["varias"] and c["meses"]["valor"] == ["Enero"]
        p = c["nombre"]["partes"][0]
        assert p["pagina"] == 1
        assert [p["x"] * 600, p["y"] * 800, p["w"] * 600, p["h"] * 800] == pytest.approx([50, 78, 250, 22], abs=1.5)
        assert r["hojas"] == [[600, 800]] and not r["firmado"] and not r["xfa"]

    @pytest.mark.parametrize("giro", [90, 180, 270])
    def test_hoja_girada(self, campos, giro):
        doc = fitz.open(stream=_formulario())
        doc[0].set_rotation(giro)
        r = campos(doc.tobytes())
        p = next(c for c in r["campos"] if c["nombre"] == "nombre")["partes"][0]
        esperado = {90: (1 - 100 / 800, 50 / 600), 180: (1 - 300 / 600, 1 - 100 / 800), 270: (78 / 800, 1 - 300 / 600)}[giro]
        assert (p["x"], p["y"]) == pytest.approx(esperado, abs=0.01)
        assert (p["w"] > p["h"]) == (giro == 180)

    def test_sin_formulario(self, campos, crear_pdf):
        r = campos(crear_pdf(2))
        assert r["campos"] == [] and len(r["hojas"]) == 2

    def test_no_salen_los_ocultos_ni_los_botones(self, campos):
        doc = fitz.open(stream=_formulario())
        for w in doc[0].widgets():
            if w.field_name == "nombre":
                doc.xref_set_key(w.xref, "F", "2")
            if w.field_name == "acepto":
                doc.xref_set_key(w.xref, "Ff", str(1 << 16))
        assert not {"nombre", "acepto"} & {c["nombre"] for c in campos(doc.tobytes())["campos"]}

    def test_avisa_de_una_firma_electronica(self, campos):
        doc = fitz.open(stream=_formulario())
        w = next(w for w in doc[0].widgets() if w.field_name == "nombre")
        doc.xref_set_key(w.xref, "FT", "/Sig")
        doc.xref_set_key(w.xref, "V", "null")
        r = campos(doc.tobytes())
        assert not r["firmado"] and next(c for c in r["campos"] if c["nombre"] == "nombre")["tipo"] == "firma"
        firma = doc.get_new_xref()
        doc.update_object(firma, "<</Type/Sig/Filter/Adobe.PPKLite/ByteRange[0 1 2 3]/Contents<00>>>")
        doc.xref_set_key(w.xref, "V", f"{firma} 0 R")
        r = campos(doc.tobytes())
        assert r["firmado"] and "nombre" not in {c["nombre"] for c in r["campos"]}

    def test_con_contrasena(self, campos, cliente, ajustes):
        datos = proteger_pdf(_formulario(), "clave", ajustes)
        assert cliente.post("/api/pdf/campos", files={"archivo": ("a.pdf", datos)}).status_code == 422
        assert len(campos(datos, contrasena="clave")["campos"]) == 8


class TestRellenar:
    def _estado(self, campos, datos, nombre, i):
        return next(c for c in campos(datos)["campos"] if c["nombre"] == nombre)["partes"][i]["estado"]

    def test_todos_los_tipos_y_quedan_fijos(self, campos, rellenar):
        datos = _formulario()
        doc = _abrir(rellenar(datos, campos={
            "nombre": "José Ñandú «€» Łódź", "notas": "primera línea\nsegunda", "rfc": "ABC123",
            "acepto": self._estado(campos, datos, "acepto", 0), "pago": self._estado(campos, datos, "pago", 1),
            "estado": ["2"], "meses": ["Febrero", "Marzo"],
        }))
        p = doc[0]
        texto = p.get_text()
        assert "José Ñandú «€» Łódź" in texto and "segunda" in texto and "Dos" in texto and "Uno" not in texto
        assert "viejo" not in texto and "no tocar" in texto and "Solicitud" in texto
        assert not list(p.widgets()) and not doc.is_form_pdf
        assert b"viejo" not in b"".join(doc.xref_stream(x) or b"" for x in range(1, doc.xref_length()) if doc.xref_is_stream(x))
        # El texto cae dentro de su campo.
        for palabra, caja in (("Łódź", (50, 78, 300, 100)), ("segunda", (50, 120, 300, 200)), ("Dos", (50, 368, 150, 390))):
            r = p.search_for(palabra)[0]
            assert caja[0] <= r.x0 and r.x1 <= caja[2] and caja[1] - 3 <= r.y0 and r.y1 <= caja[3] + 3, palabra
        assert _oscuro(p, (55, 305, 65, 315)) < 90  # la casilla
        assert _oscuro(p, (273, 222, 277, 236)) < 90  # la raya entre dos huecos del RFC
        assert _oscuro(p, (96, 336, 104, 344)) < 90 < _oscuro(p, (56, 336, 64, 344))  # la segunda opcion, no la primera

    def test_sin_fijar_se_puede_seguir_editando(self, campos, rellenar):
        datos = _formulario()
        r = rellenar(datos, fijar=False, campos={"nombre": "Ana", "estado": ["2"], "meses": ["Marzo"], "acepto": self._estado(campos, datos, "acepto", 0)})
        c = {x["nombre"]: x for x in campos(r.content)["campos"]}
        assert c["nombre"]["valor"] == "Ana" and c["estado"]["valor"] == ["2"] and c["meses"]["valor"] == ["Marzo"]
        assert c["acepto"]["valor"] == c["acepto"]["partes"][0]["estado"]
        assert "Ana" in _abrir(r)[0].get_text()
        v = PdfReader(io.BytesIO(r.content)).get_fields()
        assert v["nombre"]["/V"] == "Ana" and v["acepto"]["/V"] == "/Yes" and v["estado"]["/V"] == "2"

    def test_quitar_lo_que_habia(self, campos, rellenar):
        datos = _formulario()
        lleno = rellenar(datos, fijar=False, campos={"pago": self._estado(campos, datos, "pago", 1), "nombre": "", "meses": []}).content
        c = {x["nombre"]: x for x in campos(lleno)["campos"]}
        assert c["nombre"]["valor"] == "" and c["meses"]["valor"] == [] and c["pago"]["valor"]
        c = {x["nombre"]: x for x in campos(rellenar(lleno, fijar=False, campos={"pago": ""}).content)["campos"]}
        assert c["pago"]["valor"] == ""

    def test_el_texto_largo_se_achica_y_si_no_cabe_avisa(self, rellenar):
        largo = "Universidad Nacional Autónoma de México, Facultad de Ingeniería"
        p = _abrir(rellenar(_formulario(), campos={"nombre": largo}))[0]
        r = p.search_for(largo)[0]
        assert r.x0 >= 50 and r.x1 <= 301
        r = rellenar(_formulario(), campos={"nombre": largo * 10})
        assert r.status_code == 400 and "Nombre completo" in r.json()["error"]

    def test_hoja_y_campo_girados(self, rellenar):
        doc = fitz.open(stream=_formulario())
        doc[0].set_rotation(90)
        w = next(w for w in doc[0].widgets() if w.field_name == "nombre")
        doc.xref_set_key(w.xref, "MK/R", "90")
        doc.xref_set_key(w.xref, "Rect", "[100 100 122 350]")
        doc.xref_set_key(w.xref, "AP", "null")
        p = _abrir(rellenar(doc.tobytes(), campos={"nombre": "Derecho"}))[0]
        linea = next(li for b in p.get_text("dict")["blocks"] for li in b.get("lines", []) if li["spans"][0]["text"] == "Derecho")
        vista = fitz.Point(linea["dir"]) * p.rotation_matrix - fitz.Point(0, 0) * p.rotation_matrix
        assert tuple(vista) == pytest.approx((1, 0), abs=0.01)

    def test_campos_que_el_autor_dejo_sin_dibujar(self, rellenar):
        doc = fitz.open(stream=_formulario())
        for w in doc[0].widgets():
            if w.field_name in ("nombre", "fija"):
                doc.xref_set_key(w.xref, "AP", "null")
        texto = _abrir(rellenar(doc.tobytes(), campos={"rfc": "X"}))[0].get_text()
        assert "viejo" in texto and "no tocar" in texto

    def test_mismo_campo_en_dos_sitios(self, rellenar):
        doc = fitz.open(stream=_formulario())
        otra = doc.new_page(width=600, height=800).xref
        w = next(w for w in doc[0].widgets() if w.field_name == "nombre").xref
        padre, hermana = doc.get_new_xref(), doc.get_new_xref()
        doc.update_object(hermana, f"<</Type/Annot/Subtype/Widget/F 4/Rect[50 100 200 120]/DA(/Helv 9 Tf 1 0 0 rg)/Parent {padre} 0 R>>")
        doc.update_object(padre, f"<</FT/Tx/T(nombre)/V(viejo)/Kids[{w} 0 R {hermana} 0 R]>>")
        doc.xref_set_key(otra, "Annots", f"[{hermana} 0 R]")
        doc.xref_set_key(w, "T", "null")
        doc.xref_set_key(w, "Parent", f"{padre} 0 R")
        fin = _abrir(rellenar(doc.tobytes(), campos={"nombre": "Repetida"}))
        assert ["Repetida" in p.get_text() for p in fin] == [True, True] and "viejo" not in fin[0].get_text()
        assert fin[1].get_text("dict")["blocks"][0]["lines"][0]["spans"][0]["color"] == 0xFF0000

    @pytest.mark.parametrize("cambios", [
        {"campos": {"no existe": "x"}}, {"campos": {"nombre": ["x"]}}, {"campos": {"nombre": 3}}, {"campos": {"fija": "x"}},
        {"campos": {"acepto": "77"}}, {"campos": {"estado": ["9"]}}, {"campos": {"estado": ["1", "2"]}}, {"campos": {"rfc": "x" * 11}},
        {"campos": []}, {"textos": [{}]}, {"textos": [{"pagina": 9, "x": 0, "y": 0, "tamano": 0.02, "texto": "x"}]},
        {"textos": [{"pagina": 1, "x": 0, "y": 0, "tamano": 5, "texto": "x"}]}, {"textos": "x"},
        {"firmas": [{"pagina": 1, "x": 0, "y": 0, "w": 0.1, "h": 0.1, "imagen": 0}]}, {"palomas": [{"pagina": 1, "x": 0, "y": 0, "w": -1, "h": 0.1}]},
        {"textos": [{"pagina": 1, "x": 0.1, "y": 0.1, "tamano": 0.02, "texto": "\U0001f600"}]},
    ])
    def test_peticiones_malas(self, rellenar, cambios):
        r = rellenar(_formulario(), **cambios)
        assert r.status_code == 400 and r.json()["error"]

    def test_sin_nada_que_hacer(self, rellenar, crear_pdf):
        assert rellenar(crear_pdf(1)).status_code == 400 and rellenar(_formulario(), fijar=False).status_code == 400
        # Fijar uno que ya venia relleno si es algo que hacer.
        doc = _abrir(rellenar(_formulario()))
        assert "viejo" in doc[0].get_text() and not doc.is_form_pdf

    def test_json_roto(self, cliente):
        r = cliente.post("/api/pdf/rellenar", files={"archivo": ("a.pdf", _formulario())}, data={"cambios": "{"})
        assert r.status_code == 400

    def test_formulario_xfa(self, campos, rellenar):
        doc = fitz.open(stream=_formulario())
        x = doc.get_new_xref()
        doc.update_object(x, "<<>>")
        doc.update_stream(x, b"<xdp/>")
        tipo, valor = doc.xref_get_key(doc.pdf_catalog(), "AcroForm")
        doc.xref_set_key(int(valor.split()[0]), "XFA", f"{x} 0 R")
        assert campos(doc.tobytes())["xfa"]
        # Si se quedara, Acrobat ensenaria los datos de antes.
        assert not campos(rellenar(doc.tobytes(), fijar=False, campos={"nombre": "Ana"}).content)["xfa"]


class TestEscribirEncima:
    @pytest.mark.parametrize("giro", [0, 90, 180, 270])
    def test_texto_paloma_y_firma_en_su_sitio(self, rellenar, crear_pdf, giro):
        doc = fitz.open(stream=crear_pdf(2))
        doc[1].set_rotation(giro)
        doc[1].set_cropbox(fitz.Rect(20, 30, 520, 730))
        r = _escribir(rellenar, doc.tobytes(), _png())
        fin = _abrir(r)
        p = fin[1]
        assert p.rotation == giro and "Hermosillo" not in fin[0].get_text()
        w, h = p.rect.width, p.rect.height
        caja = p.search_for("Hermosillo, 5 de mayo")[0] * p.rotation_matrix
        caja.normalize()
        assert caja.x0 / w == pytest.approx(0.1, abs=0.01) and caja.y0 / h == pytest.approx(0.2, abs=0.02)
        assert "Łódź" in p.get_text()
        azul, vacio = _pixel(p, 0.4 * w, 0.75 * h), _pixel(p, 0.4 * w, 0.85 * h)
        assert azul[2] > 120 > azul[0] and vacio == (255, 255, 255)
        pix = p.get_pixmap(alpha=False, colorspace=fitz.csGRAY)
        assert min(pix.pixel(int((0.5 + i / 400) * w), int((0.5 + j / 400) * h))[0] for i in range(20) for j in range(20)) < 90

    def test_firma_en_muchas_paginas_no_engorda(self, rellenar, crear_pdf):
        ruido = Image.effect_noise((500, 200), 90).convert("RGBA")
        buf = io.BytesIO()
        ruido.save(buf, "PNG")
        base = crear_pdf(30)
        r = _firmar(rellenar, base, buf.getvalue(), range(1, 31))
        assert len(_abrir(r)) == 30 and len(r.content) < len(base) + 3 * len(buf.getvalue()) + 200_000

    def test_la_firma_va_encima_del_campo(self, rellenar):
        r = _firmar(rellenar, _formulario(), _png(), [1], x=50 / 600, y=78 / 800, w=250 / 600, h=22 / 800)
        assert _pixel(_abrir(r)[0], 200, 83)[2] > 120 > _pixel(_abrir(r)[0], 200, 83)[0]

    def test_imagen_que_no_lo_es(self, rellenar, crear_pdf):
        r = _firmar(rellenar, crear_pdf(1), b"\x89PNG\r\n\x1a\nbasura", [1])
        assert r.status_code == 400 and "firma" in r.json()["error"]

    def test_conserva_marcadores_y_quita_la_contrasena(self, rellenar, crear_pdf, ajustes):
        doc = fitz.open(stream=crear_pdf(2))
        doc.set_toc([[1, "Uno", 1], [1, "Dos", 2]])
        datos = proteger_pdf(doc.tobytes(), "clave", ajustes)
        fin = _abrir(rellenar(datos, contrasena="clave", textos=[{"pagina": 1, "x": 0.1, "y": 0.1, "tamano": 0.02, "texto": "hola"}]))
        assert [t[1] for t in fin.get_toc()] == ["Uno", "Dos"] and "hola" in fin[0].get_text() and not fin.needs_pass

    def test_nombre_y_procesos_de_verdad(self, cliente_real):
        r = cliente_real.post("/api/pdf/rellenar", files={"archivo": ("mi hoja.pdf", _formulario())}, data={"cambios": json.dumps({"campos": {"nombre": "Ana"}})})
        assert r.status_code == 200 and "rellenado" in r.headers["content-disposition"]
