"""Archivos de despliegue: se comprueba su contenido, no se ejecuta nada."""

import re
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[2]
R = RAIZ / "despliegue" / "raspberry"


def leer(nombre):
    return (R / nombre).read_text(encoding="utf-8-sig")


def ordenes(nombre):
    """El archivo sin comentarios: lo que de verdad se ejecuta."""
    return "\n".join(l for l in leer(nombre).splitlines() if not l.lstrip().startswith("#"))


# --------------------------------- paquete ---------------------------------
def test_lock_con_hashes_y_topes():
    texto = (RAIZ / "backend" / "requirements.lock").read_text(encoding="utf-8")
    bloques = re.split(r"\n(?=[a-z0-9])", re.sub(r"(?m)^\s*#.*\n", "", texto).strip())
    versiones = {}
    for bloque in bloques:
        m = re.match(r"([a-z0-9._-]+)==([^\s;\\]+)", bloque)
        assert m, bloque
        assert "--hash=sha256:" in bloque, m[1]
        versiones[m[1]] = m[2]
    assert int(versiones["pymupdf"].split(".")[0]) < 2
    assert int(versiones["pypdf"].split(".")[0]) < 8
    directas = re.findall(r"(?m)^([A-Za-z0-9_-]+)", (RAIZ / "backend" / "requirements.txt").read_text(encoding="utf-8"))
    assert {d.lower() for d in directas} <= set(versiones)


@pytest.mark.parametrize("guion", sorted(R.rglob("*.sh")), ids=lambda p: p.name)
def test_scripts_con_lf_y_modo_estricto(guion):
    datos = guion.read_bytes()
    assert b"\r\n" not in datos
    assert datos.startswith(b"#!/usr/bin/env bash")
    assert b"set -euo pipefail" in datos


def test_empaquetar_usa_el_commit():
    texto = ordenes("empaquetar.ps1")
    assert "'status' '--porcelain'" in texto
    assert "'archive'" in texto and "'HEAD'" in texto
    assert "'ci'" in texto and "'run', 'build'" in texto


# -------------------------------- servicios --------------------------------
def directivas(nombre):
    return {l.strip() for l in ordenes(nombre).splitlines() if "=" in l}


def test_nada_escucha_en_toda_la_red():
    for archivo in R.iterdir():
        if archivo.is_file() and archivo.suffix != ".md":
            assert "--host 0.0.0.0" not in archivo.read_text(encoding="utf-8-sig"), archivo.name
    orden = next(l for l in ordenes("pdflite.service").splitlines() if l.startswith("ExecStart="))
    assert "app.main:app --host 127.0.0.1 --port 8011 --no-access-log" in orden


def test_app_limitada():
    assert {
        "User=pdflite", "Group=pdflite", "Restart=on-failure", "OOMPolicy=continue",
        "MemoryHigh=1200M", "MemoryMax=1500M", "ProtectSystem=strict", "ProtectHome=yes",
        "PrivateTmp=yes", "NoNewPrivileges=yes", "CapabilityBoundingSet=",
        "CacheDirectory=pdflite", "CacheDirectoryMode=0700",
        "Environment=TMPDIR=/var/cache/pdflite/tmp",
        "Environment=PYTHONPATH=/opt/pdflite/actual/backend",
        "EnvironmentFile=/etc/pdflite/entorno",
    } <= directivas("pdflite.service")


def test_tunel_sin_token_visible():
    unidad = directivas("pdflite-tunel.service")
    assert {"DynamicUser=yes", "LoadCredential=tunel:/etc/pdflite/tunel.token", "NoNewPrivileges=yes"} <= unidad
    orden = next(l for l in unidad if l.startswith("ExecStart="))
    assert "--token-file ${CREDENTIALS_DIRECTORY}/tunel" in orden and "--token " not in orden
    for opcion in ("--no-autoupdate", "--loglevel warn", "--metrics 127.0.0.1:20280"):
        assert opcion in orden


def test_tunel_no_depende_de_la_app():
    assert "pdflite.service" not in ordenes("pdflite-tunel.service")


def test_entorno_de_la_pi():
    assert {
        "MAX_TAMANO_TOTAL_MB=60", "MAX_TAMANO_ARCHIVO_MB=25", "MAX_PAGINAS=600", "MAX_MINIATURAS=200",
        "TRABAJOS_SIMULTANEOS=2", "TRABAJOS_EN_ESPERA=4", "SEGUNDOS_POR_TRABAJO=90", "MAX_PAGINAS_IMAGENES=100",
    } <= directivas("entorno.plantilla")


def test_entorno_solo_con_ajustes_que_existen():
    from app.config import Ajustes

    nombres = {d.split("=")[0].lower() for d in directivas("entorno.plantilla")}
    assert nombres <= set(Ajustes.model_fields)


def test_los_guiones_no_tocan_a_los_vecinos():
    for archivo in R.glob("*.sh"):
        for linea in ordenes(archivo.name).splitlines():
            if re.search(r"systemctl (?!is-active|is-enabled|show|cat)", linea):
                assert not re.search(r"caddy|cloudflared\.service", linea), linea


def test_quitar_no_desinstala_lo_compartido():
    texto = ordenes("quitar.sh")
    for ajeno in ("cloudflared", "apt", "keyrings", "caddy"):
        assert ajeno not in texto, ajeno


# ------------------------------ Windows y guía -----------------------------
def test_lanzadores_solo_en_este_equipo():
    for nombre in ("iniciar.sh", "iniciar.ps1"):
        texto = (RAIZ / nombre).read_text(encoding="utf-8-sig")
        assert "0.0.0.0" not in texto and "--host 127.0.0.1" in texto, nombre


def test_no_queda_el_despliegue_anterior():
    assert not (RAIZ / "despliegue" / "raspberry.sh").exists()
    assert not (RAIZ / "despliegue" / "CLOUDFLARE.md").exists()
    for texto in ((RAIZ / "README.md").read_text(encoding="utf-8"), leer("LEEME.md")):
        assert "raspberry.sh" not in texto and "CLOUDFLARE.md" not in texto


def test_desplegar_valida_y_comprueba_antes_de_usar():
    texto = ordenes("desplegar.ps1")
    assert "'^[A-Za-z0-9._-]+@[A-Za-z0-9._-]+$'" in texto
    assert texto.index("sha256sum -c") < texto.index("tar -xzf") < texto.index("actualizar.sh")


def test_la_guia_protege_antes_de_publicar():
    guia = leer("LEEME.md")
    pasos = [guia.index(p) for p in ("Aplicación de Access", "Crear el túnel", "Instalar en la Pi", "Publicar la dirección")]
    assert pasos == sorted(pasos)
    for texto in ("Protect with Access", "Always Use HTTPS", "ssh -L 8011:127.0.0.1:8011", "/etc/pdflite/vecinos", "--cambiar-token"):
        assert texto in guia, texto


@pytest.mark.parametrize("guion", sorted(R.glob("*.ps1")), ids=lambda p: p.name)
def test_powershell_con_bom(guion):
    # Sin BOM, Windows PowerShell 5.1 lee mal los acentos.
    assert guion.read_bytes().startswith(b"\xef\xbb\xbf")
