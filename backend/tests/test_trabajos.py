"""Pruebas del ejecutor: turno, espera, tiempo limite y errores entre procesos."""

import asyncio
import faulthandler
import multiprocessing
import time

import pytest

from app.utilidades.errores import (
    ContrasenaIncorrecta,
    ServicioOcupado,
    TrabajoAgotado,
    TrabajoInterrumpido,
)
from app.utilidades.trabajos import Ejecutor
from tests.funciones_trabajo import avanzar_y, dormir, falla_pdf, falla_rara, marcar, morir, sumar


def _sin_hijos(segundos=5):
    limite = time.monotonic() + segundos
    while multiprocessing.active_children() and time.monotonic() < limite:
        time.sleep(0.05)
    return not multiprocessing.active_children()


def test_devuelve_el_resultado():
    assert asyncio.run(Ejecutor(2, 4, 30).ejecutar(sumar, 2, b=3)) == 5


def test_conserva_el_error_pdf():
    with pytest.raises(ContrasenaIncorrecta, match="contraseña del PDF es incorrecta") as e:
        asyncio.run(Ejecutor(2, 4, 30).ejecutar(falla_pdf))
    assert e.value.codigo_http == 422


def test_error_inesperado_no_filtra_su_contenido(capfd):
    with pytest.raises(RuntimeError) as e:
        asyncio.run(Ejecutor(2, 4, 30).ejecutar(falla_rara))
    assert "KeyError" in str(e.value) and "dato-secreto" not in str(e.value)
    registro = capfd.readouterr().err
    assert "falla_rara" in registro and "KeyError" in registro
    # La linea de codigo puede salir en el registro; el mensaje de la excepcion, no.
    assert "KeyError: 'dato-secreto'" not in registro


def test_no_pasa_de_dos_a_la_vez(tmp_path):
    async def caso():
        ejecutor = Ejecutor(2, 4, 30)
        await asyncio.gather(*(ejecutor.ejecutar(marcar, str(tmp_path), 0.5) for _ in range(4)))

    asyncio.run(caso())
    tramos = [tuple(map(float, f.read_text().split())) for f in tmp_path.iterdir()]
    assert len(tramos) == 4
    assert max(sum(a <= inicio < b for a, b in tramos) for inicio, _ in tramos) == 2


def test_rechaza_si_la_cola_esta_llena():
    async def caso():
        ejecutor = Ejecutor(1, 1, 30)
        previas = [asyncio.create_task(ejecutor.ejecutar(dormir, 2)) for _ in range(2)]
        await asyncio.sleep(0.1)
        t0 = time.monotonic()
        with pytest.raises(ServicioOcupado, match="^Hay muchas tareas en marcha. Vuelve a intentarlo en un minuto.$") as e:
            await ejecutor.ejecutar(dormir, 2)
        assert time.monotonic() - t0 < 1 and e.value.codigo_http == 503
        assert await asyncio.gather(*previas) == [2, 2]

    asyncio.run(caso())


def test_agota_el_tiempo():
    t0 = time.monotonic()
    with pytest.raises(TrabajoAgotado, match="tardó demasiado en procesarse") as e:
        asyncio.run(Ejecutor(1, 1, 1).ejecutar(dormir, 60))
    assert e.value.codigo_http == 503
    assert time.monotonic() - t0 < 5 and _sin_hijos()


def test_quien_empezo_tarde_por_esperar_turno_puede_repetir():
    """Con el plazo entero quiza habria acabado: se dice que habia cola."""

    async def caso():
        ejecutor = Ejecutor(1, 1, 5)
        primera = asyncio.create_task(ejecutor.ejecutar(dormir, 1.5))
        await asyncio.sleep(0.05)
        with pytest.raises(ServicioOcupado):
            await ejecutor.ejecutar(dormir, 60)
        assert await primera == 1.5

    asyncio.run(caso())


def test_agotar_el_plazo_esperando_turno_no_culpa_al_archivo():
    """La espera cuenta para el plazo, pero quien no llego a empezar no es lento:
    el servidor estaba ocupado."""

    async def caso():
        ejecutor = Ejecutor(1, 1, 30)
        primera = asyncio.create_task(ejecutor.ejecutar(dormir, 4))
        await asyncio.sleep(0.05)
        ejecutor._segundos = 1
        t0 = time.monotonic()
        with pytest.raises(ServicioOcupado, match="Hay muchas tareas en marcha"):
            await ejecutor.ejecutar(sumar, 1, 1)
        assert time.monotonic() - t0 < 2
        assert await primera == 4

    asyncio.run(caso())


def test_proceso_muerto_no_afecta_al_siguiente():
    async def caso():
        ejecutor = Ejecutor(1, 1, 30)
        with pytest.raises(TrabajoInterrumpido, match="No se pudo procesar este archivo") as e:
            await ejecutor.ejecutar(morir)
        assert e.value.codigo_http == 503
        assert await ejecutor.ejecutar(sumar, 1, 1) == 2

    asyncio.run(caso())


def test_cancelar_mata_el_proceso_y_libera_el_turno():
    async def caso():
        ejecutor = Ejecutor(1, 0, 90)
        tarea = asyncio.create_task(ejecutor.ejecutar(dormir, 60))
        await asyncio.sleep(1.5)
        tarea.cancel()
        with pytest.raises(asyncio.CancelledError):
            await tarea
        assert await asyncio.to_thread(_sin_hijos)
        assert await ejecutor.ejecutar(sumar, 1, 1) == 2

    asyncio.run(caso())


def test_ajustes_por_defecto():
    from app.config import Ajustes

    a = Ajustes(_env_file=None)
    assert (a.trabajos_simultaneos, a.trabajos_en_espera, a.segundos_por_trabajo, a.max_paginas_imagenes) == (2, 4, 90, 100)


@pytest.mark.parametrize("espera", [0, 0.02, 0.05, 0.1, 0.2])
def test_cancelar_mientras_arranca_no_cuelga(espera):
    """En Windows, matar al hijo antes de que recoja su extremo de la tubería deja
    una copia abierta en el padre: no se puede esperar solo al fin de la tubería."""

    async def caso():
        ejecutor = Ejecutor(1, 1, 30)
        tarea = asyncio.create_task(ejecutor.ejecutar(dormir, 60))
        await asyncio.sleep(espera)
        tarea.cancel()
        with pytest.raises(asyncio.CancelledError):
            await tarea
        assert await asyncio.wait_for(ejecutor.ejecutar(sumar, 1, 1), 8) == 2

    faulthandler.dump_traceback_later(20, exit=True)
    try:
        asyncio.run(caso())
    finally:
        faulthandler.cancel_dump_traceback_later()


@pytest.mark.parametrize("fin, esperado", [("dormir", "segundo"), ("morir", "segundo"), ("bien", "final")])
def test_un_avance_vale_si_no_llega_a_terminar(fin, esperado):
    async def caso():
        # El plazo cuenta desde que arranca el proceso, y con el equipo cargado eso tarda.
        # Solo «dormir» tiene que agotarlo.
        ejecutor = Ejecutor(1, 1, 8 if fin == "dormir" else 30)
        assert await ejecutor.ejecutar(avanzar_y, fin) == esperado
        assert await asyncio.to_thread(_sin_hijos)

    asyncio.run(caso())


def test_un_avance_no_tapa_un_error():
    with pytest.raises(ContrasenaIncorrecta):
        asyncio.run(Ejecutor(1, 1, 30).ejecutar(avanzar_y, "falla"))
