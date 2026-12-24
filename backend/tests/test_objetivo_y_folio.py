"""Comprimir hasta un tamano dado y numerar con folio."""

import io
import random

import fitz
import pytest
from PIL import Image

from app.modelos.esquemas import NivelCompresion, Posicion, TipoMarca
from app.servicios import comprimir, marca_agua, numeros_pagina
from app.utilidades.errores import ParametroInvalido

MB = 1024 * 1024


@pytest.fixture(scope="module")
def escaneo():
    """Dos hojas con una foto con mucho detalle: varios MB."""
    azar = random.Random(7)
    foto = Image.frombytes("RGB", (300, 400), azar.randbytes(300 * 400 * 3)).resize((1500, 2000), Image.BICUBIC)
    buf = io.BytesIO()
    foto.save(buf, "JPEG", quality=95)
    doc = fitz.open()
    for giro in (0, 1):
        pagina = doc.new_page()
        pagina.insert_image(pagina.rect, stream=buf.getvalue(), rotate=giro * 180)
    return doc.tobytes()


def comprimir_a(datos, mb, ajustes, **resto):
    return comprimir.comprimir_pdf(datos, NivelCompresion.OBJETIVO, ajustes, objetivo_mb=mb, **resto)


class TestObjetivo:
    def test_cumple_y_se_queda_con_la_primera_que_cumple(self, escaneo, ajustes):
        normal = comprimir.comprimir_pdf(escaneo, NivelCompresion.MEDIA, ajustes)
        assert len(normal) < len(escaneo)
        # Justo lo que da el nivel normal: no hace falta estropear mas las fotos.
        r = comprimir_a(escaneo, len(normal) / MB + 0.01, ajustes)
        assert len(r) == pytest.approx(len(normal), abs=2000)

    def test_baja_mas_que_el_nivel_mas_alto(self, escaneo, ajustes):
        alta = comprimir.comprimir_pdf(escaneo, NivelCompresion.ALTA, ajustes)
        r = comprimir_a(escaneo, len(alta) * 0.8 / MB, ajustes)
        assert len(r) <= len(alta) * 0.8
        assert fitz.open(stream=r, filetype="pdf").page_count == 2

    def test_si_ya_cabe_no_toca_las_fotos(self, escaneo, ajustes):
        r = comprimir_a(escaneo, 50, ajustes)
        doc = fitz.open(stream=r, filetype="pdf")
        assert doc.extract_image(doc[0].get_images()[0][0])["width"] == 1500

    def test_si_no_se_puede_entrega_lo_mas_pequeno(self, escaneo, ajustes):
        r = comprimir_a(escaneo, 0.001, ajustes)
        assert 0.001 * MB < len(r) < len(comprimir.comprimir_pdf(escaneo, NivelCompresion.ALTA, ajustes))

    def test_no_empieza_otra_prueba_si_no_queda_tiempo(self, escaneo, ajustes, monkeypatch):
        """Mejor un resultado que se pasa de tamano que ninguno."""
        hechas = []
        original = comprimir._probar
        ahora = [0.0]

        def lenta(*args):
            hechas.append(args)
            ahora[0] += ajustes.segundos_por_trabajo / 3
            return original(*args)

        monkeypatch.setattr(comprimir, "_probar", lenta)
        monkeypatch.setattr(comprimir.time, "monotonic", lambda: ahora[0])
        r = comprimir_a(escaneo, 0.001, ajustes)
        assert len(hechas) == 1 and r[:5] == b"%PDF-"

    def test_guarda_cada_mejora_por_si_se_acaba_el_plazo(self, escaneo, ajustes):
        """La primera prueba no toca las fotos: no dice lo que tardara la segunda."""
        avances = []
        r = comprimir_a(escaneo, 0.001, ajustes, al_mejorar=avances.append)
        tamanos = [len(a) for a in avances] + [len(r)]
        assert len(avances) >= 3 and tamanos == sorted(tamanos, reverse=True)

    @pytest.mark.parametrize("mb", [None, 0, -3, float("nan"), float("inf")])
    def test_tamano_que_no_vale(self, escaneo, ajustes, mb):
        with pytest.raises(ParametroInvalido):
            comprimir_a(escaneo, mb, ajustes)

    def test_por_http(self, cliente, crear_pdf):
        def pedir(**datos):
            return cliente.post("/api/pdf/comprimir", files={"archivo": ("a.pdf", crear_pdf(2), "application/pdf")}, data=datos)

        assert pedir(nivel="objetivo", objetivo_mb="5").content[:5] == b"%PDF-"
        sin_tamano = pedir(nivel="objetivo")
        assert sin_tamano.status_code == 400 and "MB" in sin_tamano.json()["error"]


