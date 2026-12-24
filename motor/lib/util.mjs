/**
 * Utilidades comunes del motor: rutas, configuración, procesos (ffmpeg, ffprobe) y texto.
 * Nada de rutas escritas a mano: la raíz del repo sale de este archivo y los datos del usuario de REELKIT_HOME.
 */
import { spawnSync, spawn } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

/** Raíz del repo (carpeta reelkit/). */
export const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const R = (...xs) => join(RAIZ, ...xs);

/** Carpeta de datos del usuario: REELKIT_HOME o ~/ReelKit. Nunca dentro del repo. */
export function home() {
  return process.env.REELKIT_HOME ? process.env.REELKIT_HOME : join(homedir(), 'ReelKit');
}
export const H = (...xs) => join(home(), ...xs);

export const leerJSON = (f, def) => {
  if (!existsSync(f)) return def;
  try { return JSON.parse(readFileSync(f, 'utf-8')); } catch { return def; }
};
/** Escritura atómica (tmp + rename) para que el panel nunca lea un JSON a medias. */
export function escribirJSON(f, datos) {
  mkdirSync(dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(datos, null, 2));
  renameSync(tmp, f);
}

/** Ajustes por defecto (PLAN.md, "Ajustes por defecto"). config.json del usuario los pisa. */
export const AJUSTES = {
  // OJO: el `idioma` de arriba del config.json es el del PANEL (es/en). El de Whisper va en whisper.idioma.
  whisper: {
    idioma: 'auto',          // idioma del audio: 'auto' (detección) o un código ('es', 'en'…)
    motor: 'auto',           // auto | faster-whisper | openai-whisper | api
    calidad: 'equilibrada',  // rapida (base) | equilibrada (small, beam 1, por lotes) | maxima (small, beam 5)
    modelo: '',              // vacío = el de la calidad; o fija uno ('small', 'medium'…)
    hilos: 0,                // 0 = núcleos físicos
    modeloRapido: 'base',    // el de las órdenes de voz
    prompt: '',              // vocabulario propio (nombres, marcas) que ayuda a Whisper
  },
  cortes: {
    metodo: 'palabras',      // palabras | silencio | ninguno
    hueco_max: 0.28,         // pausas de más de esto se quitan
    corte_antes: 0.06,       // aire antes de la siguiente palabra
    corte_despues: 0.1,      // aire después de la última palabra
    pausa_db_bajo_voz: 18,
    fundido_corte: 0.015,
    cola_final: 0.5,
    retomas: true,           // quitar tomas repetidas y arranques en falso
    silencio_db: -35, silencio_min_seg: 0.28, margen_antes: 0.06, margen_despues: 0.1,
  },
  video: { ancho: 1080, alto: 1920, fps: 30, horizontal: 'cara' }, // horizontal: cara (9:16 siguiendo la cara) | desenfoque
  audio: { lufs: -14, picoDbtp: -1.5, musicaBajoVozDb: 17.5, sfxVolumen: 0.3, fundidoFinal: 2 },
  render: { modo: 'mixto', workers: 0, calidadJpeg: 92, crf: 18, preset: 'medium' }, // modo: mixto | fotogramas
  previa: { modo: 'ligera', escala: 1 / 3, fps: 12, fpsLigera: 24, calidadJpeg: 80, crf: 26 },
  python: '',                // ruta de python si no está en el PATH
  chrome: '',                // ruta de Chrome/Edge si no se detecta
  claves: {},                // { openai, elevenlabs, apimart } (opcionales)
};

function mezclar(a, b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return b === undefined ? a : b;
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = a && typeof a[k] === 'object' && !Array.isArray(a[k]) ? mezclar(a[k], v) : v;
  return out;
}

/** Idioma del audio para Whisper. No se mira el `idioma` de arriba: es el de la interfaz del panel. */
export const idiomaWhisper = (cfg) => (/^[a-z]{2,3}$/.test(cfg?.whisper?.idioma || '') ? cfg.whisper.idioma : 'auto');

