# Instalar ReelKit Studio pegando un texto en Claude Code


Si ya usas Claude Code, copia el bloque de abajo y pégalo en una sesión nueva. Claude te irá preguntando antes de instalar nada.

---

```text
Quiero instalar ReelKit Studio, un editor de reels gratis y en local (código abierto, licencia MIT): https://github.com/thedestructorrrr/reelkit-studio

Hazlo paso a paso, en español, y explícame cada paso en una frase antes de hacerlo. Pídeme permiso antes de instalar programas en el sistema.

1. Mira qué sistema tengo (Windows, Mac o Linux) y comprueba, sin instalar nada todavía:
   - Node.js 20 o más nuevo (`node -v`)
   - FFmpeg y ffprobe (`ffmpeg -version`)
   - uv (`uv --version`)
   - Chrome, Chromium o Edge (el panel lo usa para montar el vídeo)
   - Claude Code ya lo tengo.
   Enséñame una tabla con lo que hay y lo que falta.

2. Ejecuta el instalador oficial de ReelKit Studio, primero en modo prueba para ver qué haría:
   - Windows (PowerShell):  $env:REELKIT_PRUEBA='1'; irm https://github.com/thedestructorrrr/reelkit-studio/raw/main/instalar/install.ps1 | iex
   - Mac o Linux:           curl -fsSL https://github.com/thedestructorrrr/reelkit-studio/raw/main/instalar/install.sh | sh -s -- --prueba
   Resúmeme lo que va a hacer y, si te digo que sí, ejecútalo de verdad (sin REELKIT_PRUEBA / sin --prueba).
   El instalador deja el programa en ~/ReelKit/app, crea un Python propio en ~/ReelKit/python (no toca el del sistema) y un acceso directo "ReelKit Studio".

3. Si algo falla, lee el mensaje, dime qué ha pasado con palabras normales y propón el arreglo. No borres carpetas mías fuera de ~/ReelKit.

4. Instala el plugin de ReelKit Studio para Claude Code:
   /plugin marketplace add https://github.com/thedestructorrrr/reelkit-studio
   /plugin install reelkit@reelkit
   y dime cómo comprobar que está activo.

5. Ejecuta `node ~/ReelKit/app/motor/cli.mjs doctor` y enséñame el resultado.

6. Abre el panel con el acceso directo (o `node ~/ReelKit/app/instalar/arrancar.mjs`) y dime la dirección (http://127.0.0.1:4777).

7. Para terminar, explícame en 5 líneas cómo editar mi primer reel: subir el vídeo, elegir uno de los 3 estilos y pedir cambios como "en el segundo 12 pon un zoom" o "corta del 30 al 35", desde el panel o desde aquí.

No hace falta ninguna clave de API. No me pidas claves; si quiero añadir alguna opcional (OpenAI, ElevenLabs), lo haré yo desde el panel.
```

---

## Qué hace y qué no

- Usa los mismos instaladores que el comando de una línea del README. Puedes leerlos antes: `instalar/install.ps1` y `instalar/install.sh`.
- No sube tus vídeos a ningún sitio y no usa la API de Claude: el plugin funciona con tu propia sesión de Claude Code.
- Todo queda en la carpeta `ReelKit` de tu usuario. Para desinstalar, borra esa carpeta y el acceso directo.
