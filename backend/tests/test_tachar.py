"""Tachar: lo marcado tiene que desaparecer del archivo, no solo de la vista."""

import io
import json

import fitz
import pytest
from PIL import Image, ImageDraw
from pypdf import PdfReader
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

from app.servicios import tachar
from app.utilidades.errores import ArchivoInvalido


def _crudo(datos: bytes) -> bytes:
    """Todo lo que lleva el archivo, descomprimido y con las capas a la vista."""
    doc = fitz.open(stream=datos, filetype="pdf")
    partes = [str(doc.metadata).encode()]
    for x in range(1, doc.xref_length()):
        objeto = doc.xref_object(x)
        partes.append(objeto.encode("utf-8", "replace"))
        if doc.xref_is_stream(x):
            partes.append(doc.xref_stream(x) or b"")
    doc.xref_set_key(doc.pdf_catalog(), "OCProperties", "null")
    doc = fitz.open(stream=doc.tobytes(), filetype="pdf")
    partes += [p.get_text().encode() for p in doc]
    return b"\n".join(partes)


def _textos(datos: bytes) -> list[str]:
    return [p.get_text() for p in fitz.open(stream=datos, filetype="pdf")]


def _zona(datos: bytes, texto: str, pagina: int = 1) -> list[float]:
    """[pagina, x, y, ancho, alto] de un texto, en partes de la hoja como se ve."""
    p = fitz.open(stream=datos, filetype="pdf")[pagina - 1]
    r = p.search_for(texto)[0] * p.rotation_matrix
    r.normalize()
    return [pagina, r.x0 / p.rect.width, r.y0 / p.rect.height, r.width / p.rect.width, r.height / p.rect.height]


def _pdf(*lineas, giro=0, recorte=None, paginas=1) -> bytes:
    doc = fitz.open()
    for _ in range(paginas):
        p = doc.new_page(width=595, height=842)
        for i, linea in enumerate(lineas):
            p.insert_text((72, 300 + 20 * i), linea, fontsize=12)
        if recorte:
            p.set_cropbox(fitz.Rect(recorte))
        p.set_rotation(giro)
    return doc.tobytes()


@pytest.fixture
def pedir(cliente):
    def _pedir(datos, zonas=(), palabras=(), **mas):
        marcas = {"zonas": [list(z) for z in zonas], "palabras": [{"texto": p, "dentro": False} if isinstance(p, str) else p for p in palabras]}
        return cliente.post(
            "/api/pdf/tachar",
            files={"archivo": ("caso.pdf", datos, "application/pdf")},
            data={"marcas": json.dumps(marcas), **mas},
        )

    return _pedir


@pytest.mark.parametrize("giro", [0, 90, 180, 270])
def test_unidad_mayor(pedir, buscar, giro):
    """/UserUnit en una hoja girada: ni la busqueda ni la zona se van a otro sitio."""
    doc = fitz.open(stream=_pdf("Ana Ruiz vive aqui", "Pedro Sosa tambien"), filetype="pdf")
    doc.xref_set_key(doc[0].xref, "UserUnit", "2")
    doc[0].set_rotation(giro)
    datos = doc.tobytes()
    zonas = buscar(datos, "Ana Ruiz")["zonas"]
    sin_unidad = buscar(_pdf("Ana Ruiz vive aqui", "Pedro Sosa tambien", giro=giro), "Ana Ruiz")["zonas"]
    assert zonas[0] == pytest.approx(sin_unidad[0], abs=1e-3)
    r = pedir(datos, zonas=zonas)
    assert r.status_code == 200, r.text
    assert "".join(_textos(r.content)).split() == "vive aqui Pedro Sosa tambien".split()


@pytest.fixture
def buscar(cliente):
    def _buscar(datos, texto, **mas):
        r = cliente.post("/api/pdf/buscar-texto", files={"archivo": ("caso.pdf", datos, "application/pdf")}, data={"texto": texto, **mas})
        assert r.status_code == 200, r.text
        return r.json()

    return _buscar


class TestPaginasEnGrande:
    def test_da_un_grupo_de_paginas_desde_la_pedida(self, cliente, crear_pdf):
        r = cliente.post("/api/pdf/paginas", files={"archivo": ("a.pdf", crear_pdf(8), "application/pdf")}, data={"desde": 6})
        datos = r.json()
        assert datos["numero_paginas"] == 8
        assert [p["pagina"] for p in datos["paginas"]] == [6, 7, 8]
        assert datos["paginas"][0]["ancho"] >= 900
        assert datos["paginas"][0]["imagen"].startswith("data:image/jpeg;base64,")

    def test_como_mucho_cinco(self, cliente, crear_pdf):
        r = cliente.post("/api/pdf/paginas", files={"archivo": ("a.pdf", crear_pdf(8), "application/pdf")})
        assert [p["pagina"] for p in r.json()["paginas"]] == [1, 2, 3, 4, 5]

    def test_una_hoja_enorme_no_da_una_imagen_enorme(self, cliente, crear_pdf):
        r = cliente.post("/api/pdf/paginas", files={"archivo": ("a.pdf", crear_pdf(1, (8000, 300)), "application/pdf")})
        assert r.json()["paginas"][0]["ancho"] <= 1600

    def test_pide_la_contrasena(self, cliente, crear_pdf_cifrado):
        r = cliente.post("/api/pdf/paginas", files={"archivo": ("a.pdf", crear_pdf_cifrado(), "application/pdf")})
        assert r.status_code == 422 and "protegido con contraseña" in r.json()["error"]


class TestBuscar:
    def test_sin_tildes_ni_mayusculas_y_palabras_completas(self, buscar):
        r = buscar(_pdf("PÉREZ y Perez, no Perezoso"), "perez")
        assert len(r["zonas"]) == 2
        assert r["dentro"] == 1  # Perezoso

    def test_tambien_dentro_de_otras(self, buscar):
        assert len(buscar(_pdf("Perez Perezoso"), "perez", dentro="true")["zonas"]) == 2

    def test_varias_palabras_en_dos_renglones(self, buscar):
        r = buscar(_pdf("firma Juan", "Perez hoy"), "juan perez")
        assert r["veces"] == 1 and len(r["zonas"]) == 2

    @pytest.mark.parametrize("giro", [0, 90, 180, 270])
    def test_la_zona_cae_donde_se_ve(self, buscar, giro):
        datos = _pdf("dato SECRETO fin", giro=giro, recorte=(50, 100, 500, 700))
        zona = buscar(datos, "secreto")["zonas"][0]
        assert zona == pytest.approx(_zona(datos, "SECRETO"), abs=0.02)

    def test_dice_que_paginas_son_solo_imagen(self, buscar, crear_imagen):
        doc = fitz.open(stream=_pdf("hola"))
        doc.new_page().insert_image(fitz.Rect(0, 0, 500, 500), stream=crear_imagen())
        assert buscar(doc.tobytes(), "hola")["sin_texto"] == [2]

    def test_texto_vacio(self, cliente):
        r = cliente.post("/api/pdf/buscar-texto", files={"archivo": ("a.pdf", _pdf("x"), "application/pdf")}, data={"texto": "  "})
        assert r.status_code in (400, 422)


