#!/usr/bin/env node
// Panel de ReelKit Studio: servidor http de Node sin framework.
// Escucha solo en 127.0.0.1. API REST + SSE para el progreso + subidas por streaming.
import http from 'node:http';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, rmSync, renameSync, openSync, readSync, closeSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve, relative, extname, sep, basename } from 'node:path';
import { reelkitHome, configPublica, actualizarConfig, leerConfig, IDIOMAS } from './config.mjs';
import { cargarMotor, cargarEscenas, cargarNombresPiezas } from './motor.mjs';
import { interpretar } from '../ordenes/interpretar.mjs';
import { montarIa } from './ia.mjs';
import { montarClaude, escribirActivo } from './claude.mjs';

const AQUI = dirname(fileURLToPath(import.meta.url));
const PUBLICO = join(AQUI, 'public');
const I18N = join(AQUI, '..', 'i18n');
const PUERTO = Number(process.env.REELKIT_PUERTO || process.env.PORT || 4777);
const HOST = '127.0.0.1';
const HOME = reelkitHome();
const MAX_SUBIDA = 8 * 1024 ** 3; // 8 GB (vídeos)
const MAX_IMAGEN = 50 * 1024 ** 2; // 50 MB (imágenes de la biblioteca)
const MAX_VOZ = 25 * 1024 ** 2; // 25 MB (órdenes de voz)
const MAX_SSE = 64; // conexiones SSE abiertas a la vez por canal de eventos
const ESTILOS = ['limpio', 'viral', 'animado'];
const EXT_VIDEO = ['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi'];
const EXT_IMAGEN = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];

// Textos del servidor en todos los idiomas que haya en i18n/ (es es el de reserva).
const TEXTOS = Object.fromEntries(IDIOMAS.filter((i) => existsSync(join(I18N, `${i}.json`)))
  .map((i) => [i, JSON.parse(readFileSync(join(I18N, `${i}.json`), 'utf8'))]));
// Idioma de una petición: el elegido en Ajustes; si no, el primero de Accept-Language que tengamos; si no, es.
function idiomaDe(req) {
  const elegido = leerConfig().idioma;
  if (TEXTOS[elegido]) return elegido;
  for (const parte of String(req?.headers?.['accept-language'] || '').split(',')) {
    const cod = parte.trim().slice(0, 2).toLowerCase();
    if (TEXTOS[cod]) return cod;
  }
  return 'es';
}
// El motor y los proveedores hablan español o inglés: con el panel en otro idioma (de, fr…) responden en inglés.
const idiomaMotor = (idioma) => (idioma === 'es' ? 'es' : 'en');
const errorTexto = (codigo, idioma = 'es') => {
  const e = (TEXTOS[idioma] || TEXTOS.es).servidor?.errores || {};
  return e[codigo] || TEXTOS.es.servidor?.errores?.[codigo] || e.desconocido || codigo;
};

const { motor, stub, faltan, motivo } = await cargarMotor();
const escenas = await cargarEscenas();
const nombresPiezas = await cargarNombresPiezas(); // nombres en inglés de escenas y sonidos (panel en inglés)
const VERSION = JSON.parse(readFileSync(join(AQUI, '..', 'package.json'), 'utf8')).version;

// ───────────────────────── utilidades ─────────────────────────

class ErrorHttp extends Error {
  constructor(estado, codigo, extra = {}) { super(codigo); this.estado = estado; this.codigo = codigo; Object.assign(this, extra); }
}

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
// Nombres que Windows reserva para dispositivos (CON, NUL, COM1…), con o sin extensión.
const RESERVADO_WIN = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)(\.|$)/i;
function validarId(id) {
  if (typeof id !== 'string' || !ID_RE.test(id) || RESERVADO_WIN.test(id)) throw new ErrorHttp(400, 'id_no_valido');
  return id;
}

// Devuelve una ruta absoluta dentro de REELKIT_HOME o lanza 403.
function dentroDeHome(...partes) {
  const ruta = resolve(HOME, ...partes);
  if (ruta !== HOME && !ruta.startsWith(HOME + sep)) throw new ErrorHttp(403, 'ruta_fuera');
  return ruta;
}

// Ruta de /media/… y de /api/onda: cada trozo tiene que ser un nombre normal (nada de "..", "\", ":", bytes nulos
// ni nombres reservados de Windows) y la primera carpeta tiene que ser una de las permitidas. Así %2f, %5c y
// %2e%2e no sirven para llegar a config.json, tareas.json ni a nada fuera de REELKIT_HOME.
function rutaMedia(partes, permitidas) {
  if (!Array.isArray(partes) || partes.length < 2 || !permitidas.includes(partes[0])) throw new ErrorHttp(403, 'ruta_fuera');
  for (const p of partes) {
    if (!p || p === '.' || p === '..' || /[\\:\0]/.test(p) || /[. ]$/.test(p) || RESERVADO_WIN.test(p)) throw new ErrorHttp(403, 'ruta_fuera');
  }
  const ruta = dentroDeHome(...partes);
  const rel = relative(HOME, ruta).split(sep);
  if (!permitidas.includes(rel[0]) || rel.includes('..')) throw new ErrorHttp(403, 'ruta_fuera');
  return ruta;
}

