#!/usr/bin/env bash
# Quita PDFLITE de la Raspberry Pi: sus dos servicios, su programa, sus ajustes y el token de
# su túnel. No toca nada compartido con otros proyectos. Pide confirmación. Guía: LEEME.md.
#
#   sudo bash quitar.sh
set -euo pipefail

# shellcheck source=comun.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/comun.sh"

exigir_root
tomar_cerrojo
echo "Se van a quitar los servicios de PDFLITE y borrar, sin vuelta atrás:"
printf '  %s\n' "$DIR_OPT" "$DIR_AJUSTES" "$DIR_CACHE"
if ! confirmar "¿Quitar PDFLITE?"; then
    echo "No se cambió nada."
    exit 0
fi
for unidad in "${UNIDADES[@]}"; do
    systemctl disable --now "$unidad" || true
    rm -f -- "${DIR_UNIDADES:?}/${unidad:?}"
done
systemctl daemon-reload
# Rutas completas y fijas: si faltara el prefijo de las pruebas, siguen siendo las de PDFLITE.
rm -rf -- "${PDFLITE_PREFIJO}/opt/pdflite" "${PDFLITE_PREFIJO}/etc/pdflite" "${PDFLITE_PREFIJO}/var/cache/pdflite"
if [ -z "$PDFLITE_PREFIJO" ] && id -u "$USUARIO" >/dev/null 2>&1; then
    userdel "$USUARIO"
fi
echo "PDFLITE quitado. En el panel de Cloudflare, borre también su túnel, su dirección y su"
echo "aplicación de Access."
