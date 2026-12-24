/**
 * Música de fondo sintetizada para reels hablados (MIT). Pistas tranquilas: lofi, chill, house suave,
 * acústica y ambient. Sin subidones, sin booms, sin risers: van 17-18 dB por debajo de una voz.
 *
 * componer({ genero, bpm, duracion, semilla }) → { L, R, golpes, meta }
 *  - golpes: segundos de los golpes principales (bombo y caja/palmada; en ambient, el inicio de cada compás),
 *    para cortar o poner efectos a ritmo.
 * Basado en el motor de beats por pasos (patrones de 16 semicorcheas, swing, humanizado con semilla).
 */
import { SR, Biquad, rng, hash, acorde, voces, freqDe, reverb, masterizar, fundidos, satura, dbALin } from './dsp.mjs';
import { I, vinilo, limpiarMemo } from './instrumentos.mjs';

// ---------- la mezcla ----------
class Mezcla {
  constructor(N) { this.N = N; this.buses = {}; }
  bus(nombre) { return (this.buses[nombre] ||= { L: new Float32Array(this.N), R: new Float32Array(this.N) }); }
  /** Pone una señal (mono o {L,R}) en un bus en el segundo t. */
  poner(nombre, t, s, { gain = 1, pan = 0 } = {}) {
    const b = this.bus(nombre), o = Math.round(t * SR);
    const sl = s.L ?? s, sr = s.R ?? s, est = !!s.L;
    const gl = Math.cos((pan + 1) * Math.PI / 4) * (est ? 1.414 : 1), gr = Math.sin((pan + 1) * Math.PI / 4) * (est ? 1.414 : 1);
    const nf = 240; // 5 ms de fundido al final de cada nota para que no chasquee
    for (let i = 0; i < sl.length; i++) {
      const j = o + i; if (j < 0) continue; if (j >= this.N) break;
      const fo = Math.min(1, (sl.length - i) / nf);
      b.L[j] += sl[i] * gain * gl * fo; b.R[j] += sr[i] * gain * gr * fo;
    }
  }
}

/** Ayudas de ritmo para un género: tiempos de compás y de paso con swing y humanizado. */
function reloj(bpm, swing, semilla) {
  const negra = 60 / bpm, compas = negra * 4, paso = negra / 4;
  const r = rng(semilla ^ 0x5eed);
  return {
    negra, compas, paso,
    /** segundo del paso k (0-15) del compás c, con swing en las semicorcheas impares y un pelín de humanidad */
    t(c, k, humano = 0.006) { return c * compas + k * paso + (k % 2 === 1 ? swing * paso : 0) + (r() * 2 - 1) * humano; },
    azar: r,
  };
}
/** Recorre un patrón de 16 caracteres: '.' silencio, 'o' suave, 'x' normal, 'X' fuerte, 1-9 intensidad. */
function cadaGolpe(patron, fn) {
  const p = patron.replace(/\s|\|/g, '');
  for (let k = 0; k < p.length; k++) {
    const c = p[k]; if (c === '.' || c === '-') continue;
    const vel = { o: 0.45, x: 0.75, X: 1 }[c] ?? (/[1-9]/.test(c) ? Number(c) / 9 : 0.75);
    fn(k, vel);
  }
}
const elegir = (lista, r) => lista[Math.floor(r() * lista.length) % lista.length];
const trans = (notas, st) => notas.map((n) => n + st);
/** Nota del bajo para una raíz: siempre entre Mi 2 y Re# 3 (82-156 Hz), que se oye también en el móvil. */
const bajoDe = (raiz) => { const pc = ((raiz % 12) + 12) % 12; return 36 + pc + (36 + pc < 40 ? 12 : 0); };

