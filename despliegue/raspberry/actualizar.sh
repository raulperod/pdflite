#!/usr/bin/env bash
# Pone una versión nueva de PDFLITE en la Raspberry Pi. La prepara con el servicio en marcha,
# la cambia y, si no responde (o si se interrumpe), vuelve sola a la anterior. No toca los
# ajustes ni el token del túnel. Guía: LEEME.md.
#
#   sudo bash actualizar.sh --paquete pdflite-AAAAMMDD-HHMM.tar.gz
set -euo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=comun.sh
source "$AQUI/comun.sh"

# Segundos que se espera a que responda la versión nueva (las pruebas lo acortan).
ESPERA="${PDFLITE_ESPERA:-30}"
ANTERIOR=""
GUARDADAS=""
# no | si (hay que volver atrás si algo falla) | confirmada
ACTIVADA=no

volver_atras() {
    # Cada paso se intenta aunque falle otro: lo importante es dejar la anterior en marcha.
    ACTIVADA=no
    echo
    echo "Volviendo a la versión $ANTERIOR..."
    (activar_version "$ANTERIOR") || true # aparte: si falla, solo termina ese paso
    local unidad
    for unidad in "${UNIDADES[@]}"; do
        [ ! -f "$GUARDADAS/$unidad" ] || cp -- "$GUARDADAS/$unidad" "$DIR_UNIDADES/$unidad" || true
    done
    systemctl daemon-reload || true
    systemctl restart "$SERVICIO" || true
    if esperar_salud "$ESPERA"; then
        echo "Se volvió a la versión $ANTERIOR y responde."
    else
        aviso "Se volvió a la versión $ANTERIOR, pero no responde. Mire: sudo journalctl -u pdflite -n 50"
    fi
}

al_salir() {
    local codigo=$?
    trap - EXIT
    trap '' INT TERM HUP
    set +e
    [ "$ACTIVADA" != si ] || volver_atras
    descartar_a_medias
    [ -z "$GUARDADAS" ] || rm -rf -- "$GUARDADAS"
    exit "$codigo"
}

principal() {
    [ "${1:-}" = --paquete ] && [ $# -eq 2 ] || fallar "Uso: sudo bash actualizar.sh --paquete pdflite-AAAAMMDD-HHMM.tar.gz"
    exigir_root
    umask 022
    tomar_cerrojo
    trap al_salir EXIT
    trap 'exit 130' INT TERM HUP

    paso "Comprobaciones previas"
    ANTERIOR="$(version_actual)"
    [ -n "$ANTERIOR" ] || fallar "PDFLITE no está instalado: use instalar.sh."
    [ -f "$2" ] || fallar "No existe el paquete $2."
    local paquete unidad tunel_cambia=no
    paquete="$(realpath -e -- "$2")"
    comprobar_paquete "$paquete"
    [ "$(df -Pk "$DIR_OPT" | awk 'NR == 2 { print $4 }')" -ge $((1024 * 1024)) ] \
        || fallar "Queda menos de 1 GB libre en $DIR_OPT. Libere espacio y repita."
    echo "Versión instalada: $ANTERIOR."

    paso "Versión nueva (PDFLITE sigue en marcha)"
    preparar_version "$paquete" || fallar "No se pudo preparar la versión nueva (mensaje de arriba). No se cambió nada."

    paso "Cambio"
    GUARDADAS="$(mktemp -d)"
    for unidad in "${UNIDADES[@]}"; do
        [ ! -f "$DIR_UNIDADES/$unidad" ] || cp -- "$DIR_UNIDADES/$unidad" "$GUARDADAS/$unidad"
    done
    local nuevas="$DIR_VERSIONES/$VERSION_NUEVA/despliegue/raspberry"
    cmp -s "$nuevas/$SERVICIO_TUNEL" "$DIR_UNIDADES/$SERVICIO_TUNEL" || tunel_cambia=si
    ACTIVADA=si
    activar_version "$VERSION_NUEVA"
    instalar_unidades "$nuevas"
    systemctl restart "$SERVICIO"
    if ! esperar_salud "$ESPERA"; then
        mostrar_registros "$SERVICIO"
        fallar "La versión $VERSION_NUEVA no respondió en $ESPERA segundos (registro de arriba)."
    fi
    ACTIVADA=confirmada
    # También si quedó parado (p. ej. en una primera instalación que falló).
    systemctl is-active --quiet "$SERVICIO_TUNEL" || tunel_cambia=si
    [ "$tunel_cambia" = no ] || systemctl restart "$SERVICIO_TUNEL" || aviso "El túnel no arrancó. Mire: sudo journalctl -u pdflite-tunel -n 30"
    limpiar_versiones "$VERSION_NUEVA" "$ANTERIOR"

    paso "Listo"
    echo "PDFLITE $VERSION_NUEVA en marcha. Se conserva la $ANTERIOR."
}

principal "$@"