class TestTacharZonas:
    @pytest.mark.parametrize("giro", [0, 90, 180, 270])
    def test_borra_lo_marcado_y_solo_eso(self, pedir, giro):
        datos = _pdf("antes SECRETO despues", "otra linea", giro=giro, recorte=(50, 100, 500, 700))
        r = pedir(datos, [_zona(datos, "SECRETO")])
        assert r.status_code == 200, r.text
        assert b"SECRETO" not in _crudo(r.content)
        texto = _textos(r.content)[0]
        assert "antes" in texto and "despues" in texto and "otra linea" in texto
        antes, despues = fitz.open(stream=datos)[0], fitz.open(stream=r.content)[0]
        assert (despues.rotation, despues.rect, despues.cropbox) == (antes.rotation, antes.rect, antes.cropbox)

    @pytest.mark.parametrize("giro", [0, 90, 180, 270])
    def test_se_ve_negro_justo_donde_estaba(self, pedir, buscar, giro):
        # La zona se mide en la hoja dibujada, sin fiarse de las coordenadas.
        datos = _pdf("SECRETO", giro=giro, recorte=(50, 100, 500, 700))
        pix = fitz.open(stream=datos)[0].get_pixmap()
        tinta = [(x, y) for x in range(pix.width) for y in range(pix.height) if pix.pixel(x, y)[0] < 128]
        x0, x1 = min(x for x, _ in tinta), max(x for x, _ in tinta) + 1
        y0, y1 = min(y for _, y in tinta), max(y for _, y in tinta) + 1
        zona = [1, x0 / pix.width, y0 / pix.height, (x1 - x0) / pix.width, (y1 - y0) / pix.height]
        hallada = buscar(datos, "SECRETO")["zonas"][0]
        assert hallada == pytest.approx(zona, abs=0.012)
        r = pedir(datos, [zona])
        assert r.status_code == 200, r.text
        assert b"SECRETO" not in _crudo(r.content)
        fin = fitz.open(stream=r.content)[0].get_pixmap()
        assert all(fin.pixel(x, y) == (0, 0, 0) for x in range(x0, x1) for y in range(y0, y1))

    def test_rozar_el_renglon_vecino_no_lo_borra(self, pedir):
        doc = fitz.open()
        p = doc.new_page(width=600, height=800)
        p.insert_text((72, 100), "vecina de arriba", fontsize=12)
        p.insert_text((72, 112), "SECRETO", fontsize=12)
        p.insert_text((72, 124), "vecina de abajo", fontsize=12)
        r = pedir(doc.tobytes(), [[1, 60 / 600, 101.5 / 800, 200 / 600, 14 / 800]])
        texto = _textos(r.content)[0]
        assert "SECRETO" not in texto and "vecina de arriba" in texto and "vecina de abajo" in texto

    def test_borra_los_pixeles_y_la_transparencia(self, pedir):
        firma = Image.new("RGBA", (400, 200), (0, 0, 0, 0))
        ImageDraw.Draw(firma).line((0, 0, 400, 200), fill=(0, 0, 0, 255), width=9)
        buf = io.BytesIO()
        firma.save(buf, "PNG")
        doc = fitz.open()
        p = doc.new_page(width=600, height=800)
        p.insert_image(fitz.Rect(100, 100, 500, 300), stream=buf.getvalue())
        r = pedir(doc.tobytes(), [[1, 100 / 600, 100 / 800, 200 / 600, 200 / 800]])
        fin = fitz.open(stream=r.content)
        (xref, smask, *_), = fin[0].get_images()
        for x in (xref, smask):
            pix = fitz.Pixmap(fin, x)
            izquierda = {pix.pixel(a, b) for a in range(0, 190, 5) for b in range(0, 200, 5)}
            assert len(izquierda) == 1
        assert len({fitz.Pixmap(fin, smask).pixel(a, b) for a in range(210, 400, 3) for b in range(200)}) > 1

    def test_la_imagen_repetida_en_otra_pagina_sigue_entera(self, pedir):
        img = Image.effect_noise((200, 200), 80).convert("RGB")
        buf = io.BytesIO()
        img.save(buf, "PNG")
        doc = fitz.open()
        x = doc.new_page(width=600, height=800).insert_image(fitz.Rect(100, 100, 300, 300), stream=buf.getvalue())
        doc.new_page(width=600, height=800).insert_image(fitz.Rect(100, 100, 300, 300), xref=x)
        r = pedir(doc.tobytes(), [[1, 100 / 600, 100 / 800, 200 / 600, 200 / 800]])
        antes, despues = fitz.open(stream=doc.tobytes())[1].get_pixmap(), fitz.open(stream=r.content)[1].get_pixmap()
        assert antes.samples == despues.samples

    def test_borra_una_firma_dibujada_aunque_sobresalga(self, pedir):
        doc = fitz.open()
        p = doc.new_page(width=600, height=800)
        p.draw_rect(fitz.Rect(90, 90, 400, 200), fill=(0.8, 0.9, 1), color=None)
        p.draw_bezier((100, 100), (150, 160), (250, 60), (380, 190))
        r = pedir(doc.tobytes(), [[1, 95 / 600, 95 / 800, 200 / 600, 100 / 800]])
        dibujos = fitz.open(stream=r.content)[0].get_drawings()
        assert not any(i[0] == "c" for d in dibujos for i in d["items"])

    def test_marcar_una_celda_no_quita_la_tabla(self, pedir):
        doc = fitz.open()
        p = doc.new_page(width=600, height=800)
        p.draw_rect(fitz.Rect(50, 90, 550, 120), fill=(0.1, 0.2, 0.6), color=None)
        p.insert_text((60, 110), "SECRETO", color=(1, 1, 1))
        p.insert_text((300, 110), "Importe", color=(1, 1, 1))
        r = pedir(doc.tobytes(), [[1, 55 / 600, 92 / 800, 100 / 600, 26 / 800]])
        pix = fitz.open(stream=r.content)[0].get_pixmap()
        assert pix.pixel(500, 100)[0] < 120  # el fondo azul sigue

    def test_quita_campos_notas_y_enlaces_tocados(self, pedir):
        buf = io.BytesIO()
        c = canvas.Canvas(buf, pagesize=(600, 800))
        c.acroForm.textfield(name="rfc", value="SECRETO", x=72, y=600, width=200, height=20)
        c.acroForm.textfield(name="otro", value="visible", x=72, y=500, width=200, height=20)
        c.linkURL("https://ejemplo.com/SECRETO", (72, 600, 272, 620))
        c.showPage()
        c.save()
        doc = fitz.open(stream=buf.getvalue())
        doc[0].add_text_annot((80, 185), "nota SECRETO")
        r = pedir(doc.tobytes(), [[1, 60 / 600, 175 / 800, 250 / 600, 40 / 800]])
        assert b"SECRETO" not in _crudo(r.content)
        assert [(w.field_name, w.field_value) for w in fitz.open(stream=r.content)[0].widgets()] == [("otro", "visible")]

    def test_opciones_de_un_grupo_tachado(self, pedir):
        buf = io.BytesIO()
        c = canvas.Canvas(buf, pagesize=(600, 800))
        c.acroForm.radio(name="grupo", value="SECRETO", selected=True, x=72, y=600)
        c.acroForm.radio(name="grupo", value="b", x=172, y=600)
        c.showPage()
        c.save()
        r = pedir(buf.getvalue(), [[1, 65 / 600, 170 / 800, 40 / 600, 40 / 800]])
        assert b"SECRETO" not in _crudo(r.content)

    def test_no_queda_el_texto_alternativo(self, pedir):
        doc = fitz.open()
        p = doc.new_page(width=600, height=800)
        p.insert_text((72, 100), "visto")
        x = p.get_contents()[0]
        doc.update_stream(x, b"/Span <</ActualText (SEC\\)RETO) /MCID 0>> BDC " + doc.xref_stream(x) + b" EMC")
        r = pedir(doc.tobytes(), [[1, 60 / 600, 80 / 800, 200 / 600, 30 / 800]])
        assert b"RETO" not in _crudo(r.content)

    def test_no_quedan_adjuntos_ni_datos_ocultos(self, pedir):
        doc = fitz.open(stream=_pdf("SECRETO"))
        doc.embfile_add("original.txt", b"SECRETO")
        doc.set_xml_metadata("<x>SECRETO</x>")
        datos = doc.tobytes()
        r = pedir(datos, [_zona(datos, "SECRETO")])
        assert b"SECRETO" not in _crudo(r.content)

    def test_no_queda_la_version_anterior_del_archivo(self, pedir, tmp_path):
        ruta = tmp_path / "a.pdf"
        ruta.write_bytes(_pdf("SECRETO"))
        doc = fitz.open(ruta)
        doc[0].insert_text((72, 500), "anadido")
        doc.saveIncr()
        doc.close()
        datos = ruta.read_bytes()
        r = pedir(datos, [_zona(datos, "SECRETO")])
        assert r.content.count(b"%%EOF") == 1 and b"SECRETO" not in _crudo(r.content)

    def test_tachado_pendiente_de_otro_programa_no_se_aplica(self, pedir):
        doc = fitz.open(stream=_pdf("SECRETO", "conservar"))
        p = doc[0]
        p.add_redact_annot(p.search_for("conservar")[0])
        datos = doc.tobytes()
        assert "conservar" in _textos(pedir(datos, [_zona(datos, "SECRETO")]).content)[0]

    def test_conserva_marcadores_y_enlaces(self, pedir):
        doc = fitz.open(stream=_pdf("SECRETO", paginas=2))
        doc.set_toc([[1, "Uno", 1], [1, "Dos", 2]])
        datos = doc.tobytes()
        fin = fitz.open(stream=pedir(datos, [_zona(datos, "SECRETO")]).content)
        assert [t[:3] for t in fin.get_toc()] == [[1, "Uno", 1], [1, "Dos", 2]]
        assert "SECRETO" in fin[1].get_text()  # solo se marco la primera

    def test_con_contrasena(self, pedir, ajustes):
        from app.servicios.proteger import proteger_pdf

        datos = _pdf("SECRETO")
        r = pedir(proteger_pdf(datos, "abc", ajustes), [_zona(datos, "SECRETO")], contrasena="abc")
        assert r.status_code == 200 and b"SECRETO" not in _crudo(r.content)

    def test_marcas_que_no_valen(self, pedir, cliente):
        datos = _pdf("x")
        assert pedir(datos).status_code == 400
        assert pedir(datos, [[2, 0.1, 0.1, 0.1, 0.1]]).status_code == 400
        assert pedir(datos, [[1, 0.1, 0.1, 0, 0.1]]).status_code == 400
        assert pedir(datos, [[1, "a", 0.1, 0.1, 0.1]]).status_code == 400
        for malo in ("no es json", "[]", '{"zonas": 3}', '{"zonas": [[1, NaN, 0, 1, 1]]}'):
            r = cliente.post("/api/pdf/tachar", files={"archivo": ("a.pdf", datos, "application/pdf")}, data={"marcas": malo})
            assert r.status_code == 400, malo


