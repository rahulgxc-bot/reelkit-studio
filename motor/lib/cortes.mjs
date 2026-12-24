/**
 * CORTES POR PALABRAS — decide dónde cortar con los tiempos por palabra de Whisper y los afina con la
 * energía del audio, en vez de esperar a un silencio "de verdad" (con ruido de fondo o respiraciones no lo había).
 *
 *  1. Tomas repetidas y frases a medias: si una frase se repite (o la siguiente empieza igual), se queda la ÚLTIMA.
 *     También los arranques en falso dentro de una frase ("si tienes una… si tienes una comunidad").
 *  2. Huecos: entre dos palabras con más de `hueco_max` s (0,28 por defecto) se corta, haya ruido o no.
 *  3. Cada corte se afina con la envolvente de energía (10 ms) contra el ruido de fondo de ESE clip: el final real de
 *     la última palabra (sonido continuo pegado a ella; no se come la "s" final) + `corte_despues` (0,1 s), y el inicio
 *     real de la siguiente − `corte_antes` (0,06 s). Una respiración separada por una pausa queda fuera.
 *  4. Microfundidos de audio en cada corte (`fundido_corte`, 15 ms) en preparar.mjs: sin clics.
 */
import { spawnSync } from 'node:child_process';
import { normal, r3, binFfmpeg } from './util.mjs';

const PASO = 0.01; // 10 ms

/** Envolvente en dB (un valor cada 10 ms) del audio de un clip. */
export function envolvente(file) {
  const r = spawnSync(binFfmpeg(), ['-hide_banner', '-loglevel', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], { maxBuffer: 1 << 30 });
  const buf = r.stdout || Buffer.alloc(0);
  const n = Math.floor(buf.length / 2), porVentana = 160;
  const db = new Float32Array(Math.ceil(n / porVentana));
  for (let f = 0; f < db.length; f++) {
    let s = 0, c = 0;
    for (let k = f * porVentana; k < Math.min(n, (f + 1) * porVentana); k++) { const x = buf.readInt16LE(k * 2) / 32768; s += x * x; c++; }
    db[f] = 10 * Math.log10(s / Math.max(1, c) + 1e-10);
  }
  return db;
}

const percentil = (arr, p) => { if (!arr.length) return -90; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

/** Umbral de "hay sonido" del clip: ruido de fondo (fuera de palabras) + un margen según lo fuerte que hable. */
function umbral(db, palabras) {
  const dentro = new Uint8Array(db.length);
  for (const w of palabras) for (let f = Math.floor(w.inicio / PASO); f < Math.min(db.length, Math.ceil(w.fin / PASO)); f++) dentro[f] = 1;
  const voz = [], ruido = [];
  db.forEach((v, f) => (dentro[f] ? voz : ruido).push(v));
  const S = percentil(voz, 0.5), N = ruido.length > 30 ? percentil(ruido, 0.3) : percentil([...db], 0.1);
  return { thr: N + Math.max(6, 0.35 * (S - N)), S, N };
}

const activo = (db, thr, t) => { const f = Math.round(t / PASO); return f >= 0 && f < db.length && db[f] > thr; };

/** Final real de una palabra: sonido continuo pegado a ella (pausas < 50 ms no cuentan), sin pasar de `limite`. */
function finReal(db, thr, w, limite) {
  if (activo(db, thr, w.fin - 0.03)) {
    let t = w.fin - 0.03, silencio = 0, ult = t;
    while (t < limite) { t += PASO; if (activo(db, thr, t)) { silencio = 0; ult = t; } else if (++silencio >= 5) break; }
    return Math.min(limite, ult + PASO);
  }
  for (let t = w.fin; t > w.inicio; t -= PASO) if (activo(db, thr, t)) return t + PASO; // Whisper alargó la palabra hacia el silencio
  return w.fin;
}

/** Inicio real de una palabra (espejo de finReal). */
function inicioReal(db, thr, w, limite) {
  if (activo(db, thr, w.inicio + 0.03)) {
    let t = w.inicio + 0.03, silencio = 0, pri = t;
    while (t > limite) { t -= PASO; if (activo(db, thr, t)) { silencio = 0; pri = t; } else if (++silencio >= 5) break; }
    return Math.max(limite, pri);
  }
  for (let t = w.inicio; t < w.fin; t += PASO) if (activo(db, thr, t)) return t; // Whisper la empezó antes de tiempo
  return w.inicio;
}

// ---------- tomas repetidas ----------
const igual = (a, b) => {
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a))) return true; // "comuni-" / "comunidad"
  if (a.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  return distancia(a, b) <= 1; // erratas de Whisper entre tomas
};
const distancia = (a, b) => {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
};
const lcs = (A, B) => { const m = Array.from({ length: A.length + 1 }, () => new Array(B.length + 1).fill(0)); for (let i = 1; i <= A.length; i++) for (let j = 1; j <= B.length; j++) m[i][j] = igual(A[i - 1], B[j - 1]) ? m[i - 1][j - 1] + 1 : Math.max(m[i - 1][j], m[i][j - 1]); return m[A.length][B.length]; };

