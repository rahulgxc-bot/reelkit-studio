# ReelKit Studio: instalador para Windows
#
# Uso normal (PowerShell):
#   irm https://github.com/thedestructorrrr/reelkit-studio/raw/main/instalar/install.ps1 | iex
#
# Uso con opciones (descargado):
#   .\install.ps1 -Prueba                 enseña lo que haría, sin instalar ni cambiar nada
#   .\install.ps1 -Origen C:\ruta\reelkit  instala desde una carpeta local en vez de descargar
#   .\install.ps1 -SinWhisper              no instala Python ni faster-whisper
#   .\install.ps1 -SinAccesos              no crea accesos directos
#   .\install.ps1 -NoAbrir                 no abre el panel al terminar
#   .\install.ps1 -CarpetaAccesos C:\tmp   crea los accesos directos ahí (para pruebas)
#
# Las mismas opciones con variables de entorno (útil con irm | iex):
#   REELKIT_PRUEBA=1, REELKIT_HOME, REELKIT_REPO, REELKIT_ORIGEN, REELKIT_SIN_WHISPER=1
#
# Qué hace (y nada más):
#   1. Comprueba Node 20+ y, si falta, lo instala con winget.
#   2. Comprueba FFmpeg y, si falta, lo instala con winget (Gyan.FFmpeg).
#   3. Descarga ReelKit Studio en REELKIT_HOME\app (por defecto %USERPROFILE%\ReelKit\app).
#   4. Instala sus dependencias de Node.
#   5. Crea un Python propio en REELKIT_HOME\python con uv e instala faster-whisper.
#      No toca el Python de tu sistema.
#   6. Crea el acceso directo "ReelKit Studio" en el Escritorio y en el menú Inicio.
#   7. Abre el panel en el navegador.
# Se puede ejecutar todas las veces que quieras: lo que ya está hecho, se salta.

# Windows PowerShell 5.1 lee los .ps1 sin BOM como ANSI y estropea las tildes. Si se ejecuta como archivo,
# se vuelve a leer en UTF-8 y se ejecuta esa copia. (Sin BOM, para que irm | iex funcione.)
if ($PSVersionTable.PSVersion.Major -lt 6 -and $PSCommandPath -and $env:REELKIT_UTF8 -ne '1' -and $MyInvocation.InvocationName -ne '.') {
    $env:REELKIT_UTF8 = '1'
    try { & ([scriptblock]::Create([IO.File]::ReadAllText($PSCommandPath, [Text.Encoding]::UTF8))) @args }
    finally { Remove-Item Env:REELKIT_UTF8 -ErrorAction SilentlyContinue }
    return
}