class TestCasosRaros:
    def test_hoja_con_otra_unidad(self, pedir):
        doc = fitz.open(stream=_pdf("SECRETO", "vecino"))
        doc.xref_set_key(doc.page_xref(0), "UserUnit", "2")
        datos = doc.tobytes()
        pix = fitz.open(stream=datos)[0].get_pixmap()
        zona = _zona(datos, "SECRETO")
        fin = fitz.open(stream=pedir(datos, [zona]).content)[0]
        assert "SECRETO" not in fin.get_text() and "vecino" in fin.get_text()
        nuevo = fin.get_pixmap()
        assert (nuevo.width, nuevo.height) == (pix.width, pix.height)
        negros = [x for x in range(nuevo.width) if nuevo.pixel(x, int((zona[2] + zona[4] / 2) * nuevo.height)) == (0, 0, 0)]
        assert min(negros) / nuevo.width == pytest.approx(zona[1], abs=0.01)
        assert max(negros) / nuevo.width == pytest.approx(zona[1] + zona[3], abs=0.01)

    def test_dos_paginas_con_el_mismo_contenido(self, pedir):
        doc = fitz.open(stream=_pdf("SECRETO", paginas=2))
        doc.xref_set_key(doc.page_xref(1), "Contents", doc.xref_get_key(doc.page_xref(0), "Contents")[1])
        datos = doc.tobytes()
        textos = _textos(pedir(datos, [_zona(datos, "SECRETO")]).content)
        assert "SECRETO" not in textos[0] and "SECRETO" in textos[1]

    def test_foto_jpeg_en_escala_de_grises_y_en_blanco_y_negro(self, pedir):
        for modo, fmt in (("RGB", "JPEG"), ("L", "JPEG"), ("1", "PNG"), ("CMYK", "JPEG")):
            buf = io.BytesIO()
            Image.effect_noise((300, 300), 90).convert(modo).save(buf, fmt)
            doc = fitz.open()
            doc.new_page(width=600, height=800).insert_image(fitz.Rect(100, 100, 400, 400), stream=buf.getvalue())
            r = pedir(doc.tobytes(), [[1, 0.25, 0.2, 0.2, 0.1]])
            assert r.status_code == 200, (modo, r.text)

    def test_texto_inclinado(self, pedir):
        doc = fitz.open()
        p = doc.new_page(width=600, height=800)
        p.insert_text((100, 300), "SECRETO", morph=(fitz.Point(100, 300), fitz.Matrix(30)))
        r = pedir(doc.tobytes(), palabras=["SECRETO"])
        assert r.status_code == 200 and b"SECRETO" not in _crudo(r.content)

    def test_texto_invisible_de_un_escaneo_con_ocr(self, pedir, crear_imagen):
        doc = fitz.open()
        p = doc.new_page(width=600, height=800)
        p.insert_image(p.rect, stream=crear_imagen())
        p.insert_text((100, 300), "SECRETO oculto", render_mode=3)
        datos = doc.tobytes()
        r = pedir(datos, [_zona(datos, "SECRETO")])
        assert r.status_code == 200 and b"SECRETO" not in _crudo(r.content) and "oculto" in _textos(r.content)[0]

    def test_con_procesos_de_verdad(self, cliente_real):
        datos = _pdf("SECRETO")
        marcas = json.dumps({"zonas": [_zona(datos, "SECRETO")]})
        r = cliente_real.post("/api/pdf/tachar", files={"archivo": ("caso.pdf", datos, "application/pdf")}, data={"marcas": marcas})
        assert r.status_code == 200 and "caso_tachado.pdf" in r.headers["content-disposition"]


