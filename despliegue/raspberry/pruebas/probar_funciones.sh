#!/usr/bin/env bash
# Prueba las funciones de los guiones en una carpeta temporal, en Linux y sin root:
#   bash despliegue/raspberry/pruebas/probar_funciones.sh
# systemctl, curl, python3 y journalctl son dobles: no se toca nada del equipo.
set -euo pipefail

GUIONES="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
FALLOS=0
TOKEN="eyJhIjoi$(printf 'Abc123+/%.0s' {1..12})=="

bien() { printf '  ✓ %s\n' "$1"; }
mal() { printf '  ✗ %s\n' "$1"; FALLOS=$((FALLOS + 1)); }
# espera_bien NOMBRE ORDEN... / espera_mal NOMBRE ORDEN...: según el código de salida.
espera_bien() { local n="$1"; shift; if "$@" >"$TMP/salida" 2>&1; then bien "$n"; else mal "$n"; sed 's/^/      /' "$TMP/salida"; fi; }
espera_mal() { local n="$1"; shift; if "$@" >"$TMP/salida" 2>&1; then mal "$n (no falló)"; else bien "$n"; fi; }
# dice TEXTO: la última orden lo escribió.
dice() { if grep -qF -- "$1" "$TMP/salida"; then bien "dice «$1»"; else mal "no dice «$1»"; sed 's/^/      /' "$TMP/salida"; fi; }

# ---------------------------------------------------------------- dobles
DOBLES="$TMP/dobles"
mkdir -p "$DOBLES"
cat >"$DOBLES/python3" <<'FIN'
#!/usr/bin/env bash
# «python3 -m venv RUTA» deja un entorno falso; lo demás no hace nada.
if [ "${1:-}" = -m ] && [ "${2:-}" = venv ]; then
    mkdir -p "$3/bin"
    printf '#!/usr/bin/env bash\necho "$*" >>"$PDFLITE_PREFIJO/pip.log"\nif [ -n "${DOBLE_PIP_LENTO:-}" ]; then sleep 5; fi\nexit "${DOBLE_PIP:-0}"\n' >"$3/bin/python"
    chmod +x "$3/bin/python"
fi
FIN
cat >"$DOBLES/systemctl" <<'FIN'
#!/usr/bin/env bash
echo "$*" >>"$PDFLITE_PREFIJO/systemctl.log"
if [ "$1" = is-active ]; then
    grep -qxF "${@: -1}" "$PDFLITE_PREFIJO/activos" 2>/dev/null && { echo active; exit 0; }
    echo inactive; exit 3
fi
FIN
cat >"$DOBLES/curl" <<'FIN'
#!/usr/bin/env bash
# La salud depende de la versión activa: falla si contiene un archivo «rota».
case "$*" in
    *127.0.0.1:8011/api/salud*) [ ! -e "$PDFLITE_PREFIJO/opt/pdflite/actual/rota" ] ;;
    */ready*) [ ! -e "$PDFLITE_PREFIJO/sin-tunel" ] ;;
    *https://pdf.prueba*) echo "${DOBLE_PUBLICO:-000 }"; [ -n "${DOBLE_PUBLICO:-}" ] ;;
