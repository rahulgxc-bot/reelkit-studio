/**
 * Instrumentos sintetizados para la música de fondo. Cada uno recibe { vel, f?, notas?, dur, p, r }
 * y devuelve Float32Array (mono) o { L, R } (estéreo). Pensados para sonar suaves debajo de una voz:
 * ataques redondos, pocos agudos, nada de golpes que tapen lo que se dice.
 */
import { SR, TAU, Biquad, sierra, triangulo, satura, freqDe } from './dsp.mjs';

const exp = Math.exp;
const ruido = (r) => r() * 2 - 1;
const escala = (o, v) => { for (let i = 0; i < o.length; i++) o[i] *= v; return o; };
const escalaE = (s, v) => { escala(s.L, v); escala(s.R, v); return s; };

export const I = {};

// Las notas que se repiten igual (mismo acorde, duración e intensidad) se calculan una sola vez por canción.
const memo = new Map();
export function limpiarMemo() { memo.clear(); }
function recordar(nombre) {
  const fn = I[nombre];
  I[nombre] = (a) => {
    const k = nombre + JSON.stringify([+(a.vel ?? 1).toFixed(3), a.f ? +a.f.toFixed(3) : 0, a.notas || 0, a.dur ? +a.dur.toFixed(4) : 0, a.p || 0]);
    let v = memo.get(k);
    if (!v) { v = fn(a); memo.set(k, v); }
    return v;
  };
}

// ---------- percusión ----------
I.kickSuave = ({ vel, p, r }) => {
  const tono = p.tono ?? 52, decay = p.decay ?? 0.3, n = Math.floor(SR * (decay * 3.5 + 0.05));
  const o = new Float32Array(n), lp = new Biquad('lp', p.corte ?? 3000), clickF = new Biquad('bp', 2500, 0.8); let fase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR; fase += TAU * (tono + tono * 2.2 * exp(-t / 0.03)) / SR;
    o[i] = lp.p(satura((Math.sin(fase) + 0.18 * Math.sin(2 * fase) * exp(-t / 0.05)) * Math.min(1, t / 0.002) * exp(-t / decay) * 1.1, 1.8) + clickF.p(ruido(r)) * exp(-t / 0.003) * (p.click ?? 0.12));
  }
  return escala(o, vel);
};
I.caja = ({ vel, p, r }) => {
  const dec = p.decay ?? 0.13, tono = p.tono ?? 190, n = Math.floor(SR * dec * 5), o = new Float32Array(n);
  const hp = new Biquad('hp', p.hp ?? 1300), lp = new Biquad('lp', p.lp ?? 7000), cuerpo = new Biquad('peak', 260, 1, 3);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const tonal = (Math.sin(TAU * tono * t) + 0.4 * Math.sin(TAU * tono * 1.78 * t)) * exp(-t / 0.04);
    o[i] = satura(cuerpo.p(0.45 * tonal + 0.8 * lp.p(hp.p(ruido(r))) * exp(-t / dec)), 1.3);
  }
  return escala(o, vel);
};
I.rim = ({ vel, r }) => {
  const n = Math.floor(SR * 0.09), o = new Float32Array(n), bp = new Biquad('bp', 2200, 2);
  for (let i = 0; i < n; i++) { const t = i / SR; o[i] = Math.sin(TAU * 1600 * t) * exp(-t / 0.009) * 0.5 + Math.sin(TAU * 470 * t) * exp(-t / 0.016) * 0.45 + bp.p(ruido(r)) * exp(-t / 0.005) * 0.7; }
  return escala(o, vel);
};
I.clap = ({ vel, p, r }) => {
  const n = Math.floor(SR * 0.45), o = new Float32Array(n), bp = new Biquad('bp', p.tono ?? 1100, 0.9), hp = new Biquad('hp', 500), lp = new Biquad('lp', 6000);
  const cola = p.decay ?? 0.12;
  for (let i = 0; i < n; i++) {
    const t = i / SR; let env = 0;
    for (const d of [0, 0.01, 0.021]) if (t >= d) env = Math.max(env, exp(-(t - d) / 0.0045));
    if (t >= 0.03) env = Math.max(env, exp(-(t - 0.03) / cola));
    o[i] = lp.p(hp.p(bp.p(ruido(r)))) * env * 2;
  }
  return escala(o, vel);
};
I.chasquido = ({ vel, r }) => { // chasquido de dedos
  const n = Math.floor(SR * 0.12), o = new Float32Array(n), bp = new Biquad('bp', 2700, 1.4);
  for (let i = 0; i < n; i++) { const t = i / SR; o[i] = bp.p(ruido(r)) * (exp(-t / 0.002) * 0.8 + exp(-t / 0.025) * 0.6) * 2; }
  return escala(o, vel);
};
function metal(n, dec, r, corte = 7000) { // platos del 808: seis cuadradas inarmónicas + ruido
  const fr = [205.3, 304.4, 369.6, 522.7, 540, 800].map((f) => f * 1.7);
  const o = new Float32Array(n), bp = new Biquad('bp', 10000, 0.7), hp = new Biquad('hp', corte, 0.9), lp = new Biquad('lp', 12000);
  for (let i = 0; i < n; i++) {
    const t = i / SR; let s = 0; for (const f of fr) s += ((f * t) % 1) < 0.5 ? 1 : -1;
    o[i] = lp.p(hp.p(bp.p(s / 6 + ruido(r) * 0.4))) * exp(-t / dec) * 1.4;
  }
  return o;
}
I.hat = ({ vel, p, r }) => escala(metal(Math.floor(SR * 0.2), p.decay ?? 0.03, r), vel);
I.hatAbierto = ({ vel, p, r }) => escala(metal(Math.floor(SR * 0.6), p.decay ?? 0.14, r), vel);
I.shaker = ({ vel, r }) => {
  const n = Math.floor(SR * 0.13), o = new Float32Array(n), hp = new Biquad('hp', 5000), bp = new Biquad('bp', 7500, 0.8);
  for (let i = 0; i < n; i++) { const t = i / SR; o[i] = bp.p(hp.p(ruido(r))) * Math.min(1, t / 0.012) * exp(-t / 0.03) * 2; }
  return escala(o, vel);
};