class TestTacharPalabras:
    def test_desaparece_de_todo_el_archivo(self, pedir):
        buf = io.BytesIO()
        c = canvas.Canvas(buf, pagesize=(600, 800))
        c.setTitle("Caso Secreto 12")
        c.setAuthor("Ana")
        c.bookmarkPage("p")
        c.addOutlineEntry("Sobre SECRETO", "p")
        c.drawString(72, 700, "uno SECRETO dos")
        c.acroForm.textfield(name="a", value="es secreto", tooltip="pon SECRETO", x=72, y=600, width=200, height=20)
        c.linkURL("https://ejemplo.com/?q=SECRETO", (72, 300, 172, 320))
        c.showPage()
        c.save()
        doc = fitz.open(stream=buf.getvalue())
        doc[0].add_text_annot((400, 400), "nota: SECRETO")
        r = pedir(doc.tobytes(), palabras=["secreto"])
        assert r.status_code == 200, r.text
        assert b"secreto" not in _crudo(r.content).lower()
        fin = fitz.open(stream=r.content)
        assert fin.metadata["author"] == "Ana" and "Caso" in fin.metadata["title"]
        assert "uno" in fin[0].get_text() and "dos" in fin[0].get_text()

    def test_tambien_en_capas_ocultas_y_fuera_del_recorte(self, pedir):
        doc = fitz.open()
        p = doc.new_page(width=600, height=800)
        p.insert_text((72, 100), "SECRETO visible", fontsize=12)
        p.insert_text((72, 300), "SECRETO capa", fontsize=12, oc=doc.add_ocg("capa", on=False))
        p.insert_text((72, 700), "SECRETO fuera", fontsize=12)
        p.set_cropbox(fitz.Rect(0, 0, 600, 600))
        r = pedir(doc.tobytes(), palabras=["SECRETO"])
        crudo = _crudo(r.content)
        assert b"SECRETO" not in crudo
        fin = fitz.open(stream=r.content)
        assert fin[0].cropbox == fitz.Rect(0, 0, 600, 600)
        fin[0].set_cropbox(fin[0].mediabox)
        assert "fuera" in fitz.open(stream=fin.tobytes())[0].get_text()

    def test_no_toca_las_palabras_que_solo_la_contienen(self, pedir):
        r = pedir(_pdf("Ana manana"), palabras=["ana"])
        assert _textos(r.content)[0].split() == ["manana"]

    def test_titulo_que_solo_la_contiene(self, pedir):
        doc = fitz.open(stream=_pdf("Ana"))
        doc.set_metadata({"title": "Semana de Ana"})
        assert fitz.open(stream=pedir(doc.tobytes(), palabras=["Ana"]).content).metadata["title"] == "Semana de"


class TestComprobacionFinal:
    def test_si_queda_algo_no_se_entrega(self, pedir, monkeypatch):
        datos = _pdf("SECRETO")
        monkeypatch.setattr(tachar, "_borrar", lambda *a, **k: None)
        for r in (pedir(datos, [_zona(datos, "SECRETO")]), pedir(datos, palabras=["SECRETO"])):
            assert r.status_code == 422
            assert "SECRETO" not in r.json()["error"]

    def test_si_queda_en_una_imagen_tampoco(self, pedir, monkeypatch):
        img = Image.effect_noise((200, 200), 80).convert("RGB")
        buf = io.BytesIO()
        img.save(buf, "PNG")
        doc = fitz.open()
        doc.new_page(width=600, height=800).insert_image(fitz.Rect(100, 100, 300, 300), stream=buf.getvalue())
        monkeypatch.setattr(tachar, "_borrar", lambda *a, **k: None)
        assert pedir(doc.tobytes(), [[1, 0.2, 0.15, 0.2, 0.1]]).status_code == 422


# --------------------------------------------------------------------------
# Lo que encontro la revision
# --------------------------------------------------------------------------
def _ruido(lado=120) -> bytes:
    buf = io.BytesIO()
    Image.effect_noise((lado, lado), 90).convert("RGB").save(buf, "PNG")
    return buf.getvalue()


def _objeto(doc, texto: str, datos: bytes | None = None) -> int:
    x = doc.get_new_xref()
    doc.update_object(x, texto)
    if datos is not None:
        doc.update_stream(x, datos)
    return x


def _recurso(doc, xref_pagina: int, clave: str, valor: str) -> None:
    tipo, recursos = doc.xref_get_key(xref_pagina, "Resources")
    if tipo == "xref":
        doc.xref_set_key(int(recursos.split()[0]), clave, valor)
    else:
        doc.xref_set_key(xref_pagina, f"Resources/{clave}", valor)


def _formulario_reportlab(*campos) -> fitz.Document:
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=(600, 800))
    for nombre, valor, y in campos:
        c.acroForm.textfield(name=nombre, value=valor, x=72, y=y, width=200, height=20)
    c.showPage()
    c.save()
    return fitz.open(stream=buf.getvalue())


_ZONA_CAMPO = [1, 60 / 600, 175 / 800, 250 / 600, 40 / 800]  # sobre un campo en y=600


