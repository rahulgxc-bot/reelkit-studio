/**
 * PUENTES con los módulos de escenas (escenas/registro.mjs) y sonido (sonido/index.mjs).
 * Si todavía no existen o fallan, el motor sigue: el estilo animado sale sin escenas y el sonido se sintetiza aquí
 * con ffmpeg (tonos y ruido filtrado, sin licencias de terceros). Cambiar el fallback = tocar solo este archivo.
 */
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { R, H, ffmpegAsync, log, hash } from './util.mjs';
import { generoMusica } from './gustos.mjs';

async function importar(rel) {
  const ruta = R(...rel.split('/'));
  if (!existsSync(ruta)) return null;
  try { return await import(pathToFileURL(ruta).href); } catch (e) { log(`  [aviso] ${rel} no se carga: ${e.message.split('\n')[0]}`); return null; }
}

// ---------------- escenas ----------------
let escenasMod;
export async function moduloEscenas() {
  if (escenasMod === undefined) escenasMod = await importar('escenas/registro.mjs');
  return escenasMod;
}
export async function listarEscenas() {
  const m = await moduloEscenas();
  try { return m?.listarEscenas ? await m.listarEscenas() : []; } catch { return []; }
}
/** CSS común de las escenas (fuentes + clases .rk-escena): va UNA vez en la composición. */
export async function cssEscenas() {
  const m = await moduloEscenas();
  try { return m?.cssComun ? m.cssComun() : ''; } catch { return ''; }
}
export async function escenaHtml(o) {
  const m = await moduloEscenas();
  if (!m?.escenaParaHyperframes) return null;
  return m.escenaParaHyperframes(o);
}

// ---------------- proveedores (IA opcional, con clave del usuario) ----------------
let proveedoresMod;
async function moduloProveedores() {
  if (proveedoresMod === undefined) proveedoresMod = await importar('proveedores/index.mjs');
  return proveedoresMod;
}

/**
 * Efecto de sonido generado con IA a partir de una descripción. Devuelve la ruta (mp3) o null si no se puede
 * (sin clave, sin saldo, sin módulo…): entonces se usa el sintetizado.
 */
export async function sfxIA(descripcion, duracion) {
  const m = await moduloProveedores();
  if (!m?.generarSfxIA) return null;
  try {
    const r = await m.generarSfxIA({ descripcion, duracion: duracion ? Math.min(22, Math.max(0.5, duracion)) : null });
    return r && existsSync(r) ? r : null;
  } catch (e) {
    if (e?.codigo !== 'sin_clave') log(`  [sfx IA] "${String(descripcion).slice(0, 40)}": ${e.message?.split('\n')[0]} → uso el sintetizado`);
    return null;
  }
}

// ---------------- sonido ----------------
let sonidoMod;
async function moduloSonido() {
  if (sonidoMod === undefined) sonidoMod = await importar('sonido/index.mjs');
  return sonidoMod;
}

const cache = (...xs) => { const d = H('cache', 'sonido-motor'); mkdirSync(d, { recursive: true }); return join(d, ...xs); };

/** Recetas de reserva (aevalsrc / anoisesrc de ffmpeg). Todas mono 48 kHz. */
const RECETAS = {
  whoosh: (d = 0.45) => ['-f', 'lavfi', '-i', `anoisesrc=c=pink:d=${d}:a=0.6:r=48000`, '-af', `highpass=f=300,lowpass=f=4200,afade=t=in:d=${d * 0.55}:curve=exp,afade=t=out:st=${d * 0.55}:d=${d * 0.45}`],
  pop: () => ['-f', 'lavfi', '-i', "aevalsrc='sin(2*PI*(520+1400*exp(-t*38))*t)*exp(-t*26)':d=0.16:s=48000"],
  golpe: () => ['-f', 'lavfi', '-i', "aevalsrc='sin(2*PI*(48+90*exp(-t*22))*t)*exp(-t*8)+0.25*(random(0)*2-1)*exp(-t*60)':d=0.45:s=48000", '-af', 'lowpass=f=900'],
  click: () => ['-f', 'lavfi', '-i', "aevalsrc='(random(0)*2-1)*exp(-t*420)+0.6*sin(2*PI*2400*t)*exp(-t*300)':d=0.04:s=48000"],
  ding: () => ['-f', 'lavfi', '-i', "aevalsrc='sin(2*PI*1318.5*t)*exp(-t*5)+0.35*sin(2*PI*2637*t)*exp(-t*8)':d=0.9:s=48000"],
  tick: () => ['-f', 'lavfi', '-i', "aevalsrc='sin(2*PI*3200*t)*exp(-t*250)':d=0.03:s=48000"],
};
const ALIAS = { 'whoosh-out': 'whoosh', swoosh: 'whoosh', boom: 'golpe', impacto: 'golpe', impact: 'golpe', notificacion: 'ding', chime: 'ding', brillo: 'ding', clic: 'click' };

async function sfxDeReserva(tipo, { dur } = {}) {
  const t = RECETAS[tipo] ? tipo : RECETAS[ALIAS[tipo]] ? ALIAS[tipo] : 'pop';
  const out = cache(`sfx-${t}${dur && t === 'whoosh' ? `-${dur}` : ''}.wav`);
  if (!existsSync(out)) await ffmpegAsync([...RECETAS[t](dur || undefined), '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', out]);
  return out;
}

