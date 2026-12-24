"""Los endpoints procesan los PDF fuera de la web."""

import asyncio
import io
import multiprocessing
import socket
import threading
import time
import zipfile

import httpx
import pytest
import uvicorn
from fastapi.routing import APIRoute

from app.main import app
from app.rutas import pdf as rutas
from app.utilidades.errores import ServicioOcupado
from app.utilidades.trabajos import Ejecutor
from tests.funciones_trabajo import dormir

_PDF, _IMG = "pdf", "imagen"

# Peticion valida de cada endpoint: (archivos, campos).
CASOS = {
    "/unir": ([("archivos", _PDF), ("archivos", _PDF)], {}),
    "/desde-imagenes": ([("archivos", _IMG)], {}),
    "/dividir": ([("archivo", _PDF)], {"modo": "individual"}),
    "/extraer-paginas": ([("archivo", _PDF)], {"paginas": "1"}),
    "/eliminar-paginas": ([("archivo", _PDF)], {"paginas": "1"}),
    "/reordenar": ([("archivo", _PDF)], {"orden": "2,1"}),
    "/rotar": ([("archivo", _PDF)], {"grados": "90"}),
    "/comprimir": ([("archivo", _PDF)], {}),
    "/a-imagenes": ([("archivo", _PDF)], {}),
    "/proteger": ([("archivo", _PDF)], {"contrasena": "x"}),
    "/desproteger": ([("archivo", _PDF)], {"contrasena": "x"}),
    "/marca-agua": ([("archivo", _PDF)], {"texto": "x"}),
    "/numeros-pagina": ([("archivo", _PDF)], {}),
    "/insertar": ([("archivo_base", _PDF), ("archivo_insertar", _PDF)], {"posicion": "0"}),
    "/info": ([("archivo", _PDF)], {}),
    "/metadatos": ([("archivo", _PDF)], {"titulo": "x"}),
    "/paginas": ([("archivo", _PDF)], {}),
    "/buscar-texto": ([("archivo", _PDF)], {"texto": "x"}),
    "/tachar": ([("archivo", _PDF)], {"marcas": "{\"zonas\": [[1, 0.1, 0.1, 0.1, 0.1]]}"}),
    "/campos": ([("archivo", _PDF)], {}),
    "/rellenar": ([("archivo", _PDF)], {"cambios": "{\"palomas\": [{\"pagina\": 1, \"x\": 0.1, \"y\": 0.1, \"w\": 0.1, \"h\": 0.1}]}"}),
    "/escaneadas": ([("archivo", _PDF)], {}),
    "/reconocer": ([("archivo", _PDF)], {"paginas": "1"}),
    "/anadir-texto": ([("archivo", _PDF), ("texto", "texto")], {}),
    "/miniaturas": ([("archivo", _PDF)], {}),
}
_RUTAS = [r.path.removeprefix("/api/pdf") for r in rutas.router.routes if isinstance(r, APIRoute)]


@pytest.mark.parametrize("ruta", _RUTAS)
def test_todos_los_endpoints_usan_el_ejecutor(ruta, cliente, crear_pdf, crear_imagen, monkeypatch):
    async def lleno(*_, **__):
        raise ServicioOcupado("lleno")

    monkeypatch.setattr("app.rutas.pdf.ejecutar", lleno)
    archivos, campos = CASOS[ruta]
    contenido = {"texto": ("t.json", b"{}", "application/json"), _PDF: ("a.pdf", crear_pdf(2), "application/pdf"), _IMG: ("a.png", crear_imagen(), "image/png")}
    r = cliente.post(f"/api/pdf{ruta}", files=[(campo, contenido[t]) for campo, t in archivos], data=campos)
    # «ocupado» distingue esto de un PDF que tumba su proceso: la interfaz reintenta.
    assert r.status_code == 503 and r.json() == {"error": "lleno", "ocupado": True}


def test_unir_real(cliente_real, crear_pdf):
    files = [("archivos", ("a.pdf", crear_pdf(n), "application/pdf")) for n in (2, 3)]
    r = cliente_real.post("/api/pdf/unir", files=files)
    assert r.status_code == 200 and r.content[:5] == b"%PDF-"
    assert r.headers["X-PDFLITE-Paginas"] == "5"
    assert r.headers["content-disposition"] == 'attachment; filename="a_unido.pdf"'


