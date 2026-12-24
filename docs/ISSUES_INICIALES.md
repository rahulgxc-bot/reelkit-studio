# Good first issues (ready to create)

20 tasks for first-time contributors. Each one touches one or two files and should take **less than an hour** for someone who has done the 5-minute setup in [CONTRIBUTING.md](../CONTRIBUTING.md).

**These are open as issues:** https://github.com/thedestructorrrr/reelkit-studio/labels/good%20first%20issue (pick one there and comment). #5 (English) and #20 (Space to play) are already done; #9 now extends the existing test in `panel/pruebas/i18n.test.mjs`.

**One good first issue per person.** They are kept for first-time contributors so there is room for everyone who is starting out; after the first merged PR, any other issue is open to you.

## Second round (GitHub issues #20–#42)

Translations no longer need code: a language is just `i18n/<code>.json` (see "Add a language to the panel" in [CONTRIBUTING.md](../CONTRIBUTING.md)). The steps of #5–#7 were rewritten to match.

- Translations `[i18n]`: German #20, Dutch #21, Polish #22, Turkish #23, Indonesian #24, Hindi #25, Japanese #26, Korean #27, Russian #28, Catalan #29, Ukrainian #30, Vietnamese #31.
- Caption styles `[subtitulos]`: "Classic yellow" #32, "Gradient pop" #33.
- Effects `[efectos]`: "letterbox bars" #34, "black and white" #35, "progress bar" #36.
- Scenes `[escenas]`: "progress ring" #37, "star rating" #38.
- Sound `[sonido]`: "coin" #39, "heartbeat" #40, music genres "hip hop" #41 and "piano" #42 (both replace an alias to `lofi` in `motor/lib/gustos.mjs`).

Common "done when" for every issue, add it at the end of each body:

> **Done when** `npm test` and `npm run revisar` pass, `npm run galeria` has been run if you added a style, effect, scene or sound, the new file has `"autor": "<your GitHub user>"`, and the PR includes a screenshot or GIF.

---

## Caption styles `[subtitulos]`

### 1. Caption style: "Neon outline"

**Context**: captions are a JSON + CSS pair in `estilos/subtitulos/`. We want a dark-friendly style: white text with a colored glowing outline.
**Files**: `estilos/subtitulos/neon-contorno.json`, `estilos/subtitulos/neon-contorno.css` (new).
**Steps**:
1. Copy `dos-palabras-blanco.json/.css` to `neon-contorno.json/.css`.
2. JSON: `id: "neon-contorno"`, `palabrasMax: 2`, `animacion: "pop"`, `colorClave: "acento"`.
3. CSS: `.rk-pal` white, no black stroke, `text-shadow` with 3 layers of `var(--rk-acento)` (0 0 8px, 0 0 24px, 0 0 48px).
4. Test with `node motor/cli.mjs orden <id> '{"tipo":"subtitulos","params":{"estilo":"neon-contorno"}}'` and `node motor/cli.mjs previa <id>`.

**Done when**: readable on a bright and on a dark background (attach both frames).

### 2. Caption style: "One big word"

**Context**: one word at a time, very large, for fast-paced reels.
**Files**: `estilos/subtitulos/una-palabra-grande.json/.css` (new).
**Steps**: copy `pop-viral`; set `palabrasMax: 1`, `maxCaracteres: 12`, `animacion: "pop-palabra"`; in CSS use `font-family: 'RK Display'` at 150–170 px with a 10 px black stroke.
**Done when**: a 12-letter word fits in the 1080 px width with margin (attach a frame with a long word).

### 3. Caption style: "Typewriter box"

**Context**: words on a white box with black monospaced-looking text, like a label maker.
**Files**: `estilos/subtitulos/etiqueta.json/.css` (new).
**Steps**: copy `caja-color`; `animacion: "caja"`, `mayusculas: false`; CSS: `.rk-caja` white with 6 px radius, text `#111`, `letter-spacing: 0.02em`, `font-weight: 700`.
**Done when**: the box hugs each word with even padding (attach a frame).

### 4. Caption style: "Lowercase soft"

