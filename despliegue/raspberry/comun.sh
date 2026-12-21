#!/usr/bin/env bash
# Rutas y funciones comunes de instalar.sh, actualizar.sh, comprobar.sh y quitar.sh. No se
# ejecuta solo: los otros lo cargan con «source».
#
# La Pi es compartida con otros proyectos: nada de lo que hay aquí toca sus servicios, su
# Caddy, sus puertos ni sus carpetas. Ninguna función muestra el token del túnel.
set -euo pipefail

# Vacío en la Pi. Las pruebas lo ponen en una carpeta temporal.
PDFLITE_PREFIJO="${PDFLITE_PREFIJO:-}"

USUARIO=pdflite
DIR_OPT="$PDFLITE_PREFIJO/opt/pdflite"
DIR_VERSIONES="$DIR_OPT/versiones"
ACTUAL="$DIR_OPT/actual"
DIR_AJUSTES="$PDFLITE_PREFIJO/etc/pdflite"
ENTORNO="$DIR_AJUSTES/entorno"
TOKEN_TUNEL="$DIR_AJUSTES/tunel.token"
DIR_CACHE="$PDFLITE_PREFIJO/var/cache/pdflite"
DIR_UNIDADES="$PDFLITE_PREFIJO/etc/systemd/system"
ARCHIVO_CERROJO="$PDFLITE_PREFIJO/run/pdflite-despliegue.lock"

SERVICIO=pdflite.service
SERVICIO_TUNEL=pdflite-tunel.service
UNIDADES=("$SERVICIO" "$SERVICIO_TUNEL")

# Solo en el propio equipo. Los de los vecinos no se usan nunca.
PUERTO_APP=8011
PUERTO_METRICAS=20280
URL_SALUD="http://127.0.0.1:$PUERTO_APP/api/salud"
URL_TUNEL_LISTO="http://127.0.0.1:$PUERTO_METRICAS/ready"

# Rutas de serie de Cloudflare: si otro proyecto ya las puso, se reutilizan.
CLAVE_CLOUDFLARE=/usr/share/keyrings/cloudflare-main.gpg
URL_CLAVE_CLOUDFLARE=https://pkg.cloudflare.com/cloudflare-main.gpg
LISTA_CLOUDFLARE=/etc/apt/sources.list.d/cloudflared.list
LINEA_CLOUDFLARE="deb [signed-by=$CLAVE_CLOUDFLARE] https://pkg.cloudflare.com/cloudflared any main"

TOKEN_LEIDO=""
VERSION_NUEVA=""

# ------------------------------------------------------------------ mensajes
fallar() { printf '\nERROR: %s\n' "$1" >&2; exit 1; }
aviso() { printf '\nAVISO: %s\n' "$1" >&2; }
paso() { printf '\n==> %s\n' "$1"; }

confirmar() {
    # confirmar PREGUNTA: 0 si la respuesta es sí; Intro vale no. Sin terminal, termina.
    local respuesta
    while true; do
        read -r -p "$1 [s/N] " respuesta || fallar "No se pudo leer la respuesta. Ejecute el guion desde una terminal."
        case "${respuesta//[[:space:]]/}" in
            s | S | si | Si | SI | sí | Sí | SÍ) return 0 ;;
            "" | n | N | no | No | NO) return 1 ;;
        esac
        echo "Responda «s» (sí) o «n» (no)."
    done
}

mostrar_registros() {
    printf '\nÚltimas líneas del registro de %s:\n' "$1" >&2
    journalctl -u "$1" -n 30 --no-pager >&2 || true
}

exigir_root() {
    [ -n "$PDFLITE_PREFIJO" ] || [ "$(id -u)" -eq 0 ] || fallar "Ejecútelo con sudo: sudo bash $(basename "$0")"
}

poner_dueno() {
    # poner_dueno DUEÑO:GRUPO RUTA. En las pruebas (sin root) no hace nada.
    [ -n "$PDFLITE_PREFIJO" ] || chown "$1" "$2"
}

tomar_cerrojo() {
    # Si otra instalación o actualización está en curso, termina antes de cambiar nada.
    exec 9>"$ARCHIVO_CERROJO"
    flock -n 9 || fallar "Ya hay otra instalación o actualización de PDFLITE en curso. No se cambió nada."
}

