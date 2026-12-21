#!/usr/bin/env bash
# Ensaya el despliegue completo en un contenedor desechable con systemd. Necesita Docker.
#
#   bash despliegue/raspberry/pruebas/ensayo.sh <pdflite-AAAAMMDD-HHMM.tar.gz>
#
# DEBIAN=trixie lo ensaya en Debian 13 (por omisión, bookworm: Debian 12).
#
# Instala el paquete real, lo usa, mata un trabajo, actualiza, prueba una versión rota,
# reinicia y quita. Al lado corre un servicio vecino que debe seguir igual. El token es falso:
# se comprueba que el instalador lo dice y deja la aplicación en marcha.
set -euo pipefail
export MSYS_NO_PATHCONV=1   # Git Bash: que no traduzca las rutas del contenedor

[ $# -eq 1 ] && [ -f "$1" ] && [ -f "$1.sha256" ] || { echo "Uso: ensayo.sh <paquete.tar.gz> (con su .sha256 al lado)" >&2; exit 2; }
PAQUETE="$(basename "$1")"
SELLO="${PAQUETE#pdflite-}"; SELLO="${SELLO%.tar.gz}"
ORIGEN="$(cd "$(dirname "$1")" && pwd)"
AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEBIAN="${DEBIAN:-bookworm}"
PI="pdflite-ensayo-$DEBIAN-$$"
IMAGEN="pdflite-ensayo:$DEBIAN"
FALLOS=0

limpiar() { docker rm -f "$PI" >/dev/null 2>&1 || true; }
trap limpiar EXIT
bien() { printf '  ✓ %s\n' "$1"; }
mal() { printf '  ✗ %s\n' "$1"; FALLOS=$((FALLOS + 1)); }
# en ORDEN: en la «Pi», como root. La salida queda en SALIDA y el código en CODIGO.
en() { CODIGO=0; SALIDA="$(docker exec -i "$PI" bash -c "$1" 2>&1)" || CODIGO=$?; }
# prueba NOMBRE ORDEN: que termine bien.
prueba() { en "$2"; if [ "$CODIGO" = 0 ]; then bien "$1"; else mal "$1"; sed 's/^/      /' <<<"$SALIDA" | tail -15; fi; }
dice() { if grep -qF -- "$1" <<<"$SALIDA"; then bien "dice «$1»"; else mal "no dice «$1»"; sed 's/^/      /' <<<"$SALIDA" | tail -15; fi; }
paso() { printf '%s (%ss)\n' "$1" "$SECONDS"; }
vecino() { prueba "el vecino sigue igual" '[ "$(systemctl show -p MainPID --value vecino)" = "$(cat /root/pid-vecino)" ] && curl -fsS -o /dev/null http://127.0.0.1:8010/'; }
SALUD='for i in $(seq 40); do curl -fs http://127.0.0.1:8011/api/salud && exit 0; sleep 0.5; done; exit 1'
GUIONES=/opt/pdflite/actual/despliegue/raspberry

paso "Preparar la Pi simulada"
docker build -q --build-arg "DEBIAN=$DEBIAN" -t "$IMAGEN" - <"$AQUI/Dockerfile" >/dev/null
docker run -d --name "$PI" --privileged --cgroupns=private --tmpfs /run --tmpfs /tmp "$IMAGEN" >/dev/null
for _ in $(seq 40); do en 'systemctl is-system-running'; case "$SALIDA" in running | degraded) break ;; esac; sleep 0.5; done
tar -cf - -C "$ORIGEN" "$PAQUETE" "$PAQUETE.sha256" | docker exec -i "$PI" tar -xf - -C /root
prueba "servicio vecino" 'printf "[Service]\nExecStart=/usr/bin/python3 -m http.server 8010 --bind 127.0.0.1 --directory /srv\n[Install]\nWantedBy=multi-user.target\n" >/etc/systemd/system/vecino.service
  systemctl enable -q --now vecino && sleep 1 && systemctl show -p MainPID --value vecino >/root/pid-vecino'

