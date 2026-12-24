"""Whisper local para ReelKit: transcribe un audio con tiempos por palabra y escribe un JSON.

  python whisper_local.py <audio> --salida out.json [--motor auto|faster-whisper|openai-whisper]
                          [--calidad rapida|equilibrada|maxima] [--modelo small] [--hilos N]
                          [--idioma auto|es|en...] [--prompt "..."]
  python whisper_local.py --detectar       -> imprime {"faster-whisper": bool, "openai-whisper": bool, "cuda": bool, "cv2": bool}

Salida: {"texto": str, "idioma": str, "motor": str, "palabras": [{"texto", "inicio", "fin"}]}
"""
import argparse
import importlib.util
import json
import os
import sys

# Perfiles de calidad (medidos en CPU con un vídeo de 42 s; ver docs/RENDIMIENTO.md):
#   maxima       small, beam 5, secuencial            (lo de antes)               ~15 s
#   equilibrada  small, beam 1, por lotes con VAD     mismas palabras y tiempos   ~10 s
#   rapida       base,  beam 1, por lotes con VAD     falla alguna palabra rara   ~4 s
PERFILES = {
    "rapida": {"modelo": "base", "beam": 1, "lotes": True},
    "equilibrada": {"modelo": "small", "beam": 1, "lotes": True},
    "maxima": {"modelo": "small", "beam": 5, "lotes": False},
}


def hilos_por_defecto():
    # Núcleos físicos (los hilos de hyperthreading no ayudan y con 12 va más lento que con 6).
    n = os.cpu_count() or 4
    return max(1, min(8, n // 2 if n >= 4 else n))


def hay(mod):
    try:
        return importlib.util.find_spec(mod) is not None
    except Exception:
        return False


def cuda():
    try:
        import ctranslate2
        return ctranslate2.get_cuda_device_count() > 0
    except Exception:
        pass
    try:
        import torch
        return bool(torch.cuda.is_available())
    except Exception:
        return False


def con_faster(a, idioma, perfil):
    import faster_whisper
    gpu = cuda()
    hilos = a.hilos if a.hilos and a.hilos > 0 else (0 if gpu else hilos_por_defecto())
    modelo = faster_whisper.WhisperModel(a.modelo, device="cuda" if gpu else "cpu",
                                         compute_type="float16" if gpu else "int8", cpu_threads=hilos)
    comunes = dict(language=idioma, word_timestamps=True, initial_prompt=a.prompt or None,
                   condition_on_previous_text=False, beam_size=perfil["beam"])
    lotes = getattr(faster_whisper, "BatchedInferencePipeline", None) if perfil["lotes"] else None
    if lotes is not None:
        # por lotes: trozos de voz (VAD) transcritos a la vez. faster-whisper >= 1.1
        segs, info = lotes(model=modelo).transcribe(a.audio, batch_size=8, **comunes)
    else:
        segs, info = modelo.transcribe(a.audio, vad_filter=False, **comunes)
    palabras, textos = [], []
    for s in segs:
        textos.append(s.text)
        for w in (s.words or []):
            palabras.append({"texto": w.word.strip(), "inicio": round(w.start, 3), "fin": round(w.end, 3)})
    return {"texto": "".join(textos).strip(), "idioma": info.language, "motor": "faster-whisper", "palabras": palabras}


def con_openai(a, idioma, perfil):
    import whisper
    modelo = whisper.load_model(a.modelo)
    r = modelo.transcribe(
        a.audio, language=idioma, word_timestamps=True, initial_prompt=a.prompt or None,
        fp16=False, condition_on_previous_text=False, verbose=None,
        beam_size=perfil["beam"] if perfil["beam"] > 1 else None,
    )
    palabras = []
    for s in r.get("segments", []):
        for w in s.get("words", []) or []:
            palabras.append({"texto": str(w.get("word", "")).strip(), "inicio": round(w["start"], 3), "fin": round(w["end"], 3)})
    return {"texto": r.get("text", "").strip(), "idioma": r.get("language", ""), "motor": "openai-whisper", "palabras": palabras}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("audio", nargs="?")
    p.add_argument("--salida")
    p.add_argument("--motor", default="auto")
    p.add_argument("--calidad", default="equilibrada", choices=list(PERFILES))
    p.add_argument("--modelo", default="")
    p.add_argument("--hilos", type=int, default=0)
    p.add_argument("--idioma", default="auto")
    p.add_argument("--prompt", default="")
    p.add_argument("--detectar", action="store_true")
    a = p.parse_args()

    if a.detectar:
        print(json.dumps({"faster-whisper": hay("faster_whisper"), "openai-whisper": hay("whisper"), "cuda": cuda(), "cv2": hay("cv2")}))
        return

    idioma = None if a.idioma in (None, "", "auto") else a.idioma
    motor = a.motor
    if motor == "auto":
        motor = "faster-whisper" if hay("faster_whisper") else "openai-whisper" if hay("whisper") else None
    if motor is None:
        print("No hay Whisper local: instala faster-whisper (pip install faster-whisper)", file=sys.stderr)
        sys.exit(3)
    perfil = PERFILES[a.calidad]
    if not a.modelo:
        a.modelo = perfil["modelo"]
    res = con_faster(a, idioma, perfil) if motor == "faster-whisper" else con_openai(a, idioma, perfil)
    res["calidad"] = a.calidad
    palabras = [w for w in res["palabras"] if w["texto"]]
    for w in palabras:
        w["fin"] = max(w["fin"], w["inicio"] + 0.06)
    res["palabras"] = palabras
    with open(a.salida, "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False)


if __name__ == "__main__":
    main()
