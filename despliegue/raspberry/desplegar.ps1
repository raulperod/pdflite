# Lleva PDFLITE a la Raspberry Pi en un solo paso, desde Windows:
#   1. arma el paquete del último commit (empaquetar.ps1);
#   2. lo copia a la Pi con scp, a ~/<Carpeta>, y allí comprueba su suma;
#   3. si PDFLITE ya está instalado, corre actualizar.sh (vuelve solo a la versión anterior si
#      algo falla); si no, instalar.sh, que pide el token del túnel;
#   4. termina con comprobar.sh.
#
# ssh y sudo piden sus contraseñas: este guion no las ve ni las guarda. Guía: LEEME.md.
#
# Uso, desde cualquier carpeta:
#   powershell -ExecutionPolicy Bypass -File despliegue\raspberry\desplegar.ps1 -Pi usuario@equipo
# Opcionales: -Carpeta <carpeta en la Pi, dentro del home> (pdflite-paquetes),
#             -Salida <carpeta local del paquete> (Descargas).

param(
    [Parameter(Mandatory = $true)][string]$Pi,
    [string]$Carpeta = 'pdflite-paquetes',
    [string]$Salida = (Join-Path $env:USERPROFILE 'Downloads')
)

$ErrorActionPreference = 'Stop'

function Fallar([string]$Mensaje) {
    [Console]::Error.WriteLine("ERROR: $Mensaje")
    exit 1
}

# Lo que viaja en la línea de ssh se valida antes: ni espacios, ni comillas, ni «..».
if ($Pi -notmatch '^[A-Za-z0-9._-]+@[A-Za-z0-9._-]+$') {
    Fallar '-Pi debe ser usuario@equipo (por ejemplo usuario@raspberrypi).'
}
if ($Carpeta -notmatch '^[A-Za-z0-9._-]+$' -or $Carpeta -match '^[.-]') {
    Fallar '-Carpeta debe ser un solo nombre de carpeta (letras, números, punto, guion).'
}
foreach ($programa in 'ssh.exe', 'scp.exe') {
    if ($null -eq (Get-Command $programa -ErrorAction SilentlyContinue)) {
        Fallar "No se encontró $programa (Configuración → Sistema → Características opcionales → Cliente OpenSSH)."
    }
}

# 1. Empaquetar.
$inicio = Get-Date
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'empaquetar.ps1') -Salida $Salida
if ($LASTEXITCODE -ne 0) { Fallar 'El empaquetado falló; no se copió nada a la Pi.' }
$paquete = Get-ChildItem -LiteralPath ([System.IO.Path]::GetFullPath($Salida)) -Filter 'pdflite-*.tar.gz' |
    Where-Object { $_.LastWriteTime -ge $inicio.AddSeconds(-2) } |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
if ($null -eq $paquete) { Fallar "No encontré el paquete recién hecho en $Salida." }
$nombre = $paquete.Name
if ($nombre -notmatch '^pdflite-[0-9]{8}-[0-9]{4}\.tar\.gz$') { Fallar "Nombre de paquete inesperado: $nombre" }
$carpetaPaquete = $nombre -replace '\.tar\.gz$', ''

# 2. Copiar.
Write-Host "Copiando $nombre a ${Pi}:$Carpeta/ …"
& ssh.exe $Pi "mkdir -p '$Carpeta'"
if ($LASTEXITCODE -ne 0) { Fallar "No se pudo entrar a $Pi por ssh." }
& scp.exe $paquete.FullName "$($paquete.FullName).sha256" "${Pi}:$Carpeta/"
if ($LASTEXITCODE -ne 0) { Fallar 'No se pudo copiar el paquete a la Pi.' }

# 3 y 4. En la Pi (-t: sudo y la pregunta del token necesitan una terminal).
$guiones = "$carpetaPaquete/despliegue/raspberry"
$remoto = "cd '$Carpeta' && sha256sum -c '$nombre.sha256' && tar -xzf '$nombre' && " +
    "if [ -L /opt/pdflite/actual ]; then sudo bash '$guiones/actualizar.sh' --paquete '$nombre'; " +
    "else sudo bash '$guiones/instalar.sh' --paquete '$nombre'; fi && sudo bash '$guiones/comprobar.sh'"
& ssh.exe -t $Pi $remoto
if ($LASTEXITCODE -ne 0) {
    Fallar "Terminó con error (código $LASTEXITCODE). Lea el mensaje de arriba y LEEME.md, «Si algo falla»."
}
Write-Host "Listo: la Pi quedó con $carpetaPaquete."
