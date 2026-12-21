# Arma en Windows el paquete que se lleva a la Raspberry Pi:
#   pdflite-AAAAMMDD-HHMM.tar.gz        una carpeta con ese nombre: VERSION, backend/app,
#                                       backend/requirements.lock, frontend/dist (la interfaz
#                                       ya compilada: la Pi no necesita Node) y los guiones
#   pdflite-AAAAMMDD-HHMM.tar.gz.sha256 su suma, que la Pi comprueba antes de usarlo
#
# Lleva el último commit, no la carpeta de trabajo: se niega si hay cambios sin guardar. No
# escribe nada en el repositorio. Al final imprime la ruta y el tamaño del paquete.
#
# Uso, desde cualquier carpeta:
#   powershell -ExecutionPolicy Bypass -File despliegue\raspberry\empaquetar.ps1 [-Salida <carpeta>]

param(
    [string]$Salida = (Join-Path $env:USERPROFILE 'Downloads')
)

$ErrorActionPreference = 'Stop'
$Raiz = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$Tar = Join-Path $env:SystemRoot 'System32\tar.exe'

function Fallar([string]$Mensaje) {
    [Console]::Error.WriteLine("ERROR: $Mensaje")
    exit 1
}

function Comillas([string]$Ruta) { '"' + $Ruta + '"' }

# Lanza una orden externa sin mostrar su salida; si falla, muestra lo que dijo y termina.
function Ejecutar([string]$Que, [string]$Programa, [string[]]$Argumentos, [string]$Carpeta) {
    $registro = Join-Path $script:Temporal 'orden.log'
    $p = Start-Process -FilePath $Programa -ArgumentList $Argumentos -WorkingDirectory $Carpeta `
        -NoNewWindow -Wait -PassThru -RedirectStandardOutput $registro `
        -RedirectStandardError "$registro.err"
    if ($p.ExitCode -ne 0) {
        Get-Content -LiteralPath $registro, "$registro.err" -ErrorAction SilentlyContinue |
            ForEach-Object { [Console]::Error.WriteLine($_) }
        Fallar "$Que falló (código $($p.ExitCode))."
    }
}

if (-not (Test-Path -LiteralPath $Tar)) { Fallar "No se encontró $Tar (viene con Windows 10 y 11)." }
$git = Get-Command git.exe -ErrorAction SilentlyContinue | Select-Object -First 1
if ($null -eq $git) { Fallar 'No se encontró git.' }
$npm = Get-Command npm.cmd -ErrorAction SilentlyContinue | Select-Object -First 1
if ($null -eq $npm) { Fallar 'No se encontró npm (Node.js).' }

$Salida = [System.IO.Path]::GetFullPath($Salida)
if (($Salida.TrimEnd('\') + '\').StartsWith($Raiz.TrimEnd('\') + '\', [System.StringComparison]::OrdinalIgnoreCase)) {
    Fallar "La salida ($Salida) está dentro del repositorio: elija otra carpeta con -Salida."
}
if (-not (Test-Path -LiteralPath $Salida -PathType Container)) { Fallar "No existe la carpeta $Salida." }

$cambios = & $git.Source '-C' $Raiz 'status' '--porcelain'
if ($LASTEXITCODE -ne 0) { Fallar 'No se pudo leer el estado de git.' }
if ($cambios) {
    Fallar 'Hay cambios sin guardar: el paquete lleva el último commit, no la carpeta de trabajo. Haga commit (o descarte los cambios) y vuelva a empaquetar.'
}
$commit = & $git.Source '-C' $Raiz 'rev-parse' '--short=12' 'HEAD'
if ($LASTEXITCODE -ne 0) { Fallar 'No se pudo leer el último commit.' }

$sello = Get-Date -Format 'yyyyMMdd-HHmm'
$nombre = "pdflite-$sello"
$final = Join-Path $Salida "$nombre.tar.gz"
if (Test-Path -LiteralPath $final) { Fallar "Ya existe ${final}: espere un minuto o bórrelo." }

$script:Temporal = Join-Path ([System.IO.Path]::GetTempPath()) ('pdflite-paquete-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $script:Temporal | Out-Null
try {
    # El commit, en una carpeta temporal: la interfaz se compila ahí, no en la de trabajo.
    $fuente = Join-Path $script:Temporal 'fuente'
    New-Item -ItemType Directory -Path $fuente | Out-Null
    $archivo = Join-Path $script:Temporal 'fuente.tar'
    Ejecutar 'git archive' $git.Source @('-C', (Comillas $Raiz), 'archive', '--format=tar', '-o', (Comillas $archivo), 'HEAD',
        'backend/app', 'backend/requirements.lock', 'frontend', 'despliegue/raspberry') $Raiz
    Ejecutar 'Sacar el commit' $Tar @('-xf', (Comillas $archivo), '-C', (Comillas $fuente)) $script:Temporal

    Write-Host 'Compilando la interfaz…'
    $interfaz = Join-Path $fuente 'frontend'
    Ejecutar 'npm ci' $npm.Source @('ci', '--no-audit', '--no-fund') $interfaz
    Ejecutar 'npm run build' $npm.Source @('run', 'build') $interfaz
    if (-not (Test-Path -LiteralPath (Join-Path $interfaz 'dist\index.html'))) { Fallar 'npm run build no dejó dist\index.html.' }

    # Solo lo que la Pi necesita.
    $paquete = Join-Path $script:Temporal $nombre
    foreach ($carpeta in 'backend', 'frontend', 'despliegue') {
        New-Item -ItemType Directory -Path (Join-Path $paquete $carpeta) | Out-Null
    }
    Move-Item -LiteralPath (Join-Path $fuente 'backend\app') -Destination (Join-Path $paquete 'backend')
    Move-Item -LiteralPath (Join-Path $fuente 'backend\requirements.lock') -Destination (Join-Path $paquete 'backend')
    Move-Item -LiteralPath (Join-Path $interfaz 'dist') -Destination (Join-Path $paquete 'frontend')
    Move-Item -LiteralPath (Join-Path $fuente 'despliegue\raspberry') -Destination (Join-Path $paquete 'despliegue')
    $pruebas = Join-Path $paquete 'despliegue\raspberry\pruebas'
    if (Test-Path -LiteralPath $pruebas) { Remove-Item -LiteralPath $pruebas -Recurse -Force }
    [System.IO.File]::WriteAllText((Join-Path $paquete 'VERSION'), "$sello $commit`n")

    $tgz = Join-Path $script:Temporal "$nombre.tar.gz"
    Ejecutar 'Armar el paquete' $Tar @('-czf', (Comillas $tgz), '-C', (Comillas $script:Temporal), $nombre) $script:Temporal
    $suma = (Get-FileHash -LiteralPath $tgz -Algorithm SHA256).Hash.ToLowerInvariant()
    [System.IO.File]::WriteAllText("$final.sha256", "$suma  $nombre.tar.gz`n")
    Move-Item -LiteralPath $tgz -Destination $final
}
finally {
    Remove-Item -LiteralPath $script:Temporal -Recurse -Force -ErrorAction SilentlyContinue
}

'{0}  ({1:N1} MB)' -f $final, ((Get-Item -LiteralPath $final).Length / 1MB)