function esDeHome(ruta) {
  const r = resolve(ruta);
  return r.startsWith(HOME + sep);
}

function urlMedia(ruta) {
  if (!ruta || !existsSync(ruta) || !esDeHome(ruta)) return null;
  const rel = relative(HOME, resolve(ruta)).split(sep).map(encodeURIComponent).join('/');
  return `/media/${rel}?v=${Math.round(statSync(ruta).mtimeMs)}`;
}

function nombreSeguro(nombre, def = 'archivo') {
  // basename de los dos sistemas: en Mac/Linux "..\\..\\x" no se parte por "\", así que se quita a mano.
  const base = String(nombre || def).replace(/\0/g, '').split(/[\\/]/).pop();
  let limpio = base.normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/^[.-]+/, '').replace(/\.{2,}/g, '.').slice(0, 80).replace(/[.-]+$/, '');
  if (RESERVADO_WIN.test(limpio)) limpio = `_${limpio}`;
  return limpio || def;
}

// Comprueba que lo subido es de verdad del tipo que dice su extensión (mira los primeros bytes).
function cabeceraDe(ruta, n = 16) {
  const fd = openSync(ruta, 'r');
  try { const b = Buffer.alloc(n); const leidos = readSync(fd, b, 0, n, 0); return b.subarray(0, leidos); } finally { closeSync(fd); }
}
function tipoReal(ruta, ext) {
  const b = cabeceraDe(ruta);
  const ascii = (desde, hasta) => b.subarray(desde, hasta).toString('latin1');
  switch (ext) {
    case '.mp4': case '.mov': case '.m4v': case '.m4a':
      return ascii(4, 8) === 'ftyp' || ['moov', 'mdat', 'wide', 'free', 'skip'].includes(ascii(4, 8));
    case '.webm': case '.mkv': return b.length >= 4 && b.readUInt32BE(0) === 0x1a45dfa3;
    case '.avi': return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'AVI ';
    case '.wav': return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE';
    case '.ogg': return ascii(0, 4) === 'OggS';
    case '.jpg': case '.jpeg': return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    case '.png': return b.length >= 8 && b.readUInt32BE(0) === 0x89504e47;
    case '.gif': return ascii(0, 4) === 'GIF8';
    case '.webp': return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP';
    default: return false;
  }
}

function json(res, estado, datos) {
  const cuerpo = JSON.stringify(datos);
  res.writeHead(estado, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(cuerpo);
}

async function leerCuerpo(req, max = 2 * 1024 * 1024) {
  const trozos = [];
  let total = 0;
  for await (const t of req) {
    total += t.length;
    if (total > max) throw new ErrorHttp(413, 'demasiado_grande');
    trozos.push(t);
  }
  if (!total) return {};
  try { return JSON.parse(Buffer.concat(trozos).toString('utf8')); } catch { throw new ErrorHttp(400, 'json_no_valido'); }
}

async function guardarStream(req, destino, max = MAX_SUBIDA) {
  const largo = Number(req.headers['content-length'] || 0);
  if (largo > max) throw new ErrorHttp(413, 'demasiado_grande');
  mkdirSync(dirname(destino), { recursive: true });
  const tmp = `${destino}.parcial`;
  let total = 0;
  // Sin Content-Length (chunked) también se corta al pasar del límite.
  req.on('data', (t) => {
    total += t.length;
    if (total > max) req.destroy(new ErrorHttp(413, 'demasiado_grande'));
  });
  const ws = createWriteStream(tmp);
  try {
    await pipeline(req, ws);
  } catch (e) {
    // En Windows no se puede borrar mientras el archivo siga abierto: primero se espera a que se cierre.
    if (!ws.closed) await new Promise((r) => { ws.once('close', r); ws.destroy(); });
    rmSync(tmp, { force: true });
    throw e instanceof ErrorHttp ? e : new ErrorHttp(400, 'subida_cortada');
  }
  if (!total) { rmSync(tmp, { force: true }); throw new ErrorHttp(400, 'subida_vacia'); }
  const ext = extname(destino).toLowerCase();
  if (!tipoReal(tmp, ext)) { rmSync(tmp, { force: true }); throw new ErrorHttp(415, 'formato_no_valido'); }
  renameSync(tmp, destino);
  return total;
}

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.ico': 'image/x-icon',
};

function servirArchivo(req, res, ruta, { descargar = null, cache = false } = {}) {
  let st;
  try { st = statSync(ruta); } catch { throw new ErrorHttp(404, 'no_encontrado'); }
  if (!st.isFile()) throw new ErrorHttp(404, 'no_encontrado');
  const tipo = TIPOS[extname(ruta).toLowerCase()] || 'application/octet-stream';
  const cabeceras = { 'Content-Type': tipo, 'Accept-Ranges': 'bytes', 'Cache-Control': cache ? 'max-age=3600' : 'no-cache' };
  if (descargar) cabeceras['Content-Disposition'] = `attachment; filename="${nombreSeguro(descargar)}"`;
  const rango = req.headers.range;
  if (rango) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(rango);
    let inicio = m && m[1] ? Number(m[1]) : 0;
    let fin = m && m[2] ? Number(m[2]) : st.size - 1;
    if (m && !m[1] && m[2]) { inicio = Math.max(0, st.size - Number(m[2])); fin = st.size - 1; }
    if (!m || inicio > fin || fin >= st.size) {
      res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
      return res.end();
    }
    res.writeHead(206, { ...cabeceras, 'Content-Range': `bytes ${inicio}-${fin}/${st.size}`, 'Content-Length': fin - inicio + 1 });
    if (req.method === 'HEAD') return res.end();
    return createReadStream(ruta, { start: inicio, end: fin }).pipe(res);
  }
  res.writeHead(200, { ...cabeceras, 'Content-Length': st.size });
  if (req.method === 'HEAD') return res.end();
  createReadStream(ruta).pipe(res);
}

