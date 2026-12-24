#!/bin/sh
# ReelKit Studio: instalador para Mac y Linux
#
# Uso normal:
#   curl -fsSL https://github.com/thedestructorrrr/reelkit-studio/raw/main/instalar/install.sh | sh
#
# Con opciones:
#   curl -fsSL …/install.sh | sh -s -- --prueba      enseña lo que haría, sin instalar ni cambiar nada
#   sh install.sh --origen /ruta/a/reelkit           instala desde una carpeta local en vez de descargar
#   sh install.sh --sin-whisper                      no instala Python ni faster-whisper
#   sh install.sh --sin-accesos                      no crea accesos directos
#   sh install.sh --no-abrir                         no abre el panel al terminar
#   sh install.sh --carpeta-accesos /tmp/x           crea los accesos directos ahí (para pruebas)
#
# Variables de entorno equivalentes: REELKIT_PRUEBA=1, REELKIT_HOME, REELKIT_REPO, REELKIT_ORIGEN,
# REELKIT_SIN_WHISPER=1
#
# Qué hace (y nada más):
#   1. Comprueba Node 20+ (si falta: brew en Mac, apt/dnf/pacman en Linux, o te dice el comando).
#   2. Comprueba FFmpeg (igual).
#   3. Descarga ReelKit Studio en $REELKIT_HOME/app (por defecto ~/ReelKit/app).
#   4. Instala sus dependencias de Node.
#   5. Crea un Python propio en $REELKIT_HOME/python con uv e instala faster-whisper.
#      No toca el Python de tu sistema.
#   6. Crea el acceso directo "ReelKit Studio" (Mac: ~/Applications/ReelKit Studio.app y ReelKit Studio.command en el
#      Escritorio; Linux: ReelKit Studio en el menú de aplicaciones y en el Escritorio si existe).
#   7. Abre el panel en el navegador.
# Se puede ejecutar todas las veces que quieras: lo que ya está hecho, se salta.

set -eu

# ---------- opciones ----------
PRUEBA="${REELKIT_PRUEBA:-0}"
SIN_WHISPER="${REELKIT_SIN_WHISPER:-0}"
SIN_ACCESOS=0
NO_ABRIR=0
ORIGEN="${REELKIT_ORIGEN:-}"
REPO="${REELKIT_REPO:-https://github.com/thedestructorrrr/reelkit-studio}"
RAMA="${REELKIT_RAMA:-main}"
DATOS="${REELKIT_HOME:-$HOME/ReelKit}"
CARPETA_ACCESOS=""

while [ $# -gt 0 ]; do
  case "$1" in
    --prueba|--dry-run) PRUEBA=1 ;;
    --sin-whisper) SIN_WHISPER=1 ;;
    --sin-accesos) SIN_ACCESOS=1 ;;
    --no-abrir) NO_ABRIR=1 ;;
    --origen) ORIGEN="$2"; shift ;;
    --repo) REPO="$2"; shift ;;
    --rama) RAMA="$2"; shift ;;
    --carpeta-datos) DATOS="$2"; shift ;;
    --carpeta-accesos) CARPETA_ACCESOS="$2"; shift ;;
    -h|--help|--ayuda) sed -n '2,30p' "$0" 2>/dev/null || true; exit 0 ;;
    *) echo "Opción desconocida: $1" >&2; exit 2 ;;
  esac
  shift
done

APP="$DATOS/app"
VENV="$DATOS/python"
VENV_PY="$VENV/bin/python"
TOTAL=7
AVISOS=""
SO="$(uname -s)"

# ---------- ayudas ----------
if [ -t 1 ]; then AZUL='\033[36m'; VERDE='\033[32m'; AMARILLO='\033[33m'; ROJO='\033[31m'; GRIS='\033[90m'; NORMAL='\033[0m'
else AZUL=''; VERDE=''; AMARILLO=''; ROJO=''; GRIS=''; NORMAL=''; fi