/** Ruta wav de un efecto de sonido. */
export async function generarSfx(tipo, opciones = {}) {
  const m = await moduloSonido();
  if (m?.generarSfx) {
    try { const r = await m.generarSfx(tipo, opciones); const ruta = typeof r === 'string' ? r : r?.wav || r?.ruta; if (ruta && existsSync(ruta)) return ruta; }
    catch (e) { log(`  [sonido] ${tipo}: ${e.message.split('\n')[0]} (uso el de reserva)`); }
  }
  return sfxDeReserva(tipo, opciones);
}

/** [{ id, nombre, dur?, ancla? }]: ancla = fracción del sonido que cae justo en el instante del evento. */
export async function listarSfx() {
  const m = await moduloSonido();
  try { if (m?.listarSfx) return await m.listarSfx(); } catch { /* reserva */ }
  return Object.keys(RECETAS).map((id) => ({ id, nombre: id, ancla: id === 'whoosh' ? 0.55 : 0 }));
}

export async function listarGeneros() {
  const m = await moduloSonido();
  try { if (m?.listarGeneros) return await m.listarGeneros(); } catch { /* reserva */ }
  return [{ id: 'ambiente', nombre: 'Ambiente' }];
}

/** Colchón tranquilo de reserva: acordes suaves que cambian cada 4 s, con trémolo y paso bajo. */
async function musicaDeReserva({ duracion, semilla = 1 }) {
  const D = Math.ceil(duracion + 1);
  const out = cache(`musica-reserva-${D}-${semilla % 4}.wav`);
  if (existsSync(out)) return { wav: out, golpes: [] };
  const acordes = [[220, 277.18, 329.63], [196, 246.94, 293.66], [174.61, 220, 261.63], [196, 246.94, 329.63]];
  const rot = semilla % 4;
  const nota = (k) => `if(lt(mod(t,16),4),${acordes[(rot) % 4][k]},if(lt(mod(t,16),8),${acordes[(rot + 1) % 4][k]},if(lt(mod(t,16),12),${acordes[(rot + 2) % 4][k]},${acordes[(rot + 3) % 4][k]})))`;
  const env = '(0.6+0.4*sin(PI*mod(t,4)/4))';
  const expr = `${env}*(0.16*sin(2*PI*${nota(0)}*t)+0.12*sin(2*PI*${nota(1)}*t)+0.12*sin(2*PI*${nota(2)}*t)+0.10*sin(2*PI*${nota(0)}/2*t))`;
  await ffmpegAsync(['-f', 'lavfi', '-i', `aevalsrc='${expr}':d=${D}:s=48000`, '-af', 'lowpass=f=1800,tremolo=f=0.5:d=0.3,aecho=0.8:0.6:120|240:0.25|0.15,afade=t=in:d=1',
    '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', out]);
  return { wav: out, golpes: [] };
}

/**
 * La síntesis de música es JavaScript puro y tarda: se hace en un hilo aparte (worker_threads) para no bloquear
 * el proceso (el panel sigue respondiendo mientras tanto).
 */
function enHilo(fn, arg) {
  const url = pathToFileURL(R('sonido', 'index.mjs')).href;
  return new Promise((ok, mal) => {
    const w = new Worker(new URL('./hilo-sonido.mjs', import.meta.url), { workerData: { url, fn, arg }, env: process.env });
    w.once('message', (m) => { w.terminate(); if (m.error) mal(new Error(m.error)); else ok(m.ok); });
    w.once('error', mal);
  });
}

const enCurso = new Map();

/** { wav, golpes: [segundos] } */
export async function generarMusica({ genero, bpm, duracion, semilla = 1 }) {
  const m = await moduloSonido();
  if (m?.generarMusica) {
    try {
      let g = generoMusica(genero); // "electronica", "ambiente"… (panel y órdenes) → los géneros de sonido/
      if (m.listarGeneros) {
        const lista = (await m.listarGeneros()).map((x) => (typeof x === 'string' ? x : x.id));
        if (lista.length && !lista.includes(g)) g = lista[hash(String(genero)) % lista.length];
      }
      // duración redondeada hacia arriba a 15 s: después de un corte se reaprovecha la misma pista (el motor recorta y hace el fundido)
      const arg = { genero: g, bpm, duracion: Math.ceil((duracion + 2) / 15) * 15, semilla };
      const clave = JSON.stringify(arg);
      // la misma pista pedida dos veces a la vez (precalentar + mezclar) se sintetiza una sola vez
      if (!enCurso.has(clave)) enCurso.set(clave, enHilo('generarMusica', arg).finally(() => setTimeout(() => enCurso.delete(clave), 1000)));
      const r = await enCurso.get(clave);
      if (r?.wav && existsSync(r.wav)) return { wav: r.wav, golpes: r.golpes || [], genero: g };
    } catch (e) { log(`  [sonido] música ${genero}: ${e.message.split('\n')[0]} (uso la de reserva)`); }
  }
  return { ...(await musicaDeReserva({ duracion, semilla })), genero: 'reserva' };
}
