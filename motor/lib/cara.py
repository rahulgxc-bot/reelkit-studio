"""Dónde está la cara en un vídeo (opcional: necesita opencv-python).

  python cara.py <video> [--muestras 12]
      -> {"y": 0.38, "x": 0.5, "alto": 0.22, "caras": 11}   (fracciones del fotograma; mediana de las muestras)
  python cara.py <video> --pista [--cada 0.5]
      -> {"ancho": 1920, "alto": 1080, "duracion": 41.8, "detector": "yunet",
          "muestras": [[t, x|null, ancho_cara|null], ...]}  (x y ancho en fracciones del ancho del fotograma)

Detector: los clasificadores Haar si OpenCV los trae (OpenCV 4) o YuNet (motor/modelos, MIT) con FaceDetectorYN
(OpenCV >= 4.5.4; OpenCV 5 ya no trae Haar). Si no hay OpenCV, ni detector, o no encuentra caras: código 3 y el
motor usa la posición típica (o, al pasar un vídeo horizontal a 9:16, el fondo desenfocado).
"""
import argparse
import json
import os
import sys

YUNET = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "modelos", "face_detection_yunet_2023mar.onnx")
LADO = 640  # se detecta sobre el fotograma reducido a este lado mayor


def crear_detector(cv2):
    """Devuelve (nombre, detectar(img) -> [(x, y, w, h), ...]) o (None, None)."""
    if hasattr(cv2, "CascadeClassifier") and hasattr(cv2, "data"):
        det = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
        if not det.empty():
            def haar(img):
                gris = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
                return [tuple(c) for c in det.detectMultiScale(gris, scaleFactor=1.1, minNeighbors=6, minSize=(24, 24))]
            return "haar", haar
    if hasattr(cv2, "FaceDetectorYN") and os.path.exists(YUNET):
        estado = {"det": None, "tam": None}

        def yunet(img):
            h, w = img.shape[:2]
            if estado["tam"] != (w, h):
                estado["det"] = cv2.FaceDetectorYN.create(YUNET, "", (w, h), 0.7, 0.3, 50)
                estado["tam"] = (w, h)
            _, caras = estado["det"].detect(img)
            return [] if caras is None else [tuple(float(v) for v in c[:4]) for c in caras]
        return "yunet", yunet
    return None, None


def reducir(cv2, img):
    H, W = img.shape[:2]
    esc = LADO / float(max(H, W))
    return cv2.resize(img, (max(1, int(W * esc)), max(1, int(H * esc)))), esc


def posicion(main_args, cv2, detectar):
    cap = cv2.VideoCapture(main_args.video)
    n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    if n <= 0:
        sys.exit(3)
    ys, xs, hs = [], [], []
    for k in range(main_args.muestras):
        cap.set(cv2.CAP_PROP_POS_FRAMES, int((k + 0.5) * n / main_args.muestras))
        ok, img = cap.read()
        if not ok:
            continue
        peq, _ = reducir(cv2, img)
        ph, pw = peq.shape[:2]
        caras = detectar(peq)
        if not caras:
            continue
        x, y, w, h = max(caras, key=lambda c: c[2] * c[3])
        ys.append((y + h / 2) / ph)
        xs.append((x + w / 2) / pw)
        hs.append(h / ph)
    if not ys:
        sys.exit(3)
    med = lambda v: sorted(v)[len(v) // 2]
    return {"y": round(med(ys), 3), "x": round(med(xs), 3), "alto": round(med(hs), 3), "caras": len(ys)}


def pista(main_args, cv2, detectar):
    """Una muestra cada `cada` segundos, leyendo el vídeo en orden (grab es barato; solo se decodifica lo que se mira)."""
    cap = cv2.VideoCapture(main_args.video)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    W = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
    H = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
    if n <= 0 or W <= 0:
        sys.exit(3)
    paso = max(1, int(round(fps * main_args.cada)))
    muestras, anterior, con_cara = [], None, 0
    for k in range(n):
        if not cap.grab():
            break
        if k % paso:
            continue
        ok, img = cap.retrieve()
        if not ok:
            continue
        peq, _ = reducir(cv2, img)
        pw = peq.shape[1]
        caras = [c for c in detectar(peq) if c[2] >= pw * 0.025]
        t = round(k / fps, 3)
        if not caras:
            muestras.append([t, None, None])
            continue
        # La cara más grande; si hay varias parecidas, la más cercana a la anterior (no saltar entre personas).
        mayor = max(c[2] * c[3] for c in caras)
        candidatas = [c for c in caras if c[2] * c[3] >= mayor * 0.6]
        if anterior is not None and len(candidatas) > 1:
            x, y, w, h = min(candidatas, key=lambda c: abs((c[0] + c[2] / 2) / pw - anterior))
        else:
            x, y, w, h = max(caras, key=lambda c: c[2] * c[3])
        cx = (x + w / 2) / pw
        anterior = cx
        con_cara += 1
        muestras.append([t, round(cx, 4), round(w / pw, 4)])
    if not con_cara:
        sys.exit(3)
    return {"ancho": W, "alto": H, "duracion": round(n / fps, 3), "muestras": muestras}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("video")
    p.add_argument("--muestras", type=int, default=12)
    p.add_argument("--pista", action="store_true")
    p.add_argument("--cada", type=float, default=0.5)
    a = p.parse_args()
    try:
        import cv2
    except Exception:
        sys.exit(3)
    try:
        cv2.setLogLevel(0)
    except Exception:
        pass
    nombre, detectar = crear_detector(cv2)
    if not detectar:
        sys.exit(3)
    res = pista(a, cv2, detectar) if a.pista else posicion(a, cv2, detectar)
    res["detector"] = nombre
    print(json.dumps(res))


if __name__ == "__main__":
    main()
