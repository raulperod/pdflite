"""Funciones de prueba para los procesos de trabajo (importables con spawn)."""

import os
import time
import uuid
from pathlib import Path

from app.utilidades.errores import ContrasenaIncorrecta


def sumar(a, b):
    return a + b


def dormir(segundos):
    time.sleep(segundos)
    return segundos


def marcar(carpeta, segundos):
    """Anota cuando empezo y acabo, cada llamada en su propio archivo."""
    inicio = time.time()
    time.sleep(segundos)
    (Path(carpeta) / uuid.uuid4().hex).write_text(f"{inicio} {time.time()}")


def falla_pdf():
    raise ContrasenaIncorrecta("La contraseña del PDF es incorrecta.")


def falla_rara():
    raise KeyError("dato-secreto")


def morir():
    os._exit(9)


def avanzar_y(fin):
    """Deja dos avances y luego se queda colgada, muere, falla o termina."""
    from app.utilidades.trabajos import dejar_avance

    dejar_avance("primero")
    dejar_avance("segundo")
    return {"dormir": lambda: dormir(60), "morir": morir, "falla": falla_pdf, "bien": lambda: "final"}[fin]()
