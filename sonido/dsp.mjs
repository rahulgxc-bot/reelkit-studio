/**
 * Piezas de síntesis de ReelKit (MIT): azar con semilla, filtros, osciladores, reverb, loudness y WAV.
 * Sin dependencias. Todo es determinista: la misma semilla da el mismo archivo byte a byte.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const SR = 48000;
export const TAU = Math.PI * 2;

export const dbALin = (db) => Math.pow(10, db / 20);
export const linADb = (x) => 20 * Math.log10(Math.max(1e-12, x));

/** Generador pseudoaleatorio con semilla (LCG): devuelve () => [0,1). */
export function rng(semilla) {
  let s = (semilla >>> 0) || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
/** Hash FNV-1a de 32 bits de cualquier cosa convertible a texto. */
export function hash(...xs) {
  let h = 2166136261;
  for (const x of xs) for (const c of String(x)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// ---------- notas y acordes ----------
const NOTAS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function midiDe(n) {
  if (typeof n === 'number') return n;
  const m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(n.trim());
  if (!m) throw new Error(`Nota no válida: ${n}`);
  return 12 * (Number(m[3]) + 1) + NOTAS[m[1].toUpperCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
export const freqDe = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
const CALIDADES = {
  '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], maj9: [0, 4, 7, 11, 14],
  m9: [0, 3, 7, 10, 14], m11: [0, 3, 7, 10, 14, 17], add9: [0, 4, 7, 14], '6': [0, 4, 7, 9], m6: [0, 3, 7, 9],
  sus2: [0, 2, 7], sus4: [0, 5, 7], '9': [0, 4, 7, 10, 14], '6/9': [0, 4, 7, 9, 14],
};
/** Raíz MIDI (octava 3) y notas de un acorde como 'Am7', 'Fmaj7', 'C#m9'. */
export function acorde(nombre) {
  const m = /^([A-G])([#b]?)(.*)$/.exec(nombre.trim());
  if (!m || !(m[3] in CALIDADES)) throw new Error(`Acorde no válido: ${nombre}`);
  const raiz = 48 + NOTAS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return { raiz, notas: CALIDADES[m[3]].map((i) => raiz + i) };
}
/** Conducción de voces sencilla: elige la inversión más cercana a `centro` (MIDI) dentro de un tope. */
export function voces(notas, centro = 62, tope = 76) {
  let mejor = notas, dist = Infinity;
  for (let inv = 0; inv < notas.length; inv++) for (const oct of [-12, 0, 12]) {
    const v = notas.map((n, i) => n + oct + (i < inv ? 12 : 0)).sort((a, b) => a - b);
    const media = v.reduce((a, b) => a + b, 0) / v.length;
    const d = Math.abs(media - centro) + (v[v.length - 1] > tope ? 30 : 0) + (v[0] < 50 ? 30 : 0);
    if (d < dist) { dist = d; mejor = v; }
  }
  return mejor;
}

// ---------- filtros ----------
export class Biquad {
  constructor(tipo, f, q = 0.707, g = 0) { this.x1 = this.x2 = this.y1 = this.y2 = 0; this.set(tipo, f, q, g); }
  set(tipo, f, q = 0.707, g = 0) {
    f = Math.min(Math.max(f, 10), SR * 0.45);
    const w = TAU * f / SR, cw = Math.cos(w), sw = Math.sin(w), a = sw / (2 * q), A = Math.pow(10, g / 40);
    let b0, b1, b2, a0, a1, a2;
    if (tipo === 'lp') { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; a0 = 1 + a; a1 = -2 * cw; a2 = 1 - a; }
    else if (tipo === 'hp') { b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; a0 = 1 + a; a1 = -2 * cw; a2 = 1 - a; }
    else if (tipo === 'bp') { b0 = a; b1 = 0; b2 = -a; a0 = 1 + a; a1 = -2 * cw; a2 = 1 - a; }
    else if (tipo === 'shelfAlto') {
      const sA = Math.sqrt(A), al = sw / 2 * Math.sqrt(2);
      b0 = A * ((A + 1) + (A - 1) * cw + 2 * sA * al); b1 = -2 * A * ((A - 1) + (A + 1) * cw); b2 = A * ((A + 1) + (A - 1) * cw - 2 * sA * al);
      a0 = (A + 1) - (A - 1) * cw + 2 * sA * al; a1 = 2 * ((A - 1) - (A + 1) * cw); a2 = (A + 1) - (A - 1) * cw - 2 * sA * al;
    } else { b0 = 1 + a * A; b1 = -2 * cw; b2 = 1 - a * A; a0 = 1 + a / A; a1 = -2 * cw; a2 = 1 - a / A; } // 'peak'
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
  }
  p(x) { const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2; this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y; return y; }
}
/** Filtro de estado variable con la frecuencia moviéndose muestra a muestra (paso banda). */
export class SVF {
  constructor(q = 1.2) { this.low = 0; this.band = 0; this.damp = 1 / q; }
  p(x, fc) {
    const f = 2 * Math.sin(Math.PI * Math.min(Math.max(fc, 20), SR / 6) / SR);
    const high = x - this.low - this.damp * this.band;
    this.band += f * high; this.low += f * this.band;
    return this.band;
  }
}
/** Aplica un filtro a un buffer entero (en el sitio) y lo devuelve. */
export function filtrar(buf, tipo, f, q = 0.707) { const b = new Biquad(tipo, f, q); for (let i = 0; i < buf.length; i++) buf[i] = b.p(buf[i]); return buf; }

// ---------- osciladores ----------
/** Sierra con polyBLEP (sin aliasing audible). fase en [0,1), dt = f/SR. */
export function sierra(fase, dt) {
  let v = 2 * fase - 1;
  if (fase < dt) { const t = fase / dt; v -= t + t - t * t - 1; } else if (fase > 1 - dt) { const t = (fase - 1) / dt; v -= t * t + t + t + 1; }
  return v;
}
export const triangulo = (fase) => 1 - 4 * Math.abs(fase - 0.5);
export const satura = (x, d) => Math.tanh(x * d) / Math.tanh(d);

// ---------- reverb (Freeverb estéreo) ----------
/** Devuelve [L, R] mojados. tam: 0.7-0.92 (tamaño de sala), amort: brillo (más = más oscuro), mezcla: ganancia. */
export function reverb(L, R, { tam = 0.84, amort = 0.3, mezcla = 0.06, predelay = 0.012 } = {}) {
  const combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617].map((d) => Math.round(d * SR / 44100));
  const aps = [556, 441, 341, 225].map((d) => Math.round(d * SR / 44100));
  const pd = Math.round(predelay * SR);
  const proc = (x, off) => {
    const n = x.length, y = new Float32Array(n);
    for (const d0 of combs) {
      const d = d0 + off, b = new Float32Array(d); let k = 0, f = 0;
      for (let i = 0; i < n; i++) { const o = b[k]; f = o * (1 - amort) + f * amort; b[k] = (i >= pd ? x[i - pd] : 0) + f * tam; y[i] += o; k = (k + 1) % d; }
    }
    for (const d0 of aps) {
      const d = d0 + off, b = new Float32Array(d); let k = 0;
      for (let i = 0; i < n; i++) { const bo = b[k]; const o = -y[i] + bo; b[k] = y[i] + bo * 0.5; y[i] = o; k = (k + 1) % d; }
    }
    for (let i = 0; i < n; i++) y[i] *= mezcla;
    return y;
  };
  return [proc(L, 0), proc(R, 23)];
}

// ---------- loudness ----------
/** Loudness integrada aproximada (ITU-R BS.1770: ponderación K + puertas de -70 LUFS y -10 LU) en LUFS. */
export function loudness(L, R) {
  const k = (x) => { const a = new Biquad('shelfAlto', 1681, 0.707, 4), b = new Biquad('hp', 38, 0.5); const y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) y[i] = b.p(a.p(x[i])); return y; };
  const kl = k(L), kr = R ? k(R) : null;
  const blq = Math.round(0.4 * SR), paso = Math.round(0.1 * SR), z = [];
  for (let i = 0; i + blq <= kl.length; i += paso) {
    let s = 0; for (let j = i; j < i + blq; j++) s += kl[j] * kl[j] + (kr ? kr[j] * kr[j] : 0);
    z.push(s / blq);
  }
  if (!z.length) return -70;
  const lufs = (m) => -0.691 + 10 * Math.log10(Math.max(1e-12, m));
  let g = z.filter((x) => lufs(x) > -70);
  if (!g.length) return -70;
  const rel = lufs(g.reduce((a, b) => a + b, 0) / g.length) - 10;
  g = g.filter((x) => lufs(x) > rel);
  return lufs(g.reduce((a, b) => a + b, 0) / g.length);
}

/** Lleva una mezcla a `objetivo` LUFS con un limitador suave por encima de `techoDb` (en el sitio). */
export function masterizar(L, R, { objetivo = -16, techoDb = -1.5 } = {}) {
  const g = dbALin(objetivo - loudness(L, R));
  const techo = dbALin(techoDb), umbral = techo * 0.8;
  const lim = (x) => { const a = Math.abs(x); if (a <= umbral) return x; return Math.sign(x) * (umbral + (techo - umbral) * Math.tanh((a - umbral) / (techo - umbral))); };
  for (let i = 0; i < L.length; i++) { L[i] = lim(L[i] * g); if (R) R[i] = lim(R[i] * g); }
}

/** Fundido de entrada y de salida (en segundos), curva suave. */
export function fundidos(L, R, entrada = 0.005, salida = 0.02) {
  const ni = Math.max(1, Math.round(entrada * SR)), no = Math.max(1, Math.round(salida * SR)), n = L.length;
  for (let i = 0; i < Math.min(ni, n); i++) { const g = Math.sin((i / ni) * Math.PI / 2) ** 2; L[i] *= g; if (R) R[i] *= g; }
  for (let i = 0; i < Math.min(no, n); i++) { const g = Math.sin((i / no) * Math.PI / 2) ** 2; L[n - 1 - i] *= g; if (R) R[n - 1 - i] *= g; }
}

// ---------- WAV ----------
/** Escribe un WAV PCM de 16 bits (mono si R es null) con dither TPDF determinista. */
export function escribirWav(ruta, L, R = null, sr = SR) {
  const canales = R ? 2 : 1, n = L.length, bytes = n * canales * 2;
  const buf = Buffer.alloc(44 + bytes);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + bytes, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(canales, 22); buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * canales * 2, 28); buf.writeUInt16LE(canales * 2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(bytes, 40);
  const r = rng(12345);
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < canales; c++) {
      const x = c === 0 ? L[i] : R[i];
      const d = (r() - r()) / 32768; // dither triangular de 1 LSB
      const v = Math.max(-1, Math.min(1, x + d));
      buf.writeInt16LE(Math.round(v * 32767), o); o += 2;
    }
  }
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(ruta, buf);
}