// ---------- bajos ----------
I.bajoRedondo = ({ vel, f, dur, p }) => {
  const n = Math.floor(SR * (dur + 0.12)), o = new Float32Array(n), lp = new Biquad('lp', p.corte ?? 650, 0.8); let fase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR; fase = (fase + f / SR) % 1;
    const amp = Math.min(1, t / (p.ataque ?? 0.012)) * exp(-t / (p.decay ?? 2.5)) * (t < dur ? 1 : exp(-(t - dur) / 0.04));
    o[i] = lp.p(satura(Math.sin(TAU * fase) + 0.35 * triangulo(fase), 2.2)) * amp;
  }
  return escala(o, vel);
};
I.bajoSynth = ({ vel, f, dur, p }) => {
  const n = Math.floor(SR * (dur + 0.1)), o = new Float32Array(n), lp = new Biquad('lp', 800, 1.2); let fs = 0, fsub = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR; fs = (fs + f / SR) % 1; fsub = (fsub + f / 2 / SR) % 1;
    if (i % 16 === 0) lp.set('lp', (p.corte ?? 260) + (p.env ?? 900) * exp(-t / 0.08) * vel, 1.2);
    const amp = Math.min(1, t / 0.005) * (t < dur ? 1 : exp(-(t - dur) / 0.03));
    o[i] = lp.p(sierra(fs, f / SR) * 0.5 + Math.sin(TAU * fsub) * 0.6) * amp;
  }
  return escala(o, vel);
};

