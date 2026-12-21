"""Prueba de humo: ejercita todos los servicios con datos generados en memoria.

Ejecutar desde la carpeta backend con el venv:
    .venv\\Scripts\\python.exe pruebas\\test_humo.py
"""

import io
import sys
from pathlib import Path

# Permite importar el paquete "app" al ejecutar el script directamente.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from PIL import Image  # noqa: E402
from reportlab.pdfgen import canvas  # noqa: E402

from app.config import obtener_ajustes  # noqa: E402
from app.modelos.esquemas import (  # noqa: E402
    FormatoImagen,
    ModoDivision,
    NivelCompresion,
    Orientacion,
    Posicion,
    Rotacion,
    TamanoPagina,
    TipoMarca,
)
from app.servicios import (  # noqa: E402
    a_imagenes,
    comprimir,
    desde_imagenes,
    desproteger,
    dividir,
    eliminar,
    extraer,
    info,
    insertar,
    marca_agua,
    metadatos,
    miniaturas,
    numeros_pagina,
    proteger,
    reordenar,
    rotar,
    unir,
)

AJUSTES = obtener_ajustes()
ok = 0
fallos = []


def comprobar(nombre, condicion):
    global ok
    if condicion:
        ok += 1
        print(f"  OK   {nombre}")
    else:
        fallos.append(nombre)
        print(f"  FALLA {nombre}")


def pdf_de_prueba(paginas=3) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=(595, 842))  # A4
    for i in range(paginas):
        c.setFont("Helvetica", 40)
        c.drawString(80, 700, f"Pagina {i + 1}")
        c.showPage()
    c.save()
    return buf.getvalue()


def imagen_de_prueba(color, fmt="PNG") -> bytes:
    img = Image.new("RGB", (400, 300), color)
    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


def es_pdf(datos: bytes) -> bool:
    return datos[:5] == b"%PDF-"


print("== Prueba de humo de servicios PDFLITE ==")
base = pdf_de_prueba(3)

# 1. Unir
r = unir.unir_pdfs([base, pdf_de_prueba(2)], AJUSTES)
comprobar("unir (3+2=5 pag)", es_pdf(r) and info.obtener_info(r, "x", AJUSTES).numero_paginas == 5)

# 2. Desde imagenes
imgs = [
    (imagen_de_prueba((255, 0, 0), "JPEG"), "jpeg"),
    (imagen_de_prueba((0, 255, 0), "PNG"), "png"),
    (imagen_de_prueba((0, 0, 255), "WEBP"), "webp"),
]
r = desde_imagenes.crear_pdf_desde_imagenes(imgs, TamanoPagina.A4, Orientacion.AUTO, AJUSTES)
comprobar("desde-imagenes (3 img)", es_pdf(r) and info.obtener_info(r, "x", AJUSTES).numero_paginas == 3)
r2 = desde_imagenes.crear_pdf_desde_imagenes(imgs, TamanoPagina.AJUSTAR, Orientacion.AUTO, AJUSTES)
comprobar("desde-imagenes (ajustar)", es_pdf(r2))

# 3. Dividir
salidas = dividir.dividir_pdf(base, ModoDivision.RANGOS, AJUSTES, rangos="1-2,3")
comprobar("dividir rangos (2 archivos)", len(salidas) == 2 and all(es_pdf(d) for _, d in salidas))
salidas = dividir.dividir_pdf(base, ModoDivision.INDIVIDUAL, AJUSTES)
comprobar("dividir individual (3 archivos)", len(salidas) == 3)
salidas = dividir.dividir_pdf(base, ModoDivision.CADA_N, AJUSTES, cada_n=2)
comprobar("dividir cada_n=2 (2 archivos)", len(salidas) == 2)

# 4. Extraer
r = extraer.extraer_paginas(base, "1,3", AJUSTES)
comprobar("extraer 1,3 (2 pag)", info.obtener_info(r, "x", AJUSTES).numero_paginas == 2)

# 5. Eliminar
r = eliminar.eliminar_paginas(base, "2", AJUSTES)
comprobar("eliminar pag 2 (2 pag)", info.obtener_info(r, "x", AJUSTES).numero_paginas == 2)

