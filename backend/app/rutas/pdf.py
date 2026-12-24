"""Endpoints de la caja de herramientas PDF.

Todas las entradas llegan como multipart/form-data. La validacion de tipo
(magic bytes), tamaño y número de archivos se hace aqui antes de invocar al
servicio correspondiente. Todo lo que abre un PDF o una imagen corre en otro
proceso (utilidades/trabajos.py): la web sigue respondiendo mientras tanto. Las
respuestas son binarias (PDF / imagen / ZIP) o JSON (info y miniaturas).
"""

from fastapi import APIRouter, Depends, File, Form, UploadFile

from ..config import Ajustes, obtener_ajustes
from ..modelos.esquemas import (
    FormatoImagen,
    InfoPDF,
    ModoDivision,
    NivelCompresion,
    Orientacion,
    Posicion,
    RespuestaBusqueda,
    RespuestaCampos,
    RespuestaEscaneadas,
    RespuestaLectura,
    RespuestaMiniaturas,
    RespuestaPaginas,
    Rotacion,
    TamanoPagina,
    TipoMarca,
)
from ..servicios import (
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
    reconocer,
    rellenar,
    reordenar,
    rotar,
    tachar,
    unir,
)
from ..utilidades.archivos import cambiar_extension, sanitizar_nombre
from ..utilidades.errores import ParametroInvalido
from ..utilidades.respuestas import Salida, preparar_multiple, preparar_pdf, responder
from ..utilidades.trabajos import dejar_avance, ejecutar
from ..utilidades.validacion import (
    leer_archivo,
    leer_imagen,
    leer_pdf,
    validar_numero_archivos,
    validar_tamano_total,
)

router = APIRouter(prefix="/api/pdf", tags=["pdf"])


# --------------------------------------------------------------------------
# Helpers internos
# --------------------------------------------------------------------------
def _norm(valor: str | None) -> str | None:
    """Convierte cadenas vacias en None (campos opcionales del formulario)."""
    if valor is None:
        return None
    valor = valor.strip()
    return valor or None


def _parsear_rotaciones(texto: str | None) -> list[int] | None:
    """Parsea "0,90,0,270" en una lista de angulos validos (0/90/180/270).
    Devuelve None si no se indicó nada."""
    texto = _norm(texto)
    if not texto:
        return None
    valores: list[int] = []
    for parte in texto.split(","):
        try:
            angulo = int(parte.strip())
        except ValueError:
            raise ParametroInvalido(f"Rotación inválida: «{parte}».")
        if angulo not in (0, 90, 180, 270):
            raise ParametroInvalido("Las rotaciones deben ser 0, 90, 180 o 270 grados.")
        valores.append(angulo)
    return valores


def _nombre_base(archivo: UploadFile, por_defecto: str = "documento") -> str:
    from pathlib import Path

    limpio = sanitizar_nombre(archivo.filename or por_defecto)
    return Path(limpio).stem or por_defecto


async def _leer_pdfs(
    archivos: list[UploadFile], ajustes: Ajustes, minimo: int = 1
) -> list[bytes]:
    validar_numero_archivos(len(archivos), ajustes, minimo=minimo)
    datos = [await leer_pdf(a, ajustes) for a in archivos]
    validar_tamano_total([len(d) for d in datos], ajustes)
    return datos


async def _leer_un_pdf(archivo: UploadFile, ajustes: Ajustes) -> bytes:
    datos = await leer_pdf(archivo, ajustes)
    validar_tamano_total([len(datos)], ajustes)
    return datos


# Corren en el otro proceso: ahi se hace tambien el ZIP y se cuentan las paginas.
def _hacer_pdf(nombre: str, funcion, /, *args, **kwargs) -> Salida:
    return preparar_pdf(funcion(*args, **kwargs), nombre)


def _hacer_comprimido(nombre: str, /, *args) -> Salida:
    return preparar_pdf(
        comprimir.comprimir_pdf(*args, al_mejorar=lambda datos: dejar_avance(preparar_pdf(datos, nombre))), nombre
    )


