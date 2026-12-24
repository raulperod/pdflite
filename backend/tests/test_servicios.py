"""Pruebas unitarias de los servicios (logica de negocio por herramienta)."""

import io

import fitz
import pytest
from PIL import Image

from app.modelos.esquemas import (
    FormatoImagen,
    ModoDivision,
    NivelCompresion,
    Orientacion,
    Posicion,
    Rotacion,
    TamanoPagina,
    TipoMarca,
)
from app.servicios import (
    a_imagenes,
    comprimir,
    desde_imagenes,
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
from app.utilidades.errores import (
    ArchivoInvalido,
    ContrasenaIncorrecta,
    LimiteExcedido,
    ParametroInvalido,
    PDFCifrado,
)
from app.utilidades.pdf_comun import abrir_lector


def num_paginas(datos, ajustes):
    return info.obtener_info(datos, "x", ajustes).numero_paginas


def es_pdf(datos):
    return datos[:5] == b"%PDF-"


# --------------------------------- unir ------------------------------------
class TestUnir:
    def test_combina_paginas(self, crear_pdf, ajustes):
        r = unir.unir_pdfs([crear_pdf(3), crear_pdf(2)], ajustes)
        assert es_pdf(r) and num_paginas(r, ajustes) == 5

    def test_requiere_dos(self, crear_pdf, ajustes):
        with pytest.raises(ArchivoInvalido):
            unir.unir_pdfs([crear_pdf(3)], ajustes)

    def test_con_rotaciones_por_pagina(self, crear_pdf, ajustes):
        import io

        from pypdf import PdfReader

        # 2 + 1 = 3 paginas; rotamos solo la pagina 2 (indice 1) a 90 grados.
        r = unir.unir_pdfs([crear_pdf(2), crear_pdf(1)], ajustes, rotaciones=[0, 90, 0])
        lector = PdfReader(io.BytesIO(r))
        assert lector.pages[0].rotation == 0
        assert lector.pages[1].rotation == 90
        assert lector.pages[2].rotation == 0

    def test_rotaciones_longitud_incorrecta(self, crear_pdf, ajustes):
        with pytest.raises(ParametroInvalido):
            unir.unir_pdfs([crear_pdf(2), crear_pdf(1)], ajustes, rotaciones=[90])


# ----------------------------- desde imagenes ------------------------------
class TestDesdeImagenes:
    def test_a4_auto(self, crear_imagen, ajustes):
        imgs = [
            (crear_imagen((255, 0, 0), "JPEG"), "jpeg"),
            (crear_imagen((0, 255, 0), "PNG"), "png"),
            (crear_imagen((0, 0, 255), "WEBP"), "webp"),
        ]
        r = desde_imagenes.crear_pdf_desde_imagenes(
            imgs, TamanoPagina.A4, Orientacion.AUTO, ajustes
        )
        assert es_pdf(r) and num_paginas(r, ajustes) == 3

    def test_ajustar_a_imagen(self, crear_imagen, ajustes):
        imgs = [(crear_imagen(fmt="PNG"), "png")]
        r = desde_imagenes.crear_pdf_desde_imagenes(
            imgs, TamanoPagina.AJUSTAR, Orientacion.AUTO, ajustes
        )
        assert es_pdf(r)


# -------------------------------- dividir ----------------------------------
class TestDividir:
    def test_rangos(self, crear_pdf, ajustes):
        salidas = dividir.dividir_pdf(crear_pdf(5), ModoDivision.RANGOS, ajustes, rangos="1-2,3")
        assert len(salidas) == 2

    def test_individual(self, crear_pdf, ajustes):
        salidas = dividir.dividir_pdf(crear_pdf(4), ModoDivision.INDIVIDUAL, ajustes)
        assert len(salidas) == 4

    def test_cada_n(self, crear_pdf, ajustes):
        salidas = dividir.dividir_pdf(crear_pdf(5), ModoDivision.CADA_N, ajustes, cada_n=2)
        assert len(salidas) == 3  # 2+2+1

    def test_rangos_sin_rangos(self, crear_pdf, ajustes):
        with pytest.raises(ParametroInvalido):
            dividir.dividir_pdf(crear_pdf(3), ModoDivision.RANGOS, ajustes)

    def test_cada_n_invalido(self, crear_pdf, ajustes):
        with pytest.raises(ParametroInvalido):
            dividir.dividir_pdf(crear_pdf(3), ModoDivision.CADA_N, ajustes, cada_n=0)


# ----------------------- extraer / eliminar / reordenar --------------------
class TestExtraerEliminarReordenar:
    def test_extraer(self, crear_pdf, ajustes):
        r = extraer.extraer_paginas(crear_pdf(5), "1,3", ajustes)
        assert num_paginas(r, ajustes) == 2

    def test_eliminar(self, crear_pdf, ajustes):
        r = eliminar.eliminar_paginas(crear_pdf(5), "2,4", ajustes)
        assert num_paginas(r, ajustes) == 3

    def test_eliminar_todas_falla(self, crear_pdf, ajustes):
        with pytest.raises(ParametroInvalido):
            eliminar.eliminar_paginas(crear_pdf(3), "1-3", ajustes)

    def test_reordenar(self, crear_pdf, ajustes):
        r = reordenar.reordenar_paginas(crear_pdf(3), "3,1,2", ajustes)
        assert num_paginas(r, ajustes) == 3

    def test_reordenar_no_permutacion(self, crear_pdf, ajustes):
        with pytest.raises(ParametroInvalido):
            reordenar.reordenar_paginas(crear_pdf(3), "1,2", ajustes)


# --------------------------------- rotar -----------------------------------
class TestRotar:
    def test_rotar_todas(self, crear_pdf, ajustes):
        r = rotar.rotar_paginas(crear_pdf(3), Rotacion.GRADOS_90, ajustes)
        assert es_pdf(r)

    def test_rotar_seleccion(self, crear_pdf, ajustes):
        r = rotar.rotar_paginas(crear_pdf(3), Rotacion.GRADOS_180, ajustes, paginas="1")
        assert es_pdf(r)


# ------------------------- comprimir / a imagenes --------------------------
class TestOptimizar:
    @pytest.mark.parametrize("nivel", list(NivelCompresion))
    def test_comprimir(self, crear_pdf, ajustes, nivel):
        r = comprimir.comprimir_pdf(crear_pdf(3), nivel, ajustes, objetivo_mb=1)
        assert es_pdf(r)

    def test_a_imagenes_png(self, crear_pdf, ajustes):
        salidas = a_imagenes.pdf_a_imagenes(crear_pdf(3), FormatoImagen.PNG, ajustes, dpi=72)
        assert len(salidas) == 3
        assert salidas[0][1][:8] == b"\x89PNG\r\n\x1a\n"

    def test_a_imagenes_jpg(self, crear_pdf, ajustes):
        salidas = a_imagenes.pdf_a_imagenes(crear_pdf(2), FormatoImagen.JPG, ajustes, dpi=72)
        assert len(salidas) == 2
        assert salidas[0][1][:3] == b"\xff\xd8\xff"

    def test_png_identico_al_de_pymupdf(self, crear_pdf, ajustes):
        datos = crear_pdf(1)
        png = a_imagenes.pdf_a_imagenes(datos, FormatoImagen.PNG, ajustes, dpi=150)[0][1]
        with fitz.open(stream=datos) as doc:
            pix = doc[0].get_pixmap(matrix=fitz.Matrix(150 / 72, 150 / 72), alpha=False)
        img = Image.open(io.BytesIO(png))
        assert (img.mode, img.size) == ("RGB", (pix.width, pix.height))
        assert img.tobytes() == pix.samples
        assert round(img.info["dpi"][0]) == 96

    def test_a_imagenes_limite_propio(self, crear_pdf, ajustes):
        pocos = ajustes.model_copy(update={"max_paginas_imagenes": 2})
        assert len(a_imagenes.pdf_a_imagenes(crear_pdf(2), FormatoImagen.PNG, pocos, dpi=72)) == 2
        with pytest.raises(LimiteExcedido, match="3 páginas.*máximo es 2"):
            a_imagenes.pdf_a_imagenes(crear_pdf(3), FormatoImagen.PNG, pocos, dpi=72)


# ---------------------------- proteger / desproteger -----------------------
class TestSeguridad:
    def test_roundtrip(self, crear_pdf, ajustes):
        protegido = proteger.proteger_pdf(crear_pdf(2), "secreta", ajustes)
        assert info.obtener_info(protegido, "x", ajustes).cifrado is True
        abierto = desproteger.desproteger_pdf(protegido, "secreta", ajustes)
        assert info.obtener_info(abierto, "x", ajustes).cifrado is False

    def test_contrasena_incorrecta(self, crear_pdf_cifrado, ajustes):
        cifrado = crear_pdf_cifrado(password="buena")
        with pytest.raises(ContrasenaIncorrecta):
            desproteger.desproteger_pdf(cifrado, "mala", ajustes)

    def test_proteger_requiere_contrasena(self, crear_pdf, ajustes):
        with pytest.raises(ParametroInvalido):
            proteger.proteger_pdf(crear_pdf(1), "", ajustes)


# ---------------------------- abrir_lector (cifrado) -----------------------
class TestAbrirLector:
    def test_cifrado_sin_contrasena(self, crear_pdf_cifrado, ajustes):
        with pytest.raises(PDFCifrado):
            abrir_lector(crear_pdf_cifrado(), ajustes)

    def test_cifrado_con_contrasena(self, crear_pdf_cifrado, ajustes):
        lector = abrir_lector(crear_pdf_cifrado(paginas=2, password="ok"), ajustes, contrasena="ok")
        assert len(lector.pages) == 2

    def test_corrupto(self, ajustes):
        with pytest.raises(ArchivoInvalido):
            abrir_lector(b"%PDF-1.4 basura corrupta", ajustes)


# --------------------------- edicion ligera --------------------------------
class TestEdicion:
    def test_marca_agua_texto(self, crear_pdf, ajustes):
        r = marca_agua.agregar_marca_agua(
            crear_pdf(2), ajustes, TipoMarca.TEXTO, Posicion.CENTRO, 0.3, texto="BORRADOR"
        )
        assert es_pdf(r) and num_paginas(r, ajustes) == 2

    def test_marca_agua_texto_vacio(self, crear_pdf, ajustes):
        with pytest.raises(ParametroInvalido):
            marca_agua.agregar_marca_agua(
                crear_pdf(1), ajustes, TipoMarca.TEXTO, Posicion.CENTRO, 0.3, texto=""
            )

    def test_marca_agua_imagen(self, crear_pdf, crear_imagen, ajustes):
        r = marca_agua.agregar_marca_agua(
            crear_pdf(1),
            ajustes,
            TipoMarca.IMAGEN,
            Posicion.INFERIOR_DERECHA,
            0.5,
            imagen_datos=crear_imagen(fmt="PNG"),
        )
        assert es_pdf(r)

    def test_numeros_pagina(self, crear_pdf, ajustes):
        r = numeros_pagina.agregar_numeros_pagina(
            crear_pdf(3), ajustes, Posicion.INFERIOR_CENTRO, formato="{n}/{total}"
        )
        assert es_pdf(r) and num_paginas(r, ajustes) == 3

    def test_insertar(self, crear_pdf, ajustes):
        r = insertar.insertar_pdf(crear_pdf(3), crear_pdf(2), 2, ajustes)
        assert num_paginas(r, ajustes) == 5

    def test_insertar_al_final(self, crear_pdf, ajustes):
        r = insertar.insertar_pdf(crear_pdf(3), crear_pdf(1), 99, ajustes)
        assert num_paginas(r, ajustes) == 4


# ------------------------------- utilidad ----------------------------------
class TestUtilidad:
    def test_info(self, crear_pdf, ajustes):
        inf = info.obtener_info(crear_pdf(4), "doc.pdf", ajustes)
        assert inf.numero_paginas == 4
        assert inf.tamano_bytes > 0
        assert inf.cifrado is False

    def test_info_cifrado(self, crear_pdf_cifrado, ajustes):
        inf = info.obtener_info(crear_pdf_cifrado(), "x.pdf", ajustes)
        assert inf.cifrado is True

    def test_metadatos(self, crear_pdf, ajustes):
        r = metadatos.editar_metadatos(crear_pdf(1), ajustes, titulo="Titulo", autor="Ana")
        inf = info.obtener_info(r, "x", ajustes)
        assert inf.titulo == "Titulo" and inf.autor == "Ana"

    def test_miniaturas_hasta_y_tamano(self, crear_pdf, ajustes):
        mini = miniaturas.generar_miniaturas(crear_pdf(3), ajustes, hasta=1)
        assert mini.numero_paginas == 3
        assert len(mini.miniaturas) == 1
        assert mini.miniaturas[0].ancho_pt and mini.miniaturas[0].alto_pt

    def test_miniaturas(self, crear_pdf, ajustes):
        mini = miniaturas.generar_miniaturas(crear_pdf(3), ajustes)
        assert mini.numero_paginas == 3
        assert mini.miniaturas[0].imagen.startswith("data:image/png;base64,")


class TestMarcaDentroDeLaHoja:
    def test_esquina_no_se_sale(self):
        from app.modelos.esquemas import Posicion
        mx, my = marca_agua.semitamano_texto("CONFIDENCIAL", "Helvetica-Bold", 48, 45)
        cx, cy = marca_agua.centro_dentro(Posicion.SUPERIOR_DERECHA, 595, 842, mx, my)
        assert cx + mx <= 595 - 28 + 1e-6 and cy + my <= 842 - 28 + 1e-6
        # En el centro no se mueve
        assert marca_agua.centro_dentro(Posicion.CENTRO, 595, 842, mx, my) == (595 / 2, 842 / 2)

    def test_marca_enorme_queda_centrada(self):
        from app.modelos.esquemas import Posicion
        assert marca_agua.centro_dentro(Posicion.SUPERIOR_IZQUIERDA, 100, 100, 500, 10)[0] == 50


class TestUnirConContrasena:
    def test_une_un_pdf_protegido_con_su_contrasena(self, crear_pdf, ajustes):
        import io
        from pypdf import PdfReader, PdfWriter
        lector = PdfReader(io.BytesIO(crear_pdf(2)))
        w = PdfWriter()
        for pag in lector.pages:
            w.add_page(pag)
        w.encrypt("clave")
        buf = io.BytesIO(); w.write(buf)
        r = unir.unir_pdfs([crear_pdf(1), buf.getvalue()], ajustes, contrasenas=[None, "clave"])
        assert len(PdfReader(io.BytesIO(r)).pages) == 3
