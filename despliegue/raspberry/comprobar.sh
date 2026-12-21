#!/usr/bin/env bash
# Comprueba la instalación de PDFLITE en la Raspberry Pi. Solo lee. Termina con código 1 si
# algo falla (✗); los avisos (!) no cuentan. Guía: LEEME.md.
#
#   sudo bash comprobar.sh [--publico https://pdf.ejemplo.com]
#
# --publico: pide la dirección sin identificarse y exige que Cloudflare Access lo impida.
set -euo pipefail

# shellcheck source=comun.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/comun.sh"

FALLOS=0
# Opcional: otros servicios del mismo equipo, uno por línea. Solo se mira si están en marcha.
VECINOS="$DIR_AJUSTES/vecinos"

ok() { printf '✓ %s\n' "$1"; }
mal() { printf '✗ %s\n' "$1"; FALLOS=$((FALLOS + 1)); }
nota() { printf '! %s\n' "$1"; }

comprobar_servicios() {
    local unidad
    for unidad in "${UNIDADES[@]}"; do
        if systemctl is-active --quiet "$unidad"; then ok "$unidad en marcha"
        else mal "$unidad no está en marcha (sudo journalctl -u $unidad -n 30)"; fi
    done
    if esperar_salud 5; then ok "PDFLITE $(version_actual) responde"; else mal "PDFLITE no responde en $URL_SALUD"; fi
    if esperar_tunel 5; then ok "El túnel está conectado con Cloudflare"; else mal "El túnel no está conectado con Cloudflare"; fi
}

comprobar_escucha() {
    # comprobar_escucha PUERTO: que solo escuche en 127.0.0.1.
    local direcciones
    direcciones="$(ss -Hltn "sport = :$1" 2>/dev/null | awk '{ print $4 }' | sort -u | paste -sd' ' -)"
    if [ "$direcciones" = "127.0.0.1:$1" ]; then ok "El puerto $1 solo escucha en el propio equipo"
    else mal "El puerto $1 debería escuchar solo en 127.0.0.1 (ahora: ${direcciones:-nadie})"; fi
}

comprobar_permisos() {
    # comprobar_permisos RUTA MODO DUEÑO:GRUPO
    local tiene quiere="$2 $3"
    tiene="$(stat -c '%a %U:%G' "$1" 2>/dev/null || echo 'no existe')"
    if [ -n "$PDFLITE_PREFIJO" ]; then tiene="${tiene%% *}"; quiere="$2"; fi
    if [ "$tiene" = "$quiere" ]; then ok "Permisos de $1"; else mal "Permisos de $1: $tiene (deben ser $quiere)"; fi
}

comprobar_memoria() {
    if grep -qw memory "$PDFLITE_PREFIJO/sys/fs/cgroup/cgroup.controllers" 2>/dev/null; then
        ok "El tope de memoria está activo"
    else
        nota "El control de memoria del sistema está apagado: el tope de 1.5 GB no se aplica (LEEME.md, «Memoria»)"
    fi
}

comprobar_vecinos() {
    local unidad
    [ -f "$VECINOS" ] || return 0
    while IFS= read -r unidad || [ -n "$unidad" ]; do
        unidad="${unidad%$'\r'}"
        [[ "$unidad" =~ ^[A-Za-z0-9@._-]+\.service$ ]] || continue
        [ -f "$DIR_UNIDADES/$unidad" ] || continue
        nota "Otro proyecto, $unidad: $(systemctl is-active "$unidad" </dev/null || true)"
    done <"$VECINOS"
}

comprobar_publico() {
    # Solo una redirección a la entrada de Access prueba que protege; un error no prueba nada.
    local respuesta codigo destino
    respuesta="$(curl --silent --output /dev/null --max-time 15 --write-out '%{http_code} %{redirect_url}' "$1/api/salud" || true)"
    codigo="${respuesta%% *}"
    destino="${respuesta#* }"
    if [ "$codigo" = 200 ]; then
        mal "Access no protege la dirección: $1 responde sin identificarse. Quite ya el nombre público del túnel (LEEME.md, sección 2)"
    elif [[ "$codigo" =~ ^30[1-8]$ ]] && [[ "$destino" =~ ^https://[A-Za-z0-9-]+\.cloudflareaccess\.com/ ]]; then
        ok "Access pide identificarse en $1"
    else
        mal "Access sin comprobar: $1 respondió ${codigo:-nada}"
    fi
}

principal() {
    local publico=""
    if [ $# -gt 0 ]; then
        [ "$1" = --publico ] && [[ "${2:-}" =~ ^https://[A-Za-z0-9.-]+/?$ ]] \
            || fallar "Uso: sudo bash comprobar.sh [--publico https://pdf.ejemplo.com]"
        publico="${2%/}"
    fi
    exigir_root
    comprobar_servicios
    comprobar_escucha "$PUERTO_APP"
    comprobar_escucha "$PUERTO_METRICAS"
    comprobar_permisos "$TOKEN_TUNEL" 600 root:root
    comprobar_permisos "$ENTORNO" 640 "root:$USUARIO"
    comprobar_memoria
    comprobar_vecinos
    [ -z "$publico" ] || comprobar_publico "$publico"
    echo
    if [ "$FALLOS" -gt 0 ]; then echo "Fallan $FALLOS comprobaciones (✗)."; exit 1; fi
    echo "Todo en orden."
}

principal "$@"
