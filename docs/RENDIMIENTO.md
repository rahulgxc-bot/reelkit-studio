# Rendimiento: Whisper en CPU

Medido el 22/12/2026 en un PC de 6 núcleos (12 hilos), sin GPU, con faster-whisper 1.2.1 (int8) y un vídeo de
42 s en español (105 palabras). «Transcribir» es solo la transcripción; «total» es lo que tarda el motor de verdad
(extraer el audio, arrancar Python, cargar el modelo y transcribir).

## Opciones probadas (modelo ya cargado)

| Configuración | Transcribir | Palabras distintas* | Inicio de palabra, p95 / máx.* |
|---|---|---|---|
| small, beam 5, int8, 4 hilos (lo de antes) | 15,8 s | — | — |
| small, beam 5, **float32** | 19,6 s | 0 | 20 / 40 ms |
| small, beam 5, 6 hilos | 14,7 s | 0 | 0 / 0 ms |
| small, beam 5, 12 hilos | 19,9 s | 0 | 0 / 0 ms |
| small, beam 5, vad_filter | 14,0 s | 1 | 20 / 80 ms |
| small, beam 3, 6 hilos | 12,8 s | 0 | 20 / 520 ms |
| small, beam 1, 6 hilos | 11,0 s | 1 | 60 / 500 ms |
| small, beam 1, num_workers 2 | 12,8 s | 1 | 60 / 500 ms |
| **small, beam 1, por lotes (VAD, batch 8), 6 hilos** | **9,7 s** | **0** | 40 / 500 ms |
| base, beam 5 | 7,1 s | 8 | 380 / 680 ms |
| base, beam 1, 6 hilos | 4,0 s | 8 | 200 / 600 ms |
| medium, beam 5, 6 hilos | 41,8 s | 3 | 300 / 580 ms |

\* Contra lo de antes (small, beam 5). Las diferencias de tiempo de hasta 0,5 s van en los dos sentidos (en unas
palabras el beam 5 pega el inicio al final de la palabra anterior). Para no depender de una referencia, se midió
también cuánto silencio hay al principio de cada palabra según la energía del audio: 20 ms de media con lo de antes,
21 ms con «equilibrada»; 5 palabras con más de 150 ms en los dos casos. Es decir, los tiempos no empeoran.

- `int8` ya era lo que se usaba en CPU; `float32` es más lento y da lo mismo.
- Más hilos no es mejor: con los 12 hilos lógicos va más lento que con los 6 núcleos físicos.
- `num_workers` solo sirve para transcribir varios archivos a la vez; con uno, no ayuda.
- `base` es 3-4 veces más rápido, pero se equivoca en nombres propios y alguna frase («con IA» → «confía»).
- `medium` tarda casi 3 veces más y no mejora los tiempos por palabra.

## Perfiles (`config.json` → `whisper.calidad`, o Ajustes en el panel)

| Calidad | Qué es | Total (motor, 42 s de vídeo) |
|---|---|---|
| `rapida` | base, beam 1, por lotes con VAD | 8,3-9,0 s |
| `equilibrada` (por defecto) | small, beam 1, por lotes con VAD | 17,5-18,4 s |
| `maxima` | small, beam 5, secuencial (la de antes) | 22,3-22,9 s |
| antes de este cambio | small, beam 5, 4 hilos | 24,1-24,7 s |

Los hilos son los núcleos físicos (hasta 8); se pueden fijar con `whisper.hilos`. `whisper.modelo` sigue valiendo
para forzar un modelo. Las órdenes de voz usan siempre `rapida` con `whisper.modeloRapido` (base).

Los 94 s que se vieron en una prueba anterior para este mismo vídeo fueron con la CPU ocupada por otros renders.

## Idioma

El `idioma` de arriba del `config.json` es el de la interfaz del panel. El del audio va en `whisper.idioma`
(`auto` por defecto). Antes eran el mismo campo: con el panel en inglés, Whisper transcribía en inglés un vídeo en
español.