def _hacer_multiple(nombre_zip: str, tipo_unico: str, funcion, /, *args, **kwargs) -> Salida:
    return preparar_multiple(funcion(*args, **kwargs), nombre_zip, tipo_unico)


async def _responder_pdf(nombre: str, funcion, /, *args, **kwargs):
    return responder(await ejecutar(_hacer_pdf, nombre, funcion, *args, **kwargs))


async def _responder_multiple(nombre_zip: str, tipo_unico: str, funcion, /, *args, **kwargs):
    return responder(await ejecutar(_hacer_multiple, nombre_zip, tipo_unico, funcion, *args, **kwargs))


# --------------------------------------------------------------------------
# Unir y crear
# --------------------------------------------------------------------------
@router.post("/unir")
async def endpoint_unir(
    archivos: list[UploadFile] = File(...),
    rotaciones: str | None = Form(None),
    contrasenas: str | None = Form(None),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos = await _leer_pdfs(archivos, ajustes, minimo=2)
    lista_rot = _parsear_rotaciones(rotaciones)
    claves = _parsear_contrasenas(contrasenas, len(datos))
    return await _responder_pdf(f"{_nombre_base(archivos[0])}_unido.pdf", unir.unir_pdfs, datos, ajustes, rotaciones=lista_rot, contrasenas=claves)


def _parsear_contrasenas(valor: str | None, cantidad: int) -> list[str | None] | None:
    """Lista JSON con una contrasena (o vacio) por archivo, en el mismo orden."""
    if not valor:
        return None
    import json

    try:
        lista = json.loads(valor)
    except ValueError as exc:
        raise ParametroInvalido("Las contraseñas de los PDF no tienen el formato esperado.") from exc
    if not isinstance(lista, list) or len(lista) != cantidad:
        raise ParametroInvalido("Las contraseñas de los PDF no coinciden con los archivos.")
    return [(_norm(str(c)) if c else None) for c in lista]


@router.post("/desde-imagenes")
async def endpoint_desde_imagenes(
    archivos: list[UploadFile] = File(...),
    tamano: TamanoPagina = Form(TamanoPagina.A4),
    orientacion: Orientacion = Form(Orientacion.AUTO),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    validar_numero_archivos(len(archivos), ajustes)
    imagenes = [await leer_imagen(a, ajustes) for a in archivos]
    validar_tamano_total([len(d) for d, _ in imagenes], ajustes)
    return await _responder_pdf(
        f"{_nombre_base(archivos[0])}.pdf",
        desde_imagenes.crear_pdf_desde_imagenes,
        imagenes, tamano, orientacion, ajustes,
    )


# --------------------------------------------------------------------------
# Dividir y extraer
# --------------------------------------------------------------------------
@router.post("/dividir")
async def endpoint_dividir(
    archivo: UploadFile = File(...),
    modo: ModoDivision = Form(ModoDivision.RANGOS),
    rangos: str | None = Form(None),
    cada_n: int | None = Form(None),
    contrasena: str | None = Form(None),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos = await _leer_un_pdf(archivo, ajustes)
    base = _nombre_base(archivo)
    return await _responder_multiple(
        f"{base}_dividido.zip",
        "application/pdf",
        dividir.dividir_pdf,
        datos,
        modo,
        ajustes,
        rangos=_norm(rangos),
        cada_n=cada_n,
        contrasena=_norm(contrasena),
        nombre_base=base,
    )


@router.post("/extraer-paginas")
async def endpoint_extraer(
    archivo: UploadFile = File(...),
    paginas: str = Form(...),
    contrasena: str | None = Form(None),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos = await _leer_un_pdf(archivo, ajustes)
    return await _responder_pdf(f"{_nombre_base(archivo)}_extraido.pdf", extraer.extraer_paginas, datos, paginas, ajustes, _norm(contrasena))


@router.post("/eliminar-paginas")
async def endpoint_eliminar(
    archivo: UploadFile = File(...),
    paginas: str = Form(...),
    contrasena: str | None = Form(None),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos = await _leer_un_pdf(archivo, ajustes)
    return await _responder_pdf(f"{_nombre_base(archivo)}_sin_paginas.pdf", eliminar.eliminar_paginas, datos, paginas, ajustes, _norm(contrasena))


# --------------------------------------------------------------------------
# Organizar
# --------------------------------------------------------------------------
@router.post("/reordenar")
async def endpoint_reordenar(
    archivo: UploadFile = File(...),
    orden: str = Form(...),
    contrasena: str | None = Form(None),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos = await _leer_un_pdf(archivo, ajustes)
    return await _responder_pdf(f"{_nombre_base(archivo)}_reordenado.pdf", reordenar.reordenar_paginas, datos, orden, ajustes, _norm(contrasena))


@router.post("/rotar")
async def endpoint_rotar(
    archivo: UploadFile = File(...),
    grados: int = Form(90),
    paginas: str | None = Form(None),
    contrasena: str | None = Form(None),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    if grados not in (90, 180, 270):
        raise ParametroInvalido("Los grados deben ser 90, 180 o 270.")
    datos = await _leer_un_pdf(archivo, ajustes)
    return await _responder_pdf(
        f"{_nombre_base(archivo)}_rotado.pdf",
        rotar.rotar_paginas,
        datos, Rotacion(grados), ajustes, paginas=_norm(paginas), contrasena=_norm(contrasena),
    )


# --------------------------------------------------------------------------
# Optimizar y convertir
# --------------------------------------------------------------------------
@router.post("/comprimir")
async def endpoint_comprimir(
    archivo: UploadFile = File(...),
    nivel: NivelCompresion = Form(NivelCompresion.MEDIA),
    objetivo_mb: float | None = Form(None),
    contrasena: str | None = Form(None),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos = await _leer_un_pdf(archivo, ajustes)
    nombre = f"{_nombre_base(archivo)}_comprimido.pdf"
    return responder(await ejecutar(_hacer_comprimido, nombre, datos, nivel, ajustes, _norm(contrasena), objetivo_mb))


@router.post("/a-imagenes")
async def endpoint_a_imagenes(
    archivo: UploadFile = File(...),
    formato: FormatoImagen = Form(FormatoImagen.PNG),
    dpi: int | None = Form(None),
    contrasena: str | None = Form(None),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos = await _leer_un_pdf(archivo, ajustes)
    base = _nombre_base(archivo)
    media = "image/png" if formato == FormatoImagen.PNG else "image/jpeg"
    return await _responder_multiple(
        f"{base}_imagenes.zip",
        media,
        a_imagenes.pdf_a_imagenes,
        datos, formato, ajustes, dpi=dpi, contrasena=_norm(contrasena), nombre_base=base,
    )


# --------------------------------------------------------------------------
# Seguridad
# --------------------------------------------------------------------------
@router.post("/proteger")
async def endpoint_proteger(
    archivo: UploadFile = File(...),
    contrasena: str = Form(...),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos = await _leer_un_pdf(archivo, ajustes)
    return await _responder_pdf(f"{_nombre_base(archivo)}_protegido.pdf", proteger.proteger_pdf, datos, contrasena, ajustes)


@router.post("/desproteger")
async def endpoint_desproteger(
    archivo: UploadFile = File(...),
    contrasena: str | None = Form(None),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos = await _leer_un_pdf(archivo, ajustes)
    return await _responder_pdf(f"{_nombre_base(archivo)}_sin_proteccion.pdf", desproteger.desproteger_pdf, datos, contrasena, ajustes)


@router.post("/tachar")
async def endpoint_tachar(
    archivo: UploadFile = File(...),
    marcas: str = Form(..., max_length=1_000_000),
    contrasena: str | None = Form(None),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos = await _leer_un_pdf(archivo, ajustes)
    return await _responder_pdf(f"{_nombre_base(archivo)}_tachado.pdf", tachar.tachar_pdf, datos, marcas, ajustes, _norm(contrasena))


@router.post("/buscar-texto", response_model=RespuestaBusqueda)
async def endpoint_buscar_texto(
    archivo: UploadFile = File(...),
    texto: str = Form(...),
    dentro: bool = Form(False),
    contrasena: str | None = Form(None),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos = await _leer_un_pdf(archivo, ajustes)
    return await ejecutar(tachar.buscar_texto, datos, texto, ajustes, dentro, _norm(contrasena))


# --------------------------------------------------------------------------
# Edicion ligera
# --------------------------------------------------------------------------
@router.post("/escaneadas", response_model=RespuestaEscaneadas)
async def endpoint_escaneadas(
    archivo: UploadFile = File(...),
    contrasena: str | None = Form(None),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos = await _leer_un_pdf(archivo, ajustes)
    return await ejecutar(reconocer.buscar_escaneadas, datos, ajustes, _norm(contrasena))


@router.post("/reconocer", response_model=RespuestaLectura)
async def endpoint_reconocer(
    archivo: UploadFile = File(...),
    paginas: str = Form(...),
    contrasena: str | None = Form(None),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos = await _leer_un_pdf(archivo, ajustes)
    return await ejecutar(reconocer.leer_paginas, datos, paginas, ajustes, _norm(contrasena))


@router.post("/anadir-texto")
async def endpoint_anadir_texto(
    archivo: UploadFile = File(...),
    texto: UploadFile = File(...),  # como archivo: un campo no puede pasar de 1 MB
    contrasena: str | None = Form(None),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos = await _leer_un_pdf(archivo, ajustes)
    lineas = await leer_archivo(texto, ajustes)
    validar_tamano_total([len(datos), len(lineas)], ajustes)
    return await _responder_pdf(f"{_nombre_base(archivo)}_con_texto.pdf", reconocer.anadir_texto, datos, lineas, ajustes, _norm(contrasena))


@router.post("/campos", response_model=RespuestaCampos)
async def endpoint_campos(
    archivo: UploadFile = File(...),
    contrasena: str | None = Form(None),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos = await _leer_un_pdf(archivo, ajustes)
    return await ejecutar(rellenar.leer_campos, datos, ajustes, _norm(contrasena))


@router.post("/rellenar")
async def endpoint_rellenar(
    archivo: UploadFile = File(...),
    cambios: str = Form(..., max_length=1_000_000),
    imagenes: list[UploadFile] = File([]),
    fijar: bool = Form(True),
    contrasena: str | None = Form(None),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos = await _leer_un_pdf(archivo, ajustes)
    if len(imagenes) > 10:
        raise ParametroInvalido("Caben 10 firmas distintas como mucho.")
    firmas = [(await leer_imagen(i, ajustes))[0] for i in imagenes]
    validar_tamano_total([len(datos), *map(len, firmas)], ajustes)
    return await _responder_pdf(
        f"{_nombre_base(archivo)}_rellenado.pdf", rellenar.rellenar_pdf, datos, cambios, firmas, fijar, ajustes, _norm(contrasena)
    )


@router.post("/marca-agua")
async def endpoint_marca_agua(
    archivo: UploadFile = File(...),
    tipo: TipoMarca = Form(TipoMarca.TEXTO),
    posicion: Posicion = Form(Posicion.CENTRO),
    opacidad: float = Form(0.3),
    texto: str | None = Form(None),
    tamano_fuente: float = Form(48.0),
    rotacion: float = Form(45.0),
    color: str = Form("#888888"),
    escala_imagen: float = Form(0.35),
    imagen: UploadFile | None = File(None),
    contrasena: str | None = Form(None),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos = await _leer_un_pdf(archivo, ajustes)
    imagen_datos = None
    if tipo == TipoMarca.IMAGEN:
        if imagen is None:
            raise ParametroInvalido("Adjunta la imagen para la marca de agua.")
        imagen_datos, _ = await leer_imagen(imagen, ajustes)

    return await _responder_pdf(
        f"{_nombre_base(archivo)}_marca_agua.pdf",
        marca_agua.agregar_marca_agua,
        datos,
        ajustes,
        tipo,
        posicion,
        opacidad,
        texto=_norm(texto),
        tamano_fuente=tamano_fuente,
        rotacion=rotacion,
        color=color,
        imagen_datos=imagen_datos,
        escala_imagen=escala_imagen,
        contrasena=_norm(contrasena),
    )


@router.post("/numeros-pagina")
async def endpoint_numeros_pagina(
    archivo: UploadFile = File(...),
    posicion: Posicion = Form(Posicion.INFERIOR_CENTRO),
    formato: str = Form("{n}"),
    tamano_fuente: float = Form(11.0),
    color: str = Form("#000000"),
    inicio: int = Form(1),
    total: int | None = Form(None),
    cifras: int = Form(1, ge=1, le=12),
    prefijo: str = Form("", max_length=40),
    sufijo: str = Form("", max_length=40),
    contrasena: str | None = Form(None),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos = await _leer_un_pdf(archivo, ajustes)
    return await _responder_pdf(
        f"{_nombre_base(archivo)}_numerado.pdf",
        numeros_pagina.agregar_numeros_pagina,
        datos,
        ajustes,
        posicion,
        formato=formato,
        tamano_fuente=tamano_fuente,
        color=color,
        inicio=inicio,
        total=total,
        cifras=cifras,
        prefijo=prefijo,
        sufijo=sufijo,
        contrasena=_norm(contrasena),
    )


@router.post("/insertar")
async def endpoint_insertar(
    archivo_base: UploadFile = File(...),
    archivo_insertar: UploadFile = File(...),
    posicion: int = Form(...),
    contrasena_base: str | None = Form(None),
    contrasena_insertar: str | None = Form(None),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos_base = await leer_pdf(archivo_base, ajustes)
    datos_ins = await leer_pdf(archivo_insertar, ajustes)
    validar_tamano_total([len(datos_base), len(datos_ins)], ajustes)
    return await _responder_pdf(
        f"{_nombre_base(archivo_base)}_combinado.pdf",
        insertar.insertar_pdf,
        datos_base,
        datos_ins,
        posicion,
        ajustes,
        contrasena_base=_norm(contrasena_base),
        contrasena_insertar=_norm(contrasena_insertar),
    )


# --------------------------------------------------------------------------
# Utilidad
# --------------------------------------------------------------------------
@router.post("/info", response_model=InfoPDF)
async def endpoint_info(
    archivo: UploadFile = File(...),
    contrasena: str | None = Form(None),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos = await _leer_un_pdf(archivo, ajustes)
    nombre = sanitizar_nombre(archivo.filename or "documento.pdf")
    return await ejecutar(info.obtener_info, datos, nombre, ajustes, _norm(contrasena))


@router.post("/metadatos")
async def endpoint_metadatos(
    archivo: UploadFile = File(...),
    titulo: str | None = Form(None),
    autor: str | None = Form(None),
    asunto: str | None = Form(None),
    palabras_clave: str | None = Form(None),
    contrasena: str | None = Form(None),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos = await _leer_un_pdf(archivo, ajustes)
    return await _responder_pdf(
        cambiar_extension(_nombre_base(archivo), "pdf"),
        metadatos.editar_metadatos,
        datos,
        ajustes,
        titulo=titulo,
        autor=autor,
        asunto=asunto,
        palabras_clave=palabras_clave,
        contrasena=_norm(contrasena),
    )


@router.post("/miniaturas", response_model=RespuestaMiniaturas)
async def endpoint_miniaturas(
    archivo: UploadFile = File(...),
    contrasena: str | None = Form(None),
    hasta: int | None = Form(None, ge=1),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos = await _leer_un_pdf(archivo, ajustes)
    return await ejecutar(miniaturas.generar_miniaturas, datos, ajustes, _norm(contrasena), hasta)


@router.post("/paginas", response_model=RespuestaPaginas)
async def endpoint_paginas(
    archivo: UploadFile = File(...),
    desde: int = Form(1, ge=1),
    contrasena: str | None = Form(None),
    ajustes: Ajustes = Depends(obtener_ajustes),
):
    datos = await _leer_un_pdf(archivo, ajustes)
    return await ejecutar(miniaturas.paginas_en_grande, datos, desde, ajustes, _norm(contrasena))
