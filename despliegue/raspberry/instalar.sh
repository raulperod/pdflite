#!/usr/bin/env bash
# Instala PDFLITE en la Raspberry Pi: la aplicación en 127.0.0.1:8011 y su propio túnel de
# Cloudflare. Se puede repetir. No toca los otros proyectos de la Pi. Guía: LEEME.md.
#
#   sudo bash instalar.sh --paquete pdflite-AAAAMMDD-HHMM.tar.gz
#   sudo bash instalar.sh --cambiar-token        (ya instalado: solo cambia el token)
set -euo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=comun.sh
source "$AQUI/comun.sh"

PAQUETE=""
CAMBIAR_TOKEN=no
LISTA_PUESTA=no

uso() { sed -n '2,6s/^# \{0,1\}//p' "${BASH_SOURCE[0]}"; }

leer_argumentos() {
    while [ $# -gt 0 ]; do
        case "$1" in
            --paquete) [ $# -ge 2 ] || fallar "--paquete necesita la ruta del paquete."; PAQUETE="$2"; shift 2 ;;
            --cambiar-token) CAMBIAR_TOKEN=si; shift ;;
            -h | --help | --ayuda) uso; exit 0 ;;
            *) fallar "Opción desconocida: $1" ;;
        esac
    done
}

comprobar_requisitos() {
    paso "Comprobaciones previas (todavía no se cambia nada)"
    local orden sello
    case "$(uname -m)" in
        aarch64 | x86_64) ;;
        *) fallar "Este sistema es $(uname -m). Hace falta Raspberry Pi OS de 64 bits (aarch64)." ;;
    esac
    for orden in systemctl ss curl tar sha256sum flock; do
        command -v "$orden" >/dev/null 2>&1 || fallar "Falta la orden «$orden». Instálela con apt y repita."
    done
    python3 -c 'import sys; sys.exit(sys.version_info < (3, 11))' 2>/dev/null \
        || fallar "Hace falta Python 3.11 o superior (python3 --version)."
    python3 -c 'import venv, ensurepip' 2>/dev/null \
        || fallar "Falta el módulo venv de Python. Instálelo con: sudo apt install python3-venv"
    comprobar_puerto "$PUERTO_APP" "$SERVICIO"
    comprobar_puerto "$PUERTO_METRICAS" "$SERVICIO_TUNEL"

    if [ -n "$PAQUETE" ]; then
        [ -f "$PAQUETE" ] || fallar "No existe el paquete $PAQUETE."
        PAQUETE="$(realpath -e -- "$PAQUETE")"
        comprobar_paquete "$PAQUETE"
        sello="$(sello_de "$PAQUETE")"
        if [ "$sello" = "$(version_actual)" ]; then
            echo "La versión $sello ya está instalada: se revisa el resto."
            PAQUETE=""
        elif [ -n "$(version_actual)" ]; then
            fallar "PDFLITE ya está instalado. Para poner otra versión use actualizar.sh, que \
vuelve atrás si algo falla."
        fi
    elif [ -z "$(version_actual)" ]; then
        fallar "Indique el paquete: sudo bash instalar.sh --paquete pdflite-AAAAMMDD-HHMM.tar.gz"
    fi
    if [ -n "$PAQUETE" ]; then
        [ "$(df -Pk /opt | awk 'NR == 2 { print $4 }')" -ge $((1024 * 1024)) ] \
            || fallar "Queda menos de 1 GB libre en /opt. Libere espacio y repita."
    fi
    echo "Todo en orden."
}

preguntar() {
    if grep -qs 'iniciar.sh servir' "$DIR_UNIDADES/$SERVICIO"; then
        aviso "Hay una instalación antigua de PDFLITE (la de raspberry.sh), abierta a toda la \
red. Se sustituye por esta. Su carpeta no se borra."
        confirmar "¿Sustituirla?" || fallar "No se cambió nada."
    fi
    if [ -f "$DIR_UNIDADES/cloudflared.service" ]; then
        aviso "Hay un túnel en cloudflared.service. Puede ser de otra aplicación: no se toca."
    fi
    if [ -f "$TOKEN_TUNEL" ] && [ "$CAMBIAR_TOKEN" = no ]; then
        echo "Se conserva el token del túnel ya guardado."
        return 0
    fi
    echo "Pegue el token del túnel, o la orden entera que muestra el panel de Cloudflare"
    echo "(«cloudflared service install …»). No se ve al pegarlo; pulse Intro al terminar."
    local intento
    for intento in 1 2 3; do
        printf 'Token del túnel: '
        if extraer_token; then echo; return 0; fi
        echo
        echo "Eso no parece un token (es una línea larga de letras y números). Intento $intento de 3."
    done
    fallar "No se pudo leer el token. No se cambió nada."
}