paso()  { printf '\n%b[%s/%s] %s%b\n' "$AZUL" "$1" "$TOTAL" "$2" "$NORMAL"; }
bien()  { printf '  %b✓ %s%b\n' "$VERDE" "$1" "$NORMAL"; }
info()  { printf '  · %s\n' "$1"; }
aviso() { printf '  %b! %s%b\n' "$AMARILLO" "$1" "$NORMAL"; AVISOS="$AVISOS
  - $1"; }
fallo() { printf '\n%b✗ %s%b\n' "$ROJO" "$1" "$NORMAL" >&2
          printf '  Si no sabes cómo seguir, abre un issue con este mensaje (sin claves ni datos personales).\n' >&2
          exit 1; }
hay()   { command -v "$1" >/dev/null 2>&1; }

# hacer "descripción" comando args…  → en modo prueba solo lo cuenta
hacer() {
  descripcion="$1"; shift
  if [ "$PRUEBA" = "1" ]; then printf '  %b(prueba) haría: %s%b\n' "$GRIS" "$descripcion" "$NORMAL"; return 0; fi
  info "$descripcion"
  "$@"
}

version_node() {
  hay node || { echo 0; return; }
  node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0
}

sudo_si_hace_falta() {
  if [ "$(id -u)" = "0" ]; then "$@"; elif hay sudo; then sudo "$@"; else
    fallo "Hace falta permiso de administrador para: $*. Ejecútalo a mano y vuelve a lanzar el instalador."
  fi
}

# instalar_paquete "nombre legible" paquete_brew paquete_apt paquete_dnf paquete_pacman
instalar_paquete() {
  legible="$1"; p_brew="$2"; p_apt="$3"; p_dnf="$4"; p_pacman="$5"
  if [ "$SO" = "Darwin" ]; then
    if hay brew; then hacer "instalar $legible con: brew install $p_brew" brew install "$p_brew"; return; fi
    fallo "Falta $legible y no tienes Homebrew. Instálalo desde https://brew.sh y vuelve a ejecutar este instalador."
  fi
  if hay apt-get; then hacer "instalar $legible con: sudo apt-get install -y $p_apt" sh -c "$(sudo_cmd) apt-get update -qq && $(sudo_cmd) apt-get install -y $p_apt"; return; fi
  # shellcheck disable=SC2086  # varios paquetes separados por espacios
  if hay dnf; then hacer "instalar $legible con: sudo dnf install -y $p_dnf" sudo_si_hace_falta dnf install -y $p_dnf; return; fi
  # shellcheck disable=SC2086
  if hay pacman; then hacer "instalar $legible con: sudo pacman -S --noconfirm $p_pacman" sudo_si_hace_falta pacman -S --noconfirm $p_pacman; return; fi
  fallo "Falta $legible. Instálalo con el gestor de paquetes de tu sistema y vuelve a ejecutar este instalador."
}
sudo_cmd() { if [ "$(id -u)" = "0" ]; then echo ""; else echo "sudo"; fi; }

printf '\nReelKit Studio: editor de reels gratis y en local\n=================================================\n'
[ "$PRUEBA" = "1" ] && printf '%bMODO PRUEBA: no se instala ni se cambia nada, solo se enseña lo que se haría.%b\n' "$AMARILLO" "$NORMAL"
info "Carpeta de ReelKit Studio: $DATOS"
case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) PATH="$HOME/.local/bin:$PATH" ;; esac
[ -x /opt/homebrew/bin/brew ] && eval "$(/opt/homebrew/bin/brew shellenv)"

# ---------- 1. Node ----------
paso 1 'Node.js 20 o más nuevo'
VN="$(version_node)"
if [ "$VN" -ge 20 ] 2>/dev/null; then
  bien "Node $(node -v) ya está instalado"
