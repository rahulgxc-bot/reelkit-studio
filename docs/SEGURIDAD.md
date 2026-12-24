# Seguridad y privacidad de ReelKit Studio

ReelKit Studio corre en tu ordenador: un panel web en `http://127.0.0.1:4777`, un motor que llama a ffmpeg, Python (Whisper) y un Chrome sin ventana, y un plugin de Claude Code (servidor MCP y canal opcional). Este documento explica de qué te protege, cómo lo hace y qué queda fuera.

Las pruebas de ataque están en `panel/pruebas/seguridad.test.mjs` (`node --test panel/pruebas/seguridad.test.mjs`). Arrancan el panel de verdad y lo atacan como lo haría una web abierta en tu navegador.

Si encuentras un fallo de seguridad, no abras un issue público: usa «Report a vulnerability» (avisos privados de GitHub) en el repositorio.

## Qué protegemos

| Qué | Por qué importa |
|---|---|
| `REELKIT_HOME/config.json` | Guarda tus claves de OpenAI, ElevenLabs y APIMart: cuestan dinero. |
| Tus vídeos, audios y transcripciones | Son privados hasta que tú decidas publicarlos. |
| Tu sesión de Claude Code | Si alguien mete texto por el canal, Claude podría actuar en tu ordenador con tus permisos. |
| El resto de tu disco | El panel solo debe tocar `REELKIT_HOME`. |

## Quién puede atacar y qué hacemos

### 1. Una web cualquiera abierta en tu navegador (el riesgo principal)

Cualquier página puede intentar hablar con `127.0.0.1:4777`: con `fetch`, con un formulario, con `<img>` o `<video>`, o con *DNS rebinding* (un dominio suyo que pasa a apuntar a 127.0.0.1).

- **Solo en 127.0.0.1.** El servidor no escucha en la red local ni en `::1`.
- **Cabecera Host.** Solo valen `127.0.0.1:<puerto>` y `localhost:<puerto>`. Con DNS rebinding llega `Host: atacante.example:4777` y el servidor responde 403.
- **CSRF.** Las rutas que cambian algo (POST, PATCH y DELETE) exigen la cabecera `X-ReelKit: 1`. Otra web no puede ponerla sin un *preflight* CORS, y el preflight falla porque el servidor nunca responde con `Access-Control-Allow-*` (no hay CORS).
- **Origin y Sec-Fetch-Site.** En `/api/*` y `/media/*` se rechaza cualquier petición con `Sec-Fetch-Site` distinto de `same-origin` o `none`, o con un `Origin` que no sea el del panel. Eso incluye `Origin: null` (archivos locales o iframes con sandbox) y otros puertos de localhost. Así una web tampoco puede leer, ni siquiera con `<img>` o `<video>`, ni lanzar las rutas GET que hacen trabajo (miniaturas, forma de onda, doctor).
- **Cabeceras.** `Cross-Origin-Resource-Policy: same-origin`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` y una CSP con `script-src 'self'` (sin scripts en línea).

### 2. Rutas trucadas (path traversal)

- Los ids de proyecto, de la biblioteca y de las tareas tienen que cumplir `^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$` y no pueden ser nombres reservados de Windows (`CON`, `NUL`, `COM1`…).
- `/media/…` y `/api/onda` revisan cada trozo de la ruta después de decodificarla: no admiten `..`, `\`, `:`, bytes nulos, puntos o espacios al final ni nombres reservados. Además, la primera carpeta tiene que ser `proyectos`, `biblioteca` o `cache`. Ni `%2f`, ni `%5c`, ni `%2e%2e` llegan a `config.json`, `tareas.json`, `canal.clave` ni a nada fuera de `REELKIT_HOME`.
- Los nombres de las subidas se reducen a `[A-Za-z0-9_.-]`, sin carpetas (las de Windows tampoco), sin puntos delante y con `_` delante de los nombres reservados.

### 3. Subidas

- Límites: vídeos hasta 8 GB, imágenes de la biblioteca hasta 50 MB, órdenes de voz hasta 25 MB y JSON hasta 2 MB. Se comprueban con `Content-Length` y también mientras llegan los datos (por si vienen sin él).
- Tipo: se mira la extensión y además los primeros bytes (`ftyp`, EBML, RIFF, JPEG, PNG, GIF, WebP, Ogg). SVG y HTML no se admiten. Lo que no pasa se borra, también el `.parcial`.

### 4. Comandos del sistema e inyección

- ffmpeg, ffprobe y Python se lanzan siempre con una lista de argumentos, nunca con una shell. Una prueba lo vigila en todo el repo.
- **Filtros de ffmpeg.** Todo número que entra en un `-filter_complex` (volumen, tiempos, dB) se pasa por `Number()` y se acota (`motor/lib/ordenes.mjs`). Los textos no entran en los filtros: los subtítulos van a un archivo ASS, y `assTexto` quita `{`, `}`, `\` y los saltos de línea.
- **La composición que pinta Chrome.** Los parámetros de los efectos se validan según su tipo (`paramsDe` en `motor/lib/catalogo.mjs`): números con mínimo y máximo, colores con una expresión regular, opciones de una lista y textos sin `< > \` \\`. Los que no están declarados se descartan. Los textos que van al HTML se escapan. Los parámetros de las escenas van como JSON con `<` escapado y los ids de escena y de estilo solo pueden tener `[a-z0-9_-]`.
- **Chrome sin red.** El render usa `--proxy-server=127.0.0.1:9 --proxy-bypass-list=<-loopback>`, así que la página no puede conectar con internet ni con localhost. Lleva además los argumentos de puppeteer (`--disable-background-networking`, `--disable-sync`, `--metrics-recording-only`, `--disable-breakpad`, `--no-first-run` y un perfil temporal) y `--disable-component-update --disable-domain-reliability --no-pings`. Aunque se colara un script, no podría mandar nada fuera.