class TestNoQuedaElOriginal:
    @pytest.mark.parametrize("heredados", [False, True])
    def test_recursos_compartidos(self, pedir, heredados):
        interior = fitz.open()
        q = interior.new_page(width=600, height=800)
        q.insert_text((72, 100), "SECRETO")
        doc = fitz.open()
        p = doc.new_page(width=600, height=800)
        p.show_pdf_page(p.rect, interior, 0)
        p.insert_image(fitz.Rect(100, 300, 220, 420), stream=_ruido())
        doc.new_page(width=600, height=800).insert_text((72, 100), "dos")
        a, b = doc.page_xref(0), doc.page_xref(1)
        recursos = doc.xref_get_key(a, "Resources")[1]
        if heredados:
            arbol = int(doc.xref_get_key(a, "Parent")[1].split()[0])
            doc.xref_set_key(arbol, "Resources", recursos)
            doc.xref_set_key(a, "Resources", "null")
        doc.xref_set_key(b, "Resources", "null" if heredados else recursos)
        datos = doc.tobytes()
        original = fitz.Pixmap(doc, doc[0].get_images()[0][0]).samples
        r = pedir(datos, [[1, 60 / 600, 80 / 800, 200 / 600, 30 / 800], [1, 110 / 600, 310 / 800, 90 / 600, 90 / 800]])
        assert r.status_code == 200, r.text
        assert b"SECRETO" not in _crudo(r.content)
        fin = fitz.open(stream=r.content)
        for x in range(1, fin.xref_length()):
            if fin.xref_get_key(x, "Subtype")[1] == "/Image":
                assert fitz.Pixmap(fin, x).samples != original

    @pytest.mark.parametrize("quien", ["OBJR", "MCR", "DR", "Type3", "trama", "sello"])
    def test_original_al_que_apunta_otra_cosa(self, pedir, quien):
        doc = fitz.open(stream=_pdf("vecino"))
        p = doc[0].xref
        tipo, recursos = doc.xref_get_key(p, "Resources")
        x = _objeto(doc, f"<</Type/XObject/Subtype/Form/BBox[0 0 600 800]/Resources {recursos}>>", b"BT /helv 12 Tf 72 700 Td (SECRETO) Tj ET")
        res = _objeto(doc, f"<</Font {doc.xref_get_key(int(recursos.split()[0]), 'Font')[1] if tipo == 'xref' else doc.xref_get_key(p, 'Resources/Font')[1]}/XObject<</X {x} 0 R>>>>")
        doc.xref_set_key(p, "Resources", f"{res} 0 R")
        c = doc[0].get_contents()[0]
        doc.update_stream(c, doc.xref_stream(c) + b" /X Do")
        raiz = doc.pdf_catalog()
        if quien in ("OBJR", "MCR"):
            que = f"<</Type/OBJR/Obj {x} 0 R>>" if quien == "OBJR" else f"<</Type/MCR/MCID 0/Pg {p} 0 R/Stm {x} 0 R>>"
            arbol = _objeto(doc, "<</Type/StructTreeRoot>>")
            elem = _objeto(doc, f"<</Type/StructElem/S/P/P {arbol} 0 R/K {que}>>")
            doc.xref_set_key(arbol, "K", f"[{elem} 0 R]")
            doc.xref_set_key(raiz, "StructTreeRoot", f"{arbol} 0 R")
        elif quien == "DR":
            doc.xref_set_key(raiz, "AcroForm", f"<</Fields[]/DR {res} 0 R>>")
        elif quien == "Type3":
            letra = _objeto(doc, "<<>>", b"600 0 0 0 500 500 d1 0 0 500 500 re f")
            f = _objeto(doc, f"<</Type/Font/Subtype/Type3/FontBBox[0 0 500 500]/FontMatrix[.001 0 0 .001 0 0]/CharProcs<</A {letra} 0 R>>/Encoding<</Differences[65/A]>>/FirstChar 65/LastChar 65/Widths[600]/Resources {res} 0 R>>")
            doc.xref_set_key(res, "Font/T3", f"{f} 0 R")
        elif quien == "trama":
            t = _objeto(doc, f"<</Type/Pattern/PatternType 1/PaintType 1/TilingType 1/BBox[0 0 9 9]/XStep 9/YStep 9/Resources {res} 0 R>>", b"0 0 4 4 re f")
            doc.xref_set_key(res, "Pattern", f"<</T {t} 0 R>>")
        else:
            ap = _objeto(doc, f"<</Type/XObject/Subtype/Form/BBox[0 0 50 50]/Resources {res} 0 R>>", b"0 0 40 40 re f")
            sello = _objeto(doc, f"<</Type/Annot/Subtype/Stamp/F 4/Rect[400 100 450 150]/AP<</N {ap} 0 R>>>>")
            doc.xref_set_key(p, "Annots", f"[{sello} 0 R]")
        datos = doc.tobytes()
        r = pedir(datos, [_zona(datos, "SECRETO")])
        assert r.status_code == 422 or b"SECRETO" not in _crudo(r.content)
        assert r.status_code == 200, r.text

    def test_membrete_compartido_y_type3_sin_recursos(self, pedir):
        doc = fitz.open(stream=_pdf("SECRETO", paginas=2))
        x = _objeto(doc, "<</Type/XObject/Subtype/Form/BBox[0 0 600 800]>>", b"0 0 1 rg 100 100 200 200 re f")
        letra = _objeto(doc, "<<>>", b"600 0 0 0 500 500 d1 0 0 500 500 re f")
        f = _objeto(doc, f"<</Type/Font/Subtype/Type3/FontBBox[0 0 500 500]/FontMatrix[.001 0 0 .001 0 0]/CharProcs<</A {letra} 0 R>>/Encoding<</Differences[65/A]>>/FirstChar 65/LastChar 65/Widths[600]>>")
        for i in (0, 1):
            _recurso(doc, doc.page_xref(i), "XObject", f"<</Fondo {x} 0 R>>")
            c = doc[i].get_contents()[0]
            doc.update_stream(c, doc.xref_stream(c) + b" q /Fondo Do Q" + (b" BT /T3 20 Tf 72 100 Td (A) Tj ET" if i else b""))
        fuentes = f"<</helv {doc[0].get_fonts()[0][0]} 0 R/T3 {f} 0 R>>"
        _recurso(doc, doc.page_xref(1), "Font", fuentes)
        datos = doc.tobytes()
        r = pedir(datos, [_zona(datos, "SECRETO")])
        assert r.status_code == 200, r.text
        assert fitz.open(stream=r.content)[1].get_pixmap().pixel(200, 642) == (0, 0, 255)

    def test_adjunto_en_contenido_multimedia(self, pedir):
        doc = fitz.open(stream=_pdf("SECRETO"))
        adj = _objeto(doc, "<</Type/EmbeddedFile>>", b"SECRETO adjunto")
        nota = _objeto(doc, f"<</Type/Annot/Subtype/Screen/Rect[300 100 400 200]/A<</S/Rendition/R<</S/MR/C<</S/MCD/D<</Type/Filespec/F(a.mp4)/EF<</F {adj} 0 R>>>>>>>>>>>>")
        doc.xref_set_key(doc.page_xref(0), "Annots", f"[{nota} 0 R]")
        datos = doc.tobytes()
        assert b"SECRETO" not in _crudo(pedir(datos, [_zona(datos, "SECRETO")]).content)

    def test_formulario_en_la_lista_sin_dibujar(self, pedir):
        doc = fitz.open(stream=_pdf("SECRETO visible"))
        fuente = doc.xref_get_key(doc.page_xref(0), "Resources")[1]
        x = _objeto(doc, f"<</Type/XObject/Subtype/Form/BBox[0 0 600 800]/Resources {fuente}>>", b"BT /helv 12 Tf 72 700 Td (SECRETO) Tj ET")
        _recurso(doc, doc.page_xref(0), "XObject", f"<</Sobra {x} 0 R>>")
        r = pedir(doc.tobytes(), palabras=["SECRETO"])
        assert r.status_code == 200 and b"SECRETO" not in _crudo(r.content)

    @pytest.mark.parametrize("por_palabra", [False, True])
    def test_campo_al_que_apunta_la_estructura(self, pedir, por_palabra):
        doc = _formulario_reportlab(("rfc", "SECRETO", 600), ("otro", "visible", 500))
        campo = next(w.xref for w in doc[0].widgets() if w.field_name == "rfc")
        obj = _objeto(doc, f"<</Type/OBJR/Obj {campo} 0 R>>")
        raiz = _objeto(doc, "<</Type/StructTreeRoot>>")
        elem = _objeto(doc, f"<</Type/StructElem/S/Form/P {raiz} 0 R/K {obj} 0 R>>")
        doc.xref_set_key(raiz, "K", f"[{elem} 0 R]")
        doc.xref_set_key(doc.pdf_catalog(), "StructTreeRoot", f"{raiz} 0 R")
        r = pedir(doc.tobytes(), palabras=["SECRETO"]) if por_palabra else pedir(doc.tobytes(), [_ZONA_CAMPO])
        assert r.status_code == 200, r.text
        assert b"SECRETO" not in _crudo(r.content)
        assert [w.field_value for w in fitz.open(stream=r.content)[0].widgets()] == ["visible"]

    def test_campo_con_otra_parte_que_no_esta_en_ninguna_pagina(self, pedir):
        doc = _formulario_reportlab(("rfc", "SECRETO", 600))
        w = next(doc[0].widgets()).xref
        padre = doc.get_new_xref()
        oculta = _objeto(doc, f"<</Type/Annot/Subtype/Widget/F 2/Rect[0 0 9 9]/Parent {padre} 0 R>>")
        doc.update_object(padre, f"<</FT/Tx/T(rfc)/V(SECRETO)/Kids[{w} 0 R {oculta} 0 R]>>")
        for clave in ("T", "FT", "V"):
            doc.xref_set_key(w, clave, "null")
        doc.xref_set_key(w, "Parent", f"{padre} 0 R")
        formulario = int(doc.xref_get_key(doc.pdf_catalog(), "AcroForm")[1].split()[0])
        doc.xref_set_key(formulario, "Fields", f"[{padre} 0 R]")
        r = pedir(doc.tobytes(), [_ZONA_CAMPO])
        assert r.status_code == 200 and b"SECRETO" not in _crudo(r.content)

    def test_campo_con_otra_parte_oculta_en_otra_pagina(self, pedir):
        doc = _formulario_reportlab(("rfc", "SECRETO", 600))
        otra = doc.new_page(width=600, height=800).xref
        w = next(doc[0].widgets()).xref
        padre = doc.get_new_xref()
        oculta = _objeto(doc, f"<</Type/Annot/Subtype/Widget/F 2/Rect[0 0 9 9]/Parent {padre} 0 R>>")
        doc.xref_set_key(otra, "Annots", f"[{oculta} 0 R]")
        doc.update_object(padre, f"<</FT/Tx/T(rfc)/V(SECRETO)/Kids[{w} 0 R {oculta} 0 R]>>")
        for clave in ("T", "FT", "V"):
            doc.xref_set_key(w, clave, "null")
        doc.xref_set_key(w, "Parent", f"{padre} 0 R")
        formulario = int(doc.xref_get_key(doc.pdf_catalog(), "AcroForm")[1].split()[0])
        doc.xref_set_key(formulario, "Fields", f"[{padre} 0 R]")
        r = pedir(doc.tobytes(), [_ZONA_CAMPO])
        assert r.status_code == 200 and b"SECRETO" not in _crudo(r.content)

    def test_pagina_repetida_en_el_documento(self, pedir):
        doc = fitz.open(stream=_pdf("SECRETO", paginas=2))
        arbol = int(doc.xref_get_key(doc.page_xref(0), "Parent")[1].split()[0])
        doc.xref_set_key(arbol, "Kids", f"[{doc.page_xref(0)} 0 R {doc.page_xref(0)} 0 R]")
        datos = doc.tobytes()
        textos = _textos(pedir(datos, [_zona(datos, "SECRETO")]).content)
        assert "SECRETO" not in textos[0] and "SECRETO" in textos[1]

    @pytest.mark.parametrize("nombre", ["T", "P", "Pg"])
    def test_imagen_dentro_de_una_trama(self, pedir, nombre):
        doc = fitz.open()
        p = doc.new_page(width=600, height=800)
        img = p.insert_image(fitz.Rect(0, 0, 10, 10), stream=_ruido())
        trama = _objeto(
            doc,
            f"<</Type/Pattern/PatternType 1/PaintType 1/TilingType 1/BBox[0 0 300 300]/XStep 300/YStep 300/Resources<</XObject<</I {img} 0 R>>>>>>",
            b"q 300 0 0 300 0 0 cm /I Do Q",
        )
        _recurso(doc, p.xref, "Pattern", f"<</{nombre} {trama} 0 R>>")
        doc.update_stream(p.get_contents()[0], f"/Pattern cs /{nombre} scn 0 300 300 300 re f".encode())
        r = pedir(doc.tobytes(), [[1, 0.1, 0.35, 0.2, 0.1]])
        assert r.status_code == 422