// ───────────────────────── trabajos y SSE ─────────────────────────

const trabajos = new Map(); // id proyecto → trabajo
const oyentes = new Map(); // id proyecto → Set(res)

function emitir(id) {
  const t = trabajos.get(id);
  const set = oyentes.get(id);
  if (!t || !set) return;
  escribirSse(set, `data: ${JSON.stringify(publicoTrabajo(t))}\n\n`);
}

// Avisos sueltos (p. ej. progreso de una vista previa) que no son "el trabajo" del proyecto.
function emitirSuelto(id, datos) {
  const set = oyentes.get(id);
  if (!set) return;
  escribirSse(set, `data: ${JSON.stringify(datos)}\n\n`);
}

function publicoTrabajo(t) {
  const { promesa, ...resto } = t;
  return resto;
}

function lanzarTrabajo(id, tipo, fn) {
  const actual = trabajos.get(id);
  if (actual && actual.estado === 'en-curso') throw new ErrorHttp(409, 'trabajo_en_curso');
  const t = { tipo, estado: 'en-curso', paso: 0, total: 1, nombre: '', pct: 0, global: 0, inicio: Date.now(), eta: null, error: null, resultado: null };
  trabajos.set(id, t);
  const onProgreso = ({ paso = 1, total = 1, nombre = '', pct = 0 } = {}) => {
    const p = Math.max(0, Math.min(100, Number(pct) || 0));
    t.paso = paso; t.total = total; t.nombre = nombre; t.pct = p;
    t.global = Math.min(100, ((Math.max(1, paso) - 1 + p / 100) / Math.max(1, total)) * 100);
    const transcurrido = (Date.now() - t.inicio) / 1000;
    t.eta = t.global > 4 ? Math.max(0, Math.round((transcurrido / t.global) * (100 - t.global))) : null;
    emitir(id);
  };
  t.promesa = (async () => {
    try {
      t.resultado = await fn(onProgreso);
      t.estado = 'hecho';
      t.global = 100;
      t.eta = 0;
    } catch (e) {
      console.error(`[${tipo}] ${id}:`, e);
      t.estado = 'error';
      t.error = e.codigo || e.message || 'desconocido';
      t.mensaje = errorTexto(e.codigo || 'trabajo_fallido', idiomaDe(null));
    }
    emitir(id);
  })();
  return t;
}

// Abre una conexión SSE y la mete en `conjunto`. Con tope de conexiones, latido y limpieza al cerrarse.
// res, no req: en Node 20+ req se cierra en cuanto termina de leerse el GET.
let sseAbiertas = 0;
function sse(res, conjunto, { alCerrar } = {}) {
  if (conjunto.size >= MAX_SSE || sseAbiertas >= MAX_SSE * 4) throw new ErrorHttp(429, 'demasiadas_conexiones');
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.write('retry: 2000\n\n');
  conjunto.add(res);
  sseAbiertas++;
  const latido = setInterval(() => { if (!res.writableEnded) res.write(': latido\n\n'); }, 15000);
  latido.unref?.();
  let cerrado = false;
  const cerrar = () => {
    if (cerrado) return;
    cerrado = true;
    sseAbiertas--;
    clearInterval(latido);
    conjunto.delete(res);
    alCerrar?.();
  };
  res.on('close', cerrar);
  res.on('error', cerrar);
}
function escribirSse(conjunto, linea) {
  for (const res of conjunto) if (!res.writableEnded && !res.destroyed) res.write(linea);
}

function abrirSse(req, res, id) {
  if (!oyentes.has(id)) oyentes.set(id, new Set());
  const conjunto = oyentes.get(id);
  sse(res, conjunto, { alCerrar: () => { if (!conjunto.size && oyentes.get(id) === conjunto) oyentes.delete(id); } });
  const t = trabajos.get(id);
  res.write(`data: ${JSON.stringify(t ? publicoTrabajo(t) : { estado: 'sin-trabajo' })}\n\n`);
}

// ───────────────────────── proyectos ─────────────────────────

function normalizarPalabras(lista) {
  if (!Array.isArray(lista)) {
    if (lista && Array.isArray(lista.palabras)) lista = lista.palabras;
    else if (lista && Array.isArray(lista.segmentos)) lista = lista.segmentos.flatMap((s) => s.palabras || s.words || []);
    else return [];
  }
  return lista.map((w) => ({
    texto: String(w.texto ?? w.palabra ?? w.word ?? w.text ?? '').trim(),
    desde: Number(w.desde ?? w.inicio ?? w.start ?? w.ini ?? 0),
    hasta: Number(w.hasta ?? w.fin ?? w.end ?? 0),
  })).filter((w) => w.texto && Number.isFinite(w.desde));
}