# 6. Reordenar
r = reordenar.reordenar_paginas(base, "3,1,2", AJUSTES)
comprobar("reordenar (3 pag)", info.obtener_info(r, "x", AJUSTES).numero_paginas == 3)

# 7. Rotar
r = rotar.rotar_paginas(base, Rotacion.GRADOS_90, AJUSTES)
comprobar("rotar todas 90", es_pdf(r))
r = rotar.rotar_paginas(base, Rotacion.GRADOS_180, AJUSTES, paginas="1")
comprobar("rotar pag 1 180", es_pdf(r))

# 8. Comprimir
for nivel in (NivelCompresion.BAJA, NivelCompresion.MEDIA, NivelCompresion.ALTA):
    r = comprimir.comprimir_pdf(base, nivel, AJUSTES)
    comprobar(f"comprimir {nivel.value}", es_pdf(r))

# 9. A imagenes
salidas = a_imagenes.pdf_a_imagenes(base, FormatoImagen.PNG, AJUSTES, dpi=72)
comprobar("a-imagenes png (3)", len(salidas) == 3 and salidas[0][1][:8] == b"\x89PNG\r\n\x1a\n")
salidas = a_imagenes.pdf_a_imagenes(base, FormatoImagen.JPG, AJUSTES, dpi=72)
comprobar("a-imagenes jpg (3)", len(salidas) == 3 and salidas[0][1][:3] == b"\xff\xd8\xff")

# 10/11. Proteger + desproteger (roundtrip)
protegido = proteger.proteger_pdf(base, "secreta123", AJUSTES)
inf = info.obtener_info(protegido, "x", AJUSTES)
comprobar("proteger (cifrado=True)", inf.cifrado is True)
abierto = desproteger.desproteger_pdf(protegido, "secreta123", AJUSTES)
comprobar("desproteger (cifrado=False)", info.obtener_info(abierto, "x", AJUSTES).cifrado is False)
# Contrasena incorrecta
try:
    desproteger.desproteger_pdf(protegido, "malaclave", AJUSTES)
    comprobar("desproteger contrasena incorrecta", False)
except Exception:
    comprobar("desproteger contrasena incorrecta", True)

# 12. Marca de agua texto + imagen
r = marca_agua.agregar_marca_agua(base, AJUSTES, TipoMarca.TEXTO, Posicion.CENTRO, 0.3, texto="BORRADOR")
comprobar("marca-agua texto", es_pdf(r))
logo = imagen_de_prueba((10, 10, 10), "PNG")
r = marca_agua.agregar_marca_agua(
    base, AJUSTES, TipoMarca.IMAGEN, Posicion.INFERIOR_DERECHA, 0.5, imagen_datos=logo
)
comprobar("marca-agua imagen", es_pdf(r))

# 13. Numeros de pagina
r = numeros_pagina.agregar_numeros_pagina(
    base, AJUSTES, Posicion.INFERIOR_CENTRO, formato="{n}/{total}"
)
comprobar("numeros-pagina", es_pdf(r))

# 14. Insertar
r = insertar.insertar_pdf(base, pdf_de_prueba(1), 2, AJUSTES)
comprobar("insertar en pos 2 (4 pag)", info.obtener_info(r, "x", AJUSTES).numero_paginas == 4)

# 15. Info
inf = info.obtener_info(base, "doc.pdf", AJUSTES)
comprobar("info paginas/tamano", inf.numero_paginas == 3 and inf.tamano_bytes > 0)

# 16. Metadatos
r = metadatos.editar_metadatos(base, AJUSTES, titulo="Mi Titulo", autor="Ana")
inf = info.obtener_info(r, "x", AJUSTES)
comprobar("metadatos titulo/autor", inf.titulo == "Mi Titulo" and inf.autor == "Ana")

# 17. Miniaturas
mini = miniaturas.generar_miniaturas(base, AJUSTES)
comprobar(
    "miniaturas (3, data url)",
    mini.numero_paginas == 3 and mini.miniaturas[0].imagen.startswith("data:image/png;base64,"),
)

print(f"\nResultado: {ok} OK, {len(fallos)} fallos")
if fallos:
    print("Fallaron:", ", ".join(fallos))
    sys.exit(1)
print("TODOS LOS SERVICIOS OK")
