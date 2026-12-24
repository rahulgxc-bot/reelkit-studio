# AI providers (optional)

ReelKit works fully without this. If you add a key in the panel (it is stored in `REELKIT_HOME/config.json`, never in the repo), these turn on:

- **ElevenLabs** (`elevenlabs.mjs`): sound effects from a text prompt. Cached, so you never pay twice for the same thing. ⚠️ On the free plan it cannot be used in commercial content, and if you publish it you must put "elevenlabs.io" or "11.ai" in the title (`AVISO_LICENCIA`).
- **APIMart** (`apimart.mjs` + `catalogo.mjs`): images (Nano Banana Pro, Seedream 5.5, GPT Image) and video (Seedance 2.5 with a cheap draft mode, MAGI-2). It uses a queue that survives closing the panel (`REELKIT_HOME/tareas.json`).
- **Recipes** (`recetas/`): they build prompts that work (CTLT realistic photo, face casting, character sheet, story video, animated b-roll).
- **Blind review** (`revision.mjs`): a vision model describes the image without seeing the reference, and the code compares it with the saved traits. One retry only.

## Tested with real money (2026-12-22)

| What | Model | Real cost | Time |
| --- | --- | --- | --- |
| 2 s sound effect | ElevenLabs `eleven_text_to_sound_v2` | 20 credits (`character-cost` header) | 2 s |
| Effect with automatic duration | ElevenLabs | 50 credits | 2 s |
| 9:16 1K image (`foto-realista`) | GPT Image 2 | $0.0085 | ~25 s on APIMart |
| 9:16 2K image (panel button) | GPT Image 2 | $0.015 | ~2 min including download |
| Blind review | gpt-6-luna (`/v1/responses`) | ~$0.0002 | 7 s with URL, 36 s with base64 |
| Blind review | claude-sonnet-4-6 (`/v1/messages`) | ~$0.006 | 11 s |
| 4 s 480p draft video, first frame (`broll-animado`) | Seedance 2.5 | $0.38739 | 136 s |

- ElevenLabs charges **10 credits per second** (fixed duration) and **50** on automatic: 4 times less than its documentation says (40 and 200). `generarSfxIADetalle` returns what was really charged in `coste.creditosReales`.
- The review first uploads the image to APIMart (it is reused for the video) and only falls back to base64 if the upload fails. To skip the upload: `"revision": { "subir": false }`.
- Catalog prices match what was charged (video is billed for the real seconds produced, 4.04 s).

## Try it without spending

```bash
REELKIT_SIMULADO=1 node --test "proveedores/*.test.mjs"
```

`REELKIT_SIMULADO=1` fakes APIMart and ElevenLabs with no network: it returns valid PNG, MP4 and MP3 files. Put `[fallar]`, `[colgar]` or `[moderar]` in the prompt to see the edge cases (fail, hang, moderation).

## Optional settings in `config.json`

```json
{
  "claves": { "elevenlabs": "…", "apimart": "…" },
  "proveedores": {
    "apimart":   { "limitePorTarea": 3 },
    "elevenlabs": { "modelo": "eleven_text_to_sound_v2" },
    "subidas":   { "modo": "desactivado" },
    "revision":  { "formato": "responses", "modelo": "gpt-6-luna", "subir": true }
  }
}
```

`subidas.modo` is for reference videos and audio, which need a public URL:
- `"desactivado"`: off. This is the default.
- `"apimart"`: uploads them to APIMart, where they stay public for 3 days.
- `"http"`: sends them to your own receiver, with `url` and `token`; it must answer `{ "url": "https://…" }`.

Images are always uploaded to APIMart.

## Add a recipe

Copy `recetas/foto-realista.mjs`, change the `id` and write your `construir(campos)`. It must return `{ prompt, modeloRecomendado, parametros, costeAprox }`. The index loads it automatically and the panel shows it. Add a test in `recetas.test.mjs`.

## Add a model

Copy an entry from `catalogo.mjs`. You need the API `model`, the fields with their options and an approximate `precio(valores)` function.
