# Contributing to ReelKit Studio

Thanks for helping. Most contributions are **one new file**: a caption style, an effect, a scene, a sound or a translation. Copy an existing one, change it, test it, open a PR. Your name goes into the [gallery](docs/GALERIA.md) and the Contributors list in the README.

> Puedes escribir issues y PRs en español o en inglés. The code and field names are in Spanish (the project started in Spanish); the glossary below covers what you need.

**Glossary**: `nombre` = name · `description` = description in English (the gallery shows it) · `descripcion` = description in Spanish (optional) · `autor` = author (your GitHub username) · `estilo` = style · `efecto` = effect · `escena` = scene · `subtitulos` = captions · `params` = options · `defecto` = default value · `t` / `dur` = start time / duration in seconds.

## Setup (5 minutes)

```sh
git clone https://github.com/thedestructorrrr/reelkit-studio reelkit && cd reelkit
npm install
npm run doctor        # tells you if FFmpeg, Chrome/Edge or Whisper are missing
npm test              # all tests with node --test
```

You also need a short test video: record 10–20 seconds of yourself talking with your phone and put it in `pruebas-locales/` (that folder is git-ignored and never uploaded).

```sh
node motor/cli.mjs editar pruebas-locales/clip.mp4 --estilo limpio   # prints a project id
```

## Create a caption style in 10 minutes

A caption style is two files in `estilos/subtitulos/`: a JSON with the settings and a CSS with the look.

1. Copy both files of the closest style, using your style id in lowercase with hyphens:
   ```sh
   cp estilos/subtitulos/dos-palabras-blanco.json estilos/subtitulos/my-style.json
   cp estilos/subtitulos/dos-palabras-blanco.css  estilos/subtitulos/my-style.css
   ```
2. In the JSON, change `id` (same as the file name), `nombre`, `description` (one short line in English; `descripcion` in Spanish is optional), and add `"autor": "your-github-user"`. Options:
   - `palabrasMax`: 1 to 3 words on screen at once
   - `maxCaracteres`: max letters per group
   - `mayusculas`: `true` for UPPERCASE
   - `animacion`: `pop`, `pop-palabra`, `karaoke`, `caja` or `fundido` (fade)
   - `colorClave` / `colorActiva`: a color like `"#FFD84D"` or `"acento"` (the accent color of the reel style)
3. In the CSS, style these classes: `.rk-sub` (the group), `.rk-pal` (each word), `.rk-pal.clave` (keywords), `.rk-pal.activa` (the word being spoken). Variables: `--rk-acento`, `--rk-clave`, `--rk-activa`. Fonts available: `'RK Sans'` (Montserrat, weights 100–900) and `'RK Display'` (Bebas Neue). Use sizes that read well on a phone (80–110 px on a 1080×1920 canvas).
4. Try it on your project and render a quick preview:
   ```sh
   node motor/cli.mjs orden <id> '{"tipo":"subtitulos","params":{"estilo":"my-style"}}'
   node motor/cli.mjs previa <id>
   ```
   Or open the panel (`npm run panel`) and pick it in the editor.
5. Run `npm run galeria` and `npm run revisar`, then open the PR with a screenshot or a short GIF.

## Create an effect

An effect is one file in `efectos/` that exports `{ id, nombre, description, descripcion, autor, capa, durPorDefecto, params, html(evento, ctx) }`.

1. Copy the closest one: `efectos/flash.js` (overlay on top of the video) or `efectos/zoom.js` (moves the camera, `capa: 'camara'`).
2. Change `id` (same as the file name), `nombre`, `description` (English; `descripcion` in Spanish is optional), `autor`, and the `params` users can tweak (`tipo`: `numero`, `color` or `opcion`, with `defecto`).
3. `html(e, ctx)` returns `{ html?, css?, js? }`:
   - `html`: what is drawn over the video inside `ctx.sel`, visible from `e.t` to `e.t + e.dur`
   - `css`: prefix your classes with `ctx.id` so they don't clash
   - `js`: GSAP tweens on `tl`, the reel timeline in seconds. Use `immediateRender: false`
   - with `capa: 'camara'`, animate `ctx.cam` to move or scale the video itself