// ---------- géneros ----------
export const GENEROS = {
  lofi: {
    nombre: 'Lofi', autor: 'ReelKit', descripcion: 'Piano eléctrico cálido, bombo y caja polvorientos, vinilo y swing. Para hablar con calma.', description: 'Warm electric piano, dusty kick and snare, vinyl crackle and swing. For calm talking.',
    bpm: 78, swing: 0.2,
    progresiones: [['Fmaj7', 'Em7', 'Dm7', 'Cmaj7'], ['Dm9', 'G9', 'Cmaj7', 'Am7'], ['Am9', 'Dm9', 'Gmaj7', 'Cmaj7'], ['Ebmaj7', 'Dm7', 'Cm7', 'Bbmaj7']],
    master: { lp: 13000, hp: 55, brillo: 6, aire: 5, drive: 1.25, reverb: { tam: 0.82, amort: 0.45, mezcla: 0.05 } },
    componer(m, R, ctx) {
      const { compases, prog, st, golpe, viniloOn } = ctx;
      const kicks = ['x.....x.x.......', 'x.......x.x.....', 'x.....x...x.....'];
      for (let c = 0; c < compases; c++) {
        const intro = c === 0, respiro = c % 8 === 7, ultimo = c === compases - 1;
        const ac = acorde(prog[c % prog.length]);
        const notas = voces(trans(ac.notas, st), 63, 75);
        // piano: acorde en el 1 y un toque suave en el "y" del 2 (a veces)
        m.poner('armonia', R.t(c, 0, 0.01), I.keys({ vel: 0.75, notas, dur: R.negra * 2.4, p: { brillo: 1.3, trem: 0.15, chispa: 0.35 } }), { gain: 0.9 });
        if (R.azar() < 0.65 && !ultimo) m.poner('armonia', R.t(c, 6, 0.01), I.keys({ vel: 0.45, notas: notas.slice(1), dur: R.negra * 1.2, p: { brillo: 0.6, trem: 0.15, chispa: 0.25 } }), { gain: 0.7 });
        if (R.azar() < 0.5 && !ultimo) m.poner('armonia', R.t(c, 10, 0.01), I.keys({ vel: 0.5, notas, dur: R.negra * 1.6, p: { brillo: 0.7, trem: 0.15, chispa: 0.25 } }), { gain: 0.75 });
        // bajo: raíz en el 1 y quinta u octava antes del 3
        const raiz = bajoDe(ac.raiz + st);
        m.poner('bajo', R.t(c, 0, 0.004), I.bajoRedondo({ vel: 0.85, f: freqDe(raiz), dur: R.negra * 2.3, p: {} }));
        if (!ultimo) m.poner('bajo', R.t(c, 10, 0.004), I.bajoRedondo({ vel: 0.6, f: freqDe(raiz + (R.azar() < 0.5 ? 7 : 12)), dur: R.negra * 1.3, p: {} }));
        if (intro || ultimo) continue;
        // batería
        if (!respiro) cadaGolpe(elegir(kicks, R.azar), (k, v) => { const t = R.t(c, k); m.poner('bateria', t, I.kickSuave({ vel: v, p: { tono: 57, decay: 0.24, corte: 2000, click: 0.06 }, r: rng(hash('k', c, k)) })); golpe(t); });
        cadaGolpe('....x.......x...', (k, v) => { const t = R.t(c, k, 0.012); m.poner('bateria', t, I.caja({ vel: v * 0.8, p: { decay: 0.1, lp: 4500, tono: 180 }, r: rng(hash('s', c, k)) }), { gain: 0.75 }); golpe(t); });
        cadaGolpe('x.o.x.o.x.o.x.oo', (k, v) => m.poner('bateria', R.t(c, k, 0.01), I.hat({ vel: v * (0.6 + R.azar() * 0.4), p: { decay: 0.03 }, r: rng(hash('h', c, k)) }), { gain: 0.75, pan: 0.25 }));
        cadaGolpe('..o...o...o...o.', (k, v) => m.poner('bateria', R.t(c, k, 0.012), I.shaker({ vel: v * (0.5 + R.azar() * 0.3), r: rng(hash('sh', c, k)) }), { gain: 0.36, pan: -0.3 }));
      }
      if (viniloOn) { const v = vinilo(m.N, rng(hash('vinilo', ctx.semilla)), 1); m.poner('vinilo', 0, v); }
    },
  },

  chill: {
    nombre: 'Chill', autor: 'ReelKit', descripcion: 'Arpegio suave, pad y palmadas con reverb. Tranquila pero con movimiento.', description: 'Soft arpeggio, pad and claps with reverb. Relaxed but with movement.',
    bpm: 92, swing: 0.12,
    progresiones: [['Am9', 'Fmaj7', 'Cmaj7', 'G6'], ['Dm9', 'Bbmaj7', 'Fmaj7', 'C6'], ['Em9', 'Cmaj7', 'Gmaj7', 'D6'], ['Cmaj7', 'Am9', 'Fmaj7', 'Gsus2']],
    master: { lp: 14000, hp: 55, brillo: 5, aire: 3, drive: 1.15, reverb: { tam: 0.86, amort: 0.35, mezcla: 0.07 } },
    componer(m, R, ctx) {
      const { compases, prog, st, golpe } = ctx;
      const forma = elegir([[0, 1, 2, 3, 2, 1, 0, 1], [0, 2, 1, 3, 2, 0, 1, 2], [0, 1, 2, 3, 4, 3, 2, 1]], R.azar);
      for (let c = 0; c < compases; c++) {
        const intro = c === 0, respiro = c % 8 === 7, ultimo = c === compases - 1;
        const ac = acorde(prog[c % prog.length]);
        const notas = voces(trans(ac.notas, st), 62, 74);
        m.poner('armonia', R.t(c, 0, 0), I.pad({ vel: 0.7, notas, dur: R.compas * 0.98, p: { corte: 1100, ataque: 0.35, mov: 0.2 } }), { gain: 0.55 });
        // arpegio de corcheas (una octava arriba), con eco natural de la reverb
        if (!ultimo) for (let k = 0; k < 8; k++) {
          const n = notas[forma[k] % notas.length] + 12;
          m.poner('melodia', R.t(c, k * 2, 0.004), I.pluck({ vel: 0.5 + (k % 4 === 0 ? 0.2 : 0) + R.azar() * 0.1, f: freqDe(n), dur: R.paso * 1.6, p: { env: 2000, dec: 0.08 } }), { gain: 0.5, pan: k % 2 ? 0.3 : -0.3 });
        }
        const raiz = bajoDe(ac.raiz + st);
        m.poner('bajo', R.t(c, 0, 0.003), I.bajoRedondo({ vel: 0.85, f: freqDe(raiz), dur: R.negra * 1.8, p: {} }));
        if (!ultimo) m.poner('bajo', R.t(c, 8, 0.003), I.bajoRedondo({ vel: 0.7, f: freqDe(raiz), dur: R.negra * 1.6, p: {} }));
        if (intro || ultimo) continue;
        if (!respiro) cadaGolpe('x.........x.....', (k, v) => { const t = R.t(c, k); m.poner('bateria', t, I.kickSuave({ vel: v, p: { tono: 58, decay: 0.22, corte: 2500, click: 0.08 }, r: rng(hash('k', c, k)) })); golpe(t); });
        cadaGolpe('....x.......x...', (k, v) => { const t = R.t(c, k, 0.008); m.poner('bateria', t, I.clap({ vel: v * 0.7, p: { decay: 0.14 }, r: rng(hash('c', c, k)) }), { gain: 0.6 }); golpe(t); });
        cadaGolpe('o.oxo.oxo.oxo.ox', (k, v) => m.poner('bateria', R.t(c, k, 0.008), I.shaker({ vel: v * 0.7, r: rng(hash('sh', c, k)) }), { gain: 0.4, pan: -0.3 }));
      }
    },
  },

  'house-suave': {
    nombre: 'House suave', autor: 'ReelKit', descripcion: 'Deep house tranquilo: bombo a negras suave, acordes de piano filtrados y bajo a contratiempo. Para dinamismo sin agobiar.', description: 'Mellow deep house: soft four-on-the-floor kick, filtered piano chords and offbeat bass. For energy without stress.',
    bpm: 118, swing: 0.06,
    progresiones: [['Am9', 'Am9', 'Dm9', 'Dm9'], ['Fmaj7', 'Em7', 'Am9', 'Am9'], ['Cm9', 'Cm9', 'Fm9', 'Fm9'], ['Dm9', 'Gm9', 'Cmaj7', 'Fmaj7']],
    master: { lp: 15000, hp: 55, brillo: 6, aire: 4, drive: 1.2, reverb: { tam: 0.8, amort: 0.4, mezcla: 0.05 }, bombeo: 0.45 },
    componer(m, R, ctx) {
      const { compases, prog, st, golpe, kicks } = ctx;
      const stabs = elegir(['..x..x....x..x..', '...x..x....x..x.', '..x...x...x..x..'], R.azar);
      for (let c = 0; c < compases; c++) {
        const intro = c === 0, respiro = c % 8 === 7, ultimo = c === compases - 1;
        const nombre = prog[c % prog.length];
        const ac = acorde(nombre);
        const notas = voces(trans(ac.notas, st), 62, 74);
        m.poner('ambiente', R.t(c, 0, 0), I.pad({ vel: 0.6, notas: notas.map((n) => n + 12).slice(0, 3), dur: R.compas, p: { corte: 1400, ataque: 0.5 } }), { gain: 0.35 });
        if (!ultimo) cadaGolpe(stabs, (k, v) => m.poner('armonia', R.t(c, k, 0.004), I.keys({ vel: 0.55 * v + 0.2, notas, dur: R.paso * 1.6, p: { brillo: 0.9, chispa: 0.3 } }), { gain: 0.8 }));
        const raiz = bajoDe(ac.raiz + st);
        if (!intro && !ultimo) cadaGolpe('..x...x...x...x.', (k, v) => m.poner('bajo', R.t(c, k, 0.002), I.bajoSynth({ vel: 0.75, f: freqDe(raiz), dur: R.paso * 1.5, p: { corte: 220, env: 500 } }), { gain: 0.9 }));
        if (intro || ultimo) continue;
        if (!respiro) cadaGolpe('x...x...x...x...', (k, v) => { const t = R.t(c, k, 0.002); m.poner('bateria', t, I.kickSuave({ vel: 0.95, p: { tono: 56, decay: 0.2, corte: 2400, click: 0.1 }, r: rng(hash('k', c, k)) })); golpe(t); kicks.push(t); });
        cadaGolpe('....x.......x...', (k, v) => { const t = R.t(c, k, 0.004); m.poner('bateria', t, I.clap({ vel: v * 0.55, p: { decay: 0.11 }, r: rng(hash('c', c, k)) }), { gain: 0.5 }); golpe(t); });
        cadaGolpe('..x...x...x...x.', (k, v) => m.poner('bateria', R.t(c, k, 0.004), I.hatAbierto({ vel: v * 0.55, p: { decay: 0.09 }, r: rng(hash('oh', c, k)) }), { gain: 0.42, pan: 0.2 }));
        cadaGolpe('x.x.x.x.x.x.x.x.', (k, v) => m.poner('bateria', R.t(c, k + 1, 0.004), I.hat({ vel: v * (0.35 + R.azar() * 0.2), p: { decay: 0.02 }, r: rng(hash('ch', c, k)) }), { gain: 0.3, pan: 0.35 }));
        cadaGolpe('o.o.o.o.o.o.o.o.', (k, v) => m.poner('bateria', R.t(c, k, 0.004), I.shaker({ vel: v * 0.6, r: rng(hash('sh', c, k)) }), { gain: 0.42, pan: -0.25 }));
      }
    },
  },

  acustico: {
    nombre: 'Acústico', autor: 'ReelKit', descripcion: 'Guitarra rasgueada, shaker y bombo blando. Cercano y optimista, estilo folk-pop tranquilo.', description: 'Strummed guitar, shaker and soft kick. Warm and upbeat, mellow folk-pop style.',
    bpm: 96, swing: 0.08,
    progresiones: [['C', 'G', 'Am', 'F'], ['G', 'D', 'Em', 'C'], ['D', 'A', 'Bm', 'G'], ['Cadd9', 'Am', 'Fmaj7', 'G']],
    master: { lp: 13000, hp: 60, brillo: 3, drive: 1.1, reverb: { tam: 0.78, amort: 0.4, mezcla: 0.05 } },
    componer(m, R, ctx) {
      const { compases, prog, st, golpe } = ctx;
      // rasgueo de corcheas: D = abajo, U = arriba, . = nada
      const rasgueo = elegir(['D.DU.UDU', 'D.D.DUDU', 'D..UDUDU'], R.azar);
      for (let c = 0; c < compases; c++) {
        const intro = c === 0, respiro = c % 8 === 7, ultimo = c === compases - 1;
        const ac = acorde(prog[c % prog.length]);
        // voces de guitarra abierta: la raíz abajo y el acorde completo encima
        const graves = ac.raiz + st - 12 < 40 ? ac.raiz + st : ac.raiz + st - 12;
        const notas = [graves, ...voces(trans(ac.notas, st), 60, 71)];
        if (ultimo) { m.poner('armonia', R.t(c, 0, 0.004), I.guitarra({ vel: 0.85, notas, dur: R.compas * 1.2, p: { brillo: 0.45 }, r: rng(hash('g', c)) })); continue; }
        [...rasgueo].forEach((ch, k) => {
          if (ch === '.') return;
          const abajo = ch === 'D';
          m.poner('armonia', R.t(c, k * 2, 0.006), I.guitarra({ vel: abajo ? 0.8 : 0.5, notas: abajo ? notas : notas.slice(2), dur: R.paso * 2.2, p: { arriba: !abajo, brillo: abajo ? 0.5 : 0.4, rasgueo: abajo ? 0.012 : 0.008 }, r: rng(hash('g', c, k)) }), { gain: 0.95 });
        });
        const raiz = bajoDe(ac.raiz + st);
        m.poner('bajo', R.t(c, 0, 0.004), I.bajoRedondo({ vel: 0.75, f: freqDe(raiz), dur: R.negra * 1.7, p: { corte: 500 } }));
        m.poner('bajo', R.t(c, 8, 0.004), I.bajoRedondo({ vel: 0.6, f: freqDe(raiz + 7), dur: R.negra * 1.7, p: { corte: 500 } }));
        if (intro) continue;
        if (!respiro) cadaGolpe('x.......x.......', (k, v) => { const t = R.t(c, k); m.poner('bateria', t, I.kickSuave({ vel: v, p: { tono: 58, decay: 0.2, corte: 1600, click: 0.15 }, r: rng(hash('k', c, k)) }), { gain: 0.85 }); golpe(t); });
        cadaGolpe('....x.......x...', (k, v) => { const t = R.t(c, k, 0.01); m.poner('bateria', t, I.chasquido({ vel: v * 0.6, r: rng(hash('ch', c, k)) }), { gain: 0.55, pan: 0.15 }); golpe(t); });
        cadaGolpe('o.x.o.x.o.x.o.xo', (k, v) => m.poner('bateria', R.t(c, k, 0.01), I.shaker({ vel: v * 0.8, r: rng(hash('sh', c, k)) }), { gain: 0.42, pan: -0.35 }));
      }
    },
  },

  ambient: {
    nombre: 'Ambient', autor: 'ReelKit', descripcion: 'Pads largos, notas sueltas de marimba y mucha reverb, sin batería. Para reflexiones y momentos tranquilos.', description: 'Long pads, sparse marimba notes and lots of reverb, no drums. For reflections and quiet moments.',
    bpm: 64, swing: 0,
    progresiones: [['Cmaj7', 'Am9', 'Fmaj7', 'G6'], ['Dmaj9', 'Bm9', 'Gmaj7', 'A6'], ['Fmaj7', 'Dm9', 'Bbmaj7', 'C6'], ['Ebmaj7', 'Cm9', 'Abmaj7', 'Bb6']],
    master: { lp: 10000, hp: 50, brillo: 4, drive: 1.05, reverb: { tam: 0.9, amort: 0.35, mezcla: 0.11, predelay: 0.03 } },
    componer(m, R, ctx) {
      const { compases, prog, st, golpe } = ctx;
      const penta = [0, 2, 4, 7, 9];
      for (let c = 0; c < compases; c++) {
        const ac = acorde(prog[Math.floor(c / 2) % prog.length]);
        const notas = voces(trans(ac.notas, st), 60, 74);
        if (c % 2 === 0) m.poner('armonia', c * R.compas, I.pad({ vel: 0.75, notas, dur: R.compas * 2, p: { corte: 900, ataque: 1.6, suelta: 2.5, mov: 0.35 } }), { gain: 0.8 });
        golpe(c * R.compas);
        const raiz = bajoDe(ac.raiz + st) - 12 + (bajoDe(ac.raiz + st) - 12 < 36 ? 12 : 0);
        if (c % 2 === 0) m.poner('bajo', c * R.compas, I.bajoRedondo({ vel: 0.55, f: freqDe(raiz), dur: R.compas * 2, p: { ataque: 0.8, decay: 20, corte: 300 } }));
        // notas sueltas de la pentatónica, sin prisa
        if (c > 0 && c < compases - 1) for (let k = 0; k < 4; k++) {
          if (R.azar() > 0.55) continue;
          const tono = 72 + st + penta[Math.floor(R.azar() * penta.length)] + (R.azar() < 0.3 ? 12 : 0) + (acorde(prog[0]).raiz - 48);
          m.poner('melodia', c * R.compas + k * R.negra + R.azar() * 0.05, I.marimba({ vel: 0.35 + R.azar() * 0.25, f: freqDe(tono), p: { decay: 0.9 } }), { gain: 0.6, pan: R.azar() * 1.2 - 0.6 });
        }
      }
    },
  },
};

