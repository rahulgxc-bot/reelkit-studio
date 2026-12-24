/**
 * ENCUADRE — de horizontal a 9:16 siguiendo la cara.
 *
 * cara.py --pista da dónde está la cara cada 0,5 s. Con eso se calcula una ventana 9:16 (todo el alto del vídeo)
 * que se mueve como un cámara tranquilo: no se mueve mientras la cara está cerca del centro (zona muerta), y cuando
 * se sale la sigue sin tirones (mediana para quitar detecciones sueltas, suavizado y velocidad máxima).
 * Si hay pocas caras (menos del 35 % de las muestras), no se usa: el motor pone el fondo desenfocado de siempre.
 */
import { R, shAsync, log } from './util.mjs';
import { buscarPython } from './transcribir.mjs';

/** Ejecuta cara.py --pista. Devuelve { ancho, alto, duracion, muestras: [[t, x|null, w|null]] } o null. */
export async function pistaCara(video, { cada = 0.5 } = {}) {
  const py = buscarPython();
  if (!py) return null;
  const r = await shAsync(py.cmd, [...py.pre, R('motor', 'lib', 'cara.py'), video, '--pista', '--cada', String(cada)]).catch(() => null);
  try {
    const d = JSON.parse(String(r?.stdout || '').trim().split('\n').pop());
    return Array.isArray(d?.muestras) && d.ancho > 0 ? d : null;
  } catch { return null; }
}

const mediana = (v) => { const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

/**
 * Trayectoria del borde izquierdo de la ventana, en píxeles del vídeo original (función pura, con tests).
 * @param {{ ancho, alto, muestras }} pista
 * @returns {null | { anchoVentana, puntos: [{ t, x }], conCara }}  null si no hay caras suficientes
 */
export function trayectoria(pista, { minCaras = 0.35, zonaMuerta = 0.12, sigma = 0.6, velMax = 0.8 } = {}) {
  const { ancho: W, alto: H, muestras = [] } = pista || {};
  if (!W || !H || W <= H || muestras.length < 2) return null;
  const anchoVentana = Math.min(W, 2 * Math.round((H * 9) / 16 / 2));
  const validas = muestras.filter((m) => Number.isFinite(m[1]));
  if (validas.length / muestras.length < minCaras) return null;
  const ts = muestras.map((m) => m[0]);
  const paso = (ts.at(-1) - ts[0]) / (ts.length - 1) || 0.5;

  // 1. huecos sin cara: interpolación entre la anterior y la siguiente (en los bordes, la más cercana)
  let f = muestras.map((m) => (Number.isFinite(m[1]) ? m[1] * W : null));
  f = f.map((v, i) => {
    if (v !== null) return v;
    let a = i - 1; while (a >= 0 && f[a] === null) a--;
    let b = i + 1; while (b < f.length && f[b] === null) b++;
    if (a < 0) return f[b];
    if (b >= f.length) return f[a];
    return f[a] + ((f[b] - f[a]) * (i - a)) / (b - a);
  });
  // 2. mediana de ±1 s: fuera detecciones sueltas (otra cara un instante, un falso positivo)
  const r = Math.max(1, Math.round(1 / paso));
  f = f.map((_, i) => mediana(f.slice(Math.max(0, i - r), i + r + 1)));
  // 3. zona muerta: la cámara solo se mueve si la cara se aleja del centro más de zonaMuerta × ventana
  const dz = zonaMuerta * anchoVentana;
  let c = f[0];
  const cam = f.map((v) => { if (v - c > dz) c = v - dz; else if (c - v > dz) c = v + dz; return c; });
  // 4. suavizado gaussiano (sin arranques ni frenazos secos)
  const s = Math.max(1, sigma / paso);
  const k = Math.ceil(3 * s);
  let suave = cam.map((_, i) => {
    let suma = 0, peso = 0;
    for (let j = -k; j <= k; j++) {
      const q = Math.min(cam.length - 1, Math.max(0, i + j));
      const w = Math.exp(-(j * j) / (2 * s * s));
      suma += cam[q] * w; peso += w;
    }
    return suma / peso;
  });
  // 5. velocidad máxima (ventanas por segundo) y que la ventana no se salga del vídeo
  const maxPaso = velMax * anchoVentana * paso;
  for (let i = 1; i < suave.length; i++) suave[i] = suave[i - 1] + Math.max(-maxPaso, Math.min(maxPaso, suave[i] - suave[i - 1]));
  const mitad = anchoVentana / 2;
  suave = suave.map((v) => Math.min(W - mitad, Math.max(mitad, v)) - mitad);
  // 6. solo los puntos que cambian algo (la expresión de ffmpeg queda corta)
  const puntos = simplificar(ts.map((t, i) => ({ t, x: suave[i] })), 1.5);
  return { anchoVentana, puntos, conCara: validas.length / muestras.length };
}

/** Quita puntos que están en la recta de sus vecinos (error < tol píxeles). Una pasada voraz: ancla y alarga. */
function simplificar(p, tol) {
  const fuera = (a, c) => {
    for (let i = a + 1; i < c; i++) {
      const recta = p[a].x + ((p[c].x - p[a].x) * (p[i].t - p[a].t)) / (p[c].t - p[a].t || 1);
      if (Math.abs(p[i].x - recta) >= tol) return true;
    }
    return false;
  };
  const quedan = [0];
  let ancla = 0;
  for (let c = 2; c < p.length; c++) {
    if (fuera(ancla, c)) { ancla = c - 1; quedan.push(ancla); }
  }
  if (p.length > 1) quedan.push(p.length - 1);
  return quedan.map((i) => ({ t: Math.round(p[i].t * 1000) / 1000, x: Math.round(p[i].x * 10) / 10 }));
}

/**
 * Expresión de ffmpeg para la x del crop, lineal a trozos y sin anidar ifs:
 * x(t) = x0 + Σ pendiente_i · clip(t − t_i, 0, t_{i+1} − t_i)
 */
export function expresionX(puntos) {
  const n = (v) => String(Math.round(v * 1000) / 1000);
  if (!puntos?.length) return '0';
  let e = n(puntos[0].x);
  for (let i = 0; i < puntos.length - 1; i++) {
    const a = puntos[i], b = puntos[i + 1];
    const d = b.t - a.t;
    if (d <= 0 || Math.abs(b.x - a.x) < 0.05) continue;
    e += `+${n((b.x - a.x) / d)}*clip(t-${n(a.t)},0,${n(d)})`;
  }
  return e.replace(/\+-/g, '-');
}

/**
 * Para un clip horizontal: { anchoVentana, x: expresión, puntos, conCara } o null (sin caras: fondo desenfocado).
 * @param {string} video
 * @param {{ w, h }} info  de probe()
 */
export async function encuadreCara(video, info) {
  const pista = await pistaCara(video);
  if (!pista) return null;
  // si el vídeo viene girado por metadatos, OpenCV y ffprobe pueden no coincidir: mejor no arriesgar
  if (Math.abs(pista.ancho / pista.alto - info.w / info.h) > 0.02) { log('  [encuadre] tamaños distintos entre OpenCV y ffprobe → fondo desenfocado'); return null; }
  const tr = trayectoria({ ...pista, ancho: info.w, alto: info.h, muestras: pista.muestras });
  if (!tr) return null;
  return { anchoVentana: tr.anchoVentana, x: expresionX(tr.puntos), puntos: tr.puntos, conCara: tr.conCara };
}