// Pasa las palabras del vídeo base a tiempos del vídeo final (después de los cortes).
function palabrasAlFinal(palabras, tramos) {
  if (!Array.isArray(tramos) || !tramos.length) return palabras;
  const out = [];
  let acc = 0;
  for (const tr of tramos) {
    for (const w of palabras) {
      if (w.desde >= tr.desde - 0.01 && w.desde < tr.hasta) {
        out.push({ texto: w.texto, desde: +(acc + w.desde - tr.desde).toFixed(3), hasta: +(acc + Math.min(w.hasta, tr.hasta) - tr.desde).toFixed(3) });
      }
    }
    acc += tr.hasta - tr.desde;
  }
  return out;
}

async function proyectoCompleto(id) {
  let r;
  try { r = await motor.leerProyecto(id); } catch { throw new ErrorHttp(404, 'proyecto_no_existe'); }
  const proyecto = r.proyecto ? { ...r.proyecto } : { ...r };
  const plan = r.plan ?? proyecto.plan ?? null;
  delete proyecto.plan;
  const dir = dentroDeHome('proyectos', id);
  let palabras = r.palabras;
  if (!palabras && existsSync(join(dir, 'palabras.json'))) {
    try { palabras = JSON.parse(readFileSync(join(dir, 'palabras.json'), 'utf8')); } catch { palabras = []; }
  }
  palabras = palabrasAlFinal(normalizarPalabras(palabras || []), plan?.tramos);
  const estilos = (proyecto.estilos || ESTILOS).map((e) => ({ id: e, previa: urlMedia(join(dir, 'previas', `${e}.mp4`)) }));
  const final = join(dir, 'salida', 'final.mp4');
  const t = trabajos.get(id);
  return {
    proyecto: { ...proyecto, id },
    plan,
    palabras,
    estilos,
    exportado: existsSync(final) ? urlMedia(final) : null,
    puedeDeshacer: r.puedeDeshacer ?? proyecto.puedeDeshacer ?? null,
    puedeRehacer: r.puedeRehacer ?? proyecto.puedeRehacer ?? null,
    trabajo: t ? publicoTrabajo(t) : null,
  };
}

// ───────────────────────── forma de onda y miniaturas ─────────────────────────

const ondas = new Map();
function calcularOnda(ruta, porSegundo = 40) {
  const clave = `${ruta}:${statSync(ruta).mtimeMs}`;
  if (ondas.has(clave)) return ondas.get(clave);
  const tasa = 8000;
  const promesa = new Promise((resolver, rechazar) => {
    const p = spawn('ffmpeg', ['-v', 'error', '-i', ruta, '-ac', '1', '-ar', String(tasa), '-f', 's16le', 'pipe:1'], { windowsHide: true });
    const bloque = Math.floor(tasa / porSegundo);
    const picos = [];
    let resto = Buffer.alloc(0);
    let max = 0;
    let n = 0;
    p.stdout.on('data', (d) => {
      const buf = resto.length ? Buffer.concat([resto, d]) : d;
      const util = buf.length - (buf.length % 2);
      for (let i = 0; i < util; i += 2) {
        const v = Math.abs(buf.readInt16LE(i));
        if (v > max) max = v;
        if (++n >= bloque) { picos.push(max); max = 0; n = 0; }
      }
      resto = buf.subarray(util);
    });
    p.on('error', rechazar);
    p.on('close', (code) => {
      if (code !== 0 && !picos.length) return rechazar(new Error('ffmpeg_onda'));
      const tope = Math.max(1, ...picos);
      resolver({ porSegundo, picos: picos.map((v) => Math.round((v / tope) * 100)) });
    });
  });
  ondas.set(clave, promesa);
  promesa.catch(() => ondas.delete(clave));
  return promesa;
}

function generarMiniatura(video, salida) {
  return new Promise((resolver) => {
    mkdirSync(dirname(salida), { recursive: true });
    const p = spawn('ffmpeg', ['-y', '-v', 'error', '-ss', '1', '-i', video, '-frames:v', '1', '-vf', 'scale=270:-2', '-q:v', '4', salida], { windowsHide: true });
    p.on('close', () => resolver(existsSync(salida)));
    p.on('error', () => resolver(false));
  });
}

function primeraPrevia(dir, estilo) {
  const previas = join(dir, 'previas');
  if (estilo && existsSync(join(previas, `${estilo}.mp4`))) return join(previas, `${estilo}.mp4`);
  if (!existsSync(previas)) return null;
  const f = readdirSync(previas).find((x) => x.endsWith('.mp4'));
  return f ? join(previas, f) : null;
}

// ───────────────────────── biblioteca ─────────────────────────

const rutaIndice = () => join(HOME, 'biblioteca', 'indice.json');
function leerBiblioteca() {
  try { return JSON.parse(readFileSync(rutaIndice(), 'utf8')); } catch { return []; }
}
function guardarBiblioteca(lista) {
  writeFileSync(rutaIndice(), JSON.stringify(lista, null, 2));
}