hay_lista_cloudflare() {
    # 0 si apt ya tiene el repositorio de cloudflared, suyo o de otro proyecto.
    local lista
    for lista in /etc/apt/sources.list.d/*.list /etc/apt/sources.list.d/*.sources; do
        [ -f "$lista" ] || continue
        grep -Eqs '^[^#]*pkg\.cloudflare\.com/cloudflared' "$lista" || continue
        if [[ "$lista" == *.sources ]] && grep -qsiE '^[[:space:]]*Enabled:[[:space:]]*no' "$lista"; then continue; fi
        return 0
    done
    return 1
}

instalar_cloudflared() {
    paso "cloudflared"
    if [ -x /usr/bin/cloudflared ]; then
        echo "Ya está instalado: se usa ese."
    else
        if hay_lista_cloudflare; then
            echo "El repositorio de Cloudflare ya está en apt: se reutiliza."
        else
            if [ ! -s "$CLAVE_CLOUDFLARE" ]; then
                install -d -m 755 "$(dirname "$CLAVE_CLOUDFLARE")"
                curl --fail --silent --show-error --location --proto '=https' --max-time 60 \
                    --output "$CLAVE_CLOUDFLARE.nuevo" "$URL_CLAVE_CLOUDFLARE" \
                    || { rm -f -- "$CLAVE_CLOUDFLARE.nuevo"; fallar "No se pudo descargar la clave de Cloudflare (¿sin internet?)."; }
                chmod 644 "$CLAVE_CLOUDFLARE.nuevo"
                mv -f -- "$CLAVE_CLOUDFLARE.nuevo" "$CLAVE_CLOUDFLARE"
            fi
            echo "$LINEA_CLOUDFLARE" >"$LISTA_CLOUDFLARE"
            chmod 644 "$LISTA_CLOUDFLARE"
            LISTA_PUESTA=si
        fi
        if ! apt-get update -q || ! DEBIAN_FRONTEND=noninteractive apt-get install -y -q --no-upgrade cloudflared; then
            # No se deja un apt roto a los demás.
            if [ "$LISTA_PUESTA" = si ]; then rm -f -- "$LISTA_CLOUDFLARE"; fi
            fallar "No se pudo instalar cloudflared con apt (mensaje de arriba)."
        fi
        [ -x /usr/bin/cloudflared ] || fallar "cloudflared no quedó en /usr/bin/cloudflared."
    fi
    local ayuda
    ayuda="$(/usr/bin/cloudflared tunnel run --help 2>&1 || true)"
    [[ "$ayuda" == *--token-file* ]] || fallar "El cloudflared instalado es muy viejo. Actualícelo \
con: sudo apt-get install --only-upgrade cloudflared, y repita."
}

crear_usuario_y_carpetas() {
    paso "Usuario y carpetas"
    if ! id -u "$USUARIO" >/dev/null 2>&1; then
        useradd --system --user-group --home-dir /nonexistent --no-create-home --shell /usr/sbin/nologin "$USUARIO"
        echo "Usuario $USUARIO creado."
    fi
    install -d -m 755 -o root -g root "$DIR_OPT" "$DIR_VERSIONES"
    install -d -m 750 -o root -g "$USUARIO" "$DIR_AJUSTES"
    escribir_entorno "$AQUI/entorno.plantilla"
    guardar_token
}

arrancar() {
    paso "Servicios"
    instalar_unidades "$AQUI"
    systemctl enable --quiet "$SERVICIO" "$SERVICIO_TUNEL"
    systemctl restart "$SERVICIO"
    if ! esperar_salud 60; then
        mostrar_registros "$SERVICIO"
        fallar "PDFLITE no respondió en un minuto (registro de arriba)."
    fi
    echo "PDFLITE responde en 127.0.0.1:$PUERTO_APP."
    systemctl restart "$SERVICIO_TUNEL"
    if ! esperar_tunel 30; then
        fallar "El túnel no conectó con Cloudflare en 30 segundos. PDFLITE sí está en marcha en \
la Pi. Lo normal es que el token no sea el de este túnel (repita con --cambiar-token) o que \
la red no deje salir. Registro: sudo journalctl -u pdflite-tunel -n 30"
    fi
    echo "El túnel está conectado con Cloudflare."
}

principal() {
    leer_argumentos "$@"
    exigir_root
    umask 022
    tomar_cerrojo
    trap descartar_a_medias EXIT
    trap 'exit 130' INT TERM HUP
    comprobar_requisitos
    preguntar
    instalar_cloudflared
    crear_usuario_y_carpetas
    if [ -n "$PAQUETE" ]; then
        paso "Aplicación"
        preparar_version "$PAQUETE" || fallar "No se pudo preparar la versión (mensaje de arriba)."
        activar_version "$VERSION_NUEVA"
    fi
    arrancar
    paso "Listo"
    echo "Versión $(version_actual). Falta publicar la dirección en Cloudflare: LEEME.md, sección 2."
}

principal "$@"