paso "Instalar"
en "cd /root && tar -xzf $PAQUETE && token=\$(python3 -c 'import base64,json,os,uuid; print(base64.b64encode(json.dumps(dict(a=os.urandom(16).hex(),t=str(uuid.uuid4()),s=base64.b64encode(os.urandom(32)).decode())).encode()).decode())') \
  && echo \"\$token\" >/root/token && bash pdflite-$SELLO/despliegue/raspberry/instalar.sh --paquete $PAQUETE <<<\"cloudflared service install \$token\""
if [ "$CODIGO" != 0 ]; then bien "con un token falso, avisa"; else mal "con un token falso, avisa"; fi
dice "El túnel no conectó con Cloudflare"
dice "PDFLITE responde en 127.0.0.1:8011"
prueba "la aplicación queda en marcha" "$SALUD"
prueba "el token no está en ningún registro ni proceso" 't="$(cat /root/token)"; ! journalctl --no-pager | grep -qF "$t" && ! ps axeww | grep -v grep | grep -qF "$t"'
# Que el túnel falle por el token y no porque el aislamiento del servicio le impida salir.
en 'journalctl -u pdflite-tunel --no-pager -o cat | tail -40'
if grep -q 'Register tunnel error from server side' <<<"$SALIDA"; then bien "cloudflared llega a Cloudflare, que rechaza el token"; else mal "cloudflared llega a Cloudflare, que rechaza el token"; echo "$SALIDA"; fi
prueba "corre como pdflite" '[ "$(ps -o user= -p "$(systemctl show -p MainPID --value pdflite)")" = pdflite ]'
prueba "no responde por la IP de la red" '! curl -s -o /dev/null --max-time 3 "http://$(hostname -I | cut -d" " -f1):8011/api/salud"'
prueba "el servicio no puede leer el token" '! setpriv --reuid=pdflite --regid=pdflite --clear-groups cat /etc/pdflite/tunel.token'
prueba "tope de memoria" '[ "$(cat /sys/fs/cgroup/system.slice/pdflite.service/memory.max)" = 1572864000 ]'
prueba "sirve la interfaz" 'curl -fsS http://127.0.0.1:8011/ | grep -q "<div id=\"root\""'
en "bash $GUIONES/comprobar.sh"
if ! grep '✗ ' <<<"$SALIDA" | grep -qvE 'tunel|túnel|20280'; then bien "comprobar.sh: solo falla lo del túnel"; else mal "comprobar.sh: solo falla lo del túnel"; echo "$SALIDA"; fi
dice "✗ El túnel no está conectado"
vecino

