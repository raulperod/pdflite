"""Pruebas de las utilidades comunes: rangos, nombres, validacion y limites."""

import pytest

from app.utilidades.archivos import cambiar_extension, sanitizar_nombre
from app.utilidades.errores import (
    ArchivoInvalido,
    LimiteExcedido,
    ParametroInvalido,
)
from app.utilidades.rangos import parsear_paginas, parsear_rangos_division
from app.utilidades.validacion import (
    detectar_tipo_imagen,
    validar_numero_archivos,
    validar_numero_paginas,
)


# ----------------------------- parsear_paginas -----------------------------
class TestParsearPaginas:
    def test_rango_y_sueltas(self):
        assert parsear_paginas("1-3,5", 10) == [0, 1, 2, 4]

    def test_quita_duplicados_conserva_orden(self):
        assert parsear_paginas("3,1,3,2", 5) == [2, 0, 1]

    def test_rango_invertido_se_ordena_ascendente(self):
        # Un rango escrito al reves (3-1) se normaliza a orden ascendente.
        assert parsear_paginas("3-1", 5) == [0, 1, 2]

    def test_fuera_de_rango(self):
        with pytest.raises(ParametroInvalido):
            parsear_paginas("1,9", 5)

    def test_formato_invalido(self):
        with pytest.raises(ParametroInvalido):
            parsear_paginas("a-b", 5)

    def test_vacio(self):
        with pytest.raises(ParametroInvalido):
            parsear_paginas("   ", 5)


# ------------------------ parsear_rangos_division --------------------------
class TestParsearRangosDivision:
    def test_un_grupo_por_elemento(self):
        grupos = parsear_rangos_division("1-3,5,8-10", 10)
        assert grupos == [[0, 1, 2], [4], [7, 8, 9]]

    def test_fuera_de_rango(self):
        with pytest.raises(ParametroInvalido):
            parsear_rangos_division("1-99", 10)


# ----------------------------- sanitizar_nombre ----------------------------
class TestSanitizarNombre:
    def test_quita_ruta(self):
        assert sanitizar_nombre("../../etc/passwd") == "passwd"

    def test_quita_ruta_windows(self):
        assert sanitizar_nombre(r"C:\Users\x\secreto.pdf") == "secreto.pdf"

    def test_normaliza_acentos(self):
        assert sanitizar_nombre("informe año.pdf") == "informe_ano.pdf"

    def test_vacio_da_por_defecto(self):
        assert sanitizar_nombre("") == "archivo"
        assert sanitizar_nombre("...") == "archivo"

    def test_cambiar_extension(self):
        assert cambiar_extension("documento.docx", "pdf") == "documento.pdf"


# ------------------------- validacion magic bytes --------------------------
class TestDetectarTipoImagen:
    def test_png(self, crear_imagen):
        assert detectar_tipo_imagen(crear_imagen(fmt="PNG")) == "png"

    def test_jpeg(self, crear_imagen):
        assert detectar_tipo_imagen(crear_imagen(fmt="JPEG")) == "jpeg"

    def test_webp(self, crear_imagen):
        assert detectar_tipo_imagen(crear_imagen(fmt="WEBP")) == "webp"

    def test_no_imagen(self):
        assert detectar_tipo_imagen(b"esto no es una imagen") is None


# ------------------------------- limites -----------------------------------
class TestLimites:
    def test_minimo_archivos(self, ajustes):
        with pytest.raises(ArchivoInvalido):
            validar_numero_archivos(1, ajustes, minimo=2)

    def test_maximo_archivos(self, ajustes):
        with pytest.raises(LimiteExcedido):
            validar_numero_archivos(ajustes.max_archivos + 1, ajustes)

    def test_maximo_paginas(self, ajustes):
        with pytest.raises(LimiteExcedido):
            validar_numero_paginas(ajustes.max_paginas + 1, ajustes)

    def test_dentro_de_limites_ok(self, ajustes):
        validar_numero_archivos(2, ajustes, minimo=2)
        validar_numero_paginas(10, ajustes)