/**
 * Marca como quitadas (w.fuera = motivo) las tomas repetidas. `todas` = palabras de todos los clips en orden, con ci (clip).
 */
export function quitarRetomas(todas) {
  const n = todas.map((w) => normal(w.texto).replace(/[^a-z0-9ñ]/g, ''));
  // frases: pausa > 0,5 s, punto final o cambio de clip
  const frases = [];
  let cur = [];
  todas.forEach((w, k) => {
    cur.push(k);
    const sig = todas[k + 1];
    if (!sig || sig.ci !== w.ci || sig.inicio - w.fin > 0.5 || /[.?!…]$/.test(w.texto)) { frases.push(cur); cur = []; }
  });
  const log = [];
  for (let f = 0; f + 1 < frases.length; f++) {
    const A = frases[f].map((k) => n[k]).filter(Boolean), B = frases[f + 1].map((k) => n[k]).filter(Boolean);
    if (!A.length || !B.length) continue;
    let lcp = 0; while (lcp < A.length && lcp < B.length && igual(A[lcp], B[lcp])) lcp++;
    const parecido = lcs(A, B.slice(0, A.length + 2)) / A.length;
    const fuera = (A.length <= 2 && lcp === A.length) || (lcp >= 2 && lcp >= 0.6 * A.length) || (A.length >= 3 && parecido >= 0.75);
    if (fuera) {
      frases[f].forEach((k) => { todas[k].fuera = 'toma repetida'; });
      log.push(`toma repetida (me quedo con la siguiente): "${frases[f].map((k) => todas[k].texto).join(' ')}"`);
    }
  }
  // arranques en falso dentro de una frase: mismas >= 3 palabras dos veces seguidas (o >= 2 con pausa antes de repetir)
  for (const fr of frases) {
    const ks = fr.filter((k) => !todas[k].fuera);
    for (let i = 0; i < ks.length; i++) {
      for (let j = i + 2; j <= Math.min(ks.length - 2, i + 8); j++) {
        let L = 0; while (j + L < ks.length && i + L < j && igual(n[ks[i + L]], n[ks[j + L]])) L++;
        const pausa = todas[ks[j]].inicio - todas[ks[j - 1]].fin;
        if ((L >= 3 || (L >= 2 && pausa > 0.2)) && j - (i + L) <= 2 && !ks.slice(i, j).some((k) => todas[k].fuera)) {
          const quitadas = ks.slice(i, j);
          quitadas.forEach((k) => { todas[k].fuera = 'arranque en falso'; });
          log.push(`arranque en falso: "${quitadas.map((k) => todas[k].texto).join(' ')}" (sigue "${ks.slice(j, j + L).map((k) => todas[k].texto).join(' ')}…")`);
          i = j - 1; break;
        }
      }
    }
  }
  return log;
}

/**
 * Trozos [a, b] (segundos del clip) que se quedan de un clip, a partir de sus palabras (las de fuera no cuentan).
 * Devuelve [{ a, b, palabras }] y un resumen.
 */
/**
 * Ojo: Whisper alarga las palabras hasta tapar las pausas ("puedas" de 9,70 a 10,50 con 0,58 s de silencio dentro),
 * así que sus huecos solos no bastan. Se corta en la unión de:
 *  - pausas por energía: tramos de >= hueco_max por debajo de (voz − 18 dB) del propio clip (un ruido de fondo o un
 *    roce no las rompe; la voz sí), y
 *  - huecos de Whisper >= hueco_max (no se dice nada, aunque haya respiración o ruido).
 * Cada borde se afina con un umbral bajo (ruido + 6 dB) para no comerse finales flojos ni arranques suaves.
 * Las palabras quitadas (tomas repetidas) separan trozos.
 */
