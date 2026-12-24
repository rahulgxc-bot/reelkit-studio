/**
 * Efectos de sonido sintetizados (sin samples de nadie): ruido filtrado con barridos, senos con caída de tono,
 * parciales de campana y envolventes. Con semilla fija: el mismo tipo + semilla + duración da el mismo sonido.
 *
 * Cada efecto tiene:
 *   dur    duración por defecto (s)
 *   ancla  qué fracción del sonido cae en el instante del efecto (0 = empieza ahí, 1 = acaba ahí; un whoosh tiene el pico al 40 %)
 *   hacer(n, d, r) → Float32Array mono   (n muestras, d segundos, r = azar con semilla)
 *
 * Por defecto suenan suaves: nada de booms ni subidas épicas.
 */
import { SR, TAU, Biquad, SVF, satura } from './dsp.mjs';

const ruido = (r) => r() * 2 - 1;
const exp = Math.exp;

export const SFX = {
  whoosh: {
    nombre: 'Whoosh (barrido)', name: 'Whoosh', autor: 'ReelKit', description: 'Airy whoosh that peaks in the middle. For transitions and things passing by.', dur: 0.8, ancla: 0.4,
    hacer(n, d, r) {
      const o = new Float32Array(n), f = new SVF(1.6), lp = new Biquad('lp', 7000);
      for (let i = 0; i < n; i++) {
        const fase = i / n;
        const fc = 300 + 3000 * Math.sin(Math.PI * Math.min(1, fase / 0.8)) ** 2;
        const env = fase < 0.4 ? (fase / 0.4) ** 2 : exp(-(fase - 0.4) * 6);
        o[i] = lp.p(f.p(ruido(r), fc)) * env;
      }
      return o;
    },
  },
  swoosh: {
    nombre: 'Swoosh (zoom rápido)', name: 'Swoosh', autor: 'ReelKit', description: 'Short, fast swoosh that drops in pitch. For quick zooms.', dur: 0.45, ancla: 0.15,
    hacer(n, d, r) {
      const o = new Float32Array(n), f = new SVF(2);
      for (let i = 0; i < n; i++) { const fase = i / n; o[i] = f.p(ruido(r), 4500 * (1 - fase) + 700 * fase) * Math.min(1, fase / 0.12) * exp(-fase * 4); }
      return o;
    },
  },
  golpe: {
    nombre: 'Golpe suave', name: 'Thump', autor: 'ReelKit', description: 'Soft, short thump. To underline a word or a cut.', dur: 0.45, ancla: 0,
    hacer(n, d, r) {
      const o = new Float32Array(n), hp = new Biquad('hp', 1500), lp = new Biquad('lp', 3000); let fase = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR; fase += TAU * (70 + 80 * exp(-t * 30)) / SR;
        o[i] = Math.sin(fase) * exp(-t * 14) + lp.p(hp.p(ruido(r))) * exp(-t * 90) * 0.3;
      }
      return o;
    },
  },
  impacto: {
    nombre: 'Impacto grave (suave)', name: 'Deep impact', autor: 'ReelKit', description: 'Deep, soft impact with a short tail. For a big reveal, without a boom.', dur: 1.1, ancla: 0,
    hacer(n, d, r) {
      const o = new Float32Array(n), lp = new Biquad('lp', 2200), lp2 = new Biquad('lp', 380); let fase = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR; fase += TAU * (48 + 50 * exp(-t * 18)) / SR;
        o[i] = satura(Math.sin(fase) * exp(-t * 5.5), 1.3) + lp.p(ruido(r)) * exp(-t * 60) * 0.45 + lp2.p(ruido(r)) * exp(-t * 4) * 0.12;
      }
      return o;
    },
  },
  subida: {
    nombre: 'Subida suave (riser)', name: 'Riser', autor: 'ReelKit', description: 'Gentle riser that builds up and ends right on the moment, with no hit.', dur: 1.8, ancla: 1,
    hacer(n, d, r) {
      const o = new Float32Array(n), f = new SVF(1.4); let fase = 0;
      for (let i = 0; i < n; i++) {
        const k = i / n; fase += TAU * (220 * Math.pow(3, k)) / SR;
        const env = Math.pow(k, 2.4) * (k > 0.96 ? (1 - k) / 0.04 : 1); // acaba con un fundido corto, sin golpe
        o[i] = (f.p(ruido(r), 250 * Math.pow(18, k)) * 0.9 + Math.sin(fase) * 0.12) * env;
      }
      return o;
    },
  },
  reverse: {
    nombre: 'Platillo al revés', name: 'Reverse cymbal', autor: 'ReelKit', description: 'Reversed cymbal that swells into the moment. Before a reveal.', dur: 1.4, ancla: 1,
    hacer(n, d, r) {
      const o = new Float32Array(n), hp = new Biquad('hp', 5000), hp2 = new Biquad('hp', 3000);
      for (let i = 0; i < n; i++) { const t = (n - 1 - i) / SR; o[i] = hp2.p(hp.p(ruido(r))) * exp(-t * 3.2); }
      return o;
    },
  },
  destello: {
    nombre: 'Destello brillante', name: 'Sparkle', autor: 'ReelKit', description: 'Bright sparkle. For something appearing or shining.', dur: 0.7, ancla: 0,
    hacer(n, d, r) {
      const o = new Float32Array(n), hp = new Biquad('hp', 6000);
      const parciales = [3100, 4650, 6200, 7900];
      for (let i = 0; i < n; i++) {
        const t = i / SR; let s = 0;
        parciales.forEach((f0, k) => { s += Math.sin(TAU * f0 * t + k) * exp(-t * (6 + k * 3)); });
        o[i] = (s * 0.22 + hp.p(ruido(r)) * 0.25 * exp(-t * 14)) * Math.min(1, t / 0.002);
      }
      return o;
    },
  },
  pop: {
    nombre: 'Pop', name: 'Pop', autor: 'ReelKit', description: 'Tiny pop. For text or icons popping in.', dur: 0.14, ancla: 0,
    hacer(n) {
      const o = new Float32Array(n); let fase = 0;
      for (let i = 0; i < n; i++) { const t = i / SR; fase += TAU * (320 + 700 * exp(-t * 55)) / SR; o[i] = Math.sin(fase) * Math.min(1, t / 0.001) * exp(-t * 38); }
      return o;
    },
  },
  clic: {
    nombre: 'Clic', name: 'Click', autor: 'ReelKit', description: 'Very short click. For taps, buttons and selections.', dur: 0.05, ancla: 0,
    hacer(n, d, r) {
      const o = new Float32Array(n), bp = new Biquad('bp', 3200, 1.5);
      for (let i = 0; i < n; i++) { const t = i / SR; o[i] = bp.p(ruido(r)) * exp(-t * 260) * 1.6 + Math.sin(TAU * 2100 * t) * exp(-t * 180) * 0.4; }
      return o;
    },
  },
  tecleo: {
    nombre: 'Tecleo', name: 'Typing', autor: 'ReelKit', description: 'A few keyboard taps. For typing or writing on screen.', dur: 0.7, ancla: 0,
    hacer(n, d, r) {
      const o = new Float32Array(n);
      let t0 = 0.01;
      while (t0 < d - 0.06) {
        const ini = Math.round(t0 * SR), bp = new Biquad('bp', 2200 + r() * 1800, 1.3), g = 0.6 + r() * 0.4;
        for (let i = 0; i < Math.round(0.04 * SR) && ini + i < n; i++) { const t = i / SR; o[ini + i] += (bp.p(ruido(r)) * 1.8 + Math.sin(TAU * 180 * t) * 0.3) * exp(-t * 160) * g; }
        t0 += 0.06 + r() * 0.08;
      }
      return o;
    },
  },
  campana: {
    nombre: 'Campanita (ding)', name: 'Ding', autor: 'ReelKit', description: 'Small bell ding. For a notification or a correct answer.', dur: 1.4, ancla: 0,
    hacer(n) {
      const o = new Float32Array(n), f0 = 1318.5; // Mi 6
      const parc = [[1, 1, 2.2], [2.76, 0.45, 4], [5.4, 0.25, 7], [8.93, 0.12, 11], [0.5, 0.2, 2.8]];
      for (let i = 0; i < n; i++) { const t = i / SR; let s = 0; for (const [m, a, dec] of parc) s += Math.sin(TAU * f0 * m * t) * a * exp(-t * dec); o[i] = s * Math.min(1, t / 0.0015); }
      return o;
    },
  },
  burbuja: {
    nombre: 'Burbuja', name: 'Bubble', autor: 'ReelKit', description: 'Bubble that rises in pitch. For playful, light moments.', dur: 0.22, ancla: 0,
    hacer(n) {
      const o = new Float32Array(n); let fase = 0;
      for (let i = 0; i < n; i++) { const t = i / SR, k = i / n; fase += TAU * (300 + 1300 * k * k) / SR; o[i] = Math.sin(fase) * Math.sin(Math.PI * Math.min(1, k * 1.1)) * exp(-t * 8); }
      return o;
    },
  },
  aviso: {
    nombre: 'Aviso (dos notas)', name: 'Chime', autor: 'ReelKit', description: 'Two-note chime going up. For an alert or a new message.', dur: 0.55, ancla: 0,
    hacer(n) {
      const o = new Float32Array(n);
      for (const [t0, f] of [[0, 1318.5], [0.11, 1975.5]]) {
        const ini = Math.round(t0 * SR);
        for (let i = 0; ini + i < n; i++) { const t = i / SR; o[ini + i] += (Math.sin(TAU * f * t) + 0.25 * Math.sin(TAU * f * 4 * t) * exp(-t * 40)) * Math.min(1, t / 0.002) * exp(-t * 9); }
      }
      return o;
    },
  },
};