# ------------------------------------------------------------------- puertos
puerto_libre() {
    # puerto_libre PUERTO UNIDAD: 0 si nadie escucha en él o si quien escucha es UNIDAD.
    local lineas pids pid
    lineas="$(ss -Hltnp "sport = :$1" 2>/dev/null)" || return 1
    [ -n "$lineas" ] || return 0
    pids="$(grep -o 'pid=[0-9]*' <<<"$lineas" | cut -d= -f2 | sort -u || true)"
    [ -n "$pids" ] || return 1
    for pid in $pids; do
        grep -qx "0::/system.slice/$2" "/proc/$pid/cgroup" 2>/dev/null || return 1
    done
}

comprobar_puerto() {
    # comprobar_puerto PUERTO UNIDAD: termina si lo usa otro programa.
    puerto_libre "$1" "$2" || fallar "El puerto $1 ya lo usa otro programa y PDFLITE lo \
necesita. No se cambió nada. Mire quién es con: sudo ss -ltnp 'sport = :$1'"
}

# -------------------------------------------------------------------- espera
esperar() {
    # esperar URL SEGUNDOS: 0 en cuanto responde 200; 1 si no llega a tiempo.
    local limite=$((SECONDS + $2))
    while true; do
        if curl --fail --silent --output /dev/null --max-time 5 "$1"; then return 0; fi
        [ "$SECONDS" -lt "$limite" ] || return 1
        sleep 1
    done
}
esperar_salud() { esperar "$URL_SALUD" "$1"; }
esperar_tunel() { esperar "$URL_TUNEL_LISTO" "$1"; }

# --------------------------------------------------------------------- token
extraer_token() {
    # Lee una línea de la entrada, sin mostrarla, y deja el token en TOKEN_LEIDO. Vale la
    # orden entera que da el panel: se toma lo último. 1 si no parece un token. Va por la
    # entrada y no como argumento para que no salga con «bash -x».
    local -
    set +x
    local -a partes=()
    TOKEN_LEIDO=""
    read -r -s -a partes || [ "${#partes[@]}" -gt 0 ] || return 1
    [ "${#partes[@]}" -gt 0 ] || return 1
    [[ "${partes[-1]}" =~ ^[A-Za-z0-9+/=_-]{50,}$ ]] || return 1
    TOKEN_LEIDO="${partes[-1]}"
}

guardar_token() {
    # Guarda TOKEN_LEIDO (solo para root) y lo borra de la memoria.
    local -
    set +x
    [ -n "$TOKEN_LEIDO" ] || return 0
    (umask 077 && printf '%s' "$TOKEN_LEIDO" >"$TOKEN_TUNEL.nuevo")
    TOKEN_LEIDO=""
    chmod 600 "$TOKEN_TUNEL.nuevo"
    poner_dueno root:root "$TOKEN_TUNEL.nuevo"
    mv -f -- "$TOKEN_TUNEL.nuevo" "$TOKEN_TUNEL"
    echo "Token guardado en $TOKEN_TUNEL (solo lo puede leer root)."
}

# ------------------------------------------------------------------- paquete
sello_de() {
    # sello_de PAQUETE: AAAAMMDD-HHMM, de su nombre.
    [[ "$(basename "$1")" =~ ^pdflite-([0-9]{8}-[0-9]{4})\.tar\.gz$ ]] \
        || fallar "El paquete debe llamarse pdflite-AAAAMMDD-HHMM.tar.gz (lo arma empaquetar.ps1): $1"
    echo "${BASH_REMATCH[1]}"
}

comprobar_paquete() {
    # comprobar_paquete PAQUETE: suma, contenido y que nada se salga de su carpeta. Solo lee.
    local paquete="$1" sello nombre lista detalle suma archivo
    sello="$(sello_de "$paquete")"
    nombre="pdflite-$sello"
    [ -r "$paquete" ] || fallar "No se puede leer el paquete $paquete."
    [ -r "$paquete.sha256" ] || fallar "Falta la suma del paquete ($paquete.sha256): cópiela también desde Windows."
    suma="$(sha256sum <"$paquete" | cut -d' ' -f1)"
    [ "$(cut -d' ' -f1 <"$paquete.sha256" | tr -d '\r')" = "$suma" ] \
        || fallar "El paquete no coincide con su suma: llegó dañado o alterado. Vuelva a copiarlo."
    lista="$(tar -tzPf "$paquete" 2>/dev/null)" || fallar "El paquete no es un .tar.gz legible: vuelva a copiarlo."
    if grep -qvE "^$nombre/" <<<"$lista" || grep -qE '(^|/)\.\.(/|$)' <<<"$lista"; then
        fallar "El paquete trae una ruta que no debería. No se usa."
    fi
    detalle="$(tar -tvzPf "$paquete")"
    if grep -qv '^[-d]' <<<"$detalle"; then
        fallar "El paquete trae enlaces u otros archivos especiales. No se usa."
    fi
    for archivo in VERSION backend/app/main.py backend/requirements.lock frontend/dist/index.html \
        despliegue/raspberry/comun.sh; do
        grep -qxF "$nombre/$archivo" <<<"$lista" || fallar "Al paquete le falta $archivo: ármelo con empaquetar.ps1."
    done
}

