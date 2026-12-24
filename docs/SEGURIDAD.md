# Security and privacy in ReelKit Studio

ReelKit Studio runs on your computer: a web panel at `http://127.0.0.1:4777`, an engine that calls ffmpeg, Python (Whisper) and a headless Chrome, and a Claude Code plugin (MCP server and optional channel). This document explains what it protects you from, how it does it and what is out of scope.

The attack tests live in `panel/pruebas/seguridad.test.mjs` (`node --test panel/pruebas/seguridad.test.mjs`). They start the real panel and attack it the way a website open in your browser would.

If you find a security bug, do not open a public issue: use "Report a vulnerability" (GitHub private advisories) in the repository.

## What we protect

| What | Why it matters |
|---|---|
| `REELKIT_HOME/config.json` | It stores your OpenAI, ElevenLabs and APIMart keys, and those cost money. |
| Your videos, audio and transcripts | They are private until you decide to publish them. |
| Your Claude Code session | If someone injects text through the channel, Claude could act on your computer with your permissions. |
| The rest of your disk | The panel must only touch `REELKIT_HOME`. |

## Who can attack and what we do about it

### 1. Any website open in your browser (the main risk)

Any page can try to talk to `127.0.0.1:4777`: with `fetch`, with a form, with `<img>` or `<video>`, or with *DNS rebinding* (a domain of theirs that starts pointing to 127.0.0.1).

- **Only on 127.0.0.1.** The server does not listen on the local network or on `::1`.
- **Host header.** Only `127.0.0.1:<port>` and `localhost:<port>` are accepted. With DNS rebinding the request arrives with `Host: atacante.example:4777` and the server answers 403.
- **CSRF.** Routes that change something (POST, PATCH and DELETE) require the `X-ReelKit: 1` header. Another site cannot set it without a CORS *preflight*, and the preflight fails because the server never answers with `Access-Control-Allow-*` (there is no CORS).
- **Origin and Sec-Fetch-Site.** On `/api/*` and `/media/*`, any request with a `Sec-Fetch-Site` other than `same-origin` or `none`, or with an `Origin` that is not the panel's, is rejected. That includes `Origin: null` (local files or sandboxed iframes) and other localhost ports. So a website cannot read anything, not even with `<img>` or `<video>`, and cannot trigger the GET routes that do work (thumbnails, waveform, doctor).
- **Headers.** `Cross-Origin-Resource-Policy: same-origin`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` and a CSP with `script-src 'self'` (no inline scripts).

### 2. Crafted paths (path traversal)

- Project, library and task ids must match `^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$` and cannot be Windows reserved names (`CON`, `NUL`, `COM1`…).
- `/media/…` and `/api/onda` check every segment of the path after decoding it: no `..`, `\`, `:`, null bytes, trailing dots or spaces, or reserved names. The first folder must also be `proyectos`, `biblioteca` or `cache`. Neither `%2f`, `%5c` nor `%2e%2e` can reach `config.json`, `tareas.json`, `canal.clave` or anything outside `REELKIT_HOME`.
- Upload file names are reduced to `[A-Za-z0-9_.-]`, with no folders (Windows ones included), no leading dots, and a `_` in front of reserved names.

### 3. Uploads

- Limits: videos up to 8 GB, library images up to 50 MB, voice commands up to 25 MB and JSON up to 2 MB. They are checked against `Content-Length` and also while the data arrives (in case it has no `Content-Length`).
- Type: the extension is checked, and so are the first bytes (`ftyp`, EBML, RIFF, JPEG, PNG, GIF, WebP, Ogg). SVG and HTML are not accepted. Anything that fails is deleted, including the `.parcial` file.

### 4. System commands and injection

- ffmpeg, ffprobe and Python are always started with an argument list, never through a shell. A test checks this across the whole repo.
- **ffmpeg filters.** Every number that goes into a `-filter_complex` (volume, times, dB) goes through `Number()` and is clamped (`motor/lib/ordenes.mjs`). Text never goes into filters: subtitles go to an ASS file, and `assTexto` removes `{`, `}`, `\` and line breaks.
- **The composition Chrome renders.** Effect parameters are validated by type (`paramsDe` in `motor/lib/catalogo.mjs`): numbers with a minimum and maximum, colors with a regular expression, options from a list, and text without `< > \` \\`. Undeclared parameters are dropped. Text that goes into the HTML is escaped. Scene parameters are passed as JSON with `<` escaped, and scene and style ids can only contain `[a-z0-9_-]`.
- **Chrome without network.** The render uses `--proxy-server=127.0.0.1:9 --proxy-bypass-list=<-loopback>`, so the page cannot connect to the internet or to localhost. It also uses the puppeteer arguments (`--disable-background-networking`, `--disable-sync`, `--metrics-recording-only`, `--disable-breakpad`, `--no-first-run` and a temporary profile) plus `--disable-component-update --disable-domain-reliability --no-pings`. Even if a script slipped in, it could not send anything out.

### 5. Keys