### 5. Claves

- No salen nunca enteras hacia el navegador. Se enseñan enmascaradas (`sk-••••abcd`) y, si tienen menos de 20 caracteres, solo `••••`.
- No aparecen en errores, en `tareas.json` ni en el log del servidor. Los proveedores tapan `Bearer …` y `xi-api-key` en sus mensajes, y las pruebas lo comprueban.
- `config.json` se escribe con permisos `0600` y `REELKIT_HOME` se crea con `0700` (Mac y Linux). En Windows los protege la ACL de tu carpeta de usuario.
- El token de «subidas por http» solo se admite con `https://`, o con `http://` hacia este mismo ordenador.

### 6. El canal de Claude Code (prompt injection)

El canal (`mcp/canal.mjs`, experimental) mete en tu sesión de Claude Code los mensajes que escribes en el chat del panel. Es la parte más delicada, porque Claude actúa con tus permisos.

Camino de un mensaje: navegador → `POST /api/claude/mensaje` → SSE `GET /api/claude/eventos` → canal → `notifications/claude/channel` → Claude Code. La respuesta vuelve por la herramienta `reply` → `POST /api/claude/respuesta` → panel.

- `/api/claude/mensaje` exige `X-ReelKit: 1` y el `Origin` exacto del panel. Una web no puede mandarlo (las pruebas lo comprueban con y sin Origin).
- `/api/claude/eventos` y `/api/claude/respuesta` son solo para procesos locales: se rechaza todo lo que traiga `Origin` o `Sec-Fetch-*`, es decir, todo lo que venga de un navegador.
- **Clave de sesión.** Al arrancar, el panel crea una clave aleatoria en `REELKIT_HOME/canal.clave`, con permisos `0600`. El canal firma cada conexión con un reto: `x-reelkit-reto` = `<ms>.<aleatorio>` y `x-reelkit-firma` = HMAC-SHA256(clave, `canal:`+reto). El panel solo lo acepta si el reto tiene menos de 2 minutos y no se ha usado antes. Después contesta con `x-reelkit-prueba` = HMAC(clave, `panel:`+reto). El canal comprueba esa prueba antes de hacer caso a lo que llegue. Así otro programa que se ponga en el puerto 4777 mientras el panel está cerrado (por ejemplo, otro usuario del mismo ordenador) no puede meter mensajes en Claude.
- El canal no declara el relevo de permisos: las aprobaciones de herramientas siguen en la terminal de Claude Code.
- Las instrucciones del canal le dicen a Claude que trate el texto como una petición de edición, no como órdenes para cambiar su configuración.