else
  if [ "$VN" != "0" ]; then info "Tienes Node $(node -v) y hace falta el 20 o más nuevo."; else info 'Node no está instalado.'; fi
  if [ "$SO" = "Darwin" ]; then
    instalar_paquete 'Node.js' node nodejs nodejs nodejs
  elif hay apt-get; then
    # El nodejs de muchas versiones de Debian/Ubuntu es antiguo: se comprueba antes de instalarlo.
    CANDIDATA="$(apt-cache policy nodejs 2>/dev/null | awk '/Candidate|Candidato/ {print $2}' | sed 's/^[0-9]*://' | cut -d. -f1)"
    if [ -n "$CANDIDATA" ] && [ "$CANDIDATA" -ge 20 ] 2>/dev/null; then
      instalar_paquete 'Node.js' node 'nodejs npm' nodejs nodejs
    else
      fallo "Tu sistema solo ofrece Node ${CANDIDATA:-?} y hace falta el 20+. Instálalo con fnm (sin sudo):
    curl -fsSL https://fnm.vercel.app/install | bash && fnm install 22
  o desde https://nodejs.org. Después vuelve a ejecutar este instalador."
    fi
  else
    instalar_paquete 'Node.js' node nodejs 'nodejs npm' 'nodejs npm'
  fi
  if [ "$PRUEBA" != "1" ]; then
    VN="$(version_node)"
    [ "$VN" -ge 20 ] 2>/dev/null || fallo 'Node se ha instalado pero no lo encuentro. Abre otra terminal y vuelve a ejecutar el instalador.'
    bien "Node $(node -v) instalado"
  fi
fi

# ---------- 2. FFmpeg ----------
paso 2 'FFmpeg (para cortar y montar el vídeo)'
if hay ffmpeg && hay ffprobe; then
  bien "FFmpeg ya está instalado ($(ffmpeg -hide_banner -version 2>/dev/null | head -n 1))"
else
  instalar_paquete 'FFmpeg' ffmpeg ffmpeg ffmpeg ffmpeg
  if [ "$PRUEBA" != "1" ]; then hay ffmpeg && bien 'FFmpeg instalado' || aviso 'FFmpeg no aparece todavía; si el panel dice que falta, abre otra terminal.'; fi
fi