class TestLaPalabraEnLoQueNoSeVe:
    @pytest.mark.parametrize("titulo", ["Contrato_Perez.docx", "Perez2024", "Caso PÉREZ"])
    def test_pegada_a_guiones_bajos_o_cifras(self, pedir, titulo):
        doc = fitz.open(stream=_pdf("Perez"))
        doc.set_metadata({"title": titulo})
        doc.set_toc([[1, titulo, 1]])
        fin = fitz.open(stream=pedir(doc.tobytes(), palabras=["perez"]).content)
        for texto in (fin.metadata["title"], fin.get_toc()[0][1]):
            assert "perez" not in texto.lower() and "PÉREZ" not in texto

    def test_avisa_de_las_que_quedan_dentro_de_otras_en_el_titulo(self, buscar):
        doc = fitz.open(stream=_pdf("Perez"))
        doc.set_metadata({"title": "Perezoso"})
        assert buscar(doc.tobytes(), "perez")["dentro"] == 1

    def test_enlace_codificado(self, pedir):
        doc = fitz.open(stream=_pdf("Juan Pérez"))
        doc[0].insert_link({"kind": fitz.LINK_URI, "from": fitz.Rect(300, 500, 400, 520), "uri": "https://ejemplo.com/Juan%20P%C3%A9rez"})
        r = pedir(doc.tobytes(), palabras=["juan perez"])
        assert r.status_code == 200 and b"%C3%A9rez" not in _crudo(r.content)

    def test_comentario_del_contenido(self, pedir):
        doc = fitz.open(stream=_pdf("(SECRETO) 50% de", paginas=2))
        x = doc[1].get_contents()[0]
        doc.update_stream(x, b"% hecho para SECRETO\nBT /helv 12 Tf 72 700 Td (sube 50% hoy) Tj ET")
        r = pedir(doc.tobytes(), palabras=["SECRETO"])
        assert r.status_code == 200 and b"SECRETO" not in _crudo(r.content)
        assert "sube 50% hoy" in _textos(r.content)[1] and "50% de" in _textos(r.content)[0]

    def test_opcion_y_destino_con_la_palabra_de_nombre(self, pedir):
        buf = io.BytesIO()
        c = canvas.Canvas(buf, pagesize=(600, 800))
        c.acroForm.radio(name="grupo", value="SECRETO", selected=True, x=72, y=600)
        c.acroForm.radio(name="grupo", value="b", x=172, y=600)
        c.drawString(72, 700, "SECRETO")
        c.showPage()
        c.save()
        doc = fitz.open(stream=buf.getvalue())
        doc.xref_set_key(doc.pdf_catalog(), "Dests", f"<</SECRETO [{doc.page_xref(0)} 0 R /Fit]>>")
        r = pedir(doc.tobytes(), palabras=["SECRETO"])
        assert r.status_code == 200 and b"SECRETO" not in _crudo(r.content)

    def test_apariencias_que_no_se_ven(self, pedir):
        doc = fitz.open(stream=_pdf("SECRETO"))
        nota = doc[0].add_freetext_annot(fitz.Rect(100, 500, 300, 530), "SECRETO sello")
        nota.set_flags(fitz.PDF_ANNOT_IS_HIDDEN)
        nota.set_info(content="")
        r = pedir(doc.tobytes(), palabras=["SECRETO"])
        assert r.status_code == 200 and b"SECRETO" not in _crudo(r.content)