function Install-ReelKit {
    [CmdletBinding()]
    param(
        [Alias('DryRun')][switch]$Prueba,
        [string]$Origen,
        [string]$Repo,
        [string]$Rama = 'main',
        [string]$CarpetaDatos,
        [string]$CarpetaAccesos,
        [switch]$SinWhisper,
        [switch]$SinAccesos,
        [switch]$NoAbrir
    )

    $ErrorActionPreference = 'Stop'
    $OK = [char]0x2713
    try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { }

    # ---------- opciones también por variables de entorno ----------
    if (-not $Prueba -and $env:REELKIT_PRUEBA -eq '1') { $Prueba = $true }
    if (-not $SinWhisper -and $env:REELKIT_SIN_WHISPER -eq '1') { $SinWhisper = $true }
    if (-not $Origen -and $env:REELKIT_ORIGEN) { $Origen = $env:REELKIT_ORIGEN }
    if (-not $Repo) { $Repo = if ($env:REELKIT_REPO) { $env:REELKIT_REPO } else { 'https://github.com/thedestructorrrr/reelkit-studio' } }
    if (-not $CarpetaDatos) {
        $CarpetaDatos = if ($env:REELKIT_HOME) { $env:REELKIT_HOME } else { Join-Path $HOME 'ReelKit' }
    }
    $App = Join-Path $CarpetaDatos 'app'
    $Venv = Join-Path $CarpetaDatos 'python'
    $VenvPython = Join-Path $Venv 'Scripts\python.exe'
    $Total = 7
    $script:avisos = @()

    function Write-Paso([int]$n, [string]$texto) { Write-Host ""; Write-Host "[$n/$Total] $texto" -ForegroundColor Cyan }
    function Write-Bien([string]$texto) { Write-Host "  $OK $texto" -ForegroundColor Green }
    function Write-Info([string]$texto) { Write-Host "  · $texto" }
    function Write-Aviso([string]$texto) { Write-Host "  ! $texto" -ForegroundColor Yellow; $script:avisos += $texto }
    function Invoke-Accion([string]$descripcion, [scriptblock]$accion) {
        if ($Prueba) { Write-Host "  (prueba) haría: $descripcion" -ForegroundColor DarkGray; return }
        Write-Info $descripcion
        & $accion
    }
    function Update-RutaSistema {
        $maquina = [Environment]::GetEnvironmentVariable('Path', 'Machine')
        $usuario = [Environment]::GetEnvironmentVariable('Path', 'User')
        $env:Path = "$maquina;$usuario"
        $enlaces = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links'
        if ((Test-Path $enlaces) -and ($env:Path -notlike "*$enlaces*")) { $env:Path += ";$enlaces" }
        $uvBin = Join-Path $HOME '.local\bin'
        if ((Test-Path $uvBin) -and ($env:Path -notlike "*$uvBin*")) { $env:Path += ";$uvBin" }
    }
    function Test-Comando([string]$nombre) { return [bool](Get-Command $nombre -ErrorAction SilentlyContinue) }
    function Get-VersionNode {
        if (-not (Test-Comando 'node')) { return $null }
        try { $v = (& node -v) -replace '^v', ''; return [version]($v -replace '[^0-9.].*$', '') } catch { return $null }
    }
    function Install-ConWinget([string]$id, [string]$nombre, [string]$enlace) {
        if (-not (Test-Comando 'winget')) {
            throw "No encuentro winget para instalar $nombre. Instálalo a mano desde $enlace y vuelve a ejecutar este instalador."
        }
        Invoke-Accion "instalar $nombre con: winget install -e --id $id" {
            & winget install -e --id $id --accept-source-agreements --accept-package-agreements --silent
            if ($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne -1978335189) { throw "winget no pudo instalar $nombre (código $LASTEXITCODE). Instálalo a mano desde $enlace" }
            Update-RutaSistema
        }
    }

    Write-Host ""
    Write-Host "ReelKit Studio: editor de reels gratis y en local" -ForegroundColor White
    Write-Host "================================================="
    if ($Prueba) { Write-Host "MODO PRUEBA: no se instala ni se cambia nada, solo se enseña lo que se haría." -ForegroundColor Yellow }
    Write-Info "Carpeta de ReelKit Studio: $CarpetaDatos"
    Update-RutaSistema

    # ---------- 1. Node ----------
    Write-Paso 1 'Node.js 20 o más nuevo'
    $vNode = Get-VersionNode
    if ($vNode -and $vNode.Major -ge 20) {
        Write-Bien "Node $vNode ya está instalado"
    } else {
        if ($vNode) { Write-Info "Tienes Node $vNode y hace falta el 20 o más nuevo." } else { Write-Info 'Node no está instalado.' }
        Install-ConWinget 'OpenJS.NodeJS.LTS' 'Node.js' 'https://nodejs.org'
        if (-not $Prueba) {
            $vNode = Get-VersionNode
            if (-not $vNode -or $vNode.Major -lt 20) { throw 'Node se ha instalado pero esta ventana no lo ve. Cierra PowerShell, abre otra y vuelve a ejecutar el instalador.' }
            Write-Bien "Node $vNode instalado"
        }
    }

    # ---------- 2. FFmpeg ----------
    Write-Paso 2 'FFmpeg (para cortar y montar el vídeo)'
    if ((Test-Comando 'ffmpeg') -and (Test-Comando 'ffprobe')) {
        $linea = (& ffmpeg -hide_banner -version 2>$null | Select-Object -First 1)
        Write-Bien "FFmpeg ya está instalado ($linea)"
    } else {
        Install-ConWinget 'Gyan.FFmpeg' 'FFmpeg' 'https://www.gyan.dev/ffmpeg/builds/'
        if (-not $Prueba) {
            if (Test-Comando 'ffmpeg') { Write-Bien 'FFmpeg instalado' }
            else { Write-Aviso 'FFmpeg se ha instalado pero esta ventana no lo ve. Si el panel dice que falta, cierra y abre PowerShell.' }
        }
    }

    # ---------- 3. Descargar ReelKit Studio ----------
    Write-Paso 3 "Descargar ReelKit Studio en $App"
    $esGit = Test-Path (Join-Path $App '.git')
    if ($Origen) {
        $Origen = (Resolve-Path $Origen).Path
        Invoke-Accion "copiar ReelKit Studio desde $Origen (sin node_modules, pruebas-locales ni .git)" {
            New-Item -ItemType Directory -Force $App | Out-Null
            & robocopy $Origen $App /MIR /XD node_modules pruebas-locales .git /NFL /NDL /NJH /NJS /NP | Out-Null
            if ($LASTEXITCODE -ge 8) { throw "robocopy falló (código $LASTEXITCODE)" }
            $global:LASTEXITCODE = 0
        }
    } elseif ($esGit -and (Test-Comando 'git')) {
        Invoke-Accion 'actualizar ReelKit Studio (git pull)' {
            & git -C $App pull --ff-only
            if ($LASTEXITCODE -ne 0) { throw 'git pull ha fallado. ¿Has cambiado archivos dentro de la carpeta app?' }
        }
    } elseif (Test-Comando 'git') {
        Invoke-Accion "descargar ReelKit Studio con git clone desde $Repo" {
            if (Test-Path $App) { Remove-Item -Recurse -Force $App }
            New-Item -ItemType Directory -Force $CarpetaDatos | Out-Null
            & git clone --depth 1 --branch $Rama $Repo $App
            if ($LASTEXITCODE -ne 0) { throw 'git clone ha fallado.' }
        }
    } else {
        $zip = "$($Repo.TrimEnd('/'))/archive/refs/heads/$Rama.zip"
        Invoke-Accion "descargar ReelKit Studio en zip desde $zip" {
            $tmp = Join-Path ([IO.Path]::GetTempPath()) ("reelkit-" + [guid]::NewGuid())
            New-Item -ItemType Directory -Force $tmp | Out-Null
            $archivo = Join-Path $tmp 'reelkit.zip'
            Invoke-WebRequest -UseBasicParsing $zip -OutFile $archivo
            Expand-Archive $archivo -DestinationPath $tmp -Force
            $dentro = Get-ChildItem $tmp -Directory | Select-Object -First 1
            if (Test-Path $App) { Remove-Item -Recurse -Force $App }
            New-Item -ItemType Directory -Force $CarpetaDatos | Out-Null
            Move-Item $dentro.FullName $App
            Remove-Item -Recurse -Force $tmp
        }
    }
    if (-not $Prueba) { Write-Bien "ReelKit Studio está en $App" }

    # ---------- 4. Dependencias de Node ----------
    Write-Paso 4 'Dependencias de Node (npm)'
    # Huella del package-lock con el que se instaló: si no ha cambiado, no se reinstala.
    $lock = Join-Path $App 'package-lock.json'
    $marca = Join-Path $App 'node_modules\.reelkit-lock'
    $huellaLock = if (Test-Path $lock) { (Get-FileHash $lock -Algorithm SHA256).Hash } else { 'sin-lock' }
    if ((Test-Path $marca) -and ((Get-Content $marca -Raw).Trim() -eq $huellaLock)) {
        Write-Bien 'Ya estaban instaladas y no han cambiado'
    } else {
        Invoke-Accion "npm install en $App (sin dependencias de desarrollo)" {
            Push-Location $App
            try {
                if (Test-Path 'package-lock.json') { & npm ci --omit=dev --no-audit --no-fund } else { & npm install --omit=dev --no-audit --no-fund }
                if ($LASTEXITCODE -ne 0) { throw 'npm no ha podido instalar las dependencias.' }
                Set-Content -Path $marca -Value $huellaLock -Encoding ASCII
            } finally { Pop-Location }
            Write-Bien 'Dependencias instaladas'
        }
    }

    # ---------- 5. Python + faster-whisper ----------
    Write-Paso 5 'Transcripción local (Python propio + faster-whisper, con uv)'
    if ($SinWhisper) {
        Write-Info 'Saltado (-SinWhisper). Podrás transcribir con una clave de OpenAI desde el panel.'
    } else {
        $whisperOk = $false
        if (Test-Path $VenvPython) {
            & $VenvPython -c "import faster_whisper" 2>$null
            $whisperOk = ($LASTEXITCODE -eq 0)
        }
        if ($whisperOk) {
            Write-Bien "faster-whisper ya está instalado en $Venv"
        } else {
            if (-not (Test-Comando 'uv')) {
                Write-Info 'uv (gestor de Python) no está instalado.'
                if (Test-Comando 'winget') { Install-ConWinget 'astral-sh.uv' 'uv' 'https://docs.astral.sh/uv/' }
                else {
                    Invoke-Accion 'instalar uv con su instalador oficial (astral.sh)' {
                        Invoke-RestMethod https://astral.sh/uv/install.ps1 | Invoke-Expression
                        Update-RutaSistema
                    }
                }
            } else { Write-Bien 'uv ya está instalado' }
            Invoke-Accion "crear un Python 3.11 propio en $Venv (no toca el de tu sistema)" {
                & uv venv $Venv --python 3.11 --seed
                if ($LASTEXITCODE -ne 0) { throw 'uv no ha podido crear el entorno de Python.' }
            }
            Invoke-Accion 'instalar faster-whisper en ese Python (unos 200 MB; el modelo se baja la primera vez que transcribas)' {
                & uv pip install --python $VenvPython faster-whisper
                if ($LASTEXITCODE -ne 0) { throw 'No se ha podido instalar faster-whisper.' }
            }
        }
    }

    # ---------- 6. Acceso directo ----------
    Write-Paso 6 'Acceso directo "ReelKit Studio"'
    if ($SinAccesos) {
        Write-Info 'Saltado (-SinAccesos).'
    } else {
        $nodeExe = if (Test-Comando 'node') { (Get-Command node).Source } else { 'node.exe' }
        $destinos = if ($CarpetaAccesos) { @($CarpetaAccesos) } else {
            @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))
        }
        foreach ($d in $destinos) {
            Invoke-Accion "crear $(Join-Path $d 'ReelKit Studio.lnk')" {
                $ruta = New-ReelKitAccesoDirecto -Carpeta $d -App $App -Node $nodeExe -CarpetaDatos $CarpetaDatos
                Write-Bien "Creado $ruta"
            }
        }
    }

    # ---------- 7. Abrir ----------
    Write-Paso 7 'Abrir ReelKit Studio'
    if ($NoAbrir) {
        Write-Info 'Saltado (-NoAbrir). Ábrelo con el acceso directo "ReelKit Studio".'
    } else {
        Invoke-Accion 'abrir el panel (la bienvenida comprueba que todo funciona)' {
            Start-Process -FilePath 'node' -ArgumentList @("`"$(Join-Path $App 'instalar\arrancar.mjs')`"", '--home', "`"$CarpetaDatos`"") -WorkingDirectory $App
        }
    }

    Write-Host ""
    if ($Prueba) {
        Write-Host 'Fin de la prueba. No se ha cambiado nada.' -ForegroundColor Yellow
    } else {
        Write-Host "$OK ReelKit Studio está instalado." -ForegroundColor Green
        Write-Host '  Ábrelo cuando quieras con el acceso directo "ReelKit Studio" del Escritorio.'
        Write-Host '  ¿Usas Claude Code? Dentro de Claude Code escribe:'
        Write-Host "    /plugin marketplace add $Repo"
        Write-Host '    /plugin install reelkit@reelkit'
    }
    if ($script:avisos.Count) {
        Write-Host ''
        Write-Host 'Avisos:' -ForegroundColor Yellow
        foreach ($a in $script:avisos) { Write-Host "  - $a" -ForegroundColor Yellow }
    }
}