export function config() {
  return mezclar(AJUSTES, leerJSON(H('config.json'), {}));
}

export function log(...xs) { if (process.env.REELKIT_SILENCIO !== '1') console.log(...xs); }

/** Ejecuta un binario sin shell. Lanza error con el final de stderr si falla. */
export function sh(cmd, args, { permitirFallo = false, cwd, entrada, env } = {}) {
  const r = spawnSync(cmd, args.map(String), { encoding: 'utf-8', maxBuffer: 1 << 29, cwd, input: entrada, env: env ? { ...process.env, ...env } : process.env, windowsHide: true });
  if (r.error) { if (permitirFallo) return r; throw r.error; }
  if (r.status !== 0 && !permitirFallo) {
    throw new Error(`${cmd} ${args.slice(0, 8).join(' ')} … falló (${r.status}):\n${(r.stderr || r.stdout || '').slice(-2500)}`);
  }
  return r;
}

/** Igual que sh pero asíncrono (no bloquea el panel mientras trabaja ffmpeg o Whisper). */
export function shAsync(cmd, args, { cwd, env, onLinea } = {}) {
  return new Promise((ok, mal) => {
    const p = spawn(cmd, args.map(String), { cwd, env: env ? { ...process.env, ...env } : process.env, windowsHide: true });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; if (onLinea) String(d).split(/\r?\n/).filter(Boolean).forEach(onLinea); });
    p.on('error', mal);
    p.on('close', (code) => {
      if (code === 0) ok({ stdout: out, stderr: err, status: 0 });
      else mal(new Error(`${cmd} ${args.slice(0, 8).join(' ')} … falló (${code}):\n${(err || out).slice(-2500)}`));
    });
  });
}

export const binFfmpeg = () => process.env.REELKIT_FFMPEG || 'ffmpeg';
export const binFfprobe = () => process.env.REELKIT_FFPROBE || 'ffprobe';

export function ffmpeg(args, opts) {
  return sh(binFfmpeg(), ['-y', '-hide_banner', '-loglevel', 'error', ...args], opts);
}
export function ffmpegAsync(args, opts) {
  return shAsync(binFfmpeg(), ['-y', '-hide_banner', '-loglevel', 'error', ...args], opts);
}

/** Duración, tamaño (ya girado), fps, audio y si es HDR. */
export function probe(file) {
  const r = sh(binFfprobe(), ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file]);
  const j = JSON.parse(r.stdout);
  const v = j.streams.find((s) => s.codec_type === 'video');
  const a = j.streams.find((s) => s.codec_type === 'audio');
  let w = v?.width ?? 0, h = v?.height ?? 0;
  const rot = Number(v?.tags?.rotate ?? v?.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0);
  if (Math.abs(rot) % 180 === 90) [w, h] = [h, w];
  const [fn, fd] = String(v?.r_frame_rate || '0/1').split('/').map(Number);
  const trc = v?.color_transfer || '';
  return {
    duracion: Number(j.format?.duration ?? v?.duration ?? a?.duration ?? 0),
    w, h, fps: fd ? fn / fd : 0,
    tieneVideo: !!v, tieneAudio: !!a,
    hdr: /smpte2084|arib-std-b67/.test(trc) || /bt2020/.test(v?.color_primaries || '') && /10/.test(v?.pix_fmt || ''),
    transferencia: trc,
  };
}

export const r3 = (x) => Math.round(x * 1000) / 1000;
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** minúsculas, sin tildes ni signos: para comparar palabras */
export const normal = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ\s-]/g, '').trim();

export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const slug = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 40) || 'reel';

/** Número pseudoaleatorio determinista a partir de una semilla (mulberry32). */
export function azar(semilla) {
  let a = (semilla >>> 0) || 1;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const hash = (s) => [...String(s)].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

/** Ruta como URL file:// (para el navegador). */
export const urlArchivo = (ruta) => 'file:///' + ruta.replace(/\\/g, '/').replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/').replace(/^([a-zA-Z])%3A/, '$1:');
