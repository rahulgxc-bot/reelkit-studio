// Motor de mentira con la misma interfaz que motor/index.mjs.
// Sirve para desarrollar y probar el panel sin el motor real: genera vistas previas
// 540x960 con ffmpeg a partir del vídeo subido (o de colores si no hay vídeo), planes
// creíbles por estilo, historial con deshacer/rehacer y un render "final" escalado.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { reelkitHome, leerConfig } from './config.mjs';

export const ES_STUB = true;

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const dirProyecto = (id) => join(reelkitHome(), 'proyectos', id);
const leerJson = (ruta, def = null) => { try { return JSON.parse(readFileSync(ruta, 'utf8')); } catch { return def; } };
const escribirJson = (ruta, datos) => writeFileSync(ruta, JSON.stringify(datos, null, 2));

function ejecutar(bin, args, { onLinea } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { windowsHide: true });
    let err = '';
    let buf = '';
    p.stdout.on('data', (d) => {
      if (!onLinea) return;
      buf += d.toString();
      const lineas = buf.split(/\r?\n/);
      buf = lineas.pop();
      lineas.forEach(onLinea);
    });
    p.stderr.on('data', (d) => { err += d.toString(); if (err.length > 20000) err = err.slice(-10000); });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${bin} salió con ${code}: ${err.slice(-600)}`))));
  });
}

function hay(bin, args = ['-version']) {
  try {
    const r = spawnSync(bin, args, { windowsHide: true, timeout: 8000, encoding: 'utf8' });
    return r.status === 0 ? (r.stdout || r.stderr || '').split(/\r?\n/)[0] : null;
  } catch { return null; }
}

function duracionDe(ruta) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', ruta], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
  const d = parseFloat(r.stdout);
  return Number.isFinite(d) ? d : null;
}

function tieneAudio(ruta) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', ruta], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
  return !!(r.stdout || '').trim();
}

export function rutaNavegador() {
  const candidatos = process.platform === 'win32'
    ? [
      join(process.env['PROGRAMFILES'] || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      join(process.env['PROGRAMFILES'] || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    ]
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
      : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium', '/usr/bin/microsoft-edge'];
  if (process.env.REELKIT_CHROME && existsSync(process.env.REELKIT_CHROME)) return process.env.REELKIT_CHROME;
  return candidatos.find((c) => c && existsSync(c)) || null;
}

const ARREGLOS = {
  win32: { ffmpeg: 'winget install Gyan.FFmpeg', chrome: 'winget install Google.Chrome', whisper: 'python -m pip install -U faster-whisper' },
  darwin: { ffmpeg: 'brew install ffmpeg', chrome: 'brew install --cask google-chrome', whisper: 'python3 -m pip install -U faster-whisper' },
  linux: { ffmpeg: 'sudo apt install ffmpeg', chrome: 'sudo apt install chromium', whisper: 'python3 -m pip install -U faster-whisper' },
};

export async function doctor({ idioma = 'es' } = {}) {
  const a = ARREGLOS[process.platform] || ARREGLOS.linux;
  const checks = [];
  const T = (es, en) => (idioma === 'en' ? en : es);
  const ffmpeg = hay('ffmpeg');
  checks.push({ id: 'ffmpeg', nombre: 'FFmpeg', ok: !!ffmpeg, detalle: ffmpeg ? ffmpeg.replace(/ Copyright.*/, '') : T('No está instalado o no está en el PATH.', 'Not installed or not in your PATH.'), arreglo: ffmpeg ? null : a.ffmpeg });
  const ffprobe = hay('ffprobe');
  checks.push({ id: 'ffprobe', nombre: 'FFprobe', ok: !!ffprobe, detalle: ffprobe ? T('Viene con FFmpeg.', 'Comes with FFmpeg.') : T('Viene con FFmpeg: instálalo y se arregla solo.', 'Comes with FFmpeg: install it and this fixes itself.'), arreglo: ffprobe ? null : a.ffmpeg });
  const nav = rutaNavegador();
  checks.push({ id: 'chrome', nombre: T('Chrome, Chromium o Edge', 'Chrome, Chromium or Edge'), ok: !!nav, detalle: nav ? T('Se usa para dibujar subtítulos y animaciones.', 'Used to draw captions and animations.') : T('Hace falta un navegador Chromium para renderizar.', 'A Chromium browser is needed to render.'), arreglo: nav ? null : a.chrome });
  const py = process.platform === 'win32' ? 'python' : 'python3';
  const w = spawnSync(py, ['-c', "import importlib.util as u;print('faster-whisper' if u.find_spec('faster_whisper') else ('openai-whisper' if u.find_spec('whisper') else ''))"], { encoding: 'utf8', windowsHide: true, timeout: 10000 });
  const whisper = (w.stdout || '').trim();
  checks.push({ id: 'whisper', nombre: T('Whisper local', 'Local Whisper'), ok: !!whisper, detalle: whisper ? T(`Transcribe en tu PC con ${whisper}.`, `Transcribes on your computer with ${whisper}.`) : T('Sin Whisper no se puede transcribir en local (o pon una clave de OpenAI).', "Without Whisper you can't transcribe locally (or add an OpenAI key)."), arreglo: whisper ? null : a.whisper });
  const gpu = hay('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader']);
  checks.push({ id: 'gpu', nombre: T('GPU NVIDIA', 'NVIDIA GPU'), ok: !!gpu, opcional: true, detalle: gpu ? T(`${gpu}: Whisper irá rápido.`, `${gpu}: Whisper will be fast.`) : T('Opcional. Sin GPU, Whisper va en el procesador y tarda más.', 'Optional. Without a GPU, Whisper runs on the CPU and takes longer.'), arreglo: null });
  const claves = leerConfig().claves;
  for (const [id, marca] of [['openai', 'OpenAI'], ['elevenlabs', 'ElevenLabs'], ['apimart', 'APIMart']]) {
    if (claves[id]) checks.push({ id: `clave-${id}`, nombre: T(`Clave de ${marca}`, `${marca} key`), ok: true, opcional: true, detalle: T('Configurada (no se ha comprobado contra el servicio en modo de prueba).', 'Set up (not checked against the service in test mode).'), arreglo: null });
  }
  await espera(400);
  return { checks };
}

function nuevoId() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `p${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${randomBytes(2).toString('hex')}`;
}

export async function crearProyecto({ videos = [], guion = '', nombre = '' } = {}) {
  const id = nuevoId();
  const dir = dirProyecto(id);
  mkdirSync(join(dir, 'planes'), { recursive: true });
  mkdirSync(join(dir, 'historial'), { recursive: true });
  mkdirSync(join(dir, 'previas'), { recursive: true });
  mkdirSync(join(dir, 'salida'), { recursive: true });
  const proyecto = { id, nombre: nombre || 'Reel sin título', fuentes: videos, guion: guion || '', creado: new Date().toISOString(), estilo: null, version: 0, estado: 'nuevo' };
  escribirJson(join(dir, 'proyecto.json'), proyecto);
  return { id, dir };
}

const TEXTO_FALSO = 'Hoy te enseño a editar un reel en dos minutos sin pagar nada. Primero quitas los silencios, luego eliges un estilo y al final lo exportas. Así de fácil. Guárdalo para luego y sígueme para más trucos como este.';

function palabrasFalsas(guion, dur) {
  const palabras = (guion && guion.trim() ? guion : TEXTO_FALSO).replace(/\s+/g, ' ').trim().split(' ').slice(0, 400);
  const paso = Math.max(0.22, Math.min(0.6, (dur - 0.4) / palabras.length));
  let t = 0.15;
  return palabras.map((p) => {
    const desde = t;
    const hasta = Math.min(dur, t + paso * 0.85);
    t += paso + (/[.,]$/.test(p) ? 0.18 : 0);
    return { texto: p, desde: +desde.toFixed(2), hasta: +hasta.toFixed(2) };
  }).filter((w) => w.desde < dur - 0.1);
}

function planFalso(estilo, dur, palabras, gustos) {
  const ev = [];
  let n = 1;
  const add = (o) => ev.push({ id: `e${n++}`, ...o });
  const claves = palabras.filter((w) => w.texto.length > 6).slice(0, 3).map((w) => w.texto.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase());
  if (estilo === 'limpio') {
    for (let t = 3; t < dur - 1; t += 7.5) add({ t: +t.toFixed(1), dur: 0.8, tipo: 'zoom', params: { escala: 1.08 } });
  } else if (estilo === 'viral') {
    add({ t: 0, dur: 1.2, tipo: 'gancho', params: { texto: 'ESTO NO LO SABÍAS' } });
    add({ t: 0, dur: 0.5, tipo: 'sfx', params: { sonido: 'golpe', volumen: 0.3 } });
    for (let t = 2.5; t < dur - 1; t += 4.2) add({ t: +t.toFixed(1), dur: 0.6, tipo: 'zoom', params: { escala: 1.15 } });
    for (let t = 6; t < dur - 1; t += 9) {
      add({ t: +t.toFixed(1), dur: 0.25, tipo: 'efecto', params: { nombre: 'flash' } });
      add({ t: +t.toFixed(1), dur: 0.5, tipo: 'sfx', params: { sonido: 'whoosh', volumen: 0.3 } });
    }
    if (claves[0]) add({ t: Math.min(dur - 1, 10), dur: 0.9, tipo: 'efecto', params: { nombre: 'palabra-gigante', texto: claves[0].toUpperCase() } });
  } else {
    add({ t: Math.min(4, dur / 4), dur: 4, tipo: 'escena', params: { escena: 'crecimiento', estilo: 'papel', modo: 'tarjeta' } });
    if (dur > 14) add({ t: +(dur / 2).toFixed(1), dur: 4, tipo: 'escena', params: { escena: 'calendario', estilo: 'papel', modo: 'fondo' } });
    add({ t: 1.5, dur: 0.6, tipo: 'zoom', params: { escala: 1.1 } });
  }
  ev.sort((a, b) => a.t - b.t);
  const ritmoDb = { tranquilo: -20, medio: -18, rapido: -17 }[gustos?.ritmo] ?? -18;
  return {
    version: 1,
    estilo,
    duracion: +dur.toFixed(2),
    tramos: [{ desde: 0, hasta: +dur.toFixed(2) }],
    subtitulos: { estilo: estilo === 'limpio' ? 'dos-palabras-blanco' : estilo === 'viral' ? 'palabra-a-palabra-color' : 'caja-suave', posicionY: 0.7, claves },
    eventos: ev,
    audio: {
      musica: gustos?.musica?.activa === false ? { genero: 'ninguna', volumenDb: ritmoDb, fundidoFinal: 1.5 } : { genero: gustos?.musica?.genero && gustos.musica.genero !== 'estilo' ? gustos.musica.genero : estilo === 'viral' ? 'electronica' : 'lofi', volumenDb: ritmoDb, fundidoFinal: 1.5 },
      voz: { ganancia: 0 },
      sfx: { ganancia: 0 },
    },
  };
}

const FILTROS = {
  limpio: 'eq=contrast=1.02:saturation=1.0',
  viral: 'eq=contrast=1.14:saturation=1.35:brightness=0.01',
  animado: 'hue=h=18:s=1.15,eq=contrast=1.05',
};
const COLORES = { limpio: ['0x1f3a4d', '0x0e1a24'], viral: ['0x7a2410', '0x1a0d08'], animado: ['0x2c4a1a', '0x0d1a0b'] };

async function generarPrevia(fuente, estilo, salida, dur) {
  const base = ['-y', '-hide_banner', '-loglevel', 'error'];
  if (fuente) {
    const audio = tieneAudio(fuente);
    const args = [...base, '-t', String(dur), '-i', fuente];
    if (!audio) args.push('-f', 'lavfi', '-t', String(dur), '-i', 'anullsrc=r=44100:cl=stereo');
    args.push('-vf', `scale=540:960:force_original_aspect_ratio=increase,crop=540:960,${FILTROS[estilo] || 'null'},fps=30,format=yuv420p`,
      '-map', '0:v:0', '-map', audio ? '0:a:0' : '1:a:0', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28',
      '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', '-shortest', salida);
    await ejecutar('ffmpeg', args);
  } else {
    const [c0, c1] = COLORES[estilo] || COLORES.limpio;
    await ejecutar('ffmpeg', [...base, '-f', 'lavfi', '-i', `gradients=s=540x960:c0=${c0}:c1=${c1}:x0=0:y0=0:x1=540:y1=960:speed=0.02:d=${dur}:r=30`,
      '-f', 'lavfi', '-i', `sine=f=220:d=${dur}`, '-af', 'volume=0.05', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '64k', '-movflags', '+faststart', '-shortest', salida]);
  }
}

// Como el motor real, deja `aviso` + `avisoCodigo` al terminar los planes. Para probar cómo se ve en el panel:
// REELKIT_STUB_AVISO=sin_voz (o sin_whisper).
const AVISOS_FALSOS = {
  sin_voz: 'No he encontrado voz en el vídeo: lo dejo entero, sin quitar silencios ni poner subtítulos. Puedes cortar y añadir efectos con órdenes.',
  sin_whisper: 'No hay Whisper local: he cortado los silencios por volumen y el reel sale sin subtítulos.',
};
function guardarAvisoFalso(dir) {
  const codigo = process.env.REELKIT_STUB_AVISO;
  if (!AVISOS_FALSOS[codigo]) return;
  const p = leerJson(join(dir, 'proyecto.json'));
  escribirJson(join(dir, 'proyecto.json'), { ...p, aviso: AVISOS_FALSOS[codigo], avisoCodigo: codigo });
}

export async function procesar(id, { estilos = ['limpio', 'viral', 'animado'], onProgreso = () => {} } = {}) {
  const dir = dirProyecto(id);
  const proyecto = leerJson(join(dir, 'proyecto.json'));
  if (!proyecto) throw new Error('proyecto_no_existe');
  const gustos = leerConfig().gustos;
  const total = 4;
  const avisar = (paso, nombre, pct) => onProgreso({ paso, total, nombre, pct: Math.round(pct) });

  // 1. Transcribiendo (como el motor real: primero se transcribe y las palabras deciden los cortes)
  const fuente = (proyecto.fuentes || []).find((f) => existsSync(f)) || null;
  const durFuente = fuente ? duracionDe(fuente) : null;
  const dur = Math.max(6, Math.min(durFuente || 24, 30));
  const palabras = palabrasFalsas(proyecto.guion, dur);
  for (let i = 0; i <= 10; i++) { avisar(1, 'Transcribiendo', i * 10); await espera(220); }

  // 2. Quitando silencios
  for (let i = 0; i <= 10; i++) { avisar(2, 'Quitando silencios', i * 10); await espera(160); }
  escribirJson(join(dir, 'palabras.json'), palabras.map(({ texto, desde, hasta }) => ({ texto, inicio: desde, fin: hasta })));

  // 3. Creando 3 estilos
  for (const [i, e] of estilos.entries()) {
    escribirJson(join(dir, 'planes', `${e}.json`), planFalso(e, dur, palabras, gustos));
    if (i === estilos.length - 1) guardarAvisoFalso(dir);
    avisar(3, 'Creando 3 estilos', ((i + 1) / estilos.length) * 100);
    await espera(300);
  }

  // 4. Vistas previas (ffmpeg de verdad)
  avisar(4, 'Vistas previas', 0);
  for (const [i, e] of estilos.entries()) {
    await generarPrevia(fuente, e, join(dir, 'previas', `${e}.mp4`), dur);
    avisar(4, 'Vistas previas', ((i + 1) / estilos.length) * 100);
  }
  Object.assign(proyecto, leerJson(join(dir, 'proyecto.json')) || {}); // conserva el aviso (guardarAvisoFalso)
  proyecto.estado = 'procesado';
  proyecto.estilos = estilos;
  proyecto.duracionFuente = durFuente;
  escribirJson(join(dir, 'proyecto.json'), proyecto);
  return { id, estilos };
}

// ── Historial ──
function historial(dir) {
  const h = join(dir, 'historial');
  mkdirSync(h, { recursive: true });
  return readdirSync(h).filter((f) => /^\d{3}\.json$/.test(f)).sort();
}
const rutaVersion = (dir, n) => join(dir, 'historial', `${String(n).padStart(3, '0')}.json`);

function planActual(dir) {
  const proyecto = leerJson(join(dir, 'proyecto.json'));
  if (!proyecto?.estilo) return null;
  return leerJson(rutaVersion(dir, proyecto.version || 0));
}

export async function elegirEstilo(id, estilo) {
  const dir = dirProyecto(id);
  const proyecto = leerJson(join(dir, 'proyecto.json'));
  const plan = leerJson(join(dir, 'planes', `${estilo}.json`));
  if (!proyecto || !plan) throw new Error('estilo_no_existe');
  for (const f of historial(dir)) rmSync(join(dir, 'historial', f), { force: true });
  escribirJson(rutaVersion(dir, 0), plan);
  proyecto.estilo = estilo;
  proyecto.version = 0;
  proyecto.versionMax = 0;
  escribirJson(join(dir, 'proyecto.json'), proyecto);
  return { plan };
}

// Final → base (stub: la base es la vista previa original)
function finalABase(tramos, t) {
  let acc = 0;
  for (const tr of tramos) {
    const len = tr.hasta - tr.desde;
    if (t <= acc + len + 1e-6) return tr.desde + (t - acc);
    acc += len;
  }
  return tramos.length ? tramos[tramos.length - 1].hasta : t;
}

function quitarDeTramos(tramos, a, b) {
  const out = [];
  for (const tr of tramos) {
    if (b <= tr.desde || a >= tr.hasta) { out.push(tr); continue; }
    if (a > tr.desde) out.push({ desde: tr.desde, hasta: +a.toFixed(3) });
    if (b < tr.hasta) out.push({ desde: +b.toFixed(3), hasta: tr.hasta });
  }
  return out.filter((t) => t.hasta - t.desde > 0.04);
}

const ORDENES_VALIDAS = ['zoom', 'cortar', 'volumen', 'efecto', 'sfx', 'subtitulos', 'escena', 'quitar', 'musica'];

export async function aplicarOrden(id, orden) {
  const dir = dirProyecto(id);
  const proyecto = leerJson(join(dir, 'proyecto.json'));
  const plan = planActual(dir);
  if (!proyecto || !plan) throw new Error('elige_estilo_primero');
  if (!orden || !ORDENES_VALIDAS.includes(orden.tipo)) throw new Error('orden_no_valida');
  const nuevo = structuredClone(plan);
  const sigId = () => `e${1 + Math.max(0, ...nuevo.eventos.map((e) => parseInt(String(e.id).slice(1), 10) || 0))}`;
  const cambio = { tipo: orden.tipo };
  const clamp = (t) => Math.max(0, Math.min(nuevo.duracion, Number(t) || 0));

  switch (orden.tipo) {
    case 'zoom': case 'efecto': case 'sfx': case 'escena': {
      const ev = { id: sigId(), t: clamp(orden.t), tipo: orden.tipo, params: { ...(orden.params || {}) } };
      if (orden.tipo === 'zoom') ev.dur = orden.dur ?? 0.6;
      if (orden.tipo === 'efecto') { ev.dur = orden.dur ?? (orden.nombre === 'palabra-gigante' ? 0.9 : 0.3); ev.params.nombre = orden.nombre; }
      if (orden.tipo === 'sfx') { ev.dur = 0.5; ev.params.sonido = orden.sonido; ev.params.volumen ??= 0.3; }
      if (orden.tipo === 'escena') ev.dur = orden.dur ?? 4;
      nuevo.eventos.push(ev);
      nuevo.eventos.sort((a, b) => a.t - b.t);
      cambio.evento = ev;
      break;
    }
    case 'cortar': {
      const a = clamp(Math.min(orden.desde, orden.hasta));
      const b = clamp(Math.max(orden.desde, orden.hasta));
      if (b - a < 0.05) throw new Error('rango_vacio');
      const ba = finalABase(nuevo.tramos, a);
      const bb = finalABase(nuevo.tramos, b);
      nuevo.tramos = quitarDeTramos(nuevo.tramos, ba, bb);
      const len = b - a;
      nuevo.eventos = nuevo.eventos.filter((e) => e.t < a || e.t >= b).map((e) => (e.t >= b ? { ...e, t: +(e.t - len).toFixed(2) } : e));
      nuevo.duracion = +(nuevo.duracion - len).toFixed(2);
      cambio.desde = a; cambio.hasta = b;
      break;
    }
    case 'volumen': {
      const pista = ['musica', 'voz', 'sfx'].includes(orden.pista) ? orden.pista : 'musica';
      nuevo.audio[pista] ||= {};
      if (orden.desde !== undefined && orden.hasta !== undefined) {
        nuevo.audio[pista].tramos ||= [];
        nuevo.audio[pista].tramos.push({ desde: orden.desde, hasta: orden.hasta, db: orden.db });
      } else if (pista === 'musica') nuevo.audio.musica.volumenDb = (nuevo.audio.musica.volumenDb ?? -18) + Number(orden.db || 0);
      else nuevo.audio[pista].ganancia = (nuevo.audio[pista].ganancia ?? 0) + Number(orden.db || 0);
      cambio.pista = pista; cambio.db = orden.db;
      break;
    }
    case 'subtitulos':
      nuevo.subtitulos = { ...nuevo.subtitulos, ...(orden.params || {}) };
      break;
    case 'musica':
      nuevo.audio.musica = { ...nuevo.audio.musica, ...(orden.params || {}) };
      break;
    case 'quitar': {
      const ev = nuevo.eventos.find((e) => e.id === orden.id);
      if (!ev) throw new Error('evento_no_existe');
      nuevo.eventos = nuevo.eventos.filter((e) => e.id !== orden.id);
      cambio.evento = ev;
      break;
    }
    default: break;
  }
  const v = (proyecto.version || 0) + 1;
  escribirJson(rutaVersion(dir, v), nuevo);
  proyecto.version = v;
  proyecto.versionMax = v; // al aplicar una orden se pierde el "rehacer"
  escribirJson(join(dir, 'proyecto.json'), proyecto);
  await espera(120);
  return { plan: nuevo, cambio };
}

export async function deshacer(id) {
  const dir = dirProyecto(id);
  const proyecto = leerJson(join(dir, 'proyecto.json'));
  if (!proyecto || !(proyecto.version > 0)) throw new Error('nada_que_deshacer');
  proyecto.version -= 1;
  escribirJson(join(dir, 'proyecto.json'), proyecto);
  return { plan: planActual(dir), version: proyecto.version };
}

export async function rehacer(id) {
  const dir = dirProyecto(id);
  const proyecto = leerJson(join(dir, 'proyecto.json'));
  if (!proyecto || !((proyecto.versionMax ?? 0) > (proyecto.version ?? 0))) throw new Error('nada_que_rehacer');
  proyecto.version += 1;
  escribirJson(join(dir, 'proyecto.json'), proyecto);
  return { plan: planActual(dir), version: proyecto.version };
}

// Vista previa: la del estilo, con los cortes aplicados (solo cortes: el stub no dibuja efectos).
export async function previsualizar(id) {
  const dir = dirProyecto(id);
  const proyecto = leerJson(join(dir, 'proyecto.json'));
  const plan = planActual(dir);
  if (!plan) throw new Error('elige_estilo_primero');
  const original = join(dir, 'previas', `${proyecto.estilo}.mp4`);
  const unico = plan.tramos.length === 1 && plan.tramos[0].desde === 0;
  if (unico) return original;
  const clave = plan.tramos.map((t) => `${t.desde.toFixed(2)}-${t.hasta.toFixed(2)}`).join('_');
  const salida = join(dir, 'previas', `${proyecto.estilo}-${Buffer.from(clave).toString('base64url').slice(0, 40)}.mp4`);
  if (existsSync(salida)) return salida;
  const sel = plan.tramos.map((t) => `between(t,${t.desde},${t.hasta})`).join('+');
  await ejecutar('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', original,
    '-vf', `select='${sel}',setpts=N/FRAME_RATE/TB`, '-af', `aselect='${sel}',asetpts=N/SR/TB`,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', salida]);
  return salida;
}

export async function render(id, { calidad = 'final', onProgreso = () => {} } = {}) {
  const dir = dirProyecto(id);
  const previa = await previsualizar(id);
  const plan = planActual(dir);
  const salida = join(dir, 'salida', 'final.mp4');
  mkdirSync(join(dir, 'salida'), { recursive: true });
  const total = Math.max(0.1, plan?.duracion || duracionDe(previa) || 10);
  onProgreso({ paso: 1, total: 2, nombre: 'Montando', pct: 0 });
  await espera(500);
  onProgreso({ paso: 1, total: 2, nombre: 'Montando', pct: 100 });
  await ejecutar('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1', '-i', previa,
    '-vf', 'scale=1080:1920:flags=lanczos', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
    '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', salida], {
    onLinea: (l) => {
      const m = l.match(/^out_time_(?:us|ms)=(\d+)/);
      if (m) onProgreso({ paso: 2, total: 2, nombre: 'Exportando', pct: Math.min(99, (Number(m[1]) / 1e6 / total) * 100) });
    },
  });
  onProgreso({ paso: 2, total: 2, nombre: 'Exportando', pct: 100 });
  return salida;
}

const FRASES_VOZ = ['en el segundo 3 pon un zoom', 'baja un poco la música', 'pon un flash en el 6', 'mete un whoosh en el 2'];
let vozN = 0;
export async function transcribirFragmento(rutaAudio) {
  if (!existsSync(rutaAudio)) throw new Error('audio_no_existe');
  await espera(700);
  return { texto: FRASES_VOZ[vozN++ % FRASES_VOZ.length] };
}

export async function listarProyectos() {
  const base = join(reelkitHome(), 'proyectos');
  if (!existsSync(base)) return [];
  return readdirSync(base)
    .filter((d) => existsSync(join(base, d, 'proyecto.json')))
    .map((d) => {
      const p = leerJson(join(base, d, 'proyecto.json'), {});
      const plan = p.estilo ? leerJson(rutaVersion(join(base, d), p.version || 0)) : null;
      return { id: d, nombre: p.nombre, creado: p.creado, estilo: p.estilo, estado: p.estado, duracion: plan?.duracion ?? null, exportado: existsSync(join(base, d, 'salida', 'final.mp4')) };
    })
    .sort((a, b) => String(b.creado).localeCompare(String(a.creado)));
}

export async function leerProyecto(id) {
  const dir = dirProyecto(id);
  const proyecto = leerJson(join(dir, 'proyecto.json'));
  if (!proyecto) throw new Error('proyecto_no_existe');
  return {
    ...proyecto,
    plan: planActual(dir),
    puedeDeshacer: (proyecto.version || 0) > 0,
    puedeRehacer: (proyecto.versionMax ?? 0) > (proyecto.version ?? 0),
  };
}

// No está en el contrato todavía: variaciones de un estilo (TODO del motor).
export async function variarEstilo(id, estilo, { cuanto = 'poco' } = {}) {
  const dir = dirProyecto(id);
  const plan = leerJson(join(dir, 'planes', `${estilo}.json`));
  if (!plan) throw new Error('estilo_no_existe');
  const factor = cuanto === 'mucho' ? 0.45 : 0.15;
  plan.eventos = plan.eventos.map((e) => ({ ...e, t: +Math.max(0, Math.min(plan.duracion - 0.3, e.t + (Math.random() - 0.5) * 6 * factor)).toFixed(2) }));
  if (cuanto === 'mucho') plan.subtitulos.posicionY = plan.subtitulos.posicionY > 0.6 ? 0.47 : 0.7;
  plan.variacion = (plan.variacion || 0) + 1;
  escribirJson(join(dir, 'planes', `${estilo}.json`), plan);
  await espera(cuanto === 'mucho' ? 1600 : 900);
  return { plan, previa: join(dir, 'previas', `${estilo}.mp4`) };
}