4. Rules: everything depends on time `t`. No `Math.random()`, `Date` or `setTimeout`, or the render will flicker.
5. Test it:
   ```sh
   node motor/cli.mjs orden <id> '{"tipo":"efecto","t":2,"nombre":"my-effect"}'
   node motor/cli.mjs previa <id>
   ```
6. `npm test`, `npm run galeria`, `npm run revisar`, PR with a GIF.

## Create a scene

Scenes are animated drawings (growth chart, calendar, steps…) that work in all 6 drawing styles automatically.

1. `cp escenas/escenas/_plantilla.js escenas/escenas/my-scene.js`. The template explains every helper in its header.
2. Change `'mi-escena'` to `'my-scene'`, fill in `nombre`, `description` (English; `descripcion` in Spanish is optional), `autor` and `params`, and draw in `dibujar(api, t, p)` with `api.mancha`, `api.trazo`, `api.arco`, `api.texto` and `api.rotulo`, colors from `api.pal` and sizes relative to `api.zona.s`.
3. Look at it in every style without rendering a video:
   ```sh
   node escenas/galeria.mjs my-scene
   ```
   Open `pruebas-locales/escenas/my-scene.png`. The script also checks that the same `t` always draws the same frame.
4. `npm run galeria`, `npm run revisar`, PR with the PNG.

## Add a language to the panel

A language is **one file**: `i18n/<code>.json`, where `<code>` is the two-letter ISO 639-1 code in lowercase (`de`, `ja`, `pt`…). There is no list to update: the panel finds every file in `i18n/` and shows it in Settings → Panel language with its own name (Deutsch, 日本語…).

1. `cp i18n/en.json i18n/de.json` (English is the easiest to translate from; `i18n/es.json` is the original and has the same keys).
2. Change `"idioma": "en"` to `"idioma": "de"`.
3. Translate the **values**, never the keys. Keep placeholders like `{n}`, `{nombre}` or `{pct}` exactly as they are, keep arrays with the same number of items, and leave product names (ReelKit Studio, Claude Code, OpenAI, ElevenLabs, APIMart) as they are. Machine translation is fine as a first draft if you read it through.
4. `node --test panel/pruebas/i18n.test.mjs` lists any missing or extra key and any broken placeholder.
5. `npm run panel`, open **Settings**, pick your language and take a screenshot for the PR.

Typed commands ("zoom at 12") are understood in English and Spanish; with the panel in another language, the replies of the command box come from the `ordenes` section of your file, so translate it too. Texts from the engine and the AI providers fall back to English.

## Other good contributions

- **Sound effects and music genres**: they are synthesized in `sonido/sfx.mjs` (`SFX`) and `sonido/musica.mjs` (`GENEROS`); give each one a `nombre` and an English `description`. No samples or third-party audio files, ever.
- **Reel styles**: `estilos/limpio.json`, `viral.json` and `animado.json` decide how often to zoom, which effects to use and which music.

Ready-to-pick tasks, each under an hour: [good first issues](https://github.com/thedestructorrrr/reelkit-studio/labels/good%20first%20issue). Comment "I'll take it" and it gets assigned to you.

### One good first issue per person

Good first issues are kept for people making their **first** contribution here, so please take just one. That way there is room for everyone who is starting out, and the next newcomer still finds something easy waiting for them. Once your first PR is merged, you are very welcome to take any other issue (`help wanted`, `idea`, bugs…) or to propose your own: no limits there.

## Rules for every PR

- One idea per PR. Small is better.
- `npm test` and `npm run revisar` pass (CI runs both). `revisar` blocks API keys, personal paths and audio/video files.
- No assets you don't have the right to share: no music, sound effects, images or fonts from other people unless their license allows redistribution (fonts: SIL OFL, with its `OFL.txt`).
- Node 20+, ES modules (`.mjs` or `export default`), no new dependencies without asking in an issue first.
- New panel text goes in `i18n/es.json` and `i18n/en.json`. Every other `i18n/*.json` needs the same keys (the test checks it): if you don't speak that language, put the English text there.
- Add `autor` with your GitHub username to anything you create, and a short English `description` (`descripcion` in Spanish is optional). `npm test` fails if a piece in the gallery has no `description`.

By contributing you agree that your work is published under the [MIT license](LICENSE) and that you follow the [Code of Conduct](CODE_OF_CONDUCT.md).