// ---------- armonía ----------
/** Piano eléctrico FM (tipo Rhodes), cálido; p.brillo bajo = más suave, p.trem = trémolo, p.chispa = brillo del ataque. */
I.keys = ({ vel, notas, dur, p }) => {
  // cola de 0,45 s tras soltar (la suelta es de 0,15 s: más no se oye y cuesta mucho calcularla)
  const n = Math.floor(SR * (dur + 0.45)), L = new Float32Array(n), R = new Float32Array(n);
  const brillo = p.brillo ?? 1.0, trem = p.trem ?? 0, chispa = p.chispa ?? 0;
  // índice FM, envolvente y chispa dependen solo del tiempo: se calculan una vez y valen para todas las notas
  const idx = new Float32Array(n), ch = new Float32Array(Math.min(n, Math.floor(SR * 0.35)));
  for (let i = 0; i < n; i++) idx[i] = vel * (brillo * exp(-i / SR / 0.25) + 0.25);
  for (let i = 0; i < ch.length; i++) ch[i] = chispa * exp(-i / SR / 0.05);
  for (const [buf, det, ph] of [[L, 0.9988, 0], [R, 1.0012, Math.PI]]) {
    const amp = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      amp[i] = Math.min(1, t / 0.003) * exp(-t / 1.8) * (t < dur ? 1 : exp(-(t - dur) / 0.15)) * (1 - trem * 0.5 * (1 + Math.sin(TAU * 4.5 * t + ph))) * 0.3;
    }
    for (const m of notas) {
      const w = TAU * freqDe(m) * det / SR;
      for (let i = 0; i < n; i++) {
        const fase = w * i, s = Math.sin(fase);
        // ch: el "tine" del Rhodes, un parcial alto y corto que da brillo al ataque sin endurecer el acorde
        buf[i] += (Math.sin(fase + idx[i] * s) + (i < ch.length ? ch[i] * Math.sin(fase * 7.02) : 0)) * amp[i];
      }
    }
  }
  return escalaE({ L, R }, vel);
};
/** Pad de sierras desafinadas con filtro y ataque lento. p.corte, p.ataque, p.mov (vaivén del filtro). */
I.pad = ({ vel, notas, dur, p }) => {
  const n = Math.floor(SR * (dur + (p.suelta ?? 0.8))), L = new Float32Array(n), R = new Float32Array(n);
  const ataque = p.ataque ?? 0.4, suelta = p.suelta ?? 0.8;
  for (const m of notas) for (const [buf, dets] of [[L, [0.995, 1.003]], [R, [0.997, 1.005]]]) {
    const lp = new Biquad('lp', p.corte ?? 1200, 0.7), lp2 = new Biquad('lp', (p.corte ?? 1200) * 1.6, 0.6); const fases = dets.map((d, k) => (k * 0.37) % 1); const f = freqDe(m);
    for (let i = 0; i < n; i++) {
      const t = i / SR; let s = 0;
      if (p.mov && i % 64 === 0) { const c = (p.corte ?? 1200) * (1 + p.mov * Math.sin(TAU * 0.11 * t)); lp.set('lp', c, 0.7); }
      for (let k = 0; k < dets.length; k++) { const dt = f * dets[k] / SR; fases[k] = (fases[k] + dt) % 1; s += sierra(fases[k], dt); }
      const amp = Math.min(1, t / ataque) * (t < dur ? 1 : exp(-(t - dur) / (suelta / 3)));
      buf[i] += lp2.p(lp.p(s * 0.5)) * amp * 0.2;
    }
  }
  return escalaE({ L, R }, vel);
};
/** Pulsado de sierra+cuadrada con filtro que se cierra (arpegios chill). */
I.pluck = ({ vel, f, dur, p }) => {
  const n = Math.floor(SR * (dur + 0.5)), o = new Float32Array(n), lp = new Biquad('lp', 3000, 1); let fs = 0, fq = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR; fs = (fs + f / SR) % 1; fq = (fq + f * 1.004 / SR) % 1;
    if (i % 16 === 0) lp.set('lp', (p.base ?? 400) + (p.env ?? 2600) * exp(-t / (p.dec ?? 0.1)), 1);
    const amp = Math.min(1, t / 0.003) * exp(-t / 0.5) * (t < dur ? 1 : exp(-(t - dur) / 0.1));
    o[i] = lp.p(sierra(fs, f / SR) * 0.45 + triangulo(fq) * 0.4) * amp;
  }
  return escala(o, vel);
};
/** Marimba / campanita de madera: parcial fundamental + 4x con caída rápida. */
I.marimba = ({ vel, f, p }) => {
  const dec = p.decay ?? 0.55, n = Math.floor(SR * (dec * 4)), o = new Float32Array(n);
  for (let i = 0; i < n; i++) { const t = i / SR; o[i] = (Math.sin(TAU * f * t) * exp(-t / dec) + 0.35 * Math.sin(TAU * f * 3.99 * t) * exp(-t / (dec * 0.18)) + 0.12 * Math.sin(TAU * f * 9.2 * t) * exp(-t / 0.02)) * Math.min(1, t / 0.0015); }
  return escala(o, vel);
};
/** Guitarra acústica con Karplus-Strong, rasgueo hacia abajo o hacia arriba (p.arriba). */
I.guitarra = ({ vel, notas, dur, p, r }) => {
  const n = Math.floor(SR * (dur + 0.3)), L = new Float32Array(n), R = new Float32Array(n);
  const orden = p.arriba ? [...notas].reverse() : notas;
  const brillo = p.brillo ?? 0.5;
  orden.forEach((m, k) => {
    const f = freqDe(m), N = Math.max(2, Math.round(SR / f)), buf = new Float32Array(N); let lpS = 0;
    for (let i = 0; i < N; i++) { lpS = lpS * (1 - brillo) + ruido(r) * brillo; buf[i] = lpS; }
    const off = Math.floor(SR * (p.rasgueo ?? 0.011) * k), cuerpo = new Biquad('peak', 200, 1, 4), aire = new Biquad('lp', 5500);
    const pan = (k / Math.max(1, orden.length - 1)) - 0.5;
    for (let i = 0; i + off < n; i++) {
      const j = i % N, y = buf[j]; buf[j] = 0.5 * (y + buf[(j + 1) % N]) * 0.9965;
      const t = i / SR, apag = t < dur ? 1 : exp(-(t - dur) / 0.06);
      const s = aire.p(cuerpo.p(y)) * apag * 0.45;
      L[i + off] += s * (0.6 - pan * 0.3); R[i + off] += s * (0.6 + pan * 0.3);
    }
  });
  return escalaE({ L, R }, vel);
};

for (const n of ['kickSuave', 'bajoRedondo', 'bajoSynth', 'keys', 'pad', 'pluck', 'marimba']) recordar(n);

/** Capa de vinilo: crepitar suave + soplido de cinta. Devuelve { L, R } de n muestras. */
export function vinilo(n, r, nivel = 1) {
  const L = new Float32Array(n), R = new Float32Array(n), lp = new Biquad('lp', 2500), hp = new Biquad('hp', 300), lpc = new Biquad('bp', 3000, 0.7);
  for (let i = 0; i < n; i++) {
    const soplo = lp.p(hp.p(ruido(r))) * 0.012;
    let chasq = 0;
    if (r() < 0.0004) chasq = (r() * 2 - 1) * (0.25 + r() * 0.5);
    const c = lpc.p(chasq);
    L[i] = (soplo + c) * nivel; R[i] = (soplo * 0.9 + c * 0.8) * nivel;
  }
  return { L, R };
}
