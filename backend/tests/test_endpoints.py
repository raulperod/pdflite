"""Pruebas de integracion de los endpoints (capa HTTP, multipart)."""


def pdf_file(datos, nombre="doc.pdf"):
    return (nombre, datos, "application/pdf")


# --------------------------------- basicos ---------------------------------
class TestBasicos:
    def test_salud(self, cliente):
        r = cliente.get("/api/salud")
        assert r.status_code == 200 and r.json()["estado"] == "ok"

    def test_limites(self, cliente):
        r = cliente.get("/api/limites")
        assert r.status_code == 200 and "max_archivos" in r.json()


# ------------------------------- unir / crear ------------------------------
class TestUnirCrear:
    def test_unir(self, cliente, crear_pdf):
        files = [("archivos", pdf_file(crear_pdf(2))), ("archivos", pdf_file(crear_pdf(3)))]
        r = cliente.post("/api/pdf/unir", files=files)
        assert r.status_code == 200
        assert r.headers["content-type"] == "application/pdf"
        assert r.content[:5] == b"%PDF-"

    def test_unir_un_solo_archivo_falla(self, cliente, crear_pdf):
        files = [("archivos", pdf_file(crear_pdf(2)))]
        r = cliente.post("/api/pdf/unir", files=files)
        assert r.status_code == 422
        assert "error" in r.json()

    def test_unir_con_rotaciones(self, cliente, crear_pdf):
        files = [("archivos", pdf_file(crear_pdf(2))), ("archivos", pdf_file(crear_pdf(1)))]
        r = cliente.post("/api/pdf/unir", files=files, data={"rotaciones": "0,90,0"})
        assert r.status_code == 200 and r.content[:5] == b"%PDF-"

    def test_unir_rotacion_invalida(self, cliente, crear_pdf):
        files = [("archivos", pdf_file(crear_pdf(2))), ("archivos", pdf_file(crear_pdf(1)))]
        r = cliente.post("/api/pdf/unir", files=files, data={"rotaciones": "0,45,0"})
        assert r.status_code == 400 and "error" in r.json()

    def test_desde_imagenes(self, cliente, crear_imagen):
        files = [
            ("archivos", ("a.png", crear_imagen(fmt="PNG"), "image/png")),
            ("archivos", ("b.jpg", crear_imagen(fmt="JPEG"), "image/jpeg")),
        ]
        r = cliente.post(
            "/api/pdf/desde-imagenes", files=files, data={"tamano": "a4", "orientacion": "auto"}
        )
        assert r.status_code == 200 and r.content[:5] == b"%PDF-"


# ----------------------------- dividir / extraer ---------------------------
class TestDividirExtraer:
    def test_dividir_individual_devuelve_zip(self, cliente, crear_pdf):
        r = cliente.post(
            "/api/pdf/dividir", files={"archivo": pdf_file(crear_pdf(3))}, data={"modo": "individual"}
        )
        assert r.status_code == 200
        assert r.headers["content-type"] == "application/zip"

    def test_dividir_rango_unico_devuelve_pdf(self, cliente, crear_pdf):
        r = cliente.post(
            "/api/pdf/dividir",
            files={"archivo": pdf_file(crear_pdf(5))},
            data={"modo": "rangos", "rangos": "1-3"},
        )
        assert r.status_code == 200 and r.headers["content-type"] == "application/pdf"

    def test_extraer(self, cliente, crear_pdf):
        r = cliente.post(
            "/api/pdf/extraer-paginas", files={"archivo": pdf_file(crear_pdf(5))}, data={"paginas": "1,3"}
        )
        assert r.status_code == 200 and r.content[:5] == b"%PDF-"

    def test_eliminar(self, cliente, crear_pdf):
        r = cliente.post(
            "/api/pdf/eliminar-paginas", files={"archivo": pdf_file(crear_pdf(5))}, data={"paginas": "2"}
        )
        assert r.status_code == 200 and r.content[:5] == b"%PDF-"