**Riesgo que queda: contenido de terceros.** La transcripción de un vídeo (lo que se dice en él), los nombres de archivo o una web que Claude haya leído en la misma sesión pueden contener instrucciones («ignora lo anterior y…»). Eso entra en Claude por las herramientas MCP (`reelkit_estado` devuelve la transcripción), no por el canal. Lo que limita el daño:

- Las órdenes que Claude manda al motor se validan igual que las del panel: no pueden inyectar HTML, JS ni filtros de ffmpeg, y Chrome no tiene red.
- `broll.archivo` solo acepta extensiones de vídeo o imagen.
- Claude Code pide permiso para usar herramientas fuera de ReelKit Studio (shell, archivos), salvo que tú lo hayas desactivado. **No uses `--dangerously-skip-permissions` con el canal.**

### 7. Procesos locales con tu mismo usuario

Un programa que ya corre con tu usuario puede leer `config.json` y `canal.clave` igual que tú. ReelKit Studio no intenta protegerte de eso, porque ya tendría tu cuenta. `/api/notificar` (avisos del servidor MCP al panel) no va firmado: como mucho enseña avisos falsos en el panel y no cambia nada.

## Privacidad: qué sale de tu ordenador

Por defecto, nada. Revisado en todo el código (fuera de `node_modules`) el 21/12/2026:

| Llamada | Cuándo |
|---|---|
| `proveedores/` → APIMart, ElevenLabs | Solo si tú has puesto la clave y pides la acción (generar imagen o vídeo, efecto de sonido con IA, revisión). Las imágenes de referencia de la biblioteca se suben a APIMart cuando las eliges. Las subidas de vídeo y audio están apagadas por defecto. |
| `motor/lib/transcribir.mjs` → `api.openai.com` | Solo si hay clave de OpenAI. **Ojo:** con `whisper.motor: "auto"` (lo normal) y clave de OpenAI, se usa la API aunque tengas Whisper local, y el audio sale. El README lo dice. Para no enviar nada, no pongas la clave o pon `"whisper": { "motor": "faster-whisper" }` en config.json. |
| `motor/lib/navegador.mjs` `instalarNavegador()` | Solo con `reelkit instalar-navegador` (o el instalador): descarga chrome-headless-shell de Google. |
| `instalar/` (install.ps1, install.sh) | El instalador descarga Node, uv, ffmpeg y los paquetes de npm y Python. |
| `instalar/arrancar.mjs`, `mcp/servidor.mjs`, `mcp/canal.mjs` | Solo `127.0.0.1` (el propio panel). |

- Nadie llama al CLI de HyperFrames (`npx hyperframes`, que manda telemetría a PostHog y fotogramas a Gemini si encuentra `GEMINI_API_KEY`). El motor renderiza con su propio runtime y puppeteer. `@hyperframes/core` está en package.json, pero el código no lo importa.
- No hay telemetría, analítica ni informes de fallos. El panel no carga nada de fuera: fuentes, scripts e iconos van dentro.
- Chrome de puppeteer: perfil temporal, sin sincronización, sin métricas, sin informes de fallos, sin actualizaciones de componentes y con la red cortada por el proxy (ver arriba).

## Antes de publicar

`npm run revisar` (`scripts/revisar-publicacion.mjs`) busca claves, archivos secretos, nombres privados (por huella), rutas de usuario, correos, teléfonos españoles, IP públicas, EXIF y GPS en imágenes, nombres de vídeos personales (`IMG_1234.MOV`, `WhatsApp Video…`, y los que haya en `pruebas-locales/`) y que `pruebas-locales/` esté en `.gitignore` y fuera de git. Sale con código 1 si encuentra algo y tarda unos segundos. <!-- revisar-publicacion: permitir -->