def test_dividir_real(cliente_real, crear_pdf):
    r = cliente_real.post(
        "/api/pdf/dividir", files={"archivo": ("a.pdf", crear_pdf(3), "application/pdf")}, data={"modo": "individual"}
    )
    assert r.status_code == 200 and r.headers["content-type"] == "application/zip"
    assert r.headers["X-PDFLITE-Archivos"] == "3"
    with zipfile.ZipFile(io.BytesIO(r.content)) as z:
        assert len(z.namelist()) == 3 and all(z.read(n)[:5] == b"%PDF-" for n in z.namelist())


def test_contrasena_incorrecta_real(cliente_real, crear_pdf_cifrado):
    r = cliente_real.post(
        "/api/pdf/rotar",
        files={"archivo": ("a.pdf", crear_pdf_cifrado(1), "application/pdf")},
        data={"grados": "90", "contrasena": "mala"},
    )
    assert r.status_code == 422 and "contraseña del PDF es incorrecta" in r.json()["error"]


def test_salud_responde_durante_un_trabajo_largo(monkeypatch, crear_pdf):
    async def caso():
        ejecutor = Ejecutor(2, 4, 30)
        monkeypatch.setattr("app.rutas.pdf.ejecutar", lambda *_, **__: ejecutor.ejecutar(dormir, 3))
        transporte = httpx.ASGITransport(app=app, raise_app_exceptions=False)
        async with httpx.AsyncClient(transport=transporte, base_url="http://x") as c:
            archivo = {"archivo": ("a.pdf", crear_pdf(1), "application/pdf")}
            largas = [asyncio.create_task(c.post("/api/pdf/rotar", files=archivo)) for _ in range(2)]
            await asyncio.sleep(1)
            t0 = time.monotonic()
            r = await c.get("/api/salud")
            tardo = time.monotonic() - t0
            assert r.status_code == 200 and tardo < 0.5
            assert not any(t.done() for t in largas)
            await asyncio.gather(*largas)

    asyncio.run(caso())


@pytest.fixture
def servidor():
    """La app en un uvicorn de verdad: TestClient no simula que el cliente se va."""
    config = uvicorn.Config(app, host="127.0.0.1", port=0, log_level="error")
    s = uvicorn.Server(config)
    hilo = threading.Thread(target=s.run, daemon=True)
    hilo.start()
    while not s.started:
        time.sleep(0.02)
    yield s.servers[0].sockets[0].getsockname()[1]
    s.should_exit = True
    hilo.join(10)


def _hijos_hasta(vacio, segundos):
    limite = time.monotonic() + segundos
    while bool(multiprocessing.active_children()) == vacio and time.monotonic() < limite:
        time.sleep(0.05)
    return bool(multiprocessing.active_children()) != vacio


def test_si_el_cliente_se_va_el_trabajo_termina(servidor, monkeypatch, crear_pdf):
    ejecutor = Ejecutor(1, 0, 60)
    monkeypatch.setattr("app.rutas.pdf.ejecutar", lambda *_, **__: ejecutor.ejecutar(dormir, 60))
    peticion = httpx.Request(
        "POST", f"http://127.0.0.1:{servidor}/api/pdf/rotar", files={"archivo": ("a.pdf", crear_pdf(1), "application/pdf")}
    )
    cuerpo = peticion.read()
    cabeceras = "".join(f"{k}: {v}\r\n" for k, v in peticion.headers.items())
    with socket.create_connection(("127.0.0.1", servidor)) as s:
        s.sendall(f"POST /api/pdf/rotar HTTP/1.1\r\n{cabeceras}\r\n".encode() + cuerpo)
        assert _hijos_hasta(False, 5), "el trabajo no empezo"
    assert _hijos_hasta(True, 5), "el trabajo sigue aunque ya no hay nadie esperando"


def test_subida_grande_llega_entera(servidor, crear_pdf):
    # Varios MB: el cuerpo llega en muchos trozos. El relleno tras %%EOF es valido.
    grande = crear_pdf(3) + b"\n%" + b"x" * 5_000_000
    r = httpx.post(
        f"http://127.0.0.1:{servidor}/api/pdf/info", files={"archivo": ("a.pdf", grande, "application/pdf")}, timeout=20
    )
    assert r.status_code == 200 and r.json()["numero_paginas"] == 3
    assert r.headers["cache-control"] == "no-store"