export function trozosPorPalabras(clip, info, palabras, cfg, esUltimoClip) {
  const db = envolvente(clip);
  const { thr, S, N } = umbral(db, palabras);
  const thrPausa = Math.max(N + 6, S - (cfg.pausa_db_bajo_voz ?? 18));
  const hueco = cfg.hueco_max ?? 0.28, antes = cfg.corte_antes ?? 0.06, despues = cfg.corte_despues ?? 0.1;
  const D = info.duracion, F = db.length;
  const fr = (t) => Math.max(0, Math.min(F, Math.round(t / PASO)));
  const keep = new Uint8Array(F);
  const set = (a, b, v) => { for (let f = fr(a); f < fr(b); f++) keep[f] = v; };
  const bajo = (f) => f < 0 || f >= F || db[f] <= thr;

  // 1) grupos de palabras seguidas (una palabra quitada en medio corta el grupo): se queda de la primera a la última
  const grupos = [];
  let g = null;
  palabras.forEach((w) => { if (w.fuera) { g = null; return; } if (!g) { g = []; grupos.push(g); } g.push(w); });
  for (const gr of grupos) {
    const w0 = gr[0], w1 = gr.at(-1), k0 = palabras.indexOf(w0), k1 = palabras.indexOf(w1);
    const limIni = Math.max(0, k0 > 0 ? palabras[k0 - 1].fin + 0.03 : 0, w0.inicio - 0.35);
    const limFin = Math.min(D, k1 + 1 < palabras.length ? palabras[k1 + 1].inicio - 0.03 : D, w1.fin + 0.4);
    set(Math.max(0, inicioReal(db, thr, w0, limIni) - antes), Math.min(D, finReal(db, thr, w1, limFin) + despues), 1);
  }

  // 2) pausas dentro de lo que se queda
  const pausas = [];
  for (let f = 0, s = -1; f <= F; f++) {
    const p = f < F && db[f] <= thrPausa;
    if (p && s < 0) s = f;
    if (!p && s >= 0) { if ((f - s) * PASO >= hueco) pausas.push([s * PASO, f * PASO, 25]); s = -1; }
  }
  for (const gr of grupos) for (let k = 1; k < gr.length; k++) {
    if (gr[k].inicio - gr[k - 1].fin >= hueco) pausas.push([gr[k - 1].fin, gr[k].inicio, 10, true]); // aquí puede haber una respiración: cola corta (hueco de Whisper)
  }
  for (const [s, e, cola, whisper] of pausas) {
    // en un hueco de Whisper la palabra puede empezar o acabar mucho antes de lo que dice Whisper (hasta medio segundo
    // antes): se sigue el sonido continuo por todo el hueco, no solo 0,1/0,2 s; un silencio de 50 ms lo corta igual.
    const limA = whisper ? fr(e) : fr(s) + cola, limB = whisper ? fr(s) : fr(e) - 20;
    // final real de lo anterior (cola floja pegada, hasta 0,25 s) y arranque real de lo siguiente (hasta 0,2 s antes)
    let a = fr(s), b = fr(e);
    for (let f = a - 1, sil = 0; f < Math.min(F, limA); f++) { if (!bajo(f)) { sil = 0; a = f + 1; } else if (++sil >= 5 && f > fr(s)) break; }
    for (let f = b, sil = 0; f > Math.max(0, limB); f--) { if (!bajo(f - 1)) { sil = 0; b = f - 1; } else if (++sil >= 5 && f < fr(e)) break; }
    const ca = a * PASO + despues, cb = b * PASO - antes;
    if (cb - ca >= 0.12) set(ca, cb, 0);
  }

  // 3) tramos que se quedan
  let out = [];
  for (let f = 0, s = -1; f <= F; f++) {
    const k = f < F && keep[f];
    if (k && s < 0) s = f;
    if (!k && s >= 0) { out.push({ a: s * PASO, b: Math.min(D, f * PASO) }); s = -1; }
  }
  out = out.reduce((acc, t) => { const u = acc.at(-1); if (u && t.a - u.b < 0.1) u.b = t.b; else acc.push(t); return acc; }, []).filter((t) => t.b - t.a >= 0.2);
  if (esUltimoClip && out.length) out.at(-1).b = Math.min(D, out.at(-1).b + (cfg.cola_final ?? 0.9));
  // palabras de cada tramo (las quitadas no), con sus tiempos recortados al tramo
  const vivas = palabras.filter((w) => !w.fuera);
  // (cada palabra va al tramo con el que más se solapa: Whisper a veces la estira dentro de una pausa quitada)
  for (const t of out) t.palabras = [];
  for (const w of vivas) {
    let mejor = null, sol = 0;
    for (const t of out) { const x = Math.min(t.b, w.fin) - Math.max(t.a, w.inicio); if (x > sol) { sol = x; mejor = t; } }
    if (!mejor) continue;
    const ini = Math.max(mejor.a, w.inicio);
    mejor.palabras.push({ ...w, inicio: ini, fin: Math.max(ini + 0.06, Math.min(mejor.b, w.fin)) });
  }
  const pausasCortadas = pausas.length;
  return { trozos: out.map((t) => ({ ...t, a: r3(t.a), b: r3(t.b) })), ruido: r3(N), voz: r3(S), umbral: r3(thr), umbral_pausa: r3(thrPausa), pausas: pausasCortadas };
}
