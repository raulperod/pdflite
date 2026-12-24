# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Equipos de oficina que trabajan dentro de una red interna: personal administrativo que gestiona contratos, facturas, expedientes y documentos escaneados. Usan la herramienta varias veces al día, desde el navegador de su puesto de trabajo, contra un servidor de su propia organización. Su trabajo es resolver una operación sobre un PDF (unir, dividir, comprimir, girar, proteger…) y volver a lo que estaban haciendo.

## Product Purpose

PDFLITE es una caja de herramientas web para manipular PDFs sin sacar los documentos de la infraestructura de la organización. Éxito: que un empleado llegue a la herramienta correcta, procese el documento y descargue el resultado en pocos pasos, y que pueda repetir la operación con el siguiente documento sin volver a navegar.

## Positioning

Frente a iLovePDF o Smallpdf, cuatro hechos que un servicio público no puede copiar con verdad:

- **Privacidad total:** los archivos nunca salen del servidor propio. Sin cuentas, sin nube de terceros, sin rastreo; el procesamiento ocurre en memoria por petición.
- **Sin límites ni anuncios:** sin cuotas diarias, muros de pago ni publicidad. Los únicos límites son los que fija el propio equipo en `.env`.
- **Rapidez en lo repetitivo:** pensado para la décima operación del día, no para la primera visita.
- **Control fino:** miniaturas por página, giro por página al unir, rangos tipo `1-3,5,8-10`, niveles de compresión, posición y opacidad de marcas de agua; opciones que los servicios públicos simplifican o esconden.

## Operating Context

- Autoalojado: backend FastAPI y frontend React + Vite; en producción un único servidor (puerto por defecto 8011) sirve la API y la interfaz.
- Flujo típico: panel de herramientas → herramienta → subir (arrastrar y soltar o selector) → opciones → procesar → descargar (PDF, imagen o ZIP automático cuando hay varias salidas).
- Límites configurables por `.env` (tamaño total, por archivo, número de archivos y de páginas) que la interfaz muestra al usuario.
- Las contraseñas de PDF solo se usan en memoria para cifrar o descifrar; nunca se registran ni se almacenan.

## Capabilities and Constraints

- **19 herramientas en 7 categorías:**
  - Unir y crear: unir PDFs (reordenar archivos y girar páginas individuales con miniaturas), crear PDF desde imágenes (JPG/PNG/WEBP; A4, Carta o ajustar; orientación).
  - Dividir y extraer: dividir (por rangos, una página por archivo o cada N), extraer páginas, eliminar páginas.
  - Organizar: reordenar páginas con miniaturas, rotar páginas (90/180/270, por página o todas).
  - Optimizar y convertir: comprimir (baja/media/alta o hasta un tamaño dado), PDF a imágenes (PNG/JPG, DPI), reconocer el texto de un escaneo en español (por tandas, con avance; la hoja se ve igual).
  - Seguridad: proteger con contraseña (AES-256), quitar contraseña (requiere la actual), tachar datos (se borran del archivo y se comprueba antes de entregarlo).
  - Edición ligera: marca de agua (texto o imagen; posición, opacidad, tamaño, rotación, color), números de página (posición, formato `{n}`/`{total}` y folio con prefijo y ceros), insertar un PDF dentro de otro.
  - Utilidad: información del PDF, editar metadatos.
- Varios archivos a la vez en comprimir, proteger, quitar contraseña, marca de agua y números de página: un trabajo por archivo, de uno en uno, y un ZIP hecho en el navegador. La numeración puede seguir de un archivo a otro.
- Las miniaturas de página se renderizan en el backend (`/api/pdf/miniaturas`).
- Estados que toda herramienta debe expresar: vacío, archivo elegido, procesando, resultado descargable y error con mensaje claro (archivo corrupto, PDF cifrado, contraseña incorrecta, tipo no permitido, límite excedido).
- Un PDF cifrado necesita su contraseña; algunos flujos (unir, reordenar con miniaturas) piden quitarla antes.
- **Sin decidir:** si el nombre PDFLITE se mantiene (está en uso, pero el usuario no lo declaró vinculante).

## Brand Commitments

- Interfaz y terminología en español.
- Nombre actual: PDFLITE (en uso; no es compromiso de marca).

## Evidence on Hand

- Texto real: nombres y descripciones de las 19 herramientas (`frontend/src/herramientas.js`), mensajes de error del backend (`backend/app/utilidades/errores.py` y servicios), límites por defecto (`backend/.env.example`).
- No existen logotipo, ilustraciones, capturas de clientes, testimonios, métricas de uso ni certificaciones. No inventar usuarios, cifras, empresas ni sellos de seguridad.

## Product Principles

1. **El documento no sale de casa.** La privacidad es un hecho técnico; la interfaz lo hace evidente sin alarmismo ni sellos inventados.
2. **Lo repetitivo, a un gesto.** La herramienta frecuente debe estar a mano y repetir la operación con otro archivo no debe obligar a volver al inicio.
3. **Control a la vista.** Páginas, rangos y rotaciones se muestran y se manipulan directamente; no se esconden tras asistentes.
4. **Sin fricción comercial.** Nada de cuotas, avisos de pago ni ruido promocional.
5. **Errores que explican.** Cada fallo dice qué pasó y cómo seguir.

## Accessibility & Inclusion

WCAG 2.1 AA como mínimo: contraste suficiente y uso completo con teclado, incluido reordenar archivos y páginas y girarlas sin depender de arrastrar y soltar.