esac
FIN
printf '#!/usr/bin/env bash\n' >"$DOBLES/journalctl"
cat >"$DOBLES/ss" <<'FIN'
#!/usr/bin/env bash
# «ss -Hltn "sport = :PUERTO"»: la dirección de escucha sale de $PDFLITE_PREFIJO/escucha-PUERTO.
puerto="${*: -1}"; puerto="${puerto##*:}"
echo "LISTEN 0 2048 $(cat "$PDFLITE_PREFIJO/escucha-$puerto"):$puerto 0.0.0.0:*"
FIN
chmod +x "$DOBLES"/*

# nueva_raiz: una «Pi» vacía en PDFLITE_PREFIJO.
nueva_raiz() {
    PDFLITE_PREFIJO="$(mktemp -d "$TMP/pi.XXXX")"
    mkdir -p "$PDFLITE_PREFIJO"/{etc/systemd/system,run,opt/pdflite/versiones,etc/pdflite}
    export PDFLITE_PREFIJO
}
# hacer_paquete SELLO [rota]: un paquete como el de empaquetar.ps1; deja su ruta en PAQUETE.
hacer_paquete() {
    local nombre="pdflite-$1" d="$TMP/armar"
    rm -rf "$d"; mkdir -p "$d/$nombre"/{backend/app,frontend/dist,despliegue} "$TMP/paquetes"
    echo "$1 abc123" >"$d/$nombre/VERSION"
    echo "x" >"$d/$nombre/backend/app/main.py"
    echo "x" >"$d/$nombre/backend/requirements.lock"
    echo "x" >"$d/$nombre/frontend/dist/index.html"
    cp -r "$GUIONES" "$d/$nombre/despliegue/raspberry"
    if [ "${2:-}" = rota ]; then touch "$d/$nombre/rota"; fi
    PAQUETE="$TMP/paquetes/$nombre.tar.gz"
    tar -czf "$PAQUETE" -C "$d" "$nombre"
    (cd "$TMP/paquetes" && sha256sum "$nombre.tar.gz" >"$nombre.tar.gz.sha256")
}
# con FUNCIÓN ARGS...: la llama en un bash nuevo con comun.sh cargado y los dobles delante.
con() { PATH="$DOBLES:$PATH" bash -c 'source "$1/comun.sh"; shift; "$@"' _ "$GUIONES" "$@"; }

# ---------------------------------------------------------------- token
echo "Token del túnel"
nueva_raiz
leer() { PATH="$DOBLES:$PATH" bash -c 'source "$1/comun.sh"; extraer_token; [ "$TOKEN_LEIDO" = "$2" ]' _ "$GUIONES" "$2" <<<"$1"; }
espera_bien "token solo" leer "$TOKEN" "$TOKEN"
espera_bien "la orden entera del panel" leer "sudo cloudflared service install $TOKEN" "$TOKEN"
espera_bien "con espacios alrededor" leer "   $TOKEN  " "$TOKEN"
espera_mal "un texto corto no vale" leer "hola" "hola"
espera_mal "vacío no vale" leer "" ""
PATH="$DOBLES:$PATH" bash -xc 'source "$1/comun.sh"; extraer_token; guardar_token' _ "$GUIONES" <<<"$TOKEN" >"$TMP/salida" 2>&1 || true
if grep -qF "$TOKEN" "$TMP/salida"; then mal "el token no sale ni con bash -x"; else bien "el token no sale ni con bash -x"; fi
if [ "$(cat "$PDFLITE_PREFIJO/etc/pdflite/tunel.token")" = "$TOKEN" ]; then bien "se guarda completo"; else mal "se guarda completo"; fi
if [ "$(stat -c %a "$PDFLITE_PREFIJO/etc/pdflite/tunel.token")" = 600 ]; then bien "con permisos 600"; else mal "con permisos 600"; fi

# ---------------------------------------------------------------- paquete
echo "Paquete"
hacer_paquete 20260101-0001
espera_bien "uno correcto" con comprobar_paquete "$PAQUETE"
echo >>"$PAQUETE"
espera_mal "alterado" con comprobar_paquete "$PAQUETE"; dice "no coincide con su suma"
hacer_paquete 20260101-0001; rm "$PAQUETE.sha256"
espera_mal "sin su suma" con comprobar_paquete "$PAQUETE"
malo() { # malo NOMBRE OPCIONES_DE_TAR...: añade algo indebido y rehace la suma
    hacer_paquete 20260101-0002
    gunzip "$PAQUETE"; tar -rf "${PAQUETE%.gz}" -P -C "$TMP/armar" "$@"; gzip "${PAQUETE%.gz}"
    (cd "$TMP/paquetes" && sha256sum "$(basename "$PAQUETE")" >"$PAQUETE.sha256")
}
echo x >"$TMP/fuera"; mkdir -p "$TMP/armar"
malo ../fuera; espera_mal "con ../" con comprobar_paquete "$PAQUETE"; dice "ruta que no debería"
malo "$TMP/fuera"; espera_mal "con una ruta absoluta" con comprobar_paquete "$PAQUETE"; dice "ruta que no debería"
hacer_paquete 20260101-0002; ln -s /etc/passwd "$TMP/armar/pdflite-20260101-0002/enlace"
gunzip "$PAQUETE"; tar -rf "${PAQUETE%.gz}" -C "$TMP/armar" pdflite-20260101-0002/enlace; gzip "${PAQUETE%.gz}"
(cd "$TMP/paquetes" && sha256sum "$(basename "$PAQUETE")" >"$PAQUETE.sha256")
espera_mal "con un enlace" con comprobar_paquete "$PAQUETE"; dice "enlaces"

# ---------------------------------------------------------------- versiones
echo "Versiones"
nueva_raiz
V="$PDFLITE_PREFIJO/opt/pdflite"
hacer_paquete 20260101-0001
espera_bien "se prepara" con preparar_version "$PAQUETE"
if [ ! -e "$V/actual" ]; then bien "sin activarla"; else mal "sin activarla"; fi
if grep -q -- '--require-hashes' "$PDFLITE_PREFIJO/pip.log" && grep -q -- '--only-binary=:all:' "$PDFLITE_PREFIJO/pip.log"; then bien "pip con hashes y sin compilar"; else mal "pip con hashes y sin compilar"; fi
espera_bien "se activa" con activar_version 20260101-0001
hacer_paquete 20260101-0002
espera_bien "se prepara otra" con preparar_version "$PAQUETE"
espera_bien "se activa la otra" con activar_version 20260101-0002
if [ "$(readlink "$V/actual")" = versiones/20260101-0002 ] && [ -f "$V/versiones/20260101-0001/VERSION" ]; then bien "la anterior se conserva"; else mal "la anterior se conserva"; fi
espera_mal "una que no existe no se activa" con activar_version 20990101-0000
espera_mal "si pip falla, falla" env DOBLE_PIP=1 bash -c 'PATH="$1:$PATH"; source "$2/comun.sh"; preparar_version "$3"' _ "$DOBLES" "$GUIONES" "$TMP/paquetes/pdflite-20260101-0001.tar.gz"

# ---------------------------------------------------------------- ajustes
echo "Ajustes"
printf 'MAX_PAGINAS=50\n' >"$PDFLITE_PREFIJO/etc/pdflite/entorno"
espera_bien "se completan" con escribir_entorno "$GUIONES/entorno.plantilla"
E="$PDFLITE_PREFIJO/etc/pdflite/entorno"
if [ "$(grep -c '^MAX_PAGINAS=' "$E")" = 1 ] && grep -qx 'MAX_PAGINAS=50' "$E" && grep -qx 'TRABAJOS_SIMULTANEOS=2' "$E"; then bien "sin cambiar los que había"; else mal "sin cambiar los que había"; fi
cp "$E" "$TMP/antes"; con escribir_entorno "$GUIONES/entorno.plantilla" >/dev/null
if cmp -s "$E" "$TMP/antes"; then bien "repetirlo no cambia nada"; else mal "repetirlo no cambia nada"; fi

# -------------------------------------------------------------- actualizar
echo "Actualizar"
export PDFLITE_ESPERA=1
actualizar() { PATH="$DOBLES:$PATH" bash "$GUIONES/actualizar.sh" --paquete "$1"; }
activa() { basename "$(readlink "$PDFLITE_PREFIJO/opt/pdflite/actual")"; }
nueva_raiz
V="$PDFLITE_PREFIJO/opt/pdflite"
hacer_paquete 20260101-0001
espera_mal "sin instalar antes, no" actualizar "$PAQUETE"; dice "instalar.sh"
con preparar_version "$PAQUETE" >/dev/null; con activar_version 20260101-0001
echo "unidad vieja" >"$PDFLITE_PREFIJO/etc/systemd/system/pdflite.service"
echo "túnel viejo" >"$PDFLITE_PREFIJO/etc/systemd/system/pdflite-tunel.service"
echo "MAX_PAGINAS=7" >"$PDFLITE_PREFIJO/etc/pdflite/entorno"; chmod 640 "$PDFLITE_PREFIJO/etc/pdflite/entorno"
echo "secreto" >"$PDFLITE_PREFIJO/etc/pdflite/tunel.token"; chmod 600 "$PDFLITE_PREFIJO/etc/pdflite/tunel.token"
huella() { (cd "$PDFLITE_PREFIJO/etc/pdflite" && stat -c '%n %a' ./* && cat ./*) | sha256sum; }
H="$(huella)"

espera_mal "la misma versión no se toca" actualizar "$PAQUETE"; dice "ya es la activa"
if [ -f "$V/versiones/20260101-0001/VERSION" ]; then bien "y sigue en su sitio"; else mal "y sigue en su sitio"; fi

hacer_paquete 20260101-0002 rota
espera_mal "una versión que no arranca" actualizar "$PAQUETE"; dice "Se volvió a la versión 20260101-0001"
if [ "$(activa)" = 20260101-0001 ]; then bien "vuelve la anterior"; else mal "vuelve la anterior"; fi
if grep -qx "unidad vieja" "$PDFLITE_PREFIJO/etc/systemd/system/pdflite.service"; then bien "y sus unidades"; else mal "y sus unidades"; fi
if [ "$(tail -1 "$PDFLITE_PREFIJO/systemctl.log")" = "restart pdflite.service" ]; then bien "y se reinicia"; else mal "y se reinicia"; fi
if [ ! -e "$V/versiones/20260101-0002" ]; then bien "la rota se borra"; else mal "la rota se borra"; fi

# Aunque la anterior esté dañada, se intenta todo lo demás.
mv "$V/versiones/20260101-0001/VERSION" "$TMP/VERSION"; : >"$PDFLITE_PREFIJO/systemctl.log"
hacer_paquete 20260101-0002 rota
espera_mal "rota, y la anterior dañada" actualizar "$PAQUETE"
if grep -qx "unidad vieja" "$PDFLITE_PREFIJO/etc/systemd/system/pdflite.service" && [ "$(tail -1 "$PDFLITE_PREFIJO/systemctl.log")" = "restart pdflite.service" ]; then bien "repone las unidades y reinicia igual"; else mal "repone las unidades y reinicia igual"; fi
mv "$TMP/VERSION" "$V/versiones/20260101-0001/VERSION"; con activar_version 20260101-0001

hacer_paquete 20260101-0003
DOBLE_PIP=1 espera_mal "si falla al prepararse" actualizar "$PAQUETE"
if [ "$(activa)" = 20260101-0001 ] && [ ! -e "$V/versiones/20260101-0003" ]; then bien "no cambia nada"; else mal "no cambia nada"; fi

(DOBLE_PIP_LENTO=1 PATH="$DOBLES:$PATH" exec bash "$GUIONES/actualizar.sh" --paquete "$PAQUETE") >"$TMP/salida" 2>&1 &
hijo=$!; sleep 1.5; kill -TERM "$hijo"; if wait "$hijo"; then mal "interrumpida, falla"; else bien "interrumpida, falla"; fi
if [ "$(activa)" = 20260101-0001 ] && [ ! -e "$V/versiones/20260101-0003" ]; then bien "interrumpida, no cambia nada"; else mal "interrumpida, no cambia nada"; fi

: >"$PDFLITE_PREFIJO/systemctl.log"
espera_bien "repetirla funciona" actualizar "$PAQUETE"
if [ "$(activa)" = 20260101-0003 ]; then bien "queda activa"; else mal "queda activa"; fi
if cmp -s "$GUIONES/pdflite.service" "$PDFLITE_PREFIJO/etc/systemd/system/pdflite.service"; then bien "con sus unidades"; else mal "con sus unidades"; fi
if grep -qx "restart pdflite-tunel.service" "$PDFLITE_PREFIJO/systemctl.log"; then bien "el túnel se reinicia si cambió o estaba parado"; else mal "el túnel se reinicia si cambió o estaba parado"; fi
hacer_paquete 20260101-0004
echo pdflite-tunel.service >"$PDFLITE_PREFIJO/activos"
: >"$PDFLITE_PREFIJO/systemctl.log"
espera_bien "otra más" actualizar "$PAQUETE"
if grep "tunel" "$PDFLITE_PREFIJO/systemctl.log" | grep -qv "^is-"; then mal "el túnel no se toca si no cambió"; else bien "el túnel no se toca si no cambió"; fi
if [ "$(ls "$V/versiones" | paste -sd' ')" = "20260101-0003 20260101-0004" ]; then bien "quedan la actual y la previa"; else mal "quedan la actual y la previa"; fi
if [ "$(huella)" = "$H" ]; then bien "ajustes y token, intactos"; else mal "ajustes y token, intactos"; fi

# Interrumpida cuando la nueva ya estaba activada y aún no respondía.
hacer_paquete 20260101-0005 rota
(PDFLITE_ESPERA=20 PATH="$DOBLES:$PATH" exec bash "$GUIONES/actualizar.sh" --paquete "$PAQUETE") >"$TMP/salida" 2>&1 &
hijo=$!
for _ in $(seq 50); do [ "$(activa)" = 20260101-0005 ] && break; sleep 0.1; done
sleep 0.5; kill -TERM "$hijo"; wait "$hijo" || true
if [ "$(activa)" = 20260101-0004 ]; then bien "interrumpida ya activada, vuelve atrás"; else mal "interrumpida ya activada, vuelve atrás"; fi

# --------------------------------------------------------------- comprobar
echo "Comprobar"
comprobar() { PATH="$DOBLES:$PATH" bash "$GUIONES/comprobar.sh" "$@"; }
sana() { # una instalación correcta
    nueva_raiz
    hacer_paquete 20260101-0001
    con preparar_version "$PAQUETE" >/dev/null; con activar_version 20260101-0001
    con instalar_unidades "$GUIONES"
    con escribir_entorno "$GUIONES/entorno.plantilla"
    echo secreto >"$PDFLITE_PREFIJO/etc/pdflite/tunel.token"; chmod 600 "$PDFLITE_PREFIJO/etc/pdflite/tunel.token"
    printf 'pdflite.service\npdflite-tunel.service\n' >"$PDFLITE_PREFIJO/activos"
    echo 127.0.0.1 >"$PDFLITE_PREFIJO/escucha-8011"; echo 127.0.0.1 >"$PDFLITE_PREFIJO/escucha-20280"
    mkdir -p "$PDFLITE_PREFIJO/sys/fs/cgroup"; echo "cpuset cpu io memory pids" >"$PDFLITE_PREFIJO/sys/fs/cgroup/cgroup.controllers"
}
sana; espera_bien "todo correcto" comprobar; dice "Todo en orden"
echo "cpuset cpu io pids" >"$PDFLITE_PREFIJO/sys/fs/cgroup/cgroup.controllers"
espera_bien "sin control de memoria, solo avisa" comprobar; dice "control de memoria"
sana; echo pdflite-tunel.service >"$PDFLITE_PREFIJO/activos"
espera_mal "servicio caído" comprobar; dice "✗ pdflite.service"
sana; echo 0.0.0.0 >"$PDFLITE_PREFIJO/escucha-8011"
espera_mal "abierto a la red" comprobar; dice "✗ El puerto 8011"
sana; chmod 644 "$PDFLITE_PREFIJO/etc/pdflite/tunel.token"
espera_mal "token legible por otros" comprobar; dice "✗ Permisos de"
sana; touch "$PDFLITE_PREFIJO/sin-tunel"
espera_mal "túnel sin conexión" comprobar; dice "✗ El túnel"
sana; echo x >"$PDFLITE_PREFIJO/etc/systemd/system/otra-web.service"
printf '# los demás\r\n\notra-web.service\r\nno-instalado.service\n../../raro\n' >"$PDFLITE_PREFIJO/etc/pdflite/vecinos"
espera_bien "un vecino parado no es un fallo de PDFLITE" comprobar; dice "otra-web.service: inactive"
if grep -qE "no-instalado|raro" "$TMP/salida"; then mal "solo lista vecinos instalados"; else bien "solo lista vecinos instalados"; fi
P=https://pdf.prueba
DOBLE_PUBLICO="200 " espera_mal "dirección sin Access" comprobar --publico $P; dice "✗ Access no protege"
DOBLE_PUBLICO="302 https://equipo.cloudflareaccess.com/cdn-cgi/access/login/x" espera_bien "dirección con Access" comprobar --publico $P; dice "✓ Access pide"
DOBLE_PUBLICO="302 https://otro.sitio/cloudflareaccess.com/" espera_mal "redirección a otro sitio" comprobar --publico $P; dice "sin comprobar"
DOBLE_PUBLICO="502 " espera_mal "un error no prueba nada" comprobar --publico $P; dice "sin comprobar"
espera_mal "sin conexión" comprobar --publico $P; dice "sin comprobar"
espera_mal "solo https" comprobar --publico http://pdf.prueba

# ------------------------------------------------------------------ quitar
echo "Quitar"
quitar() { PATH="$DOBLES:$PATH" bash "$GUIONES/quitar.sh" <<<"$1"; }
sana
mkdir -p "$PDFLITE_PREFIJO/var/cache/pdflite" "$PDFLITE_PREFIJO/opt/otro"
echo x >"$PDFLITE_PREFIJO/etc/systemd/system/cloudflared.service"
: >"$PDFLITE_PREFIJO/systemctl.log"
espera_bien "con «n» termina" quitar n
if [ -d "$PDFLITE_PREFIJO/opt/pdflite" ] && [ ! -s "$PDFLITE_PREFIJO/systemctl.log" ]; then bien "y no cambia nada"; else mal "y no cambia nada"; fi
espera_bien "con «s» quita" quitar s
if [ -z "$(find "$PDFLITE_PREFIJO" -path '*etc*' -name 'pdflite*' -o -path '*opt/pdflite' -o -path '*cache/pdflite')" ]; then bien "todo lo suyo"; else mal "todo lo suyo"; fi
if [ -d "$PDFLITE_PREFIJO/opt/otro" ] && [ -f "$PDFLITE_PREFIJO/etc/systemd/system/cloudflared.service" ]; then bien "y nada más"; else mal "y nada más"; fi

# ---------------------------------------------------------------- final
echo
if [ "$FALLOS" -gt 0 ]; then echo "$FALLOS fallos"; exit 1; fi
echo "Todo bien"
