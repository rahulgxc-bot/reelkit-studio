---
name: reelkit
description: 'Edit reels, Shorts and TikToks locally with ReelKit Studio (MCP tools reelkit_*): create a project from videos, remove silences, add subtitles, pick one of 3 styles, add zooms, effects, sounds, scenes and music at exact seconds, cut, raise or lower volume, look at frames and export at 1080x1920. Use it when the user wants to edit or assemble a vertical video or asks for changes like "at second 12 add a zoom", "cut from 30 to 35", "make it more dynamic" or "turn the music down". Also in Spanish / también en español: edita mi reel, "en el segundo 12 pon un zoom", "corta del 30 al 35", "hazlo más dinámico", "baja la música".'
---

# Edit reels with ReelKit Studio

Everything happens on the user's computer. The panel (http://127.0.0.1:4777) shows every change live, and everything can be undone. Answer in the user's language.

## Flow
1. **Project**: `reelkit_crear_proyecto` with the video paths (in order) and the script if there is one. If it already exists, `reelkit_listar_proyectos` + `reelkit_abrir_proyecto`.
2. **Process**: `reelkit_procesar` (silences, 9:16, local Whisper, one plan and one preview per style). It takes minutes.
3. **Styles**: show the 3 (limpio, viral, animado). Look at a couple of frames of each with `reelkit_fotograma estilo=…`, describe each in one line and let the user choose. Then `reelkit_elegir_estilo`.
4. **Edit**: `reelkit_estado` to see the transcript and the events with their times, and `reelkit_aplicar_orden` with concrete commands. Times are ALWAYS seconds of the final video. After a cut, later times shift, so send cuts from last to first or read the state again.
5. **Check**: `reelkit_fotograma` at the seconds you touched. Make sure the subtitles do not cover the face, the text is readable and the effect is where it should be. If something is wrong, `reelkit_deshacer` and try something else.
6. **Export**: `reelkit_render`. Give the user the path of the mp4.

Processing, previews and exporting take minutes. If a tool says it "keeps running in the background", do not start it again: tell the user and check `reelkit_estado` every minute. Meanwhile, `reelkit_fotograma fuente="base"` shows the video without effects right away.

Catalogs: `reelkit_listar_efectos` (effects, sounds, music, subtitles), `reelkit_listar_escenas` and `reelkit_listar_estilos`. Only use ids that appear there. If something fails because of the install, use `reelkit_doctor`.

## What makes a good reel
- The voice starts at frame 0, with no title. The chest-level hook has 3 to 5 words and comes in with a scale punch (from 1.35 to 1).
- Subtitles of 1 to 3 words (usually 2), bold white with an outline, at 70 % of the height (at 47 % if the face is low) and keywords in color.
- Pace: a visual change every 0.4-1 s in the montage parts. No dead pauses.
- Audio: music 17-18 dB below the voice and faded out gradually at the end, never abruptly. Sfx at 30 %, only on the hook and on about 8 key moments.
- Avoid epic music, loud risers, decorations that do not match what is being said, and covering the face while the person talks.

## From a vague request to commands
Read the transcript first and look for the moments that justify the change. Then apply commands and sum up in one line what you added and at which seconds.
- **"More dynamic"**: zooms from 1.1 to 1.2 on the strong sentences every 2-4 s, a `whip` or `flash` on topic changes, `whoosh` sfx on 2-3 of them, and cut the filler words.
- **"Calmer" or "cleaner"**: remove flashes and most of the sfx (`quitar` by id), keep soft zooms (1.05-1.08) and lower the music 2-3 dB.
- **"More hook"**: a 3-5 word hook with the strongest part of the first sentence at t=0, `palabra-gigante` on the key idea, and cut the intro if it takes too long to get to the point.
- **"Shorter"** or **"make it 30 s"**: cut repetitions, extra examples and long goodbyes. Never cut the hook or the call to action.
- **"I can't hear it" or "the music is annoying"**: `volumen` of the `voz` track +2/+3 dB or of the `musica` track −3 dB (or only in that stretch, with desde/hasta).
- **"Show something when I talk about X"**: find the second of X in the transcript and add a 3-5 s `escena` in `tarjeta` mode (it does not cover the face) with the scene that tells it best.

If the request is ambiguous and the change is big (deleting a lot, changing style), ask first. If it is small, do it and say how to undo it.
