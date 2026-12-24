# PDFLITE

La interfaz, los comentarios, la documentación y los commits van en español.

## Comprobar un cambio

Antes de cada commit, las tres; son independientes y pueden ir a la vez:

- En `backend/`: `.venv/Scripts/python.exe -m pytest`
- En `frontend/`: `npm test`
- En `frontend/`: `npm run build`

GitHub repite lo mismo, pero no prueba los guiones de `despliegue/raspberry/`. Si cambian:

- `despliegue/raspberry/pruebas/probar_funciones.sh`, en WSL o Linux; no necesita root.
- `despliegue/raspberry/pruebas/ensayo.sh <paquete>`, con Docker: instala, actualiza,
  vuelve atrás y quita en un contenedor. Repetirlo con `DEBIAN=trixie`.

## El repositorio es público

Lo que se sube lo ve cualquiera y queda en el historial. Revisa el diff antes de cada commit:

- No van el dominio real, la dirección o el usuario de la Pi, correos personales ni nombres
  de otros proyectos. En los ejemplos se usa `pdf.ejemplo.com` y `usuario@equipo`.
- Los datos de la instalación real están en `despliegue/raspberry/MI_PI.md`, y los diseños y
  planes en `docs/superpowers/`. Git los ignora: no los agregues con `git add -f`. Si se borran,
  git no puede recuperarlos.
- Subir a GitHub y unir a `main` se hace solo cuando el usuario lo pide.

## Decisiones que no conviene deshacer

- Todo lo que abre un PDF o una imagen pasa por `ejecutar` de `utilidades/trabajos.py`, en su
  propio proceso: PyMuPDF no admite hilos y un PDF dañado no debe tumbar la web.
- Los registros no llevan nombres, contenido ni mensajes de error de un documento, porque los
  mensajes de las bibliotecas pueden citarlo.
- El plazo de cada trabajo es menor de 100 s porque Cloudflare corta ahí.
- La aplicación no tiene usuarios: la protege Cloudflare Access. Por eso solo escucha en
  `127.0.0.1`.
- `PyMuPDF` se queda por debajo de la versión 2, que trae modelos que no se usan y duplica el
  tamaño.
- La Pi instala desde `backend/requirements.lock`. Al cambiar `requirements.txt` hay que
  regenerarlo con el comando que trae en su cabecera.
- En la interfaz, los controles salen de `frontend/src/ui` y los colores de
  `estilos/variables.css`; `coherencia.test.ts` lo exige. Si una pieza no llega, se le añade una
  variante y se enseña en el catálogo.

## Despliegue

- `desplegar.ps1` lo ejecuta el usuario: pide la contraseña de la Pi y el token del túnel, que
  no deben pasar por la conversación.
- El paquete lleva el último commit, no la carpeta de trabajo.
- La Pi la comparten otros proyectos: los guiones solo tocan lo de PDFLITE.
