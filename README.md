# PDFLITE

[![CI](https://github.com/raulperod/pdflite/actions/workflows/ci.yml/badge.svg)](https://github.com/raulperod/pdflite/actions/workflows/ci.yml)
[![Licencia: AGPL-3.0](https://img.shields.io/badge/licencia-AGPL--3.0-blue.svg)](LICENSE)

Caja de herramientas web para trabajar con PDF en tu propio servidor. Sin cuentas,
sin anuncios y sin guardar documentos.

![Pantalla de inicio de PDFLITE](docs/img/inicio.png)

## Herramientas

| Grupo | Qué hace |
|---|---|
| **Páginas y documentos** | Unir, dividir, extraer, reordenar, girar, eliminar páginas, insertar un PDF en otro, crear un PDF desde imágenes |
| **Reducir y convertir** | Comprimir, pasar a imágenes (PNG o JPG), reconocer el texto de un escaneo (OCR en español) |
| **Proteger y revisar** | Poner y quitar contraseña (AES-256), tachar datos, marca de agua, números de página, ver información, editar título y autor |

Se arrastran los archivos, se ven miniaturas de las páginas y se descarga el
resultado; si son varios archivos, en un ZIP.

## Empezar

Hace falta **Python 3.11 o superior** (recomendado 3.13) y **Node.js 20 o superior**.

```bash
git clone https://github.com/raulperod/pdflite.git
cd pdflite
```

Windows (PowerShell):

```powershell
powershell -ExecutionPolicy Bypass -File .\iniciar.ps1 -Modo prod
```

Linux, macOS o Git Bash:

```bash
./iniciar.sh prod
```

Abre <http://localhost:8011>. La primera vez tarda más, porque instala las
dependencias.

| Modo | Qué hace |
|---|---|
| `dev` (por omisión) | API en el 8011 e interfaz con recarga en <http://localhost:5173> |
| `prod` | Compila la interfaz y sirve todo en un solo puerto |
| `servir` | Como `prod`, con la interfaz ya compilada (solo `iniciar.sh`) |
| `setup` | Solo instala las dependencias |

Para usar otro puerto: `-Puerto 8080` en PowerShell o `PUERTO=8080` delante de
`./iniciar.sh`.

> [!WARNING]
> PDFLITE no tiene usuarios ni contraseñas propias, así que solo escucha en el
> propio equipo. Para compartirlo, pon delante algo que pida identificarse; la
> guía de abajo lo hace con Cloudflare Access.

## Instalarla como aplicación

PDFLITE se puede instalar desde el navegador: tiene su icono y su propia ventana, y
se actualiza con el servidor. Necesita conexión con él, porque es quien procesa los
PDF. La dirección debe ser `https://` (o `localhost`).

| Dónde | Cómo |
|---|---|
| PC con Chrome o Edge | «Instalar PDFLITE», en la pantalla de inicio |
| Android con Chrome | «Instalar PDFLITE», o el menú del navegador → «Instalar aplicación» |
| iPhone y iPad | Compartir → «Agregar a inicio» |

## Publicarlo en una Raspberry Pi

La carpeta [`despliegue/raspberry`](despliegue/raspberry/LEEME.md) trae todo para
publicarlo en una Raspberry Pi de 64 bits con un túnel de Cloudflare, sin abrir
puertos en el router. Una sola orden desde Windows arma el paquete, lo copia y lo
instala o actualiza:

```powershell
powershell -ExecutionPolicy Bypass -File despliegue\raspberry\desplegar.ps1 -Pi usuario@equipo
```

Si la versión nueva no responde, vuelve sola a la anterior.

## Cómo funciona

- **Backend:** Python y FastAPI, con `pypdf`, `PyMuPDF`, `Pillow`, `img2pdf` y `reportlab`.
- **Interfaz:** React, TypeScript y Vite. En producción la sirve el mismo backend.
- **Un proceso por trabajo:** cada PDF se procesa en su propio proceso, por turnos y
  con tiempo límite. Si un archivo lo tumba, los demás trabajos siguen.

```
backend/app/        API: rutas, servicios (uno por herramienta) y utilidades
backend/tests/      Pruebas del backend
frontend/src/       Interfaz: vistas (una por herramienta), componentes y lógica
frontend/src/ui/    Ui-kit: botones, campos, avisos… con los que se monta todo
despliegue/         Instalación en una Raspberry Pi
iniciar.ps1 / .sh   Arranque en un equipo local
```

## Configuración

Los ajustes van en `backend/.env`; los scripts de inicio lo crean a partir de
[`backend/.env.example`](backend/.env.example).

| Variable | Descripción | Defecto |
|---|---|---|
| `MAX_TAMANO_TOTAL_MB` | Tamaño máximo total por petición | 100 |
| `MAX_TAMANO_ARCHIVO_MB` | Tamaño máximo por archivo | 50 |
| `MAX_ARCHIVOS` | Número máximo de archivos por petición | 30 |
| `MAX_PAGINAS` | Páginas máximas a procesar de un PDF | 2000 |
| `DPI_IMAGENES` | DPI por defecto en PDF → imágenes | 150 |
| `MAX_PAGINAS_IMAGENES` | Páginas máximas en PDF → imágenes | 100 |
| `TRABAJOS_SIMULTANEOS` | PDF que se procesan a la vez, cada uno en su proceso | 2 |
| `TRABAJOS_EN_ESPERA` | Cuántos más pueden esperar turno | 4 |
| `SEGUNDOS_POR_TRABAJO` | Plazo de cada trabajo, incluida la espera | 90 |
| `DPI_MINIATURAS` | DPI de las miniaturas de la UI | 40 |
| `MAX_MINIATURAS` | Máximo de miniaturas a generar | 500 |
| `ORIGENES_CORS` | Orígenes permitidos (solo desarrollo) | localhost:5173 |
| `DIR_TEMPORAL` | Carpeta temporal (vacío = temp del sistema) | _(vacío)_ |

## Privacidad y seguridad

- No guarda documentos. Las subidas de más de 1 MB pasan por un archivo temporal que
  el sistema borra al acabar la petición.
- Las contraseñas de los PDF no se registran ni se almacenan.
- Comprueba el contenido real de cada archivo, no solo su extensión, y limpia los
  nombres para evitar rutas peligrosas.
- Tiene límites de tamaño, páginas, trabajos simultáneos y tiempo.
- No ejecuta el JavaScript que pueda traer un PDF.

## API

La documentación interactiva está en <http://localhost:8011/docs>.

<details>
<summary>Ver los endpoints</summary>

Todos son `POST` bajo `/api/pdf` y reciben `multipart/form-data`. Devuelven un
archivo binario (PDF / imagen / ZIP) salvo `/info`, `/miniaturas`, `/paginas` y `/buscar-texto` (JSON).
Los campos `contrasena` son opcionales y solo se usan si el PDF está cifrado. Si un PDF
se abre sin contraseña pero tiene restricciones (imprimir, editar…), el resultado sale
sin ellas.

| Endpoint | Campos principales | Devuelve |
|---|---|---|
| `/unir` | `archivos[]` (≥2 PDF) | PDF unido |
| `/desde-imagenes` | `archivos[]` (img), `tamano` (a4/carta/ajustar), `orientacion` (auto/vertical/horizontal) | PDF |
| `/dividir` | `archivo`, `modo` (rangos/individual/cada_n), `rangos` (`1-3,5,8-10`), `cada_n` | PDF o **ZIP** |
| `/extraer-paginas` | `archivo`, `paginas` (`1-3,5`) | PDF |
| `/eliminar-paginas` | `archivo`, `paginas` | PDF |
| `/reordenar` | `archivo`, `orden` (permutación `3,1,2`) | PDF |
| `/rotar` | `archivo`, `grados` (90/180/270), `paginas` (o todas) | PDF |
| `/comprimir` | `archivo`, `nivel` (baja/media/alta/objetivo), `objetivo_mb` (con `objetivo`: cuánto debe pesar como máximo; si no se consigue, sale el más pequeño) | PDF |
| `/a-imagenes` | `archivo`, `formato` (png/jpg), `dpi` | imagen o **ZIP** |
| `/proteger` | `archivo`, `contrasena` (nueva) | PDF cifrado (AES-256) |
| `/escaneadas` | `archivo` | **JSON**: páginas que son imagen, sin texto que se pueda buscar |
| `/reconocer` | `archivo`, `paginas` | **JSON**: el texto de las primeras que dé tiempo a leer en unos 40 s; las demás se vuelven a pedir |
| `/anadir-texto` | `archivo`, `texto` (archivo JSON `{"paginas": […]}` con lo que devolvió `/reconocer`) | PDF que se ve igual, con el texto debajo de la imagen |
| `/campos` | `archivo` | JSON: campos del formulario (tipo, valor y sitio), medidas de las hojas y si lleva una firma electrónica |
| `/rellenar` | `archivo`, `cambios` (JSON: `campos` `{nombre: valor}`, `textos`, `palomas` y `firmas`, con sus medidas en partes de la hoja), `imagenes` (las firmas), `fijar` | PDF relleno; con `fijar`, los campos ya no se pueden cambiar |
| `/tachar` | `archivo`, `marcas` (JSON: `zonas` `[[página, x, y, ancho, alto]]` en partes de la hoja y `palabras` `[{"texto", "dentro"}]`) | PDF sin lo marcado; si no se puede asegurar, un error |
| `/buscar-texto` | `archivo`, `texto`, `dentro` (también dentro de otras palabras) | **JSON** (zonas donde aparece) |
| `/desproteger` | `archivo`, `contrasena` (actual; sobra si el PDF se abre sin ella) | PDF sin cifrado ni restricciones |
| `/marca-agua` | `archivo`, `tipo` (texto/imagen), `texto`/`imagen`, `posicion`, `opacidad`, `tamano_fuente`, `rotacion`, `color`, `escala_imagen` | PDF |
| `/numeros-pagina` | `archivo`, `posicion`, `formato` (`{n}`, `{n}/{total}`), `tamano_fuente`, `color`, `inicio`, `total` (si el PDF es parte de otro mayor), `cifras` (rellena con ceros), `prefijo`, `sufijo` | PDF |
| `/insertar` | `archivo_base`, `archivo_insertar`, `posicion` | PDF combinado |
| `/info` | `archivo` | **JSON** (páginas, tamaño, autor, fechas, cifrado…) |
| `/metadatos` | `archivo`, `titulo`, `autor`, `asunto`, `palabras_clave` | PDF |
| `/paginas` | `archivo`, `desde` | **JSON** (cinco páginas en grande, JPEG base64) |
| `/miniaturas` | `archivo` | **JSON** (miniaturas PNG base64 por página) |

Utilidad: `GET /api/salud` (estado) · `GET /api/limites` (límites configurados).

Los errores llegan como `{"error": "mensaje"}`:

| Código | Motivo |
|---|---|
| 400 | Un parámetro no es válido |
| 413 | Se superó un límite de tamaño, archivos o páginas |
| 422 | Archivo dañado, de otro tipo, o contraseña ausente o incorrecta |
| 503 | Servidor ocupado (con `"ocupado": true`), plazo agotado o trabajo interrumpido |

</details>

## Pruebas

Con las dependencias ya instaladas (`-Modo setup` o `./iniciar.sh setup`). En Linux
y macOS, el Python del entorno está en `.venv/bin/python`:

```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest
```

```powershell
cd frontend
npm test
npm run tipos
```

El ui-kit se ve entero en `/catalogo.html` con `npm run dev`. Solo existe en
desarrollo. Cómo ampliarlo está en [`DESIGN.md`](DESIGN.md#ui-kit).

GitHub Actions ejecuta las pruebas y comprueba los tipos en cada *push* y *pull request*. El despliegue se
ensaya aparte, en un contenedor con systemd:
[`ensayo.sh`](despliegue/raspberry/pruebas/ensayo.sh).

## Licencia

[AGPL-3.0](LICENSE). Si ofreces una versión modificada por red, debes ofrecer también
su código a quienes la usan. PDFLITE usa [PyMuPDF](https://github.com/pymupdf/PyMuPDF),
que se distribuye con esa licencia o con una comercial.

Los datos de español para reconocer texto (`backend/app/datos/`) son de
[Tesseract](https://github.com/tesseract-ocr/tessdata_fast), con licencia Apache 2.0.
