# Performance: Whisper on CPU

Measured on 2026-12-22 on a 6-core (12-thread) PC, no GPU, with faster-whisper 1.2.1 (int8) and a 42 s video
in Spanish (105 words). "Transcribe" is the transcription alone; "total" is what the engine really takes
(extract the audio, start Python, load the model and transcribe).

## Options tested (model already loaded)

| Configuration | Transcribe | Different words* | Word start, p95 / max* |
|---|---|---|---|
| small, beam 5, int8, 4 threads (the old default) | 15.8 s | — | — |
| small, beam 5, **float32** | 19.6 s | 0 | 20 / 40 ms |
| small, beam 5, 6 threads | 14.7 s | 0 | 0 / 0 ms |
| small, beam 5, 12 threads | 19.9 s | 0 | 0 / 0 ms |
| small, beam 5, vad_filter | 14.0 s | 1 | 20 / 80 ms |
| small, beam 3, 6 threads | 12.8 s | 0 | 20 / 520 ms |
| small, beam 1, 6 threads | 11.0 s | 1 | 60 / 500 ms |
| small, beam 1, num_workers 2 | 12.8 s | 1 | 60 / 500 ms |
| **small, beam 1, batched (VAD, batch 8), 6 threads** | **9.7 s** | **0** | 40 / 500 ms |
| base, beam 5 | 7.1 s | 8 | 380 / 680 ms |
| base, beam 1, 6 threads | 4.0 s | 8 | 200 / 600 ms |
| medium, beam 5, 6 threads | 41.8 s | 3 | 300 / 580 ms |

\* Compared with the old default (small, beam 5). Timing differences of up to 0.5 s go both ways (on some
words beam 5 sticks the start to the end of the previous word). To avoid depending on a reference, we also measured
how much silence there is at the start of each word based on audio energy: 20 ms on average with the old default,
21 ms with `equilibrada`; 5 words over 150 ms in both cases. In other words, timings do not get worse.

- `int8` was already what we used on CPU; `float32` is slower and gives the same result.
- More threads is not better: with the 12 logical threads it is slower than with the 6 physical cores.
- `num_workers` only helps when transcribing several files at once; with one file, it does not help.
- `base` is 3-4 times faster, but it gets proper names and some phrases wrong (Spanish «con IA» → «confía»).
- `medium` takes almost 3 times longer and does not improve word timings.

## Profiles (`config.json` → `whisper.calidad`, or Settings in the panel)

| Quality | What it is | Total (engine, 42 s video) |
|---|---|---|
| `rapida` | base, beam 1, batched with VAD | 8.3-9.0 s |
| `equilibrada` (default) | small, beam 1, batched with VAD | 17.5-18.4 s |
| `maxima` | small, beam 5, sequential (the old default) | 22.3-22.9 s |
| before this change | small, beam 5, 4 threads | 24.1-24.7 s |

Threads are the physical cores (up to 8); you can set them with `whisper.hilos`. `whisper.modelo` still works
to force a model. Voice commands always use `rapida` with `whisper.modeloRapido` (base).

The 94 s seen in an earlier test with this same video happened while the CPU was busy with other renders.

## Language

The top-level `idioma` in `config.json` is the panel interface language. The audio language goes in `whisper.idioma`
(`auto` by default). They used to be the same field: with the panel in English, Whisper transcribed a Spanish
video as English.
