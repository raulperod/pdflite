#!/usr/bin/env bash
# Lanzador de PDFLITE (Linux / macOS / Raspberry Pi / Git Bash en Windows).
#
# Uso:
#   ./iniciar.sh [dev|prod|servir|setup]      (por defecto: dev)
#   PUERTO=8080 ./iniciar.sh prod
#
#   dev    : backend (uvicorn --reload) + frontend (vite dev)
#   prod   : compila el frontend y arranca un unico servidor (FastAPI sirve dist)
#   servir : arranca el servidor con el frontend ya compilado (frontend/dist),
#            sin necesitar Node.js. La Raspberry Pi usa despliegue/raspberry.
#   setup  : solo instala dependencias y termina (Node solo si esta instalado)
set -euo pipefail

MODO="${1:-dev}"
PUERTO="${PUERTO:-8011}"

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$RAIZ/backend"
FRONTEND="$RAIZ/frontend"
DIST="$FRONTEND/dist"
VENV="$BACKEND/.venv"

info() { printf '\033[36m[PDFLITE]\033[0m %s\n' "$*"; }
fallo() { printf '\033[31m[PDFLITE]\033[0m %s\n' "$*" >&2; exit 1; }

case "$MODO" in
  dev|prod|servir|setup) ;;
  *) fallo "Modo desconocido: '$MODO'. Usa dev, prod, servir o setup." ;;
esac

# Ruta del python del venv (difiere entre Windows y Unix).
python_venv() {
  if [ -f "$VENV/Scripts/python.exe" ]; then echo "$VENV/Scripts/python.exe"; else echo "$VENV/bin/python"; fi
}
PY="$(python_venv)"

# --- 1) Backend: venv + dependencias ---
if [ ! -f "$PY" ]; then
  info 'Creando entorno virtual de Python...'
  if command -v py >/dev/null 2>&1; then
    py -3.13 -m venv "$VENV" || py -3 -m venv "$VENV"
  elif command -v python3 >/dev/null 2>&1; then
    python3 -m venv "$VENV" || fallo 'No se pudo crear el entorno. En Debian/Raspberry Pi OS instala: sudo apt install python3-venv'
  else
    python -m venv "$VENV"
  fi
  PY="$(python_venv)"
  "$PY" -m pip install --upgrade pip
  info 'Instalando dependencias del backend...'
  "$PY" -m pip install -r "$BACKEND/requirements.txt"
fi

# --- 2) backend/.env ---
if [ ! -f "$BACKEND/.env" ]; then
  cp "$BACKEND/.env.example" "$BACKEND/.env"
  info 'Creado backend/.env desde .env.example'
fi

# --- 3) Frontend: dependencias (no hacen falta para "servir") ---
HAY_NPM=false
command -v npm >/dev/null 2>&1 && HAY_NPM=true

if [ "$MODO" = "dev" ] || [ "$MODO" = "prod" ] || { [ "$MODO" = "setup" ] && $HAY_NPM; }; then
  $HAY_NPM || fallo "Este modo necesita Node.js (npm). Instálalo, o compila el frontend en otro equipo, copia frontend/dist y usa: ./iniciar.sh servir"
  if [ ! -d "$FRONTEND/node_modules" ]; then
    info 'Instalando dependencias del frontend (npm install)...'
    (cd "$FRONTEND" && npm install)
  fi
fi

if [ "$MODO" = "setup" ]; then
  $HAY_NPM || info 'Node.js no está instalado: se omite el frontend (vale para "servir" si ya existe frontend/dist).'
  info 'Setup completado. Ejecuta ./iniciar.sh para arrancar.'
  exit 0
fi

# --- 4a) Produccion: compilar + servidor unico ---
if [ "$MODO" = "prod" ]; then
  info 'Compilando el frontend (vite build)...'
  (cd "$FRONTEND" && npm run build)
  MODO=servir
fi

# --- 4b) Servir: frontend ya compilado, sin Node ---
if [ "$MODO" = "servir" ]; then
  [ -f "$DIST/index.html" ] || fallo "No existe frontend/dist. Compílalo con './iniciar.sh prod' (necesita Node) o cópialo desde otro equipo."
  info "Arrancando servidor en http://localhost:$PUERTO  (Ctrl+C para detener)"
  cd "$BACKEND"
  exec "$PY" -m uvicorn app.main:app --host 127.0.0.1 --port "$PUERTO"
fi

# --- 4c) Desarrollo: backend en segundo plano + frontend en primer plano ---
info "Arrancando backend (uvicorn --reload) en el puerto $PUERTO..."
(cd "$BACKEND" && "$PY" -m uvicorn app.main:app --reload --port "$PUERTO") &
BACKEND_PID=$!

# Al salir (Ctrl+C), detiene tambien el backend.
trap 'info "Deteniendo..."; kill "$BACKEND_PID" 2>/dev/null || true' EXIT INT TERM

info 'Arrancando frontend (vite dev) en http://localhost:5173...'
export VITE_BACKEND_URL="http://localhost:$PUERTO"
(cd "$FRONTEND" && npm run dev)