# Crea (o rehace) ReelKit Studio.lnk en una carpeta. Devuelve la ruta del .lnk.
function New-ReelKitAccesoDirecto {
    param(
        [Parameter(Mandatory)][string]$Carpeta,
        [Parameter(Mandatory)][string]$App,
        [string]$Node = 'node.exe',
        [string]$CarpetaDatos
    )
    New-Item -ItemType Directory -Force $Carpeta | Out-Null
    $lnk = Join-Path $Carpeta 'ReelKit Studio.lnk'
    $shell = New-Object -ComObject WScript.Shell
    $acceso = $shell.CreateShortcut($lnk)
    $acceso.TargetPath = $Node
    $argumentos = "`"$(Join-Path $App 'instalar\arrancar.mjs')`""
    if ($CarpetaDatos) { $argumentos += " --home `"$CarpetaDatos`"" }
    $acceso.Arguments = $argumentos
    $acceso.WorkingDirectory = $App
    $acceso.Description = 'Abre el editor de reels ReelKit Studio en el navegador'
    $acceso.WindowStyle = 7  # minimizada: la ventana del panel no estorba
    $icono = Join-Path $App 'instalar\reelkit.ico'
    $acceso.IconLocation = if (Test-Path $icono) { "$icono,0" } else { "$Node,0" }
    $acceso.Save()
    [Runtime.InteropServices.Marshal]::ReleaseComObject($shell) | Out-Null
    return $lnk
}

# Si se ejecuta como archivo, se pasan sus opciones; con irm | iex, $args está vacío.
if ($env:REELKIT_SOLO_FUNCIONES -ne '1') {
    try {
        Install-ReelKit @args
    } catch {
        Write-Host ""
        Write-Host "$([char]0x2717) $($_.Exception.Message)" -ForegroundColor Red
        Write-Host '  Si no sabes cómo seguir, abre un issue con este mensaje (sin claves ni datos personales).'
        # Ejecutado como archivo: código de salida 1 (para la CI). Con irm | iex no se hace exit: cerraría la ventana.
        if ($PSCommandPath -or $env:REELKIT_UTF8 -eq '1') { exit 1 }
    }
}
