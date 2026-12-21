<#
.SYNOPSIS
    Lanzador de PDFLITE: prepara el entorno y arranca el backend y/o el frontend.

.DESCRIPTION
    La primera vez crea el entorno virtual de Python, instala las dependencias
    del backend y del frontend y genera backend/.env. Luego arranca segun el modo.

.PARAMETER Modo
    dev   : backend (uvicorn --reload) + frontend (vite dev). [por defecto]
    prod  : compila el frontend y arranca un unico servidor (FastAPI sirve dist).
    setup : solo instala dependencias y termina.

.PARAMETER Puerto
    Puerto del backend (por defecto 8000). En modo dev el frontend apunta a el.

.EXAMPLE
    .\iniciar.ps1
    .\iniciar.ps1 -Modo prod -Puerto 8080
    .\iniciar.ps1 -Modo setup
#>
param(
    [ValidateSet('dev', 'prod', 'setup')]
    [string]$Modo = 'dev',
    [int]$Puerto = 8011
)

$ErrorActionPreference = 'Stop'
$Raiz = $PSScriptRoot
$Backend = Join-Path $Raiz 'backend'
$Frontend = Join-Path $Raiz 'frontend'
$VenvDir = Join-Path $Backend '.venv'
$Py = Join-Path $VenvDir 'Scripts\python.exe'

function Info($m) { Write-Host "[PDFLITE] $m" -ForegroundColor Cyan }

# ---------------------------------------------------------------------------
# 1) Backend: entorno virtual + dependencias
# ---------------------------------------------------------------------------
if (-not (Test-Path $Py)) {
    Info 'Creando entorno virtual de Python...'
    if (Get-Command py -ErrorAction SilentlyContinue) {
        py -3.13 -m venv $VenvDir
    }
    else {
        python -m venv $VenvDir
    }
    & $Py -m pip install --upgrade pip
    Info 'Instalando dependencias del backend...'
    & $Py -m pip install -r (Join-Path $Backend 'requirements.txt')
}

# ---------------------------------------------------------------------------
# 2) backend/.env (desde el ejemplo si no existe)
# ---------------------------------------------------------------------------
$EnvFile = Join-Path $Backend '.env'
if (-not (Test-Path $EnvFile)) {
    Copy-Item (Join-Path $Backend '.env.example') $EnvFile
    Info 'Creado backend\.env desde .env.example'
}

# ---------------------------------------------------------------------------
# 3) Frontend: dependencias
# ---------------------------------------------------------------------------
if (-not (Test-Path (Join-Path $Frontend 'node_modules'))) {
    Info 'Instalando dependencias del frontend (npm install)...'
    Push-Location $Frontend
    npm install
    Pop-Location
}

if ($Modo -eq 'setup') {
    Info 'Setup completado. Ejecuta ".\iniciar.ps1" para arrancar.'
    return
}

# ---------------------------------------------------------------------------
# 4a) Modo produccion: compilar + servidor unico
# ---------------------------------------------------------------------------
if ($Modo -eq 'prod') {
    Info 'Compilando el frontend (vite build)...'
    Push-Location $Frontend
    npm run build
    Pop-Location

    Info "Arrancando servidor en http://localhost:$Puerto  (Ctrl+C para detener)"
    Push-Location $Backend
    try {
        & $Py -m uvicorn app.main:app --host 127.0.0.1 --port $Puerto
    }
    finally {
        Pop-Location
    }
    return
}

# ---------------------------------------------------------------------------
# 4b) Modo desarrollo: backend + frontend en ventanas separadas
# ---------------------------------------------------------------------------
Info "Arrancando backend (uvicorn --reload) en el puerto $Puerto..."
Start-Process -FilePath 'powershell' -ArgumentList @(
    '-NoExit', '-Command',
    "Set-Location '$Backend'; & '$Py' -m uvicorn app.main:app --reload --port $Puerto"
)

Info 'Arrancando frontend (vite dev) en http://localhost:5173...'
Start-Process -FilePath 'powershell' -ArgumentList @(
    '-NoExit', '-Command',
    "Set-Location '$Frontend'; `$env:VITE_BACKEND_URL='http://localhost:$Puerto'; npm run dev"
)

Info 'Backend y frontend lanzados en ventanas separadas.'
Info 'Abre http://localhost:5173 en el navegador. Cierra cada ventana para detener.'