class TestNoSePierdeLoDemas:
    def test_tarjeta_de_esquinas_redondas(self, pedir):
        buf = io.BytesIO()
        c = canvas.Canvas(buf, pagesize=(600, 800))
        c.setFillColorRGB(0.1, 0.2, 0.6)
        c.roundRect(50, 600, 400, 100, 12, stroke=0, fill=1)
        c.setFillColorRGB(1, 1, 1)
        c.drawString(80, 650, "SECRETO")
        c.drawString(300, 650, "Total 1500")
        c.showPage()
        c.save()
        r = pedir(buf.getvalue(), palabras=["SECRETO"])
        assert fitz.open(stream=r.content)[0].get_pixmap().pixel(250, 150)[0] < 120

    def test_firma_a_medias_sobre_un_fondo(self, pedir):
        doc = fitz.open()
        p = doc.new_page(width=600, height=800)
        p.draw_rect(fitz.Rect(50, 90, 500, 200), fill=(0.1, 0.2, 0.6), color=None)
        p.draw_bezier((100, 100), (150, 160), (250, 60), (380, 190), color=(1, 1, 1))
        r = pedir(doc.tobytes(), [[1, 95 / 600, 95 / 800, 200 / 600, 100 / 800]])
        fin = fitz.open(stream=r.content)[0]
        assert not any(i[0] == "c" for d in fin.get_drawings() for i in d["items"])
        assert fin.get_pixmap().pixel(450, 150)[0] < 120

    @pytest.mark.parametrize("fondo", ["recorte", "foto debajo"])
    def test_si_el_fondo_no_se_puede_reponer_igual_no_se_entrega(self, pedir, fondo):
        doc = fitz.open()
        p = doc.new_page(width=600, height=800)
        if fondo == "foto debajo":
            p.insert_image(fitz.Rect(0, 0, 600, 400), stream=_ruido())
        p.draw_bezier((100, 100), (150, 160), (250, 60), (380, 190), color=(1, 1, 1))
        x = p.get_contents()[-1]
        tarjeta = b"q 50 600 450 110 re W n 0.1 0.2 0.6 rg 0 0 600 800 re f Q " if fondo == "recorte" else b"q 0.1 0.2 0.6 rg 50 600 450 110 re f Q "
        doc.update_stream(x, tarjeta + doc.xref_stream(x))
        r = pedir(doc.tobytes(), [[1, 95 / 600, 95 / 800, 200 / 600, 100 / 800]])
        if r.status_code == 200:
            pix = fitz.open(stream=r.content)[0].get_pixmap()
            assert pix.pixel(450, 150)[0] < 60 and pix.pixel(300, 700) == (255, 255, 255)
        else:
            assert r.status_code == 422 and "dibujo" in r.json()["error"]
        # Marcando el dibujo entero no hay nada que reponer.
        r = pedir(doc.tobytes(), [[1, 95 / 600, 70 / 800, 295 / 600, 125 / 800]])
        assert r.status_code == 200 and fitz.open(stream=r.content)[0].get_pixmap().pixel(450, 150)[0] < 60

    def test_etiqueta_redonda_detras_de_la_palabra(self, pedir):
        buf = io.BytesIO()
        c = canvas.Canvas(buf, pagesize=(600, 800))
        c.drawImage(ImageReader(io.BytesIO(_ruido())), 0, 400, 600, 400)
        c.setFillColorRGB(0.1, 0.2, 0.6)
        c.rect(40, 600, 450, 100, stroke=0, fill=1)
        c.setFillColorRGB(0.6, 0.1, 0.1)
        c.roundRect(74, 642, 80, 24, 6, stroke=0, fill=1)
        c.ellipse(74, 610, 154, 634, stroke=0, fill=1)
        c.setFillColorRGB(1, 1, 1)
        c.drawString(80, 650, "SECRETO")
        c.drawString(80, 618, "SECRETO")
        c.showPage()
        c.save()
        r = pedir(buf.getvalue(), palabras=["SECRETO"])
        assert r.status_code == 200, r.text
        assert fitz.open(stream=r.content)[0].get_pixmap().pixel(300, 150)[0] < 60

    @pytest.mark.parametrize("entera", [False, True])
    def test_degradado_en_la_cabecera(self, pedir, entera):
        from reportlab.lib.colors import Color

        buf = io.BytesIO()
        c = canvas.Canvas(buf, pagesize=(600, 800))
        c.saveState()
        if not entera:
            p = c.beginPath()
            p.rect(0, 700, 600, 100)
            c.clipPath(p, stroke=0)
        c.linearGradient(0, 700, 600, 700, (Color(0, 0, 0.6), Color(0.6, 0.8, 1)))
        c.restoreState()
        c.drawString(72, 750, "SECRETO")
        c.showPage()
        c.save()
        r = pedir(buf.getvalue(), [[1, 60 / 600, 30 / 800, 100 / 600, 30 / 800]], palabras=["SECRETO"])
        assert r.status_code == 200, r.text
        assert b"SECRETO" not in _crudo(r.content)

    def test_sello_que_usa_las_imagenes_de_la_pagina(self, pedir):
        doc = fitz.open(stream=_pdf("SECRETO", paginas=2))
        p = doc[1]
        img = p.insert_image(fitz.Rect(300, 600, 301, 601), stream=_ruido())
        doc.update_stream(p.get_contents()[-1], b" ")
        nombre = p.get_images()[0][7]
        ap = _objeto(doc, "<</Type/XObject/Subtype/Form/BBox[0 0 100 100]>>", f"q 100 0 0 100 0 0 cm /{nombre} Do Q".encode())
        sello = _objeto(doc, f"<</Type/Annot/Subtype/Stamp/F 4/Rect[100 100 200 200]/AP<</N {ap} 0 R>>>>")
        doc.xref_set_key(p.xref, "Annots", f"[{sello} 0 R]")
        datos = doc.tobytes()
        assert img
        r = pedir(datos, [_zona(datos, "SECRETO")])
        final = PdfReader(io.BytesIO(r.content))
        assert len(final.pages[1]["/Resources"]["/XObject"]) == 1

    def test_recursos_con_nombres_cortos(self, pedir):
        doc = fitz.open(stream=_pdf("SECRETO", paginas=2))
        x = _objeto(doc, "<</Type/XObject/Subtype/Form/BBox[0 0 600 800]>>", b"0 0 1 rg 100 100 200 200 re f")
        _recurso(doc, doc.page_xref(1), "XObject", f"<</AA {x} 0 R>>")
        doc.update_stream(doc[1].get_contents()[0], b"/AA Do")
        datos = doc.tobytes()
        r = pedir(datos, [_zona(datos, "SECRETO")])
        assert fitz.open(stream=r.content)[1].get_pixmap().pixel(200, 642) == (0, 0, 255)

    def test_texto_visible_que_parece_una_propiedad(self, pedir):
        doc = fitz.open(stream=_pdf("SECRETO", "x"))
        x = doc[0].get_contents()[0]
        doc.update_stream(x, doc.xref_stream(x) + b"\nBT /helv 11 Tf 72 200 Td (Precio C/E (neto) 1500) Tj ET /Span <</E(oculto)>> BDC EMC")
        datos = doc.tobytes()
        r = pedir(datos, [_zona(datos, "SECRETO")])
        assert "Precio C/E (neto) 1500" in _textos(r.content)[0]
        assert b"oculto" not in _crudo(r.content)

    def test_buscar_un_numero_no_toca_colores_ni_letras(self, pedir):
        img = Image.effect_noise((60, 60), 90).convert("P", palette=Image.Palette.ADAPTIVE)
        buf = io.BytesIO()
        img.save(buf, "PNG")
        doc = _formulario_reportlab(("otro", "visible", 500))
        doc[0].insert_image(fitz.Rect(100, 400, 300, 600), stream=buf.getvalue())
        doc[0].insert_text((72, 100), "12 A 7")
        antes = fitz.open(stream=doc.tobytes())[0].get_pixmap(clip=fitz.Rect(100, 400, 300, 600)).samples
        r = pedir(doc.tobytes(), palabras=[{"texto": t, "dentro": True} for t in ("12", "A", "7")])
        assert r.status_code == 200, r.text
        fin = fitz.open(stream=r.content)
        assert fin[0].get_pixmap(clip=fitz.Rect(100, 400, 300, 600)).samples == antes
        assert "12 Tf" in next(b for b in [fin.xref_get_key(w.xref, "DA")[1] for w in fin[0].widgets()])