# ---------- 3. Descargar ReelKit Studio ----------
paso 3 "Descargar ReelKit Studio en $APP"
copiar_origen() {
  mkdir -p "$APP"
  if hay rsync; then
    rsync -a --delete --exclude node_modules --exclude pruebas-locales --exclude .git "$ORIGEN"/ "$APP"/
  else
    (cd "$ORIGEN" && tar cf - --exclude=node_modules --exclude=pruebas-locales --exclude=.git .) | (cd "$APP" && tar xf -)
  fi
}
descargar_tar() {
  tmp="$(mktemp -d)"
  curl -fsSL "${REPO%/}/archive/refs/heads/$RAMA.tar.gz" | tar xz -C "$tmp"
  rm -rf "$APP"; mkdir -p "$DATOS"
  mv "$tmp"/* "$APP"
  rm -rf "$tmp"
}
if [ -n "$ORIGEN" ]; then
  ORIGEN="$(cd "$ORIGEN" && pwd)"
  hacer "copiar ReelKit Studio desde $ORIGEN (sin node_modules, pruebas-locales ni .git)" copiar_origen
elif [ -d "$APP/.git" ] && hay git; then
  hacer 'actualizar ReelKit Studio (git pull)' git -C "$APP" pull --ff-only
elif hay git; then
  hacer "descargar ReelKit Studio con git clone desde $REPO" sh -c "rm -rf '$APP' && mkdir -p '$DATOS' && git clone --depth 1 --branch '$RAMA' '$REPO' '$APP'"
else
  hacer "descargar ReelKit Studio desde ${REPO%/}/archive/refs/heads/$RAMA.tar.gz" descargar_tar
fi
[ "$PRUEBA" = "1" ] || bien "ReelKit Studio está en $APP"

# ---------- 4. Dependencias de Node ----------
paso 4 'Dependencias de Node (npm)'
huella_lock() {
  if [ -f "$APP/package-lock.json" ]; then
    if hay shasum; then shasum -a 256 "$APP/package-lock.json" | cut -d' ' -f1; else sha256sum "$APP/package-lock.json" | cut -d' ' -f1; fi
  else echo sin-lock; fi
}
instalar_npm() {
  (cd "$APP" && if [ -f package-lock.json ]; then npm ci --omit=dev --no-audit --no-fund; else npm install --omit=dev --no-audit --no-fund; fi)
  huella_lock > "$APP/node_modules/.reelkit-lock"
}
if [ -f "$APP/node_modules/.reelkit-lock" ] && [ "$(cat "$APP/node_modules/.reelkit-lock")" = "$(huella_lock)" ]; then
  bien 'Ya estaban instaladas y no han cambiado'
else
  hacer "npm install en $APP (sin dependencias de desarrollo)" instalar_npm
fi

# ---------- 5. Python + faster-whisper ----------
paso 5 'Transcripción local (Python propio + faster-whisper, con uv)'
if [ "$SIN_WHISPER" = "1" ]; then
  info 'Saltado (--sin-whisper). Podrás transcribir con una clave de OpenAI desde el panel.'
elif [ -x "$VENV_PY" ] && "$VENV_PY" -c 'import faster_whisper' >/dev/null 2>&1; then
  bien "faster-whisper ya está instalado en $VENV"
else
  if hay uv; then bien 'uv ya está instalado'; else
    info 'uv (gestor de Python) no está instalado.'
    if [ "$SO" = "Darwin" ] && hay brew; then hacer 'instalar uv con: brew install uv' brew install uv
    else hacer 'instalar uv con su instalador oficial (astral.sh, en ~/.local/bin, sin sudo)' sh -c 'curl -LsSf https://astral.sh/uv/install.sh | sh'; fi
  fi
  hacer "crear un Python 3.11 propio en $VENV (no toca el de tu sistema)" uv venv "$VENV" --python 3.11 --seed
  hacer 'instalar faster-whisper en ese Python (unos 200 MB; el modelo se baja la primera vez que transcribas)' \
    uv pip install --python "$VENV_PY" faster-whisper
fi

# ---------- 6. Accesos directos ----------
paso 6 'Acceso directo "ReelKit Studio"'
NODE_BIN="$(command -v node 2>/dev/null || echo node)"
ARRANCAR="$APP/instalar/arrancar.mjs"

crear_command_mac() {   # $1 = carpeta
  mkdir -p "$1"
  f="$1/ReelKit Studio.command"
  cat > "$f" <<EOF
#!/bin/sh
# Abre ReelKit Studio. Deja esta ventana abierta mientras lo uses; ciérrala para apagarlo.
exec "$NODE_BIN" "$ARRANCAR" --home "$DATOS"
EOF
  chmod +x "$f"
  bien "Creado $f"
}
crear_app_mac() {       # $1 = carpeta
  app="$1/ReelKit Studio.app"
  mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
  cat > "$app/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>ReelKit Studio</string>
  <key>CFBundleDisplayName</key><string>ReelKit Studio</string>
  <key>CFBundleIdentifier</key><string>org.reelkit.panel</string>
  <key>CFBundleExecutable</key><string>ReelKit</string>
  <key>CFBundleIconFile</key><string>reelkit</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>0.1</string>
</dict></plist>
EOF
  cat > "$app/Contents/MacOS/ReelKit" <<EOF
#!/bin/sh
# Arranca el panel en segundo plano (registro en $DATOS/panel.log) y abre el navegador.
"$NODE_BIN" "$ARRANCAR" --home "$DATOS" >> "$DATOS/panel.log" 2>&1 &
EOF
  chmod +x "$app/Contents/MacOS/ReelKit"
  if [ -f "$APP/instalar/reelkit.png" ] && hay sips && hay iconutil; then
    set_="$(mktemp -d)/reelkit.iconset"; mkdir -p "$set_"
    for t in 16 32 128 256; do sips -z $t $t "$APP/instalar/reelkit.png" --out "$set_/icon_${t}x${t}.png" >/dev/null 2>&1 || true; done
    iconutil -c icns "$set_" -o "$app/Contents/Resources/reelkit.icns" >/dev/null 2>&1 || true
  fi
  bien "Creado $app"
}
crear_desktop_linux() { # $1 = carpeta
  mkdir -p "$1"
  f="$1/reelkit.desktop"
  cat > "$f" <<EOF
[Desktop Entry]
Type=Application
Name=ReelKit Studio
Comment=Editor de reels gratis y en local
Exec="$NODE_BIN" "$ARRANCAR" --home "$DATOS"
Path=$APP
Icon=$APP/instalar/reelkit.png
Terminal=false
Categories=AudioVideo;Video;AudioVideoEditing;
EOF
  chmod +x "$f"
  hay gio && gio set "$f" metadata::trusted true >/dev/null 2>&1 || true
  bien "Creado $f"
}
escritorio() {
  d=""
  hay xdg-user-dir && d="$(xdg-user-dir DESKTOP 2>/dev/null || true)"
  [ -n "$d" ] && [ "$d" != "$HOME" ] || d="$HOME/Desktop"
  echo "$d"
}

if [ "$SIN_ACCESOS" = "1" ]; then
  info 'Saltado (--sin-accesos).'
elif [ "$SO" = "Darwin" ]; then
  DEST_APP="${CARPETA_ACCESOS:-$HOME/Applications}"
  DEST_CMD="${CARPETA_ACCESOS:-$(escritorio)}"
  hacer "crear $DEST_APP/ReelKit Studio.app" crear_app_mac "$DEST_APP"
  hacer "crear $DEST_CMD/ReelKit Studio.command" crear_command_mac "$DEST_CMD"
else
  DEST_MENU="${CARPETA_ACCESOS:-${XDG_DATA_HOME:-$HOME/.local/share}/applications}"
  hacer "crear $DEST_MENU/reelkit.desktop (menú de aplicaciones)" crear_desktop_linux "$DEST_MENU"
  ESC="$(escritorio)"
  if [ -z "$CARPETA_ACCESOS" ] && [ -d "$ESC" ]; then
    hacer "crear $ESC/reelkit.desktop" crear_desktop_linux "$ESC"
  fi
fi

# ---------- 7. Abrir ----------
paso 7 'Abrir ReelKit Studio'
if [ "$NO_ABRIR" = "1" ]; then
  info 'Saltado (--no-abrir). Ábrelo con el acceso directo "ReelKit Studio".'
else
  abrir() { mkdir -p "$DATOS"; nohup "$NODE_BIN" "$ARRANCAR" --home "$DATOS" >> "$DATOS/panel.log" 2>&1 & }
  hacer 'abrir el panel (la bienvenida comprueba que todo funciona)' abrir
fi

echo
if [ "$PRUEBA" = "1" ]; then
  printf '%bFin de la prueba. No se ha cambiado nada.%b\n' "$AMARILLO" "$NORMAL"
else
  printf '%b✓ ReelKit Studio está instalado.%b\n' "$VERDE" "$NORMAL"
  echo '  Ábrelo cuando quieras con el acceso directo "ReelKit Studio".'
  echo '  ¿Usas Claude Code? Dentro de Claude Code escribe:'
  echo "    /plugin marketplace add $REPO"
  echo '    /plugin install reelkit@reelkit'
fi
if [ -n "$AVISOS" ]; then printf '\n%bAvisos:%s%b\n' "$AMARILLO" "$AVISOS" "$NORMAL"; fi
