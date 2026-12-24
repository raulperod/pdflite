"""Ejecuta el trabajo pesado en procesos aparte, por turnos y con tiempo limite.

Son procesos y no hilos porque PyMuPDF no admite varios hilos y pypdf es Python
puro. Cada trabajo tiene su proceso, que muere al acabar: devuelve toda su
memoria y, si un PDF lo tumba, los demas trabajos y la web siguen igual.
"""

import asyncio
import multiprocessing
import multiprocessing.connection
import sys
import threading
import time
import traceback
from functools import lru_cache
from typing import Any, Callable

from ..config import obtener_ajustes
from .errores import ErrorPDF, ServicioOcupado, TrabajoAgotado, TrabajoInterrumpido

_OCUPADO = "Hay muchas tareas en marcha. Vuelve a intentarlo en un minuto."


@lru_cache
def _contexto():
    if sys.platform != "linux":
        return multiprocessing.get_context("spawn")
    # Un servidor de procesos con los modulos ya cargados: arrancar cuesta poco.
    contexto = multiprocessing.get_context("forkserver")
    contexto.set_forkserver_preload(["app.rutas.pdf"])
    return contexto


_tuberia = None  # solo en el proceso de un trabajo


def dejar_avance(valor: Any) -> None:
    """Desde un trabajo: un resultado que ya vale. Si el plazo se agota o el
    proceso muere antes de terminar, se entrega el ultimo. Fuera, no hace nada."""
    if _tuberia is not None:
        _tuberia.send(("avance", valor))


def _en_el_hijo(salida, funcion, args, kwargs) -> None:
    global _tuberia
    _tuberia = salida
    try:
        salida.send(("ok", funcion(*args, **kwargs)))
    except ErrorPDF as exc:
        salida.send(("pdf", exc))
    except BaseException as exc:  # noqa: BLE001
        # El mensaje podria llevar datos del documento: solo se registra donde fallo.
        salida.send(("inesperado", (type(exc).__name__, "".join(traceback.format_tb(exc.__traceback__)))))
    finally:
        salida.close()


class _Trabajo:
    """Un proceso. `correr` bloquea (va en un hilo); `matar` se llama desde otro."""

    def __init__(self, funcion, args, kwargs):
        self._entrada, self._salida = _contexto().Pipe(duplex=False)
        self._proceso = _contexto().Process(
            target=_en_el_hijo, args=(self._salida, funcion, args, kwargs), daemon=True
        )
        self._cerrojo = threading.Lock()
        self._cancelado = False
        self._en_marcha = False
        self.avances: list[Any] = []  # el ultimo de dejar_avance, si hay

    def correr(self) -> tuple[str, Any]:
        try:
            with self._cerrojo:
                if self._cancelado:
                    return ("muerto", None)
                self._proceso.start()
                self._en_marcha = True
            self._salida.close()
            # Se vigila tambien el proceso: en Windows, si muere mientras arranca, queda
            # abierta una copia de la tuberia y recv() no terminaria nunca.
            while True:
                multiprocessing.connection.wait([self._entrada, self._proceso.sentinel])
                try:
                    if not self._entrada.poll():
                        return ("muerto", None)
                    estado, valor = self._entrada.recv()
                except (EOFError, OSError):
                    return ("muerto", None)
                if estado != "avance":
                    return (estado, valor)
                self.avances[:] = [valor]
        finally:
            self._salida.close()
            self._entrada.close()
            with self._cerrojo:
                if self._en_marcha:
                    self._en_marcha = False
                    self._proceso.join(1)
                    if self._proceso.is_alive():
                        self._proceso.kill()
                        self._proceso.join()
                    self._proceso.close()

    def matar(self) -> None:
        with self._cerrojo:
            self._cancelado = True
            if self._en_marcha:
                self._proceso.kill()


class Ejecutor:
    """Hasta `simultaneos` trabajos a la vez y `en_espera` esperando turno.

    `segundos` es el plazo total de cada trabajo, incluida la espera.
    """

    def __init__(self, simultaneos: int, en_espera: int, segundos: float):
        self._maximo = simultaneos + en_espera
        self._segundos = segundos
        self._turnos = asyncio.Semaphore(simultaneos)
        self._dentro = 0

    async def ejecutar(self, funcion: Callable, /, *args, **kwargs) -> Any:
        if self._dentro >= self._maximo:
            raise ServicioOcupado(_OCUPADO)
        self._dentro += 1
        con_turno = False
        llegada, espera = time.monotonic(), 0.0
        trabajo = _Trabajo(funcion, args, kwargs)
        try:
            async with asyncio.timeout(self._segundos):
                await self._turnos.acquire()
                con_turno = True
                espera = time.monotonic() - llegada
                estado, valor = await self._en_proceso(trabajo)
        except TimeoutError as exc:
            if not con_turno:
                # No llego a empezar: el archivo no tiene la culpa.
                raise ServicioOcupado(_OCUPADO) from exc
            if trabajo.avances:
                return trabajo.avances[0]
            if espera > self._segundos / 5:
                # Empezo tarde: con el plazo entero quiza habria acabado.
                raise ServicioOcupado(_OCUPADO) from exc
            raise TrabajoAgotado(
                "El archivo tardó demasiado en procesarse. Prueba con uno más pequeño o con menos páginas."
            ) from exc
        finally:
            self._dentro -= 1

        if estado == "ok":
            return valor
        if estado == "pdf":
            raise valor
        if estado == "inesperado":
            nombre, traza = valor
            print(f"Error inesperado en un trabajo ({nombre}):\n{traza}", file=sys.stderr, flush=True)
            raise RuntimeError(f"Error inesperado en un trabajo: {nombre}")
        if trabajo.avances:
            return trabajo.avances[0]
        raise TrabajoInterrumpido("No se pudo procesar este archivo. Prueba con otro o con menos páginas.")

    async def _en_proceso(self, trabajo: _Trabajo) -> tuple[str, Any]:
        """Con el turno ya tomado. El turno se devuelve cuando el proceso ha muerto."""
        try:
            hilo = asyncio.ensure_future(asyncio.to_thread(trabajo.correr))
        except BaseException:
            self._turnos.release()
            raise
        hilo.add_done_callback(self._al_terminar)
        try:
            return await asyncio.shield(hilo)
        except asyncio.CancelledError:
            # Tiempo agotado o peticion cancelada. En un hilo: puede estar arrancando.
            threading.Thread(target=trabajo.matar, daemon=True).start()
            raise

    def _al_terminar(self, hilo: asyncio.Future) -> None:
        self._turnos.release()
        if not hilo.cancelled():
            hilo.exception()  # ya se entrego a quien esperaba; evita un aviso


@lru_cache
def _ejecutor() -> Ejecutor:
    ajustes = obtener_ajustes()
    return Ejecutor(
        ajustes.trabajos_simultaneos, ajustes.trabajos_en_espera, ajustes.segundos_por_trabajo
    )


async def ejecutar(funcion: Callable, /, *args, **kwargs) -> Any:
    """Ejecuta `funcion` (de nivel de modulo) en otro proceso y devuelve su resultado."""
    return await _ejecutor().ejecutar(funcion, *args, **kwargs)
