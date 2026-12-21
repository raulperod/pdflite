"""Corta una peticion cuando quien la hizo ya no espera la respuesta.

Al cerrar o recargar la pagina, el servidor web no interrumpe por si solo lo que
estaba haciendo: el trabajo seguiria ocupando un turno para nadie. Cancelar la
peticion hace que `Ejecutor` termine tambien su proceso.
"""

import asyncio


class CortarSiSeVa:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        se_fue = asyncio.Event()
        vigia = None
        empezada = cortada = False

        async def vigilar():
            nonlocal cortada
            while (await receive())["type"] != "http.disconnect":
                pass
            se_fue.set()
            if not empezada:
                cortada = True
                peticion.cancel()

        async def recibir():
            # Hasta tener el cuerpo entero lee la app, a su ritmo; despues, solo el vigia.
            nonlocal vigia
            if vigia is not None:
                await se_fue.wait()
                return {"type": "http.disconnect"}
            mensaje = await receive()
            if mensaje["type"] == "http.request" and not mensaje.get("more_body", False):
                vigia = asyncio.create_task(vigilar())
            return mensaje

        async def enviar(mensaje):
            nonlocal empezada
            empezada = True
            await send(mensaje)

        peticion = asyncio.create_task(self.app(scope, recibir, enviar))
        try:
            await asyncio.wait({peticion})
        except asyncio.CancelledError:
            # Se apaga el servidor: la peticion tambien termina.
            peticion.cancel()
            await asyncio.wait({peticion})
            raise
        finally:
            if vigia is not None:
                vigia.cancel()
        if cortada:
            if not peticion.cancelled():
                peticion.exception()  # ya no hay a quien contestar; evita un aviso
            return
        peticion.result()
