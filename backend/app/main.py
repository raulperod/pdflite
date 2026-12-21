"""Punto de entrada de la API FastAPI de PDFLITE.

En desarrollo, el frontend corre en Vite (puerto 5173) y habla con esta API via
proxy; por eso se habilita CORS para ese origen. En produccion, se construye el
frontend (`npm run build`) y esta misma app sirve los archivos estaticos de
`frontend/dist`, sin necesidad de CORS.
"""

from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .config import obtener_ajustes
from .rutas import pdf
from .utilidades.desconexion import CortarSiSeVa
from .utilidades.errores import registrar_manejadores

ajustes = obtener_ajustes()

app = FastAPI(
    title="PDFLITE",
    description="Caja de herramientas web para gestion y manipulacion de PDFs.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ajustes.lista_origenes_cors,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def sin_cache_api(request: Request, call_next):
    """Ningun proxy (p. ej. Cloudflare) debe guardar los PDF de los usuarios."""
    respuesta = await call_next(request)
    ruta = request.url.path
    if ruta == "/api" or ruta.startswith("/api/"):
        respuesta.headers["Cache-Control"] = "no-store"
    return respuesta


app.add_middleware(CortarSiSeVa)
registrar_manejadores(app)
app.include_router(pdf.router)


@app.get("/api/salud")
async def salud():
    return {"estado": "ok", "app": ajustes.nombre_app, "version": app.version}


@app.get("/api/limites")
async def limites():
    """Limites de subida para que el frontend pueda mostrarlos y prevalidar."""
    return {
        "max_tamano_total_mb": ajustes.max_tamano_total_mb,
        "max_tamano_archivo_mb": ajustes.max_tamano_archivo_mb,
        "max_archivos": ajustes.max_archivos,
        "max_paginas": ajustes.max_paginas,
    }


# --- Servir el frontend compilado (si existe) ---
_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if _DIST.is_dir():
    app.mount("/", StaticFiles(directory=str(_DIST), html=True), name="frontend")