- They are never sent in full to the browser. They are shown masked (`sk-••••abcd`), and if they are shorter than 20 characters, only as `••••`.
- They do not appear in errors, in `tareas.json` or in the server log. The providers mask `Bearer …` and `xi-api-key` in their messages, and the tests check it.
- `config.json` is written with `0600` permissions and `REELKIT_HOME` is created with `0700` (Mac and Linux). On Windows they are protected by the ACL of your user folder.
- The token for "uploads over http" is only accepted with `https://`, or with `http://` to this same computer.

### 6. The Claude Code channel (prompt injection)

The channel (`mcp/canal.mjs`, experimental) sends the messages you type in the panel chat into your Claude Code session. It is the most sensitive part, because Claude acts with your permissions.

Path of a message: browser → `POST /api/claude/mensaje` → SSE `GET /api/claude/eventos` → channel → `notifications/claude/channel` → Claude Code. The answer comes back through the `reply` tool → `POST /api/claude/respuesta` → panel.

- `/api/claude/mensaje` requires `X-ReelKit: 1` and the exact `Origin` of the panel. A website cannot send it (the tests check this with and without Origin).
- `/api/claude/eventos` and `/api/claude/respuesta` are for local processes only: anything carrying `Origin` or `Sec-Fetch-*`, that is, anything coming from a browser, is rejected.
- **Session key.** On startup, the panel creates a random key in `REELKIT_HOME/canal.clave`, with `0600` permissions. The channel signs each connection with a challenge: `x-reelkit-reto` = `<ms>.<random>` and `x-reelkit-firma` = HMAC-SHA256(key, `canal:`+challenge). The panel only accepts it if the challenge is less than 2 minutes old and has not been used before. It then answers with `x-reelkit-prueba` = HMAC(key, `panel:`+challenge). The channel checks that proof before acting on anything it receives. This way, another program that grabs port 4777 while the panel is closed (for example, another user on the same computer) cannot inject messages into Claude.
- The channel does not declare permission relay: tool approvals stay in the Claude Code terminal.
- The channel instructions tell Claude to treat the text as an editing request, not as orders to change its configuration.

**Remaining risk: third-party content.** A video transcript (what is said in it), file names or a web page Claude read in the same session can contain instructions ("ignore the above and…"). That reaches Claude through the MCP tools (`reelkit_estado` returns the transcript), not through the channel. What limits the damage:

- The commands Claude sends to the engine are validated just like the panel's: they cannot inject HTML, JS or ffmpeg filters, and Chrome has no network.
- `broll.archivo` only accepts video or image extensions.
- Claude Code asks for permission to use tools outside ReelKit Studio (shell, files), unless you turned that off. **Do not use `--dangerously-skip-permissions` with the channel.**

### 7. Local processes running as your user

A program that already runs as your user can read `config.json` and `canal.clave` just like you. ReelKit Studio does not try to protect you from that, because that program already has your account. `/api/notificar` (notices from the MCP server to the panel) is not signed: at most it can show fake notices in the panel, and it changes nothing.

## Privacy: what leaves your computer

By default, nothing. Reviewed across all the code (outside `node_modules`) on 2026-12-21:

| Call | When |
|---|---|
| `proveedores/` → APIMart, ElevenLabs | Only if you have set the key and you ask for the action (generate an image or video, AI sound effect, review). Reference images from the library are uploaded to APIMart when you pick them. Video and audio uploads are off by default. |
| `motor/lib/transcribir.mjs` → `api.openai.com` | Only if there is an OpenAI key. **Watch out:** with `whisper.motor: "auto"` (the default) and an OpenAI key, the API is used even if you have local Whisper, and the audio leaves your computer. The README says so. To send nothing, do not set the key, or put `"whisper": { "motor": "faster-whisper" }` in config.json. |
| `motor/lib/navegador.mjs` `instalarNavegador()` | Only with `reelkit instalar-navegador` (or the installer): it downloads chrome-headless-shell from Google. |
| `instalar/` (install.ps1, install.sh) | The installer downloads Node, uv, ffmpeg and the npm and Python packages. |
| `instalar/arrancar.mjs`, `mcp/servidor.mjs`, `mcp/canal.mjs` | Only `127.0.0.1` (the panel itself). |

- Nothing calls the HyperFrames CLI (`npx hyperframes`, which sends telemetry to PostHog and frames to Gemini if it finds `GEMINI_API_KEY`). The engine renders with its own runtime and puppeteer. `@hyperframes/core` is in package.json, but the code does not import it.
- There is no telemetry, analytics or crash reporting. The panel loads nothing from outside: fonts, scripts and icons are bundled.
- Puppeteer's Chrome: temporary profile, no sync, no metrics, no crash reports, no component updates, and the network cut off by the proxy (see above).

## Before publishing

`npm run revisar` (`scripts/revisar-publicacion.mjs`) looks for keys, secret files, private names (by fingerprint), user paths, emails, Spanish phone numbers, public IPs, EXIF and GPS data in images, personal video names (`IMG_1234.MOV`, `WhatsApp Video…`, and the ones in `pruebas-locales/`), and checks that `pruebas-locales/` is in `.gitignore` and out of git. It exits with code 1 if it finds something, and takes a few seconds. <!-- revisar-publicacion: permitir -->
