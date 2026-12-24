"""Tachar: lo marcado tiene que desaparecer del archivo, no solo de la vista."""

import io
import json

import fitz
import pytest
from PIL import Image, ImageDraw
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
        assert pix.pixel(500, 100)[2] > 120  # el fondo azul sigue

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