// ───────────────────────── rutas ─────────────────────────

const rutas = [];
// opciones: { local: true } → solo procesos locales (se rechaza si trae Origin; no pide X-ReelKit).
//           { mismoOrigen: true } → además de X-ReelKit, el Origin tiene que ser el del propio panel.
const ruta = (metodo, patron, fn, opciones = {}) => rutas.push({ metodo, re: new RegExp(`^${patron.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), fn, ...opciones });

// ── SSE general del panel (avisos de Claude, tareas de IA, estado del canal) ──
const oyentesGlobales = new Set();
function emitirGlobal(evento, datos) {
  escribirSse(oyentesGlobales, `event: ${evento}\ndata: ${JSON.stringify(datos)}\n\n`);
}
ruta('GET', '/api/eventos', async ({ res }) => {
  sse(res, oyentesGlobales);
  return undefined;
});

const ctxModulos = { ruta, ErrorHttp, HOME, PUERTO, validarId, emitirSuelto, emitirGlobal, urlMedia, dentroDeHome, motor, sse, escribirSse, idiomaDe };

ruta('GET', '/api/estado', async () => ({
  stub, motivo, faltan, version: VERSION, home: HOME, escenas, nombresPiezas,
  plataforma: process.platform, idiomas: IDIOMAS,
}));

ruta('GET', '/api/doctor', async ({ req }) => motor.doctor({ idioma: idiomaMotor(idiomaDe(req)) }));
ruta('GET', '/api/config', async () => configPublica());
ruta('POST', '/api/config', async ({ cuerpo }) => {
  try { return actualizarConfig(cuerpo); } catch (e) { throw new ErrorHttp(e.estado || 400, e.message, { campo: e.campo }); }
});

// Subida por streaming de un clip: el cuerpo es el archivo tal cual.
ruta('POST', '/api/subir', async ({ req, url }) => {
  const nombre = nombreSeguro(url.searchParams.get('nombre'), 'clip.mp4');
  if (!EXT_VIDEO.includes(extname(nombre).toLowerCase())) throw new ErrorHttp(415, 'formato_no_valido');
  const token = randomBytes(12).toString('hex');
  const destino = dentroDeHome('subidas', token, nombre);
  const tamano = await guardarStream(req, destino);
  return { token, nombre, tamano };
});

function rutaSubida(token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{24}$/.test(token)) throw new ErrorHttp(400, 'subida_no_valida');
  const dir = dentroDeHome('subidas', token);
  if (!existsSync(dir)) throw new ErrorHttp(404, 'subida_no_existe');
  const f = readdirSync(dir).find((x) => !x.endsWith('.parcial'));
  if (!f) throw new ErrorHttp(404, 'subida_no_existe');
  return join(dir, f);
}

ruta('GET', '/api/proyectos', async () => {
  const lista = await motor.listarProyectos();
  return (lista || []).filter((p) => ID_RE.test(String(p.id))).map((p) => ({
    ...p,
    exportado: p.exportado ?? existsSync(join(HOME, 'proyectos', p.id, 'salida', 'final.mp4')),
    miniatura: `/api/proyectos/${p.id}/miniatura`,
  }));
});

ruta('POST', '/api/proyectos', async ({ cuerpo }) => {
  const subidas = Array.isArray(cuerpo.subidas) ? cuerpo.subidas : [];
  if (!subidas.length) throw new ErrorHttp(400, 'sin_videos');
  if (subidas.length > 30) throw new ErrorHttp(400, 'demasiados_videos');
  const videos = subidas.map(rutaSubida);
  const guion = typeof cuerpo.guion === 'string' ? cuerpo.guion.slice(0, 20000) : '';
  const nombre = typeof cuerpo.nombre === 'string' ? cuerpo.nombre.trim().slice(0, 80) : '';
  const { id } = await motor.crearProyecto({ videos, guion: guion || undefined, nombre: nombre || undefined });
  validarId(id);
  escribirActivo(id, 'panel');
  lanzarTrabajo(id, 'procesar', (onProgreso) => motor.procesar(id, { estilos: ESTILOS, onProgreso, gustos: leerConfig().gustos }));
  return { id };
});

ruta('GET', '/api/proyectos/:id', async ({ p }) => proyectoCompleto(validarId(p.id)));
ruta('GET', '/api/proyectos/:id/eventos', async ({ req, res, p }) => { abrirSse(req, res, validarId(p.id)); return undefined; });

ruta('POST', '/api/proyectos/:id/procesar', async ({ p }) => {
  const id = validarId(p.id);
  lanzarTrabajo(id, 'procesar', (onProgreso) => motor.procesar(id, { estilos: ESTILOS, onProgreso, gustos: leerConfig().gustos }));
  return { ok: true };
});

ruta('POST', '/api/proyectos/:id/estilo', async ({ p, cuerpo }) => {
  const id = validarId(p.id);
  if (!ESTILOS.includes(cuerpo.estilo)) throw new ErrorHttp(400, 'estilo_no_valido');
  await motor.elegirEstilo(id, cuerpo.estilo);
  return proyectoCompleto(id);
});

ruta('POST', '/api/proyectos/:id/variar', async ({ p, cuerpo }) => {
  const id = validarId(p.id);
  if (!ESTILOS.includes(cuerpo.estilo)) throw new ErrorHttp(400, 'estilo_no_valido');
  const cuanto = cuerpo.cuanto === 'mucho' ? 'mucho' : 'poco';
  if (typeof motor.variarEstilo !== 'function') throw new ErrorHttp(501, 'variar_no_disponible');
  const r = await motor.variarEstilo(id, cuerpo.estilo, { cuanto });
  return { previa: urlMedia(r?.previa) || null };
});

ruta('POST', '/api/proyectos/:id/interpretar', async ({ req, p, cuerpo }) => {
  const id = validarId(p.id);
  const texto = String(cuerpo.texto || '').slice(0, 500);
  const { plan } = await proyectoCompleto(id);
  const actual = Number.isFinite(cuerpo.actual) ? cuerpo.actual : undefined;
  // Las dudas salen en el idioma de la frase; si no se nota ("zoom 12s"), en el del panel.
  return interpretar(texto, { duracion: plan?.duracion, plan, actual, escenas: escenas || undefined, idioma: idiomaDe(req) });
});

ruta('POST', '/api/proyectos/:id/orden', async ({ p, cuerpo }) => {
  const id = validarId(p.id);
  const orden = cuerpo.orden;
  if (!orden || typeof orden !== 'object' || typeof orden.tipo !== 'string') throw new ErrorHttp(400, 'orden_no_valida');
  let cambio = null;
  try {
    if (orden.tipo === 'deshacer') await motor.deshacer(id);
    else if (orden.tipo === 'rehacer') await motor.rehacer(id);
    else ({ cambio } = await motor.aplicarOrden(id, orden));
  } catch (e) {
    throw new ErrorHttp(422, /^[a-z_]+$/.test(e.message) ? e.message : 'orden_fallida', { detalle: e.message });
  }
  return { ...(await proyectoCompleto(id)), cambio };
});

ruta('POST', '/api/proyectos/:id/deshacer', async ({ p }) => {
  const id = validarId(p.id);
  try { await motor.deshacer(id); } catch { throw new ErrorHttp(409, 'nada_que_deshacer'); }
  return proyectoCompleto(id);
});
ruta('POST', '/api/proyectos/:id/rehacer', async ({ p }) => {
  const id = validarId(p.id);
  try { await motor.rehacer(id); } catch { throw new ErrorHttp(409, 'nada_que_rehacer'); }
  return proyectoCompleto(id);
});

// Las vistas previas de un proyecto van de una en una (el motor usa la misma carpeta de trabajo).
const colaPrevias = new Map();
ruta('POST', '/api/proyectos/:id/previa', async ({ p }) => {
  const id = validarId(p.id);
  const anterior = colaPrevias.get(id) || Promise.resolve();
  const actual = anterior.catch(() => {}).then(() => motor.previsualizar(id, {
    calidad: 'baja',
    onProgreso: ({ pct = 0 } = {}) => emitirSuelto(id, { tipo: 'previa', estado: 'en-curso', pct: Math.round(Number(pct) || 0) }),
  }));
  colaPrevias.set(id, actual);
  let rutaPrevia;
  try {
    rutaPrevia = await actual;
  } catch (e) {
    console.error(`[previa] ${id}:`, e);
    throw new ErrorHttp(500, 'previa_fallida', { detalle: e.message });
  } finally {
    if (colaPrevias.get(id) === actual) colaPrevias.delete(id);
    emitirSuelto(id, { tipo: 'previa', estado: 'hecho', pct: 100 });
  }
  const url = urlMedia(rutaPrevia);
  if (!url) throw new ErrorHttp(500, 'previa_fallida');
  return { previa: url };
});

ruta('POST', '/api/proyectos/:id/render', async ({ p }) => {
  const id = validarId(p.id);
  lanzarTrabajo(id, 'render', async (onProgreso) => {
    const salida = await motor.render(id, { calidad: 'final', onProgreso });
    return { url: urlMedia(salida) };
  });
  return { ok: true };
});

ruta('GET', '/api/proyectos/:id/descargar', async ({ req, res, p }) => {
  const id = validarId(p.id);
  const final = dentroDeHome('proyectos', id, 'salida', 'final.mp4');
  let nombre = 'reel';
  try { nombre = (await motor.leerProyecto(id))?.nombre || nombre; } catch { /* */ }
  servirArchivo(req, res, final, { descargar: `${nombreSeguro(nombre, 'reel').replace(/\.mp4$/i, '')}.mp4` });
  return undefined;
});

ruta('GET', '/api/proyectos/:id/miniatura', async ({ req, res, p }) => {
  const id = validarId(p.id);
  const salida = dentroDeHome('cache', 'miniaturas', `${id}.jpg`);
  if (!existsSync(salida)) {
    let estilo = null;
    try { estilo = (await motor.leerProyecto(id))?.estilo; } catch { /* */ }
    const video = primeraPrevia(dentroDeHome('proyectos', id), estilo);
    if (!video || !(await generarMiniatura(video, salida))) throw new ErrorHttp(404, 'no_encontrado');
  }
  servirArchivo(req, res, salida);
  return undefined;
});

ruta('GET', '/api/onda', async ({ url }) => {
  const m = String(url.searchParams.get('media') || '').match(/^\/media\/([^?]+)/);
  if (!m) throw new ErrorHttp(400, 'media_no_valida');
  let partes;
  try { partes = decodeURIComponent(m[1]).split('/'); } catch { throw new ErrorHttp(400, 'media_no_valida'); }
  const archivo = rutaMedia(partes, ['proyectos', 'biblioteca']);
  if (!existsSync(archivo)) throw new ErrorHttp(404, 'no_encontrado');
  return calcularOnda(archivo);
});

// Orden de voz: el cuerpo es el audio grabado con MediaRecorder.
ruta('POST', '/api/voz', async ({ req }) => {
  const tipo = String(req.headers['content-type'] || '');
  const ext = tipo.includes('ogg') ? '.ogg' : tipo.includes('mp4') ? '.m4a' : tipo.includes('wav') ? '.wav' : '.webm';
  const archivo = dentroDeHome('cache', 'voz', `${Date.now()}-${randomBytes(4).toString('hex')}${ext}`);
  await guardarStream(req, archivo, MAX_VOZ);
  try {
    const r = await motor.transcribirFragmento(archivo);
    return { texto: String(r?.texto || '').trim() };
  } catch (e) {
    throw new ErrorHttp(500, 'voz_fallida', { detalle: e.message });
  } finally {
    rmSync(archivo, { force: true });
  }
});

ruta('GET', '/api/biblioteca', async () => leerBiblioteca().map((r) => ({ ...r, url: urlMedia(join(HOME, 'biblioteca', r.archivo)) })));
ruta('POST', '/api/biblioteca', async ({ req, url }) => {
  const original = nombreSeguro(url.searchParams.get('nombre'), 'referencia');
  const ext = extname(original).toLowerCase();
  const tipo = EXT_VIDEO.includes(ext) ? 'video' : EXT_IMAGEN.includes(ext) ? 'imagen' : null;
  if (!tipo) throw new ErrorHttp(415, 'formato_no_valido');
  const id = `r${Date.now().toString(36)}${randomBytes(3).toString('hex')}`;
  const archivo = `${id}${ext}`;
  await guardarStream(req, dentroDeHome('biblioteca', archivo), tipo === 'imagen' ? MAX_IMAGEN : MAX_SUBIDA);
  const nota = String(url.searchParams.get('nota') || '').slice(0, 500);
  const lista = leerBiblioteca();
  const ref = { id, archivo, tipo, nombre: original, nota, creado: new Date().toISOString() };
  lista.unshift(ref);
  guardarBiblioteca(lista);
  return { ...ref, url: urlMedia(join(HOME, 'biblioteca', archivo)) };
});
ruta('PATCH', '/api/biblioteca/:id', async ({ p, cuerpo }) => {
  const id = validarId(p.id);
  const lista = leerBiblioteca();
  const ref = lista.find((r) => r.id === id);
  if (!ref) throw new ErrorHttp(404, 'no_encontrado');
  if (typeof cuerpo.nota === 'string') ref.nota = cuerpo.nota.slice(0, 500);
  guardarBiblioteca(lista);
  return ref;
});
ruta('DELETE', '/api/biblioteca/:id', async ({ p }) => {
  const id = validarId(p.id);
  const lista = leerBiblioteca();
  const ref = lista.find((r) => r.id === id);
  if (!ref) throw new ErrorHttp(404, 'no_encontrado');
  rmSync(dentroDeHome('biblioteca', ref.archivo), { force: true });
  guardarBiblioteca(lista.filter((r) => r.id !== id));
  return { ok: true };
});

const claude = montarClaude(ctxModulos);
await montarIa(ctxModulos);

// ───────────────────────── servidor ─────────────────────────

const HOSTS_OK = new Set([`127.0.0.1:${PUERTO}`, `localhost:${PUERTO}`, `[::1]:${PUERTO}`]);
const ORIGENES_OK = new Set([...HOSTS_OK].map((h) => `http://${h}`));
const SEGURIDAD = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'",
};

// ¿La petición la hace una página web que no es el panel? Los navegadores actuales mandan Sec-Fetch-Site en todas
// las peticiones (y Origin en las que no son GET). Una petición de otra web, de un archivo local (Origin: null) o de
// otro puerto de localhost (same-site) se rechaza en /api y /media aunque solo sea de lectura.
function deOtraWeb(req) {
  const sitio = req.headers['sec-fetch-site'];
  if (sitio !== undefined && sitio !== 'same-origin' && sitio !== 'none') return true;
  const origen = req.headers.origin;
  return origen !== undefined && !ORIGENES_OK.has(String(origen));
}
// ¿Viene de un navegador? (para las rutas que solo pueden llamar procesos locales: servidor MCP y canal).
const deNavegador = (req) => req.headers.origin !== undefined || req.headers['sec-fetch-site'] !== undefined
  || req.headers['sec-fetch-mode'] !== undefined || req.headers['sec-fetch-dest'] !== undefined;

const servidor = http.createServer(async (req, res) => {
  for (const [k, v] of Object.entries(SEGURIDAD)) res.setHeader(k, v);
  try {
    // Contra DNS rebinding: solo hosts locales.
    if (!HOSTS_OK.has(String(req.headers.host || ''))) throw new ErrorHttp(403, 'host_no_valido');
    const url = new URL(req.url, `http://${req.headers.host}`);
    let camino;
    try { camino = decodeURIComponent(url.pathname); } catch { throw new ErrorHttp(400, 'ruta_no_valida'); }
    if (camino.includes('\0')) throw new ErrorHttp(400, 'ruta_no_valida');

    if (camino.startsWith('/api/')) {
      // Sin CORS: no se responde nunca con Access-Control-Allow-*. Un preflight (OPTIONS) acaba en 403.
      let encontrada = false;
      for (const r of rutas) {
        if (r.metodo !== req.method) continue;
        const m = r.re.exec(url.pathname);
        if (!m) continue;
        encontrada = true;
        if (r.local) {
          // Solo la llaman procesos de este ordenador (el servidor MCP y el canal de Claude Code), nunca una web.
          if (deNavegador(req)) throw new ErrorHttp(403, 'origen_no_permitido');
          if (r.firmada) r.firmada(req, res);
        } else {
          if (deOtraWeb(req)) throw new ErrorHttp(403, 'origen_no_permitido');
          // Las que cambian algo exigen una cabecera propia: otra web no puede ponerla sin un preflight, que falla.
          if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers['x-reelkit'] !== '1') throw new ErrorHttp(403, 'falta_cabecera');
          if (r.mismoOrigen && !ORIGENES_OK.has(String(req.headers.origin || ''))) throw new ErrorHttp(403, 'origen_no_permitido');
        }
        let p;
        try { p = Object.fromEntries(Object.entries(m.groups || {}).map(([k, v]) => [k, decodeURIComponent(v)])); } catch { throw new ErrorHttp(400, 'ruta_no_valida'); }
        const esStream = ['/api/subir', '/api/voz', '/api/biblioteca'].includes(url.pathname) && req.method === 'POST';
        const cuerpo = (req.method === 'POST' || req.method === 'PATCH') && !esStream ? await leerCuerpo(req) : {};
        const datos = await r.fn({ req, res, url, p, cuerpo });
        if (datos !== undefined && !res.headersSent) json(res, 200, datos);
        return;
      }
      if (!encontrada && req.method !== 'GET' && req.method !== 'HEAD' && req.headers['x-reelkit'] !== '1') throw new ErrorHttp(403, 'falta_cabecera');
      throw new ErrorHttp(404, 'no_encontrado');
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') throw new ErrorHttp(405, 'metodo_no_valido');

    if (camino.startsWith('/media/')) {
      if (deOtraWeb(req)) throw new ErrorHttp(403, 'origen_no_permitido');
      return servirArchivo(req, res, rutaMedia(camino.slice('/media/'.length).split('/'), ['proyectos', 'biblioteca', 'cache']));
    }
    if (camino.startsWith('/i18n/')) {
      const archivo = resolve(I18N, camino.slice('/i18n/'.length));
      if (!archivo.startsWith(I18N + sep) || !archivo.endsWith('.json')) throw new ErrorHttp(403, 'ruta_fuera');
      return servirArchivo(req, res, archivo);
    }
    // Archivos del panel (SPA: cualquier ruta sin extensión devuelve index.html).
    const rel = camino === '/' || !extname(camino) ? 'index.html' : camino.slice(1);
    const archivo = resolve(PUBLICO, rel);
    if (!archivo.startsWith(PUBLICO + sep)) throw new ErrorHttp(403, 'ruta_fuera');
    return servirArchivo(req, res, archivo);
  } catch (e) {
    const estado = e.estado || 500;
    if (estado >= 500) console.error(e);
    if (res.headersSent) { res.end(); return; }
    const codigo = e.codigo || 'desconocido';
    // Los proveedores dan mensajes concretos en español; en otro idioma se usa el texto genérico traducido,
    // salvo que el mensaje ya venga en ese idioma (mensajeLocal: p. ej. los campos de las recetas).
    const idioma = idiomaDe(req);
    const base = e.mensajeProveedor && (idioma === 'es' || e.mensajeLocal) ? e.mensajeProveedor : errorTexto(codigo, idioma);
    const mensaje = base.replace(/\{(\w+)\}/g, (_, k) => String(e.datos?.[k] ?? ''));
    json(res, estado, { error: codigo, mensaje, ...(e.datos ? e.datos : {}), ...(e.campo ? { campo: e.campo } : {}), ...(e.detalle ? { detalle: String(e.detalle).slice(0, 300) } : {}) });
  }
});

servidor.requestTimeout = 0; // las subidas grandes pueden tardar
servidor.headersTimeout = 60000;
servidor.listen(PUERTO, HOST, () => {
  try { claude.publicarClaveCanal(); } catch (e) { console.error('[canal] no se pudo guardar la clave de sesión:', e.message); }
  console.log(`\n  ReelKit Studio ${VERSION} · panel en http://${HOST}:${PUERTO}`);
  console.log(`  Datos en ${HOME}`);
  if (stub) console.log(`  Motor de PRUEBA (stub): ${motivo}`);
  console.log('');
});

export { servidor, leerConfig };
