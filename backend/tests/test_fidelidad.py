"""El resultado conserva lo que traia el PDF y el sello cae donde se ve.

- Sellos y numeros: en su sitio aunque la hoja este girada o recortada.
- Marcadores, campos de formulario y titulo: no se pierden por el camino.
- De las paginas que se quitan no queda nada dentro del archivo.
- Un PDF con restricciones, pero que se abre sin contrasena, no la pide.
"""

import io

import fitz
import pytest
from pypdf import PdfReader, PdfWriter
from pypdf.generic import (
    ArrayObject,
    DecodedStreamObject,
    DictionaryObject,
    FloatObject,
    NameObject,
    NumberObject,
    RectangleObject,
    TextStringObject,
)
from reportlab.pdfgen import canvas

from app.modelos.esquemas import FormatoImagen, ModoDivision, NivelCompresion, Posicion, Rotacion, TipoMarca
from app.servicios import (
    a_imagenes,
    comprimir,
    desproteger,
    dividir,
    eliminar,
    extraer,
    info,
    insertar,
    marca_agua,
    metadatos,
    miniaturas,
    numeros_pagina,
    proteger,
    reordenar,
    rotar,
    unir,
)
from app.utilidades.errores import PDFCifrado


# ------------------------------- ayudantes ---------------------------------
def documento(nombre="A", paginas=3):
    """Cada pagina con texto, un marcador, un campo relleno y un enlace a la ultima."""
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pageCompression=0)
    for i in range(1, paginas + 1):
        c.bookmarkPage(f"p{i}")
        c.addOutlineEntry(f"{nombre} cap {i}", f"p{i}")
        c.drawString(72, 700, f"{nombre} TEXTO{i}")
        c.acroForm.textfield(name=f"campo{i}", value=f"{nombre} VALOR{i}", x=72, y=600, width=200)
        c.linkRect("", f"p{paginas}", (72, 500, 200, 520))
        c.showPage()
    c.setTitle(f"Titulo {nombre}")
    c.setAuthor(f"Autor {nombre}")
    c.save()
    return buf.getvalue()


def abrir(datos, clave=None):
    lector = PdfReader(io.BytesIO(datos))
    if clave is not None:
        assert lector.decrypt(clave)
    return lector


def marcadores(lector):
    """[(titulo, pagina base 1)]"""
    salida = []

    def recorrer(nivel):
        for m in nivel:
            if isinstance(m, list):
                recorrer(m)
            else:
                salida.append((m.title, lector.get_destination_page_number(m) + 1))

    recorrer(lector.outline)
    return salida


def valores(lector):
    return sorted(str(c.get("/V")) for c in (lector.get_fields() or {}).values())


def crudo(datos):
    """Todos los objetos del archivo, tambien los que ninguna pagina ensena."""
    doc = fitz.open(stream=datos, filetype="pdf")
    return b"".join(
        (doc.xref_stream(x) or b"") + doc.xref_object(x).encode("utf-8", "replace")
        for x in range(1, doc.xref_length())
    )


def restringir(datos):
    """Cifrado solo con contrasena de propietario: se abre sin ella."""
    escritor = PdfWriter(clone_from=io.BytesIO(datos))
    escritor.encrypt(user_password="", owner_password="duenio", algorithm="AES-256")
    buf = io.BytesIO()
    escritor.write(buf)
    return buf.getvalue()


def hoja(giro=0, origen=(0, 0), recorte=None):
    """Una hoja en blanco de 600x800 con el giro, el origen y el recorte pedidos."""
    ox, oy = origen
    escritor = PdfWriter()
    pagina = escritor.add_blank_page(600, 800)
    pagina.mediabox = RectangleObject((ox, oy, ox + 600, oy + 800))
    pagina.cropbox = RectangleObject(recorte or (ox, oy, ox + 600, oy + 800))
    if giro:
        pagina.rotate(giro)
    buf = io.BytesIO()
    escritor.write(buf)
    return buf.getvalue()