class TestLetrasRaras:
    def test_type3_con_matriz_uno(self, pedir, buscar):
        doc = fitz.open()
        p = doc.new_page(width=600, height=800)
        letra = _objeto(doc, "<<>>", b"20 0 0 0 20 20 d1 0 0 18 18 re f")
        cmap = _objeto(doc, "<<>>", b"begincmap 1 begincodespacerange <00> <FF> endcodespacerange 1 beginbfchar <41> <0041> endbfchar endcmap")
        f = _objeto(
            doc,
            f"<</Type/Font/Subtype/Type3/FontBBox[0 0 20 20]/FontMatrix[1 0 0 1 0 0]/CharProcs<</A {letra} 0 R>>/Encoding<</Type/Encoding/Differences[65/A]>>/FirstChar 65/LastChar 65/Widths[20]/Resources<<>>/ToUnicode {cmap} 0 R>>",
        )
        doc.xref_set_key(p.xref, "Resources", f"<</Font<</T {f} 0 R>>>>")
        x = _objeto(doc, "<<>>", b"BT /T 1 Tf 100 500 Td (AAA) Tj ET")
        doc.xref_set_key(p.xref, "Contents", f"{x} 0 R")
        datos = doc.tobytes()
        assert "AAA" in _textos(datos)[0]
        r = pedir(datos, [[1, 99 / 600, 280 / 800, 62 / 600, 21 / 800]])
        assert r.status_code == 200 and "A" not in _textos(r.content)[0]
        r = pedir(datos, palabras=["AAA"])
        assert r.status_code == 200 and "A" not in _textos(r.content)[0]

    def test_texto_volteado(self, pedir):
        doc = fitz.open(stream=_pdf("x"))
        x = doc[0].get_contents()[0]
        doc.update_stream(x, b"BT /helv 12 Tf 1 0 0 -1 72 500 Tm (SECRETO) Tj ET")
        r = pedir(doc.tobytes(), palabras=["SECRETO"])
        assert r.status_code == 200 and b"SECRETO" not in _crudo(r.content)


class TestEntradasMaliciosas:
    def test_entero_enorme(self, pedir):
        assert pedir(_pdf("x"), [[1, int("9" * 400), 0, 1, 1]]).status_code == 400

    def test_cadenas_sin_cerrar_no_se_eternizan(self):
        import time

        t = time.perf_counter()
        tachar._sin_alternativo(b"<<" + b"/Alt(" * 200_000)
        tachar._sin_alternativo(b"/Alt(" * 200_000)
        assert time.perf_counter() - t < 5
