/**
 * TRANSCRIBIR — tiempos por palabra con Whisper local (faster-whisper u openai-whisper, se detecta cuál hay)
 * o, SOLO si el usuario lo pide (whisper.motor 'openai' o whisper.openaiSiNoHayLocal sin Whisper local), con la API de OpenAI.
 */
import { existsSync, readFileSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { R, H, config, sh, shAsync, ffmpeg, ffmpegAsync, log, r3, normal, idiomaWhisper } from './util.mjs';

const SCRIPT = R('motor', 'lib', 'whisper_local.py');
let pythonCache = null;
let deteccionCache = null;

/**
 * Primer python que funciona: config.python, REELKIT_PYTHON, el python propio de ReelKit (REELKIT_HOME/python,
 * el que deja el instalador), y luego python, python3, py -3 del PATH.
 */
export function buscarPython() {
  if (pythonCache !== null) return pythonCache;
  const cfg = config();
  const propio = process.platform === 'win32' ? H('python', 'Scripts', 'python.exe') : H('python', 'bin', 'python');
  const propioWin = H('python', 'python.exe'); // python "embebido" de Windows, sin carpeta Scripts
  const cand = [[cfg.python], [process.env.REELKIT_PYTHON], [existsSync(propio) ? propio : null], [process.platform === 'win32' && existsSync(propioWin) ? propioWin : null],
    ['python'], ['python3'], ['py', '-3']].filter((c) => c[0]);
  for (const [cmd, ...pre] of cand) {
    const r = sh(cmd, [...pre, '-c', 'import sys;print(sys.version.split()[0])'], { permitirFallo: true });
    if (r.status === 0 && /^3\./.test((r.stdout || '').trim())) {
      pythonCache = { cmd, pre, version: r.stdout.trim() };
      return pythonCache;
    }
  }
  pythonCache = false;
  return pythonCache;
}

/** { 'faster-whisper': bool, 'openai-whisper': bool, cuda: bool, cv2: bool } (o null si no hay python) */
export function detectarWhisper() {
  if (deteccionCache) return deteccionCache;
  const py = buscarPython();
  if (!py) return null;
  const r = sh(py.cmd, [...py.pre, SCRIPT, '--detectar'], { permitirFallo: true });
  try { deteccionCache = JSON.parse((r.stdout || '').trim().split('\n').pop()); } catch { deteccionCache = null; }
  return deteccionCache;
}

export const claveOpenAI = () => (config().claves?.openai || '').trim() || null;

/**
 * Qué motor se usa (función pura, para poder probarla). PRIVACIDAD: por defecto SIEMPRE local.
 * La API de OpenAI solo si (a) el usuario la elige expresamente (whisper.motor 'openai', o 'api' de antes) o
 * (b) no hay Whisper local Y ha marcado whisper.openaiSiNoHayLocal === true. Tener la clave puesta NO basta.
 * @returns {'api'|'faster-whisper'|'openai-whisper'|null}
 */
export function decidirMotor({ pedido = 'auto', clave = null, deteccion = null, openaiSiNoHayLocal = false } = {}) {
  if (pedido === 'openai' || pedido === 'api') return clave ? 'api' : null;
  const d = deteccion || {};
  if (pedido === 'faster-whisper' || pedido === 'openai-whisper') return d[pedido] ? pedido : null;
  const local = d['faster-whisper'] ? 'faster-whisper' : d['openai-whisper'] ? 'openai-whisper' : null;
  if (local) return local;
  return openaiSiNoHayLocal === true && clave ? 'api' : null;
}

/** Qué motor se usará: 'api' | 'faster-whisper' | 'openai-whisper' | null */
export function motorWhisper() {
  const cfg = config();
  const pedido = cfg.whisper?.motor || 'auto';
  const clave = claveOpenAI();
  // no se arranca Python si el usuario ha pedido la API expresamente
  const deteccion = pedido === 'openai' || pedido === 'api' ? null : detectarWhisper();
  return decidirMotor({ pedido, clave, deteccion, openaiSiNoHayLocal: cfg.whisper?.openaiSiNoHayLocal });
}

/**
 * La API devuelve las palabras sin puntuación; el texto completo sí la lleva. Se recorren los dos a la vez
 * para quedarse con la forma escrita (con comas y puntos), que el plan usa para partir frases.
 */
function puntuar(palabras, texto) {
  const tokens = texto.split(/\s+/).filter(Boolean);
  let j = 0;
  return palabras.map((w) => {
    const n = normal(w.word);
    for (let k = j; k < Math.min(tokens.length, j + 4); k++) {
      if (normal(tokens[k]) === n) { j = k + 1; return { ...w, word: tokens[k] }; }
    }
    return w;
  });
}

async function viaAPI(wav, { idioma, prompt }) {
  const mp3 = wav.replace(/\.wav$/, '.mp3');
  await ffmpegAsync(['-i', wav, '-ac', '1', '-ar', '16000', '-c:a', 'libmp3lame', '-b:a', '48k', mp3]);
  const form = new FormData();
  form.append('file', new Blob([readFileSync(mp3)], { type: 'audio/mpeg' }), 'voz.mp3');
  form.append('model', 'whisper-1');
  if (idioma && idioma !== 'auto') form.append('language', idioma);
  form.append('response_format', 'verbose_json');
  form.append('timestamp_granularities[]', 'word');
  form.append('timestamp_granularities[]', 'segment');
  form.append('temperature', '0');
  if (prompt) form.append('prompt', prompt);
  const r = await fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${claveOpenAI()}` }, body: form });
  if (!r.ok) throw new Error(`API de OpenAI ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const d = await r.json();
  const ws = puntuar(d.words || [], d.text || '');
  return { texto: (d.text || '').trim(), idioma: d.language || idioma, motor: 'api', palabras: ws.map((w) => ({ texto: String(w.word).trim(), inicio: w.start, fin: w.end })) };
}

/**
 * Prompt de Whisper a partir del guion: SOLO un glosario con los nombres propios y términos raros, nunca el guion entero.
 * Con el guion completo como prompt, Whisper cree que ese texto ya se ha dicho y se salta la voz que lo repite
 * (con faster-whisper por lotes, un vídeo de 30 s salía como «¿Pero qué es esto? Pruébalo.», 5 palabras).
 * Se queda con palabras con mayúscula que no van al principio de frase, con mayúscula interna o con cifras,
 * y con las *marcadas*. Sin nada de eso, ''.
 */
export function promptDeGuion(guion = '', max = 200) {
  const texto = String(guion || '');
  const vistos = new Set(), terminos = [];
  const anadir = (w) => {
    const l = w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (l.length < 2 || vistos.has(l.toLowerCase())) return;
    vistos.add(l.toLowerCase()); terminos.push(l);
  };
  for (const m of texto.matchAll(/\*([^*]+)\*/g)) for (const w of m[1].split(/\s+/)) anadir(w);
  const limpio = texto.replace(/\*/g, '');
  let inicioFrase = true;
  for (const tok of limpio.split(/\s+/).filter(Boolean)) {
    const w = tok.replace(/^[¿¡"'«“(]+/, '');
    const nombre = /^\p{Lu}/u.test(w) && !inicioFrase;
    const raro = /\p{Ll}\p{Lu}/u.test(w) || /\p{L}.*\d|\d.*\p{L}/u.test(w);
    if (nombre || raro) anadir(w);
    inicioFrase = /[.!?…:]["'»”)]*$/.test(tok);
  }
  let out = '';
  for (const t of terminos) { const sig = out ? `${out}, ${t}` : t; if (sig.length > max) break; out = sig; }
  return out ? `${out}.` : '';
}

/**
 * Ortografía del guion sobre lo transcrito: si una palabra de Whisper coincide con una del guion salvo tildes
 * o mayúsculas («Pruebalo» / «Pruébalo», «reelkit» / «ReelKit»), se escribe como en el guion. Conserva la
 * puntuación de Whisper y la mayúscula de principio de frase. No cambia palabras distintas ni los tiempos.
 */
export function corregirConGuion(palabras = [], guion = '') {
  const clave = (w) => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // clave → { forma, fiable }. fiable = vista a mitad de frase (su mayúscula es de verdad, no de principio de frase).
  // Si para la misma clave hay dos formas fiables distintas, no se toca (null).
  const formas = new Map();
  let iniG = true;
  for (const tok of String(guion || '').replace(/\*/g, '').split(/\s+/).filter(Boolean)) {
    const w = tok.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    const fiable = !iniG;
    iniG = /[.!?…:]["'»”)]*$/.test(tok);
    if (w.length < 2) continue;
    const k = clave(w), prev = formas.get(k);
    if (prev === null) continue;
    if (!prev || (fiable && !prev.fiable)) formas.set(k, { forma: w, fiable });
    else if (fiable && prev.fiable && prev.forma !== w) formas.set(k, null);
  }
  let inicioFrase = true;
  return palabras.map((p) => {
    const m = String(p.texto).match(/^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u);
    const [, pre, nucleo, post] = m || ['', '', String(p.texto), ''];
    const f = nucleo ? formas.get(clave(nucleo)) : null;
    let nuevo = nucleo;
    if (f) {
      const minus = f.forma === f.forma.toLowerCase();
      if (f.fiable && !minus) nuevo = f.forma; // nombre propio o marca: tal cual («ReelKit»)
      else {
        // solo las tildes del guion; la mayúscula, la de la frase de Whisper
        const base = f.forma.toLowerCase();
        nuevo = inicioFrase || /^\p{Lu}/u.test(nucleo) && !f.fiable ? base.charAt(0).toUpperCase() + base.slice(1) : base;
      }
    }
    inicioFrase = /[.!?…]$/.test(post || nucleo);
    return nuevo === nucleo ? p : { ...p, texto: pre + nuevo + post };
  });
}

/** Palabras por segundo por debajo de las cuales una transcripción con prompt se da por rota y se repite sin él. */
export const MIN_PALABRAS_SEG = 0.6;
/** ¿Hay que repetir sin prompt? Solo si había prompt, el audio dura algo y salen muy pocas palabras. */
export function repetirSinPrompt({ prompt, palabras, duracion }) {
  if (!prompt || !(duracion > 6)) return false;
  return (palabras || 0) / duracion < MIN_PALABRAS_SEG;
}

export const CALIDADES_WHISPER = ['rapida', 'equilibrada', 'maxima'];
/** Calidad de Whisper local: 'rapida' | 'equilibrada' (por defecto) | 'maxima'. Ver PERFILES en whisper_local.py. */
export const calidadWhisper = (pedida) => (CALIDADES_WHISPER.includes(pedida) ? pedida : 'equilibrada');

async function viaLocal(wav, motor, { modelo, idioma, prompt, calidad, hilos }) {
  const py = buscarPython();
  if (!py) throw new Error('No encuentro Python 3 (hace falta para Whisper local)');
  const salida = wav.replace(/\.wav$/, '.json');
  await shAsync(py.cmd, [...py.pre, SCRIPT, wav, '--salida', salida, '--motor', motor,
    '--calidad', calidadWhisper(calidad), '--modelo', modelo || '', '--hilos', String(Math.max(0, Math.min(64, Math.round(Number(hilos) || 0)))),
    '--idioma', idioma || 'auto', '--prompt', prompt || ''],
    { env: { PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' } });
  if (!existsSync(salida)) throw new Error('Whisper no generó el JSON');
  return JSON.parse(readFileSync(salida, 'utf-8'));
}

/**
 * Transcribe cualquier audio o vídeo. Devuelve { texto, idioma, motor, palabras: [{ texto, inicio, fin }] }.
 * opciones: { modelo, idioma, prompt, motor, tmp, calidad }. El modelo sale de la calidad (base o small) salvo que
 * se fije en opciones.modelo o en config.whisper.modelo.
 */
export async function transcribirArchivo(ruta, opciones = {}) {
  const cfg = config();
  const tmp = opciones.tmp || join(tmpdir(), `reelkit-whisper-${process.pid}-${Date.now()}`);
  mkdirSync(tmp, { recursive: true });
  const wav = join(tmp, `voz-${Date.now()}.wav`);
  await ffmpegAsync(['-i', ruta, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav]);
  const idioma = opciones.idioma ?? idiomaWhisper(cfg);
  const prompt = [cfg.whisper?.prompt, opciones.prompt].filter(Boolean).join(' ').slice(0, 800);
  const modelo = opciones.modelo || cfg.whisper?.modelo || '';
  const calidad = calidadWhisper(opciones.calidad || cfg.whisper?.calidad);
  let motor = opciones.motor || motorWhisper();
  if (!motor) throw new Error('No hay Whisper local: instala faster-whisper (pip install faster-whisper). Si prefieres la API de OpenAI (tu audio se envía a OpenAI), actívala en Ajustes.');
  let res;
  if (motor === 'api') {
    try { res = await viaAPI(wav, { idioma, prompt }); }
    catch (e) {
      log(`  la API de OpenAI falló (${e.message.split('\n')[0]}); sigo con Whisper local`);
      const d = detectarWhisper();
      motor = d?.['faster-whisper'] ? 'faster-whisper' : d?.['openai-whisper'] ? 'openai-whisper' : null;
      if (!motor) throw e;
    }
  }
  if (!res) res = await viaLocal(wav, motor, { modelo, idioma, prompt, calidad, hilos: cfg.whisper?.hilos });
  // Red de seguridad: si con prompt salen poquísimas palabras, Whisper se ha saltado la voz; se repite sin prompt.
  const duracion = Math.max(0, (statSync(wav).size - 44) / 32000); // wav mono 16 kHz, 16 bits
  if (repetirSinPrompt({ prompt, palabras: res.palabras?.length, duracion })) {
    log(`  Whisper devolvió ${res.palabras?.length || 0} palabras en ${duracion.toFixed(1)} s con prompt; repito sin prompt`);
    const otra = res.motor === 'api'
      ? await viaAPI(wav, { idioma, prompt: '' }).catch(() => null)
      : await viaLocal(wav, motor, { modelo, idioma, prompt: '', calidad, hilos: cfg.whisper?.hilos }).catch(() => null);
    if (otra && (otra.palabras?.length || 0) > (res.palabras?.length || 0)) res = otra;
  }
  if (!opciones.tmp) rmSync(tmp, { recursive: true, force: true });
  res.palabras = (res.palabras || [])
    .map((w) => ({ texto: String(w.texto).trim(), inicio: r3(w.inicio), fin: r3(Math.max(w.fin, w.inicio + 0.06)) }))
    .filter((w) => w.texto);
  return res;
}

/** Ruta corta para las órdenes de voz: webm/ogg/wav → wav 16 kHz → Whisper con el modelo rápido. */
export async function transcribirFragmento(rutaAudio) {
  const cfg = config();
  const t0 = Date.now();
  const res = await transcribirArchivo(rutaAudio, { modelo: cfg.whisper?.modeloRapido || 'base', calidad: 'rapida', motor: motorWhisper() });
  return { texto: res.texto.trim(), idioma: res.idioma, motor: res.motor, ms: Date.now() - t0 };
}

export { ffmpeg };
