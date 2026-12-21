"""Fixtures compartidas por las pruebas.

Incluye:
- `cliente`: TestClient de FastAPI para pruebas de integracion HTTP.
- `ajustes`: configuracion de la app.
- factories para generar PDFs e imagenes de prueba en memoria.
"""

import io
import pickle
import sys
from pathlib import Path

import pytest

# Permite importar el paquete "app" al ejecutar pytest desde la carpeta backend.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402
from reportlab.pdfgen import canvas  # noqa: E402

from app.config import obtener_ajustes  # noqa: E402
from app.main import app  # noqa: E402
from app.servicios.proteger import proteger_pdf  # noqa: E402
from app.utilidades.errores import ErrorPDF  # noqa: E402


@pytest.fixture(scope="session")
def ajustes():
    return obtener_ajustes()


async def _ejecutar_aqui(funcion, *args, **kwargs):
    """Como trabajos.ejecutar, pero en este proceso: rapido, y exige igualmente
    que todo lo que cruzaria entre procesos se pueda serializar."""
    funcion, args, kwargs = pickle.loads(pickle.dumps((funcion, args, kwargs)))
    try:
        return pickle.loads(pickle.dumps(funcion(*args, **kwargs)))
    except ErrorPDF as exc:
        raise pickle.loads(pickle.dumps(exc)) from None


@pytest.fixture
def cliente(monkeypatch):
    monkeypatch.setattr("app.rutas.pdf.ejecutar", _ejecutar_aqui)
    return TestClient(app)


@pytest.fixture
def cliente_real():
    """Con procesos de verdad."""
    return TestClient(app)


def _pdf(paginas=3, tamano=(595, 842)):
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=tamano)
    for i in range(paginas):
        c.setFont("Helvetica", 30)
        c.drawString(80, 700, f"Pagina {i + 1}")
        c.showPage()
    c.save()
    return buf.getvalue()


def _imagen(color=(255, 0, 0), fmt="PNG", tamano=(400, 300)):
    buf = io.BytesIO()
    Image.new("RGB", tamano, color).save(buf, format=fmt)
    return buf.getvalue()


@pytest.fixture
def crear_pdf():
    """Devuelve una funcion para generar PDFs de N paginas."""
    return _pdf


@pytest.fixture
def crear_imagen():
    """Devuelve una funcion para generar imagenes (PNG/JPEG/WEBP)."""
    return _imagen


@pytest.fixture
def crear_pdf_cifrado():
    """Devuelve una funcion que genera un PDF cifrado con contrasena."""

    def _crear(paginas=3, password="clave123"):
        return proteger_pdf(_pdf(paginas), password, obtener_ajustes())

    return _crear


def archivo_pdf(datos, nombre="doc.pdf"):
    """Construye la tupla de archivo para TestClient (multipart)."""
    return (nombre, datos, "application/pdf")