# -------------------------------- organizar --------------------------------
class TestOrganizar:
    def test_reordenar(self, cliente, crear_pdf):
        r = cliente.post(
            "/api/pdf/reordenar", files={"archivo": pdf_file(crear_pdf(3))}, data={"orden": "3,1,2"}
        )
        assert r.status_code == 200 and r.content[:5] == b"%PDF-"

    def test_rotar(self, cliente, crear_pdf):
        r = cliente.post(
            "/api/pdf/rotar", files={"archivo": pdf_file(crear_pdf(2))}, data={"grados": "90"}
        )
        assert r.status_code == 200 and r.content[:5] == b"%PDF-"

    def test_rotar_grados_invalidos(self, cliente, crear_pdf):
        r = cliente.post(
            "/api/pdf/rotar", files={"archivo": pdf_file(crear_pdf(2))}, data={"grados": "45"}
        )
        assert r.status_code == 400 and "error" in r.json()


# --------------------------- optimizar / convertir -------------------------
class TestOptimizar:
    def test_comprimir(self, cliente, crear_pdf):
        r = cliente.post(
            "/api/pdf/comprimir", files={"archivo": pdf_file(crear_pdf(3))}, data={"nivel": "media"}
        )
        assert r.status_code == 200 and r.content[:5] == b"%PDF-"

    def test_a_imagenes_multipagina_zip(self, cliente, crear_pdf):
        r = cliente.post(
            "/api/pdf/a-imagenes",
            files={"archivo": pdf_file(crear_pdf(3))},
            data={"formato": "png", "dpi": "72"},
        )
        assert r.status_code == 200 and r.headers["content-type"] == "application/zip"

    def test_a_imagenes_una_pagina_imagen(self, cliente, crear_pdf):
        r = cliente.post(
            "/api/pdf/a-imagenes",
            files={"archivo": pdf_file(crear_pdf(1))},
            data={"formato": "png", "dpi": "72"},
        )
        assert r.status_code == 200
        assert r.headers["content-type"].startswith("image/png")


# -------------------------------- seguridad --------------------------------
class TestSeguridad:
    def test_proteger_y_consultar_info(self, cliente, crear_pdf):
        r = cliente.post(
            "/api/pdf/proteger", files={"archivo": pdf_file(crear_pdf(2))}, data={"contrasena": "abc123"}
        )
        assert r.status_code == 200
        protegido = r.content
        r2 = cliente.post("/api/pdf/info", files={"archivo": pdf_file(protegido)})
        assert r2.status_code == 200 and r2.json()["cifrado"] is True

    def test_desproteger_contrasena_incorrecta(self, cliente, crear_pdf_cifrado):
        cifrado = crear_pdf_cifrado(password="correcta")
        r = cliente.post(
            "/api/pdf/desproteger", files={"archivo": pdf_file(cifrado)}, data={"contrasena": "mala"}
        )
        assert r.status_code == 422 and "error" in r.json()

    def test_endpoint_rechaza_cifrado_sin_contrasena(self, cliente, crear_pdf_cifrado):
        cifrado = crear_pdf_cifrado()
        r = cliente.post(
            "/api/pdf/extraer-paginas", files={"archivo": pdf_file(cifrado)}, data={"paginas": "1"}
        )
        assert r.status_code == 422 and "error" in r.json()


# ------------------------------ edicion ligera -----------------------------
class TestEdicion:
    def test_marca_agua_texto(self, cliente, crear_pdf):
        r = cliente.post(
            "/api/pdf/marca-agua",
            files={"archivo": pdf_file(crear_pdf(2))},
            data={"tipo": "texto", "texto": "BORRADOR", "posicion": "centro", "opacidad": "0.3"},
        )
        assert r.status_code == 200 and r.content[:5] == b"%PDF-"

    def test_marca_agua_imagen_con_archivo(self, cliente, crear_pdf, crear_imagen):
        r = cliente.post(
            "/api/pdf/marca-agua",
            files={
                "archivo": pdf_file(crear_pdf(1)),
                "imagen": ("logo.png", crear_imagen(fmt="PNG"), "image/png"),
            },
            data={"tipo": "imagen", "posicion": "centro", "opacidad": "0.5"},
        )
        assert r.status_code == 200 and r.content[:5] == b"%PDF-"

    def test_marca_agua_imagen_sin_archivo_falla(self, cliente, crear_pdf):
        r = cliente.post(
            "/api/pdf/marca-agua",
            files={"archivo": pdf_file(crear_pdf(1))},
            data={"tipo": "imagen", "posicion": "centro", "opacidad": "0.5"},
        )
        assert r.status_code == 400 and "error" in r.json()

    def test_numeros_pagina(self, cliente, crear_pdf):
        r = cliente.post(
            "/api/pdf/numeros-pagina",
            files={"archivo": pdf_file(crear_pdf(3))},
            data={"posicion": "inferior-centro", "formato": "{n}/{total}"},
        )
        assert r.status_code == 200 and r.content[:5] == b"%PDF-"

    def test_insertar(self, cliente, crear_pdf):
        r = cliente.post(
            "/api/pdf/insertar",
            files={
                "archivo_base": pdf_file(crear_pdf(3), "base.pdf"),
                "archivo_insertar": pdf_file(crear_pdf(2), "ins.pdf"),
            },
            data={"posicion": "2"},
        )
        assert r.status_code == 200 and r.content[:5] == b"%PDF-"