class TestFolio:
    def textos(self, datos):
        return [p.get_text() for p in fitz.open(stream=datos, filetype="pdf")]

    def test_prefijo_ceros_y_sufijo(self, crear_pdf, ajustes):
        r = numeros_pagina.agregar_numeros_pagina(
            crear_pdf(3), ajustes, Posicion.SUPERIOR_DERECHA, inicio=99, cifras=6, prefijo="EXP-", sufijo="/26"
        )
        assert [f"EXP-{n}/26" in t for n, t in zip(("000099", "000100", "000101"), self.textos(r))] == [True] * 3

    def test_un_numero_mas_largo_que_las_cifras_no_se_corta(self, crear_pdf, ajustes):
        r = numeros_pagina.agregar_numeros_pagina(crear_pdf(1), ajustes, Posicion.CENTRO, inicio=12345, cifras=3)
        assert "12345" in self.textos(r)[0]

    def test_el_prefijo_se_escribe_tal_cual(self, crear_pdf, ajustes):
        r = numeros_pagina.agregar_numeros_pagina(crear_pdf(1), ajustes, Posicion.CENTRO, prefijo="{total}-", cifras=2)
        assert "{total}-01" in self.textos(r)[0]

    @pytest.mark.parametrize("letra", ["\u2116", "\u0141", "\u5408", "\t"])
    def test_letra_que_la_fuente_no_tiene(self, crear_pdf, ajustes, letra):
        """Saldria un cuadro negro en su lugar."""
        for datos in (dict(prefijo=letra), dict(sufijo=letra), dict(formato=letra + "{n}")):
            with pytest.raises(ParametroInvalido, match=letra):
                numeros_pagina.agregar_numeros_pagina(crear_pdf(1), ajustes, Posicion.CENTRO, **datos)
        with pytest.raises(ParametroInvalido, match=letra):
            marca_agua.agregar_marca_agua(
                crear_pdf(1), ajustes, TipoMarca.TEXTO, Posicion.CENTRO, 1, texto=f"A{letra}"
            )

    def test_letras_que_si_tiene(self, crear_pdf, ajustes):
        r = numeros_pagina.agregar_numeros_pagina(crear_pdf(1), ajustes, Posicion.CENTRO, prefijo="N\u00ba \u00d1 \u20ac \u2013 ")
        assert "N\u00ba \u00d1 \u20ac \u2013 1" in self.textos(r)[0]

    def test_por_http(self, cliente, crear_pdf):
        def pedir(**datos):
            return cliente.post(
                "/api/pdf/numeros-pagina", files={"archivo": ("a.pdf", crear_pdf(2), "application/pdf")}, data=datos
            )

        r = pedir(posicion="centro", prefijo="A ", cifras="4", sufijo=" B")
        assert "A 0002 B" in self.textos(r.content)[1]
        for mal in (dict(cifras="0"), dict(cifras="40"), dict(prefijo="x" * 41), dict(sufijo="x" * 41)):
            assert pedir(**mal).status_code == 422


class TestTotalDeVariosArchivos:
    def test_el_total_cuenta_todos(self, cliente, crear_pdf):
        def pedir(**datos):
            return cliente.post(
                "/api/pdf/numeros-pagina",
                files={"archivo": ("b.pdf", crear_pdf(2), "application/pdf")},
                data={"formato": "Hoja {n} de {total}", "inicio": "13", **datos},
            )

        textos = [p.get_text() for p in fitz.open(stream=pedir(total="40").content, filetype="pdf")]
        assert "Hoja 13 de 40" in textos[0] and "Hoja 14 de 40" in textos[1]
        assert "Hoja 13 de 14" in fitz.open(stream=pedir().content, filetype="pdf")[0].get_text()