/** Envíos a la reverb por bus. */
const ENVIOS = { vinilo: 0, bateria: 0.12, bajo: 0.02, armonia: 0.35, melodia: 0.6, ambiente: 0.5 };
/** Ganancia de cada bus en la mezcla final (dB). */
const NIVELES = { vinilo: -4, bateria: -1, bajo: -5, armonia: -3, melodia: -5, ambiente: -6 };

export function componer({ genero = 'lofi', bpm, duracion = 30, semilla = 1 } = {}) {
  const G = GENEROS[genero];
  if (!G) throw new Error(`Género desconocido: ${genero} (${Object.keys(GENEROS).join(', ')})`);
  limpiarMemo();
  const tempo = Math.max(50, Math.min(140, bpm || G.bpm));
  const R = reloj(tempo, G.swing, hash(genero, semilla));
  const compases = Math.max(3, Math.ceil(duracion / R.compas) + 1);
  const cola = 2.5;
  const N = Math.ceil((compases * R.compas + cola) * SR);
  const m = new Mezcla(N);
  const rs = rng(hash('forma', genero, semilla));
  const prog = elegir(G.progresiones, rs);
  const st = Math.floor(rs() * 5) - 2; // tonalidad: de -2 a +2 semitonos
  const golpesSet = [];
  const kicks = [];
  G.componer(m, R, { compases, prog, st, semilla, golpe: (t) => golpesSet.push(t), kicks, viniloOn: true });
  limpiarMemo();

  // bombeo (sidechain) de la armonía y el bajo con el bombo, solo en house
  if (G.master.bombeo && kicks.length) {
    const env = new Float32Array(N).fill(1);
    for (const tk of kicks) { const o = Math.round(tk * SR); for (let i = 0; i < Math.round(0.35 * SR) && o + i < N; i++) env[o + i] = Math.min(env[o + i], 1 - G.master.bombeo * Math.exp(-i / SR / 0.11)); }
    for (const b of ['armonia', 'bajo', 'ambiente']) if (m.buses[b]) for (let i = 0; i < N; i++) { m.buses[b].L[i] *= env[i]; m.buses[b].R[i] *= env[i]; }
  }

  // suma, reverb y máster
  const L = new Float32Array(N), Rr = new Float32Array(N), eL = new Float32Array(N), eR = new Float32Array(N);
  for (const [nombre, b] of Object.entries(m.buses)) {
    const g = dbALin(NIVELES[nombre] ?? -3), e = ENVIOS[nombre] ?? 0.2;
    for (let i = 0; i < N; i++) { L[i] += b.L[i] * g; Rr[i] += b.R[i] * g; eL[i] += b.L[i] * g * e; eR[i] += b.R[i] * g * e; }
  }
  const [wl, wr] = reverb(eL, eR, G.master.reverb);
  // EQ del máster: paso alto (fuera barro y subgraves que el móvil no reproduce), estante de brillo (1,8 kHz), estante de aire (9 kHz) y un paso bajo suave
  const eq = () => [new Biquad('hp', G.master.hp, 0.7), new Biquad('hp', G.master.hp * 0.9, 0.7), new Biquad('peak', 250, 0.9, -2.5), new Biquad('shelfAlto', 1800, 0.7, G.master.brillo ?? 3), new Biquad('shelfAlto', 9000, 0.7, G.master.aire ?? 0), new Biquad('lp', G.master.lp, 0.6)];
  const eqL = eq(), eqR = eq();
  let pico = 0;
  for (let i = 0; i < N; i++) {
    let a = L[i] + wl[i] * 8, b = Rr[i] + wr[i] * 8;
    for (const f of eqL) a = f.p(a);
    for (const f of eqR) b = f.p(b);
    L[i] = a; Rr[i] = b; pico = Math.max(pico, Math.abs(a), Math.abs(b));
  }
  const g0 = pico > 0 ? 0.9 / pico : 1, d = G.master.drive;
  for (let i = 0; i < N; i++) { L[i] = satura(L[i] * g0, d); Rr[i] = satura(Rr[i] * g0, d); }

  // recorte a la duración pedida: entrada suave y salida bajando poco a poco (nunca en seco)
  const n = Math.round(duracion * SR);
  const outL = L.slice(0, n), outR = Rr.slice(0, n);
  fundidos(outL, outR, 0.25, Math.min(3, duracion * 0.15));
  masterizar(outL, outR, { objetivo: -16, techoDb: -1.5 });

  // golpes únicos: dos a menos de 40 ms (bombo y palmada a la vez) cuentan como uno
  const golpes = [];
  for (const t of golpesSet.filter((x) => x >= 0 && x < duracion).sort((a, b) => a - b)) if (!golpes.length || t - golpes[golpes.length - 1] > 0.04) golpes.push(Math.round(t * 1000) / 1000);
  const meta = { genero, nombre: G.nombre, bpm: tempo, compas_s: +R.compas.toFixed(4), duracion, semilla, progresion: prog, transposicion: st };
  return { L: outL, R: outR, golpes, meta };
}