**Context**: many creators prefer calm, lowercase captions with a soft shadow instead of a hard outline.
**Files**: `estilos/subtitulos/suave-minusculas.json/.css` (new).
**Steps**: copy `dos-palabras-blanco`; `mayusculas: false`, `palabrasMax: 3`; CSS: weight 700, 72 px, no `-webkit-text-stroke`, `text-shadow: 0 4px 18px rgba(0,0,0,.55)`; keywords in `var(--rk-clave)`.
**Done when**: three-word groups stay on one or two lines (attach a frame).

---

## Panel translations `[i18n]`

All panel text lives in `i18n/es.json`. The panel loads it with `cargarTextos(idioma)` in `panel/public/js/ui.js`. Every `i18n/<code>.json` is offered in Settings automatically (no list to edit).

### 5. Translate the panel to English

**Files**: `i18n/en.json` (new).
**Steps**: copy `i18n/es.json` to `i18n/en.json`; change `"idioma"` to `"en"`; translate the **values** only, never the keys; keep placeholders like `{n}` or `{nombre}` exactly as they are.
**Done when**: `node -e "JSON.parse(require('fs').readFileSync('i18n/en.json','utf8'))"` works and the keys are identical to `es.json` (paste the output of the key check from issue #9 once it exists, or compare by hand).

### 6. Translate the panel to Portuguese (pt)

Same as #5 with `i18n/pt.json`. Use Brazilian Portuguese unless you prefer European; say which in the PR.

### 7. Translate the panel to French (fr)

Same as #5 with `i18n/fr.json`.

### 8. Translate the panel to Italian (it)

Same as #5 with `i18n/it.json`.

### 9. Test that every translation has the same keys as Spanish

**Context**: when someone adds a new text to `es.json`, the other languages silently miss it.
**Files**: `i18n/i18n.test.mjs` (new).
**Steps**: with `node:test`, read `i18n/es.json` and every other `i18n/*.json`, flatten nested keys (`"editor.deshacer"`), and assert that each file has exactly the same set of keys. Print the missing and extra keys in the failure message.
**Done when**: `npm test` runs it, and it fails if you delete a key from a copy (show that in the PR).

---

## Effects `[efectos]`

Effects are single files in `efectos/`. Read the header of `efectos/zoom.js` first.

### 10. Effect: "glitch"

**Context**: a short RGB-split glitch for transitions.
**Files**: `efectos/glitch.js` (new).
**Steps**: copy `efectos/sacudida.js` (it uses `capa: 'camara'`); with GSAP on `ctx.cam`, during `dur` (default 0.3 s) alternate 6 steps of `x` offsets (±12 px) and `filter: 'hue-rotate(…) saturate(…)'`, ending at the original values. Use fixed offsets from an array, no `Math.random()`.
**Done when**: preview shows the glitch at the given `t` and the video is back to normal afterwards.

### 11. Effect: "blur-in"

**Context**: the video starts blurred and comes into focus. Nice for the first second.
**Files**: `efectos/blur-in.js` (new).
**Steps**: copy `efectos/zoom.js`; `capa: 'camara'`; param `desenfoque` (numero, default 18, min 2, max 40); `tl.fromTo(ctx.cam, { filter: 'blur(Npx)' }, { filter: 'blur(0px)', duration: dur, ease: 'power2.out', immediateRender: false }, t)`.
**Done when**: preview at `t: 0` starts blurred and is sharp after `dur`.

### 12. Effect: "vignette pulse"

**Files**: `efectos/vineta.js` (new).
**Steps**: copy `efectos/flash.js` (overlay); draw a full-frame `div` with `radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,.7))` and animate its opacity 0 → 1 → 0 over `dur`. Param `intensidad`.
**Done when**: the edges darken and recover without touching the center (attach a frame).

### 13. Effect: "underline the keyword"

**Context**: a hand-drawn line that draws itself under the captions area, to stress a word.
**Files**: `efectos/subrayado.js` (new).
**Steps**: copy `efectos/flash.js`; draw an inline SVG path at 74 % of the height (captions are at 70 %); animate `strokeDashoffset` from the path length to 0 in 0.35 s; param `color` (default `#FFD84D`).
**Done when**: the line draws left to right and stays until the end of `dur`.

---

## Scenes `[escenas]`

Scenes are drawn with the helpers explained in `escenas/escenas/_plantilla.js`. Check them with `node escenas/galeria.mjs <id>`.

### 14. Scene: "checklist"

**Context**: three to five items that get ticked one by one. Different from `pasos` (no numbers, no connecting line).
**Files**: `escenas/escenas/checklist.js` (new).
**Steps**: copy `_plantilla.js`; params `{ items: ['Idea', 'Record', 'Edit'], titulo: 'Today' }`; each item enters at `0.3 + i * 0.5` s with `ease.back`, and its tick draws with `api.trazo` 0.3 s later.
**Done when**: `node escenas/galeria.mjs checklist` renders in all 6 styles and passes the determinism check.

### 15. Scene: "versus"

**Context**: two options side by side with a "VS" in the middle, for comparisons.
**Files**: `escenas/escenas/versus.js` (new).
**Steps**: params `{ izquierda: 'Before', derecha: 'After' }`; two `api.mancha` cards slide in from each side; a circle with "VS" pops in the middle at 0.6 s; use `api.pal.rojo` and `api.pal.verde`.
**Done when**: readable in `tarjeta` and `completa` modes (`--modo completa`), both PNGs attached.

### 16. Scene: "countdown 3-2-1"

**Files**: `escenas/escenas/cuenta-atras.js` (new).
**Steps**: params `{ desde: 3 }`; each number takes 1/`desde` of the time; scale from 1.4 to 1 with `ease.out` and fade; a ring (`api.arco`) empties around it.
**Done when**: at `t` = 0.1, 1.1 and 2.1 the numbers 3, 2 and 1 show (attach the sheet).

---

## Sound `[sonido]`

Everything is synthesized in code; no samples. See the header of `sonido/sfx.mjs`.

### 17. Sound effect: "camera shutter"

**Files**: `sonido/sfx.mjs` (add one entry to `SFX`).
**Steps**: add `obturador: { nombre: 'Camera shutter', dur: 0.18, ancla: 0, autor: '<you>', hacer(n, d, r) { … } }`: two very short bursts of band-passed noise (`SVF` around 3–5 kHz) 60 ms apart, each with a fast exponential decay.
**Done when**: `node -e "import('./sonido/index.mjs').then(m=>m.generarSfx('obturador')).then(console.log)"` writes a WAV that sounds like a click-clack (attach the WAV converted to a short video or describe it), and `listarSfx()` includes it.

### 18. Sound effect: "soft swipe up"

**Files**: `sonido/sfx.mjs`.
**Steps**: like `swoosh` but with the filter going up (700 Hz → 5 kHz) over 0.35 s and lower volume, `ancla: 0.6`.
**Done when**: same check as #17 with `deslizar-arriba`.

### 19. Music genre: "synthwave"

**Context**: genres live in `GENEROS` in `sonido/musica.mjs`, each with `nombre`, `description` (English), `descripcion`, `bpm`, `progresiones`, `master` and `componer()`.
**Files**: `sonido/musica.mjs`.
**Steps**: copy the `chill` entry as `synthwave`; `bpm: 100`; progressions in minor (`['Am', 'F', 'C', 'G']`); kick on every beat, snare on 2 and 4 with long reverb, a bass line in eighth notes on the root. Keep it quiet: it plays under a voice.
**Done when**: `node -e "import('./sonido/index.mjs').then(m=>m.generarMusica({genero:'synthwave',duracion:20})).then(r=>console.log(r.wav))"` produces 20 s of music, and `listarGeneros()` includes it.

---

## Panel `[panel]`

### 20. Keyboard shortcut: Space to play/pause the preview

**Context**: in the editor, people expect Space to play or pause the video.
**Files**: the editor screen in `panel/public/js/editor/` (find the `<video>` element of the preview).
**Steps**: add a `keydown` listener while the editor is open: on `Space`, if the focus is not in an `input`, `textarea` or `[contenteditable]`, call `preventDefault()` and toggle `video.paused ? video.play() : video.pause()`. Remove the listener when leaving the editor. Add the shortcut to the help text in `i18n/es.json`.
**Done when**: Space toggles playback, typing a space in the command box still works, and there is a GIF in the PR.