paso "Usar"
prueba "unir dos PDF" "/opt/pdflite/actual/.venv/bin/python -c '
from reportlab.pdfgen import canvas
for nombre, n in ((\"a\", 2), (\"b\", 3), (\"largo\", 100)):
    c = canvas.Canvas(f\"/root/{nombre}.pdf\")
    for i in range(n):
        c.drawString(80, 700, f\"Pagina {i}\"); c.showPage()
    c.save()
' && curl -fsS -D - -o /root/unido.pdf -F archivos=@/root/a.pdf -F archivos=@/root/b.pdf http://127.0.0.1:8011/api/pdf/unir | tr -d '\r' | grep -qix 'x-pdflite-paginas: 5'"
# Un trabajo largo; se mata su proceso (hijo del servidor de procesos).
en 'curl -s -w " %{http_code}" -F archivo=@/root/largo.pdf -F dpi=300 http://127.0.0.1:8011/api/pdf/a-imagenes -o /root/r.json >/root/codigo & 
  antes=$(systemctl show -p MainPID --value pdflite); sleep 1.5
  servidor=$(pgrep -u pdflite -f forkserver | head -1); trabajo=$(pgrep -P "$servidor" | tail -1)
  curl -fsS --max-time 1 -o /dev/null http://127.0.0.1:8011/api/salud || { echo "la web no respondió"; exit 1; }
  kill -9 "$trabajo" || exit 1; wait
  cat /root/codigo /root/r.json; echo; [ "$antes" = "$(systemctl show -p MainPID --value pdflite)" ]'
if [ "$CODIGO" = 0 ]; then bien "la web responde durante un trabajo y sobrevive a su muerte"; else mal "la web responde durante un trabajo y sobrevive a su muerte"; echo "$SALIDA"; fi
dice "503"; dice "No se pudo procesar este archivo"
prueba "y el siguiente trabajo funciona" 'curl -fsS -o /dev/null -F archivo=@/root/a.pdf http://127.0.0.1:8011/api/pdf/info'
prueba "si el cliente se va, su trabajo termina" '
  servidor=$(pgrep -u pdflite -f forkserver | head -1)
  curl -s --max-time 2 -o /dev/null -F archivo=@/root/largo.pdf -F dpi=300 http://127.0.0.1:8011/api/pdf/a-imagenes & sleep 1.5
  pgrep -P "$servidor" >/dev/null || { echo "el trabajo no empezó"; exit 1; }
  wait; sleep 1.5; ! pgrep -P "$servidor" -a'
prueba "no quedan temporales" '[ -z "$(find /var/cache/pdflite/tmp -type f)" ]'

paso "Actualizar"
# Dos paquetes más a partir del real: uno igual y otro que no arranca.
prueba "preparar paquetes" "cd /root && for n in 29990101-0001 29990101-0002; do
  cp -r pdflite-$SELLO pdflite-\$n; [ \$n = 29990101-0001 ] || echo 'raise SystemExit(1)' >pdflite-\$n/backend/app/main.py
  tar -czf pdflite-\$n.tar.gz pdflite-\$n; sha256sum pdflite-\$n.tar.gz >pdflite-\$n.tar.gz.sha256; done"
prueba "a una versión buena" "cd /root && echo 'MAX_PAGINAS=77' >>/etc/pdflite/entorno && bash pdflite-29990101-0001/despliegue/raspberry/actualizar.sh --paquete pdflite-29990101-0001.tar.gz"
prueba "queda activa y responde" "[ \"\$(readlink /opt/pdflite/actual)\" = versiones/29990101-0001 ] && $SALUD"
prueba "conserva los ajustes" 'curl -fsS http://127.0.0.1:8011/api/limites | grep -q "\"max_paginas\":77"'
en "cd /root && PDFLITE_ESPERA=8 bash pdflite-29990101-0002/despliegue/raspberry/actualizar.sh --paquete pdflite-29990101-0002.tar.gz"
if [ "$CODIGO" != 0 ]; then bien "a una versión rota, falla"; else mal "a una versión rota, falla"; fi
dice "Se volvió a la versión 29990101-0001 y responde"
vecino

paso "Reiniciar la Pi"
docker restart "$PI" >/dev/null
prueba "PDFLITE vuelve solo" "$SALUD"
prueba "el vecino también" 'curl -fsS --retry 10 --retry-connrefused --retry-delay 1 -o /dev/null http://127.0.0.1:8010/ && systemctl show -p MainPID --value vecino >/root/pid-vecino'
prueba "el túnel lo intenta de nuevo" 'systemctl is-enabled -q pdflite-tunel'

paso "Quitar"
prueba "quitar.sh" "echo s | bash $GUIONES/quitar.sh"
prueba "no queda nada suyo" '[ -z "$(ls -d /opt/pdflite /etc/pdflite /var/cache/pdflite /etc/systemd/system/pdflite* /etc/systemd/system/*/pdflite* 2>/dev/null)" ] && ! id pdflite 2>/dev/null && [ -x /usr/bin/cloudflared ]'
vecino

echo
if [ "$FALLOS" -gt 0 ]; then echo "$FALLOS fallos (${SECONDS}s)"; exit 1; fi
echo "Ensayo completo, todo bien (${SECONDS}s)"