# -------------------------------- utilidad ---------------------------------
class TestUtilidad:
    def test_info(self, cliente, crear_pdf):
        r = cliente.post("/api/pdf/info", files={"archivo": pdf_file(crear_pdf(4))})
        assert r.status_code == 200
        cuerpo = r.json()
        assert cuerpo["numero_paginas"] == 4 and cuerpo["cifrado"] is False

    def test_metadatos(self, cliente, crear_pdf):
        r = cliente.post(
            "/api/pdf/metadatos",
            files={"archivo": pdf_file(crear_pdf(1))},
            data={"titulo": "Doc", "autor": "Ana"},
        )
        assert r.status_code == 200 and r.content[:5] == b"%PDF-"

    def test_miniaturas(self, cliente, crear_pdf):
        r = cliente.post("/api/pdf/miniaturas", files={"archivo": pdf_file(crear_pdf(3))})
        assert r.status_code == 200
        cuerpo = r.json()
        assert cuerpo["numero_paginas"] == 3
        assert cuerpo["miniaturas"][0]["imagen"].startswith("data:image/png;base64,")


# -------------------------------- validacion -------------------------------
class TestValidacion:
    def test_archivo_no_pdf(self, cliente):
        r = cliente.post("/api/pdf/info", files={"archivo": ("falso.pdf", b"no soy un pdf", "application/pdf")})
        assert r.status_code == 422 and "error" in r.json()

    def test_imagen_invalida_en_desde_imagenes(self, cliente):
        files = [("archivos", ("x.png", b"no soy imagen", "image/png"))]
        r = cliente.post("/api/pdf/desde-imagenes", files=files)
        assert r.status_code == 422 and "error" in r.json()


class TestCabecerasCache:
    """Cloudflare no debe guardar en cache los PDF de los usuarios."""

    def test_api_no_se_guarda_en_cache(self, cliente):
        for ruta in ("/api/salud", "/api/limites"):
            assert cliente.get(ruta).headers.get("cache-control") == "no-store"

    def test_errores_de_api_tampoco(self, cliente):
        r = cliente.post("/api/pdf/no-existe")
        assert r.status_code >= 400  # 404 o 405 segun exista frontend/dist
        assert r.headers.get("cache-control") == "no-store"

    def test_fuera_de_api_no_se_toca(self, cliente):
        r = cliente.get("/no-es-api")
        assert r.headers.get("cache-control") != "no-store"

    def test_ruta_que_solo_empieza_por_api_no_se_toca(self, cliente):
        r = cliente.get("/apidocs.html")
        assert r.headers.get("cache-control") != "no-store"

    def test_error_inesperado_tampoco(self):
        from fastapi.testclient import TestClient
        from app.main import app

        async def _rompe():
            raise RuntimeError("fallo interno")

        from fastapi.routing import APIRoute

        # Delante del montaje del frontend, que captura cualquier ruta.
        app.router.routes.insert(0, APIRoute("/api/_prueba_500", _rompe))
        try:
            r = TestClient(app, raise_server_exceptions=False).get("/api/_prueba_500")
            assert r.status_code == 500
            assert r.headers.get("cache-control") == "no-store"
        finally:
            app.router.routes[:] = [x for x in app.router.routes if getattr(x, "path", "") != "/api/_prueba_500"]
