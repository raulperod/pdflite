"""Configuracion central cargada desde variables de entorno / .env.

Toda la configuracion sensible o ajustable vive aqui. Nunca se hardcodean
secretos en el codigo: se leen del entorno con valores por defecto razonables.
"""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Ajustes(BaseSettings):
    """Ajustes de la aplicacion (overridables por .env)."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # --- Metadatos de la app ---
    nombre_app: str = "PDFLITE"
    debug: bool = False

    # --- Limites de subida (anti-DoS) ---
    # Tamano maximo total por peticion, en megabytes.
    max_tamano_total_mb: int = 100
    # Tamano maximo por archivo individual, en megabytes.
    max_tamano_archivo_mb: int = 50
    # Numero maximo de archivos por peticion.
    max_archivos: int = 30
    # Numero maximo de paginas que se procesaran de un PDF.
    max_paginas: int = 2000

    # --- Trabajos (cada PDF se procesa en un proceso aparte) ---
    # Trabajos a la vez.
    trabajos_simultaneos: int = 2
    # Trabajos que pueden esperar turno; los siguientes se rechazan.
    trabajos_en_espera: int = 4
    # Plazo de cada trabajo, incluida la espera. Cloudflare corta a los 100 s.
    segundos_por_trabajo: int = 90

    # --- Render de imagenes / miniaturas ---
    # DPI por defecto al convertir PDF -> imagenes.
    dpi_imagenes: int = 150
    # Paginas maximas al convertir PDF -> imagenes (es lo mas lento).
    max_paginas_imagenes: int = 100
    # DPI de las miniaturas para la UI (bajo, solo previsualizacion).
    dpi_miniaturas: int = 40
    # Maximo de miniaturas que se generan de una vez.
    max_miniaturas: int = 500

    # --- CORS (solo necesario en desarrollo con Vite en otro puerto) ---
    # Lista separada por comas. En produccion el frontend se sirve desde la
    # misma app, por lo que CORS no es necesario.
    origenes_cors: str = "http://localhost:5173,http://127.0.0.1:5173"

    # --- Carpeta temporal base (vacio = temp del sistema) ---
    dir_temporal: str = ""

    @property
    def max_tamano_total_bytes(self) -> int:
        return self.max_tamano_total_mb * 1024 * 1024

    @property
    def max_tamano_archivo_bytes(self) -> int:
        return self.max_tamano_archivo_mb * 1024 * 1024

    @property
    def lista_origenes_cors(self) -> list[str]:
        return [o.strip() for o in self.origenes_cors.split(",") if o.strip()]


@lru_cache
def obtener_ajustes() -> Ajustes:
    """Devuelve una unica instancia cacheada de los ajustes."""
    return Ajustes()
