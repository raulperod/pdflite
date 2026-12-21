"""Excepciones de dominio y manejadores de errores de FastAPI.

Las excepciones llevan un mensaje claro y orientado al usuario final, en
espanol, para poder mostrarlo directamente en la interfaz.
"""

from fastapi import Request, status
from fastapi.responses import JSONResponse


class ErrorPDF(Exception):
    """Error base de la aplicacion. Lleva mensaje y codigo HTTP."""

    codigo_http: int = status.HTTP_400_BAD_REQUEST
    # Campos que acompanan al mensaje en la respuesta JSON.
    extra: dict = {}

    def __init__(self, mensaje: str):
        self.mensaje = mensaje
        super().__init__(mensaje)


class ArchivoInvalido(ErrorPDF):
    """El archivo no es del tipo esperado o está corrupto."""

    codigo_http = status.HTTP_422_UNPROCESSABLE_ENTITY


class LimiteExcedido(ErrorPDF):
    """Se supero un limite (tamaño, número de archivos o páginas)."""

    codigo_http = status.HTTP_413_REQUEST_ENTITY_TOO_LARGE


class PDFCifrado(ErrorPDF):
    """El PDF está cifrado y se necesita contraseña para continuar."""

    codigo_http = status.HTTP_422_UNPROCESSABLE_ENTITY


class ContrasenaIncorrecta(ErrorPDF):
    """La contraseña proporcionada no abre el PDF."""

    codigo_http = status.HTTP_422_UNPROCESSABLE_ENTITY


class ParametroInvalido(ErrorPDF):
    """Un parametro de la peticion no es válido (ej. rango mal formado)."""

    codigo_http = status.HTTP_400_BAD_REQUEST


class ServicioOcupado(ErrorPDF):
    """Ya hay demasiados trabajos en marcha y en espera."""

    # 503 y no 502/504: Cloudflare puede cambiar esos por su propia pagina.
    codigo_http = status.HTTP_503_SERVICE_UNAVAILABLE
    # Los otros 503 son culpa del archivo; este se arregla volviendo a intentarlo.
    extra = {"ocupado": True}


class TrabajoAgotado(ErrorPDF):
    """El trabajo no termino a tiempo."""

    codigo_http = status.HTTP_503_SERVICE_UNAVAILABLE


class TrabajoInterrumpido(ErrorPDF):
    """El proceso del trabajo murio sin responder."""

    codigo_http = status.HTTP_503_SERVICE_UNAVAILABLE


def registrar_manejadores(app) -> None:
    """Registra los manejadores de excepciones en la app FastAPI."""

    @app.exception_handler(ErrorPDF)
    async def _manejar_error_pdf(_: Request, exc: ErrorPDF):
        return JSONResponse(
            status_code=exc.codigo_http,
            content={"error": exc.mensaje, **exc.extra},
        )

    @app.exception_handler(Exception)
    async def _manejar_error_generico(_: Request, exc: Exception):
        # No exponemos detalles internos al usuario. Este manejador corre fuera
        # de los middlewares, asi que la cabecera anti-cache se pone aqui.
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"error": "Algo falló al procesar el archivo. Vuelve a intentarlo; si se repite, prueba con otro archivo o avisa a quien administra este servidor."},
            headers={"Cache-Control": "no-store"},
        )
