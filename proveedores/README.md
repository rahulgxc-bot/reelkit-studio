# Proveedores de IA (opcionales)

ReelKit funciona entero sin esto. Si pones una clave en el panel (se guarda en `REELKIT_HOME/config.json`, nunca en el repo), se activan:

- **ElevenLabs** (`elevenlabs.mjs`): efectos de sonido a partir de un texto. Con caché, así que lo mismo no se paga dos veces. ⚠️ Con su plan gratis no se puede usar en contenido comercial y si lo publicas tienes que poner "elevenlabs.io" o "11.ai" en el título (`AVISO_LICENCIA`).
- **APIMart** (`apimart.mjs` + `catalogo.mjs`): imágenes (Nano Banana Pro, Seedream 5.5, GPT Image) y vídeo (Seedance 2.5 con borrador barato, MAGI-2). Usa una cola que sobrevive a cerrar el panel (`REELKIT_HOME/tareas.json`).
- **Recetas** (`recetas/`): generan prompts que funcionan (foto realista CTLT, casting de caras, hoja de personaje, vídeo con historia, b-roll animado).
- **Revisión a ciegas** (`revision.mjs`): un modelo de visión describe la imagen sin ver la referencia y el código lo compara con los rasgos guardados. Un solo reintento.

## Probado con dinero de verdad (22/12/2026)

| Qué | Modelo | Coste real | Tiempo |
| --- | --- | --- | --- |
| Efecto de sonido de 2 s | ElevenLabs `eleven_text_to_sound_v2` | 20 créditos (cabecera `character-cost`) | 2 s |
| Efecto con duración automática | ElevenLabs | 50 créditos | 2 s |
| Imagen 9:16 1K (`foto-realista`) | GPT Image 2 | 0,0085 $ | ~25 s en APIMart |
| Imagen 9:16 2K (botón del panel) | GPT Image 2 | 0,015 $ | ~2 min con descarga |
| Revisión a ciegas | gpt-6-luna (`/v1/responses`) | ~0,0002 $ | 7 s con URL, 36 s en base64 |
| Revisión a ciegas | claude-sonnet-4-6 (`/v1/messages`) | ~0,006 $ | 11 s |
| Vídeo 4 s 480p borrador, primer fotograma (`broll-animado`) | Seedance 2.5 | 0,38739 $ | 136 s |

- ElevenLabs cobra **10 créditos por segundo** (duración fijada) y **50** en automática: 4 veces menos de lo que dice su documentación (40 y 200). `generarSfxIADetalle` devuelve lo cobrado de verdad en `coste.creditosReales`.
- La revisión sube primero la imagen a APIMart (se reutiliza para el vídeo) y solo usa base64 si la subida falla. Para no subirla: `"revision": { "subir": false }`.
- Los precios del catálogo cuadran con lo cobrado (el vídeo cobra los segundos reales que salen, 4,04 s).

## Probar sin gastar

```bash
REELKIT_SIMULADO=1 node --test "proveedores/*.test.mjs"
```

`REELKIT_SIMULADO=1` imita APIMart y ElevenLabs sin red: devuelve PNG, MP4 y MP3 válidos. En el prompt puedes poner `[fallar]`, `[colgar]` o `[moderar]` para ver los casos raros.

## Ajustes opcionales en `config.json`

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

`subidas.modo` sirve para los vídeos y audios de referencia, que necesitan una URL pública:
- `"desactivado"`: es lo que viene por defecto.
- `"apimart"`: los sube a APIMart, donde quedan públicos 3 días.
- `"http"`: los manda a tu propio receptor, con `url` y `token`; tiene que responder `{ "url": "https://…" }`.

Las imágenes se suben siempre a APIMart.

## Añadir una receta

Copia `recetas/foto-realista.mjs`, cambia el `id` y escribe tu `construir(campos)`. Tiene que devolver `{ prompt, modeloRecomendado, parametros, costeAprox }`. El índice la carga sola y el panel la muestra. Añade un test en `recetas.test.mjs`.

## Añadir un modelo

Copia una entrada de `catalogo.mjs`. Necesitas el `model` de la API, los campos con sus opciones y una función `precio(valores)` aproximada.