# ----------------------------------------------------------------- versiones
version_actual() {
    # El sello de la versión activa; nada si no hay.
    if [ -L "$ACTUAL" ]; then basename "$(readlink "$ACTUAL")"; fi
}

preparar_version() {
    # preparar_version PAQUETE: la deja completa en su carpeta y pone su sello en
    # VERSION_NUEVA. No toca la activa. Se llama con «||», donde set -e no actúa: cada paso
    # comprueba el suyo.
    local paquete="$1" sello destino
    sello="$(sello_de "$paquete")"
    destino="$DIR_VERSIONES/$sello"
    [ "$sello" != "$(version_actual)" ] || fallar "La versión $sello ya es la activa. No se cambió nada."
    # Restos de un intento anterior, o una versión vieja que se vuelve a poner.
    rm -rf -- "$destino" || return 1
    VERSION_NUEVA="$sello"
    mkdir -p "$destino" || return 1
    tar -xzf "$paquete" -C "$destino" --strip-components=1 --no-same-owner --no-same-permissions || return 1
    echo "Instalando las dependencias de Python..."
    python3 -m venv "$destino/.venv" || return 1
    "$destino/.venv/bin/python" -m pip install --quiet --disable-pip-version-check --no-cache-dir \
        --require-hashes --only-binary=:all: -r "$destino/backend/requirements.lock" || return 1
    # El servicio no puede escribir aquí: las cachés de Python se dejan hechas.
    "$destino/.venv/bin/python" -m compileall -q "$destino/backend/app" || return 1
    chmod -R u=rwX,go=rX "$destino" || return 1
    echo "Versión $sello preparada."
}

activar_version() {
    # activar_version SELLO: cambia el enlace de una vez; nunca queda a medias.
    [ -f "$DIR_VERSIONES/$1/VERSION" ] || fallar "No existe la versión $1."
    rm -f -- "$ACTUAL.nuevo"
    ln -s "versiones/$1" "$ACTUAL.nuevo"
    mv -Tf -- "$ACTUAL.nuevo" "$ACTUAL"
}

descartar_a_medias() {
    # Si la versión que se estaba preparando no llegó a activarse, la borra.
    if [ -n "$VERSION_NUEVA" ] && [ "$VERSION_NUEVA" != "$(version_actual)" ]; then
        rm -rf -- "${DIR_VERSIONES:?}/$VERSION_NUEVA"
    fi
}

# ------------------------------------------------------------------- ajustes
escribir_entorno() {
    # escribir_entorno PLANTILLA: la copia si no hay ajustes; si los hay, agrega solo las
    # variables que falten.
    local linea variable nuevo="$ENTORNO.nuevo"
    if [ -f "$ENTORNO" ]; then
        cp -- "$ENTORNO" "$nuevo"
        [ -z "$(tail -c1 "$nuevo")" ] || echo >>"$nuevo"
        while IFS= read -r linea; do
            [[ "$linea" =~ ^([A-Z_]+)= ]] || continue
            variable="${BASH_REMATCH[1]}"
            grep -q "^$variable=" "$nuevo" || { echo "$linea" >>"$nuevo"; echo "Ajuste nuevo: $linea"; }
        done <"$1"
    else
        cp -- "$1" "$nuevo"
    fi
    chmod 640 "$nuevo"
    poner_dueno "root:$USUARIO" "$nuevo"
    mv -f -- "$nuevo" "$ENTORNO"
}

instalar_unidades() {
    # instalar_unidades CARPETA: copia las dos unidades y avisa a systemd.
    local unidad
    for unidad in "${UNIDADES[@]}"; do
        install -m 644 "$1/$unidad" "$DIR_UNIDADES/$unidad"
    done
    systemctl daemon-reload
}

limpiar_versiones() {
    # limpiar_versiones ACTUAL PREVIA: borra las demás versiones.
    local carpeta
    for carpeta in "$DIR_VERSIONES"/*/; do
        carpeta="$(basename "$carpeta")"
        if [ "$carpeta" != "$1" ] && [ "$carpeta" != "$2" ] && [[ "$carpeta" =~ ^[0-9]{8}-[0-9]{4}$ ]]; then
            rm -rf -- "${DIR_VERSIONES:?}/$carpeta"
        fi
    done
}