def retocar(datos, cambio):
    """El mismo PDF tras aplicar `cambio(escritor)`."""
    escritor = PdfWriter(clone_from=io.BytesIO(datos))
    cambio(escritor)
    buf = io.BytesIO()
    escritor.write(buf)
    return buf.getvalue()


def dic(**claves):
    return DictionaryObject({NameObject(f"/{k}"): v for k, v in claves.items()})


def flujo(datos, **claves):
    s = DecodedStreamObject()
    s.set_data(datos)
    s.update(dic(**claves))
    return s


def opciones():
    """Dos paginas; la primera con un grupo de dos botones de opcion."""
    buf = io.BytesIO()
    c = canvas.Canvas(buf)
    for i, color in enumerate(("rojo", "azul")):
        c.acroForm.radio(name="color", value=color, selected=color == "rojo", x=72 + 50 * i, y=600)
    c.showPage()
    c.drawString(72, 700, "otra")
    c.showPage()
    c.save()
    return buf.getvalue()


def mancha(datos):
    """(x, y, ancho, alto, vista) de lo dibujado, en fracciones de la hoja como se ve."""
    pix = fitz.open(stream=datos, filetype="pdf")[0].get_pixmap(dpi=72, colorspace=fitz.csGRAY, alpha=False)
    puntos = [(i % pix.stride, i // pix.stride) for i, v in enumerate(pix.samples) if v < 200]
    assert puntos, "no se ve nada en la hoja"
    xs, ys = [p[0] for p in puntos], [p[1] for p in puntos]
    return (
        (min(xs) + max(xs)) / 2 / pix.width,
        (min(ys) + max(ys)) / 2 / pix.height,
        max(xs) - min(xs),
        max(ys) - min(ys),
        (pix.width, pix.height),
    )


# ------------------------------- sellos ------------------------------------
HOJAS = {
    "normal": (dict(), (600, 800)),
    "girada 90": (dict(giro=90), (800, 600)),
    "girada 180": (dict(giro=180), (600, 800)),
    "girada 270": (dict(giro=270), (800, 600)),
    "origen desplazado": (dict(origen=(1000, -500)), (600, 800)),
    "recortada": (dict(recorte=(100, 200, 500, 700)), (400, 500)),
    "recorte mayor que la hoja": (dict(recorte=(-100, -100, 700, 900)), (600, 800)),
    "recorte mayor y girada": (dict(recorte=(0, 0, 640, 900), giro=90), (800, 600)),
    "recorte al reves": (dict(recorte=(600, 800, 0, 0)), (600, 800)),
    "recorte fuera de la hoja": (dict(recorte=(2000, 2000, 2100, 2100)), (600, 800)),
    "recortada y girada": (dict(origen=(50, 50), recorte=(150, 250, 550, 750), giro=90), (500, 400)),
}


@pytest.mark.parametrize("caso", HOJAS)
class TestSelloEnSuSitio:
    def test_numero_abajo_al_centro_y_derecho(self, caso, ajustes):
        opciones, vista = HOJAS[caso]
        r = numeros_pagina.agregar_numeros_pagina(
            hoja(**opciones), ajustes, Posicion.INFERIOR_CENTRO, formato="Pagina {n}", tamano_fuente=14
        )
        x, y, ancho, alto, visto = mancha(r)
        assert visto == vista
        assert x == pytest.approx(0.5, abs=0.02) and y > 0.9
        assert ancho > alto * 2  # se lee en horizontal

    def test_marca_de_texto_arriba_a_la_derecha(self, caso, ajustes):
        r = marca_agua.agregar_marca_agua(
            hoja(**HOJAS[caso][0]), ajustes, TipoMarca.TEXTO, Posicion.SUPERIOR_DERECHA, 1.0,
            texto="SELLO", tamano_fuente=20, rotacion=0, color="#000000",
        )
        x, y, ancho, alto, _ = mancha(r)
        assert x > 0.8 and y < 0.15 and ancho > alto * 2

    def test_marca_de_imagen_arriba_a_la_izquierda(self, caso, ajustes, crear_imagen):
        r = marca_agua.agregar_marca_agua(
            hoja(**HOJAS[caso][0]), ajustes, TipoMarca.IMAGEN, Posicion.SUPERIOR_IZQUIERDA, 1.0,
            imagen_datos=crear_imagen((0, 0, 0), tamano=(400, 100)), escala_imagen=0.3,
        )
        x, y, ancho, alto, _ = mancha(r)
        assert x < 0.3 and y < 0.2
        assert ancho == pytest.approx(alto * 4, rel=0.1)  # sin deformar


# ---------------------- marcadores, campos y titulo ------------------------
TODOS = [("A cap 1", 1), ("A cap 2", 2), ("A cap 3", 3)]


class TestConservaElDocumento:
    @pytest.mark.parametrize(
        "operacion",
        [
            lambda d, a: rotar.rotar_paginas(d, Rotacion(90), a, paginas="2"),
            lambda d, a: numeros_pagina.agregar_numeros_pagina(d, a, Posicion.INFERIOR_CENTRO),
            lambda d, a: marca_agua.agregar_marca_agua(d, a, TipoMarca.TEXTO, Posicion.CENTRO, 0.3, texto="X"),
            lambda d, a: desproteger.desproteger_pdf(proteger.proteger_pdf(d, "k", a), "k", a),
        ],
        ids=["girar", "numerar", "marca", "proteger y quitar"],
    )
    def test_documento_entero(self, operacion, ajustes):
        r = abrir(operacion(documento(), ajustes))
        assert marcadores(r) == TODOS
        assert valores(r) == ["A VALOR1", "A VALOR2", "A VALOR3"]
        assert (r.metadata.title, r.metadata.author) == ("Titulo A", "Autor A")

    def test_girar_solo_gira_lo_pedido(self, ajustes):
        r = abrir(rotar.rotar_paginas(documento(), Rotacion(90), ajustes, paginas="2"))
        assert [p.rotation for p in r.pages] == [0, 90, 0]

    def test_extraer(self, ajustes):
        r = abrir(extraer.extraer_paginas(documento(), "3,1", ajustes))
        assert sorted(marcadores(r)) == [("A cap 1", 2), ("A cap 3", 1)]
        assert valores(r) == ["A VALOR1", "A VALOR3"]
        assert r.metadata.title == "Titulo A"
        assert "TEXTO3" in r.pages[0].extract_text()

    def test_eliminar(self, ajustes):
        r = abrir(eliminar.eliminar_paginas(documento(), "1", ajustes))
        assert marcadores(r) == [("A cap 2", 1), ("A cap 3", 2)]
        assert valores(r) == ["A VALOR2", "A VALOR3"]

    def test_reordenar(self, ajustes):
        r = abrir(reordenar.reordenar_paginas(documento(), "3,1,2", ajustes))
        assert sorted(marcadores(r)) == [("A cap 1", 2), ("A cap 2", 3), ("A cap 3", 1)]
        assert len(valores(r)) == 3 and r.metadata.title == "Titulo A"

    def test_dividir(self, ajustes):
        partes = dividir.dividir_pdf(documento(), ModoDivision.RANGOS, ajustes, rangos="1,2-3")
        uno, dos = (abrir(d) for _, d in partes)
        assert marcadores(uno) == [("A cap 1", 1)] and valores(uno) == ["A VALOR1"]
        assert marcadores(dos) == [("A cap 2", 1), ("A cap 3", 2)]

    def test_unir_suma_marcadores_y_no_mezcla_campos(self, ajustes):
        r = abrir(unir.unir_pdfs([documento("A", 2), documento("B", 2)], ajustes, rotaciones=[0, 0, 90, 0]))
        assert marcadores(r) == [("A cap 1", 1), ("A cap 2", 2), ("B cap 1", 3), ("B cap 2", 4)]
        assert valores(r) == ["A VALOR1", "A VALOR2", "B VALOR1", "B VALOR2"]
        assert r.metadata.title == "Titulo A"
        assert [p.rotation for p in r.pages] == [0, 0, 90, 0]

    def test_unir_el_mismo_tres_veces(self, ajustes):
        r = abrir(unir.unir_pdfs([documento("A", 1)] * 3, ajustes))
        assert valores(r) == ["A VALOR1"] * 3

    @pytest.mark.parametrize("posicion, paginas", [(1, "BBAA"), (2, "ABBA"), (99, "AABB")])
    def test_insertar(self, ajustes, posicion, paginas):
        r = abrir(insertar.insertar_pdf(documento("A", 2), documento("B", 2), posicion, ajustes))
        assert "".join(p.extract_text().strip()[0] for p in r.pages) == paginas
        for titulo, pagina in marcadores(r):
            assert titulo.replace(" cap ", " TEXTO") in r.pages[pagina - 1].extract_text()
        assert len(marcadores(r)) == 4
        assert valores(r) == ["A VALOR1", "A VALOR2", "B VALOR1", "B VALOR2"]
        assert r.metadata.title == "Titulo A"

    def test_un_indice_roto_no_impide_trabajar(self, ajustes):
        """Antes se ignoraba el indice; que conservarlo no rechace PDF que servian."""
        escritor = PdfWriter(clone_from=io.BytesIO(documento()))
        escritor._root_object[NameObject("/Outlines")] = DictionaryObject({NameObject("/First"): NumberObject(7)})
        escritor._root_object[NameObject("/AcroForm")] = NumberObject(3)
        buf = io.BytesIO()
        escritor.write(buf)
        roto = buf.getvalue()
        assert len(abrir(extraer.extraer_paginas(roto, "1-2", ajustes)).pages) == 2
        assert len(abrir(unir.unir_pdfs([roto, documento()], ajustes)).pages) == 6
        assert len(abrir(rotar.rotar_paginas(roto, Rotacion(90), ajustes)).pages) == 3


class TestNoQuedanRestos:
    """Quien quita una pagina espera que su contenido ya no este en el archivo."""

    def comprobar(self, datos):
        r = crudo(datos)
        assert b"TEXTO1" in r  # el rastreo si ve lo que se queda
        assert b"TEXTO2" not in r and b"VALOR2" not in r and b"cap 2" not in r

    def test_eliminar(self, ajustes):
        self.comprobar(eliminar.eliminar_paginas(documento(), "2", ajustes))

    def test_extraer(self, ajustes):
        self.comprobar(extraer.extraer_paginas(documento(), "1,3", ajustes))

    def test_dividir(self, ajustes):
        self.comprobar(dividir.dividir_pdf(documento(), ModoDivision.INDIVIDUAL, ajustes)[0][1])

    def test_enlace_directo_y_campo_repartido(self, ajustes):
        """Un enlace a la pagina quitada, o un campo con casillas en las dos, no la arrastran."""
        from pypdf.annotations import Link

        escritor = PdfWriter(clone_from=io.BytesIO(documento()))
        escritor.add_annotation(0, Link(rect=(10, 10, 50, 50), target_page_index=1))
        padre = escritor._add_object(DictionaryObject({
            NameObject("/T"): TextStringObject("compartido"), NameObject("/FT"): NameObject("/Tx"),
        }))
        casillas = ArrayObject()
        for i in (0, 1):
            casilla = escritor.pages[i]["/Annots"][0]
            casilla.get_object()[NameObject("/Parent")] = padre
            casillas.append(casilla)
        padre.get_object()[NameObject("/Kids")] = casillas
        escritor._root_object["/AcroForm"]["/Fields"].append(padre)
        buf = io.BytesIO()
        escritor.write(buf)
        self.comprobar(eliminar.eliminar_paginas(buf.getvalue(), "2", ajustes))


    QUITAR = [
        lambda d, a: eliminar.eliminar_paginas(d, "2", a),
        lambda d, a: extraer.extraer_paginas(d, "1", a),
        lambda d, a: dividir.dividir_pdf(d, ModoDivision.INDIVIDUAL, a)[0][1],
    ]

    @pytest.mark.parametrize("quitar", QUITAR, ids=["eliminar", "extraer", "dividir"])
    def test_xfa_y_orden_de_calculo(self, ajustes, quitar):
        """El formulario guarda valores de todas las paginas fuera de ellas."""

        def cambio(w):
            formulario = w.root_object["/AcroForm"]
            formulario[NameObject("/XFA")] = ArrayObject(
                [TextStringObject("datasets"), w._add_object(flujo(b"<x>VALOR2</x>"))]
            )
            casilla = w.pages[1]["/Annots"][0]
            padre = w._add_object(dic(T=TextStringObject("suma"), FT=NameObject("/Tx"), V=TextStringObject("VALOR2")))
            padre.get_object()[NameObject("/Kids")] = ArrayObject([casilla])
            casilla.get_object()[NameObject("/Parent")] = padre
            formulario["/Fields"].append(padre)
            formulario[NameObject("/CO")] = ArrayObject([padre])

        self.comprobar(quitar(retocar(documento(), cambio), ajustes))

    def test_pagina_sin_tipo_y_nota_respondida(self, ajustes):
        def cambio(w):
            segunda = w.pages[1]
            nota = w._add_object(dic(
                Type=NameObject("/Annot"), Subtype=NameObject("/Text"), Contents=TextStringObject("VALOR2"),
                Rect=ArrayObject([FloatObject(0)] * 4),
            ))
            respuesta = w._add_object(dic(
                Type=NameObject("/Annot"), Subtype=NameObject("/Text"), Contents=TextStringObject("si"),
                Rect=ArrayObject([FloatObject(0)] * 4), IRT=nota,
            ))
            segunda["/Annots"].append(nota)
            w.pages[0]["/Annots"].append(respuesta)
            w.pages[0][NameObject("/PieceInfo")] = dic(Otra=segunda.indirect_reference)
            del segunda["/Type"]

        self.comprobar(eliminar.eliminar_paginas(retocar(documento(), cambio), "2", ajustes))

    def test_opciones_de_la_pagina_que_se_queda(self, ajustes):
        """El nombre y el valor de un grupo de opciones estan en su campo padre."""
        d = extraer.extraer_paginas(opciones(), "1", ajustes)
        grupo = abrir(d).get_fields()["color"]
        assert grupo["/V"] == "/rojo"
        botones = list(fitz.open(stream=d, filetype="pdf")[0].widgets())
        assert [(w.field_name, w.field_type_string) for w in botones] == [("color", "RadioButton")] * 2

    def test_recursos_compartidos(self, ajustes):
        """Muchos programas ponen las imagenes de todas las hojas en un solo diccionario."""

        def cambio(w):
            caja = ArrayObject([FloatObject(n) for n in (0, 0, 600, 800)])
            formas = {
                NameObject(f"/F#{n}"): w._add_object(flujo(
                    b"BT /F1 20 Tf 50 400 Td (IMAGEN%d) Tj ET" % n,
                    Type=NameObject("/XObject"), Subtype=NameObject("/Form"), BBox=caja,
                ))
                for n in (1, 2, 3)
            }
            # La hoja 1 usa la forma 1, que a su vez usa la 3 con los recursos de la hoja.
            formas["/F#1"].get_object().set_data(b"BT (IMAGEN1) Tj ET /F#233 Do")
            recursos = w._add_object(dic(XObject=DictionaryObject(formas)))
            for i, pagina in enumerate(w.pages):
                pagina[NameObject("/Resources")] = recursos
                pagina[NameObject("/Contents")] = w._add_object(flujo(b"BT (TEXTO%d) Tj ET /F#23%d Do" % (i + 1, i + 1)))

        d = retocar(documento(paginas=2), cambio)
        assert b"IMAGEN2" in crudo(d)
        r = eliminar.eliminar_paginas(d, "2", ajustes)
        self.comprobar(r)
        assert b"IMAGEN1" in crudo(r) and b"IMAGEN3" in crudo(r) and b"IMAGEN2" not in crudo(r)


class TestPaginasCompartidas:
    """Hay PDF que repiten la misma pagina, o el mismo contenido, en varias hojas."""

    def repetida(self):
        def cambio(w):
            hojas = w.root_object["/Pages"]
            hojas["/Kids"].append(w.pages[0].indirect_reference)
            hojas[NameObject("/Count")] = NumberObject(3)

        return retocar(documento(paginas=2), cambio)

    def test_girar_una_no_gira_la_otra(self, ajustes):
        for pagina, giros in (("1", [90, 0, 0]), ("3", [0, 0, 90])):
            r = abrir(rotar.rotar_paginas(self.repetida(), Rotacion(90), ajustes, paginas=pagina))
            assert [p.rotation for p in r.pages] == giros

    def test_las_dos_conservan_lo_suyo(self, ajustes):
        for datos, tipos in (
            (reordenar.reordenar_paginas(self.repetida(), "3,2,1", ajustes), ["/Link", "/Widget"]),
            # El enlace iba a la pagina 2, que no se extrae.
            (extraer.extraer_paginas(self.repetida(), "1,3", ajustes), ["/Widget"]),
            (unir.unir_pdfs([self.repetida(), documento("B", 1)], ajustes), ["/Link", "/Widget"]),
        ):
            for p in abrir(datos).pages:
                assert sorted(a.get_object()["/Subtype"] for a in p["/Annots"]) == tipos

    def test_opciones_repetidas_siguen_en_su_grupo(self, ajustes):
        def cambio(w):
            hojas = w.root_object["/Pages"]
            hojas["/Kids"].append(w.pages[0].indirect_reference)
            hojas[NameObject("/Count")] = NumberObject(3)

        r = abrir(rotar.rotar_paginas(retocar(opciones(), cambio), Rotacion(90), ajustes, paginas="1"))
        assert len(r.get_fields()["color"]["/Kids"]) == 4

    def test_cada_hoja_con_su_numero(self, ajustes):
        def mismo_contenido(w):
            for p in w.pages:
                p[NameObject("/Contents")] = w.pages[0].raw_get("/Contents")

        def misma_cabecera(w):
            comun = w._add_object(flujo(b"BT ET"))
            for p in w.pages:
                p[NameObject("/Contents")] = ArrayObject([comun, p.raw_get("/Contents")])

        for d in (self.repetida(), retocar(documento(), mismo_contenido), retocar(documento(), misma_cabecera)):
            r = numeros_pagina.agregar_numeros_pagina(d, ajustes, Posicion.INFERIOR_CENTRO, formato="hoja{n}.")
            textos = [p.extract_text() for p in abrir(r).pages]
            assert len(textos) == 3
            for i, texto in enumerate(textos, start=1):
                assert texto.count("hoja") == 1 and f"hoja{i}." in texto and "TEXTO" in texto


class TestDocumentosGrandes:
    """Conservar el indice no puede costar el cuadrado de las paginas."""

    def test_dividir_reparte_el_indice(self, ajustes, monkeypatch):
        d = documento(paginas=300)
        recorridos = []
        original = PdfWriter.merge

        def contar(self, posicion, lector, **resto):
            recorridos.append(len(lector.pages))
            return original(self, posicion, lector, **resto)

        monkeypatch.setattr(PdfWriter, "merge", contar)
        partes = dividir.dividir_pdf(d, ModoDivision.INDIVIDUAL, ajustes)
        assert sum(recorridos) < 300 * 60  # de una en una serian 300 x 300
        assert len(partes) == 300
        for i in (1, 150, 300):
            r = abrir(partes[i - 1][1])
            assert partes[i - 1][0] == f"documento_pagina{i}.pdf"
            assert f"TEXTO{i}\n" in r.pages[0].extract_text() + "\n"
            assert marcadores(r) == [(f"A cap {i}", 1)] and valores(r) == [f"A VALOR{i}"]
            assert r.metadata.title == "Titulo A"

    def test_dividir_en_muchos_rangos_que_se_pisan(self, ajustes):
        rangos = ",".join(f"{i}-{i + 2}" for i in range(1, 41))
        partes = dividir.dividir_pdf(documento(paginas=42), ModoDivision.RANGOS, ajustes, rangos=rangos)
        assert len(partes) == 40
        assert [t for t, _ in marcadores(abrir(partes[38][1]))] == ["A cap 39", "A cap 40", "A cap 41"]


class TestCajasRotas:
    def test_recorte_o_giro_mal_escritos_no_impiden_numerar(self, ajustes):
        for clave, valor in (("/CropBox", ArrayObject([NumberObject(1)] * 3)), ("/Rotate", NameObject("/X"))):
            d = retocar(hoja(), lambda w: w.pages[0].__setitem__(NameObject(clave), valor))
            r = numeros_pagina.agregar_numeros_pagina(d, ajustes, Posicion.INFERIOR_CENTRO, formato="hoja{n}")
            assert "hoja1" in fitz.open(stream=r, filetype="pdf")[0].get_text()


# ------------------------------- restringidos ------------------------------
class TestSoloRestricciones:
    @pytest.mark.parametrize(
        "operacion",
        [
            lambda d, a: extraer.extraer_paginas(d, "1-2", a),
            lambda d, a: rotar.rotar_paginas(d, Rotacion(90), a),
            lambda d, a: unir.unir_pdfs([d, documento("B")], a),
            lambda d, a: insertar.insertar_pdf(d, d, 1, a),
            lambda d, a: metadatos.editar_metadatos(d, a, titulo="T"),
            lambda d, a: comprimir.comprimir_pdf(d, NivelCompresion.BAJA, a),
            lambda d, a: desproteger.desproteger_pdf(d, None, a),
        ],
        ids=["extraer", "girar", "unir", "insertar", "metadatos", "comprimir", "quitar"],
    )
    def test_no_pide_contrasena_y_sale_sin_restricciones(self, operacion, ajustes):
        r = abrir(operacion(restringir(documento()), ajustes))
        assert not r.is_encrypted and len(r.pages) >= 2

    def test_comprimir_uno_ya_optimizado_tambien_las_quita(self, ajustes):
        minimo = comprimir.comprimir_pdf(documento(), NivelCompresion.BAJA, ajustes)
        assert not abrir(comprimir.comprimir_pdf(restringir(minimo), NivelCompresion.BAJA, ajustes)).is_encrypted

    def test_se_puede_proteger(self, ajustes):
        r = proteger.proteger_pdf(restringir(documento()), "nueva", ajustes)
        with pytest.raises(PDFCifrado):
            extraer.extraer_paginas(r, "1", ajustes)
        assert len(abrir(r, "nueva").pages) == 3

    def test_a_imagenes(self, ajustes):
        assert len(a_imagenes.pdf_a_imagenes(restringir(documento()), FormatoImagen.JPG, ajustes, dpi=40)) == 3

    def test_info_distingue_los_tres_casos(self, ajustes, crear_pdf_cifrado):
        def ver(d, clave=None):
            i = info.obtener_info(d, "x", ajustes, clave)
            return i.cifrado, i.pide_contrasena, i.restringido, i.numero_paginas

        assert ver(documento()) == (False, False, False, 3)
        assert ver(restringir(documento())) == (True, False, True, 3)
        assert ver(crear_pdf_cifrado()) == (True, True, False, None)
        assert ver(crear_pdf_cifrado(), "clave123") == (True, True, False, 3)

    def test_miniaturas_lo_dicen(self, ajustes, crear_pdf_cifrado):
        assert miniaturas.generar_miniaturas(restringir(documento()), ajustes).restringido is True
        assert miniaturas.generar_miniaturas(documento(), ajustes).restringido is False
        assert miniaturas.generar_miniaturas(crear_pdf_cifrado(), ajustes, "clave123").restringido is False

    def test_quitar_contrasena_la_sigue_pidiendo_si_hace_falta(self, ajustes, crear_pdf_cifrado):
        with pytest.raises(PDFCifrado):
            desproteger.desproteger_pdf(crear_pdf_cifrado(), None, ajustes)

    def test_quitar_por_http_sin_escribir_ninguna(self, cliente):
        r = cliente.post("/api/pdf/desproteger", files={"archivo": ("a.pdf", restringir(documento()), "application/pdf")})
        assert r.status_code == 200 and not abrir(r.content).is_encrypted
