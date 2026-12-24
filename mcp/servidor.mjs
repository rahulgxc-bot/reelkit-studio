#!/usr/bin/env node
/**
 * Servidor MCP de ReelKit Studio (stdio). Da a Claude Code las herramientas para editar reels con el
 * motor local (motor/index.mjs). No usa la API de Anthropic ni toca credenciales de Claude:
 * lo carga el Claude Code del propio usuario, con su sesión.
 *
 * ReelKit Studio MCP server (stdio): tools for the user's own Claude Code to edit reels with the local engine.
 *
 *   node mcp/servidor.mjs            (lo lanza Claude Code; ver plugin/README.md)
 *   REELKIT_STUB=1 node mcp/servidor.mjs   (usa panel/stub-motor.mjs, para pruebas)
 *
 * Cada cambio se avisa al panel (POST 127.0.0.1:<puerto>/api/notificar) para que se vea en directo.
 */
import { crearServidor, texto } from './jsonrpc.mjs';
import { existsSync, readFileSync, readdirSync, writeFileSync, renameSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname, resolve, isAbsolute, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { spawnSync } from 'node:child_process';
import http from 'node:http';

// crearServidor() desvía console.log a stderr antes de cargar el motor (que se importa al usarlo).

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = (() => { try { return JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')).version || '0.0.0'; } catch { return '0.0.0'; } })();

// ───────────────────────── utilidades ─────────────────────────
const home = () => resolve(process.env.REELKIT_HOME || join(homedir(), 'ReelKit'));
const dirProyecto = (id) => join(home(), 'proyectos', id);
const leerJSON = (f, def = null) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return def; } };
function escribirJSON(f, datos) {
  mkdirSync(dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(datos, null, 2));
  renameSync(tmp, f);
}
const r2 = (x) => Math.round(Number(x) * 100) / 100;
const seg = (x) => `${r2(x).toFixed(2)}`;

/** "12", "12,5", "0:12", "1:05.5" → segundos. */
function aSegundos(v) {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string') return NaN;
  const s = v.trim().replace(',', '.').replace(/s$/i, '');
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  const m = s.match(/^(\d+):(\d{1,2}(?:\.\d+)?)$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
}

function puerto() {
  const p = Number(process.env.REELKIT_PUERTO) || Number(process.env.PORT) || Number(leerJSON(join(home(), 'config.json'), {})?.puerto) || 4777;
  return p;
}
const urlPanel = () => `http://127.0.0.1:${puerto()}`;

// ───────────────────────── aviso al panel ─────────────────────────
const ultimoProgreso = new Map();
export function notificarPanel(tipo, proyecto, datos = {}) {
  if (tipo === 'progreso') {
    const ahora = Date.now();
    const clave = `${proyecto}:${datos.tarea}`;
    if (datos.pct < 100 && ahora - (ultimoProgreso.get(clave) || 0) < 300) return;
    ultimoProgreso.set(clave, ahora);
  }
  const cuerpo = JSON.stringify({ origen: 'claude', proyecto: proyecto ?? null, tipo, datos, t: new Date().toISOString() });
  try {
    const req = http.request({
      host: '127.0.0.1', port: puerto(), path: '/api/notificar', method: 'POST', timeout: 1500,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(cuerpo) },
    });
    req.on('error', () => {});
    req.on('timeout', () => req.destroy());
    req.on('response', (res) => res.resume());
    req.end(cuerpo);
  } catch { /* panel cerrado: no pasa nada */ }
}

// ───────────────────────── motor ─────────────────────────
let cargaMotor = null;
async function motor() {
  if (!cargaMotor) {
    cargaMotor = (async () => {
      if (process.env.REELKIT_STUB === '1') {
        const ruta = join(RAIZ, 'panel', 'stub-motor.mjs');
        if (!existsSync(ruta)) return { m: null, motivo: 'REELKIT_STUB=1 pero panel/stub-motor.mjs no existe' };
        return { m: await import(pathToFileURL(ruta).href), stub: true };
      }
      const ruta = join(RAIZ, 'motor', 'index.mjs');
      if (!existsSync(ruta)) return { m: null, motivo: 'motor/index.mjs todavía no existe' };
      try { return { m: await import(pathToFileURL(ruta).href) }; } catch (e) { return { m: null, motivo: `no se pudo cargar motor/index.mjs: ${e.message}` }; }
    })();
  }
  const r = await cargaMotor;
  if (!r.m) cargaMotor = null; // reintenta la próxima vez
  return r;
}

async function fn(nombre) {
  const { m, motivo } = await motor();
  if (!m) throw new Error(`El motor de ReelKit Studio no está disponible (${motivo}). Comprueba la instalación con "npx reelkit doctor" o reinstala ReelKit Studio. / ReelKit Studio engine unavailable.`);
  if (typeof m[nombre] !== 'function') throw new Error(`El motor todavía no tiene la función ${nombre}() en motor/index.mjs, así que esta herramienta no funciona aún. / Engine function ${nombre}() not implemented yet.`);
  return m[nombre];
}
async function tieneFn(nombre) {
  const { m } = await motor();
  return !!m && typeof m[nombre] === 'function';
}

const ERRORES = {
  proyecto_no_existe: 'Ese proyecto no existe. Usa reelkit_listar_proyectos.',
  elige_estilo_primero: 'Todavía no hay estilo elegido. Procesa el proyecto (reelkit_procesar) y elige uno con reelkit_elegir_estilo.',
  estilo_no_existe: 'Ese estilo no existe en este proyecto. Mira reelkit_listar_estilos o procesa el proyecto antes.',
  orden_no_valida: 'La orden no es válida. Revisa los tipos en la descripción de reelkit_aplicar_orden.',
  rango_vacio: 'El tramo a cortar es demasiado corto (menos de 0,05 s).',
  evento_no_existe: 'No hay ningún evento con ese id. Mira los ids con reelkit_estado.',
  nada_que_deshacer: 'No hay nada que deshacer.',
  nada_que_rehacer: 'No hay nada que rehacer.',
};
function traducir(e) {
  const m = e?.message || String(e);
  return ERRORES[m] ? `${m}: ${ERRORES[m]}` : m;
}
async function llamar(nombre, ...args) {
  const f = await fn(nombre);
  try { return await f(...args); } catch (e) { throw new Error(traducir(e)); }
}

// ───────────────────────── proyecto activo ─────────────────────────
const rutaActivo = () => join(home(), 'activo.json');
const leerActivo = () => leerJSON(rutaActivo(), null)?.id || null;
function ponerActivo(id) {
  if (leerActivo() === id) return;
  try { escribirJSON(rutaActivo(), { id, origen: 'claude', t: new Date().toISOString() }); } catch { /* sin permisos: seguimos */ }
  notificarPanel('activo', id, {});
}
function validarId(id) {
  if (typeof id !== 'string' || !/^[\w.-]{1,100}$/.test(id) || id.startsWith('.')) throw new Error(`Id de proyecto no válido: ${id}`);
  return id;
}
function idProyecto(args) {
  if (args.proyecto) {
    const id = validarId(String(args.proyecto));
    if (!existsSync(join(dirProyecto(id), 'proyecto.json'))) throw new Error(`proyecto_no_existe: ${ERRORES.proyecto_no_existe} (${id})`);
    ponerActivo(id);
    return id;
  }
  const id = leerActivo();
  if (!id) throw new Error('No hay proyecto activo. Crea uno con reelkit_crear_proyecto o elige uno con reelkit_abrir_proyecto (lista: reelkit_listar_proyectos). / No active project.');
  validarId(id);
  if (!existsSync(join(dirProyecto(id), 'proyecto.json'))) throw new Error(`El proyecto activo (${id}) ya no existe. Elige otro con reelkit_abrir_proyecto.`);
  return id;
}

/** Proyecto + plan actual, por el motor o, si aún no tiene leerProyecto, leyendo los archivos. */
async function leerTodo(id) {
  const dir = dirProyecto(id);
  let r = null;
  if (await tieneFn('leerProyecto')) r = await llamar('leerProyecto', id);
  const proyecto = r?.proyecto ?? r ?? leerJSON(join(dir, 'proyecto.json'), {});
  let plan = r?.plan ?? null;
  if (!plan && proyecto?.estilo) {
    const v = String(proyecto.version ?? 0).padStart(3, '0');
    plan = leerJSON(join(dir, 'historial', `${v}.json`)) || leerJSON(join(dir, 'planes', `${proyecto.estilo}.json`));
  }
  return {
    proyecto, plan, dir: r?.dir || proyecto?.dir || dir,
    puedeDeshacer: r?.puedeDeshacer ?? ((proyecto?.version || 0) > 0),
    puedeRehacer: r?.puedeRehacer ?? ((proyecto?.versionMax ?? 0) > (proyecto?.version ?? 0)),
  };
}

// ───────────────────────── tiempos ─────────────────────────
/** Tiempo del vídeo base → tiempo del vídeo final (null si ese trozo está cortado). */
function aFinal(t, tramos) {
  if (!Array.isArray(tramos) || !tramos.length) return t;
  let acc = 0;
  for (const tr of tramos) {
    if (t >= tr.desde - 1e-3 && t <= tr.hasta + 1e-3) return acc + Math.max(0, t - tr.desde);
    acc += tr.hasta - tr.desde;
  }
  return null;
}
/** Tiempo del vídeo final → tiempo del vídeo base. */
function aBase(t, tramos) {
  if (!Array.isArray(tramos) || !tramos.length) return t;
  let acc = 0;
  for (const tr of tramos) {
    const largo = tr.hasta - tr.desde;
    if (t <= acc + largo + 1e-6) return tr.desde + (t - acc);
    acc += largo;
  }
  return tramos[tramos.length - 1].hasta;
}

function leerPalabras(dir) {
  const crudo = leerJSON(join(dir, 'palabras.json'), null);
  const lista = Array.isArray(crudo) ? crudo : crudo?.palabras || crudo?.words || crudo?.segmentos?.flatMap((s) => s.palabras || s.words || []) || [];
  return lista.map((w) => ({
    texto: String(w.texto ?? w.word ?? w.text ?? w.w ?? '').trim(),
    desde: Number(w.desde ?? w.start ?? w.ini ?? w.s ?? 0),
    hasta: Number(w.hasta ?? w.end ?? w.fin ?? w.e ?? 0),
  })).filter((w) => w.texto);
}

/** Palabras en tiempos del vídeo FINAL (quita las que caen en tramos cortados). */
function palabrasFinales(dir, plan) {
  const out = [];
  for (const w of leerPalabras(dir)) {
    const d = aFinal(w.desde, plan?.tramos);
    if (d === null) continue;
    const h = aFinal(w.hasta, plan?.tramos);
    out.push({ texto: w.texto, desde: d, hasta: h ?? d + Math.max(0.05, w.hasta - w.desde) });
  }
  return out;
}

function frases(palabras) {
  const out = [];
  let act = null;
  for (const w of palabras) {
    if (act && (w.desde - act.hasta > 0.6 || act.n >= 10)) { out.push(act); act = null; }
    if (!act) act = { desde: w.desde, hasta: w.hasta, texto: w.texto, n: 1 };
    else { act.texto += ` ${w.texto}`; act.hasta = w.hasta; act.n++; }
    if (/[.?!…;:]$/.test(w.texto)) { out.push(act); act = null; }
  }
  if (act) out.push(act);
  return out;
}

const resumenParams = (p) => {
  if (!p || typeof p !== 'object') return '';
  const s = Object.entries(p).map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : v}`).join(', ');
  return s ? ` (${s})` : '';
};
const lineaEvento = (e) => `  ${e.id} · ${seg(e.t)} s${e.dur ? ` +${r2(e.dur)} s` : ''} · ${e.tipo}${resumenParams(e.params)}`;

// ───────────────────────── trabajos largos ─────────────────────────
const trabajos = new Map(); // id proyecto → { tarea, nombre, paso, total, pct, inicio, fin?, error?, resultado? }

function seguirProgreso(id, tarea, ctx) {
  const t = { tarea, nombre: '', paso: 0, total: 0, pct: 0, inicio: Date.now() };
  trabajos.set(id, t);
  return (p = {}) => {
    Object.assign(t, { nombre: p.nombre ?? t.nombre, paso: p.paso ?? t.paso, total: p.total ?? t.total, pct: p.pct ?? t.pct });
    const global = t.total ? Math.round((((t.paso || 1) - 1) + (t.pct || 0) / 100) / t.total * 100) : (t.pct || 0);
    ctx?.progreso?.(global, 100, `${t.nombre}${t.total ? ` ${t.paso}/${t.total}` : ''}`);
    notificarPanel('progreso', id, { tarea, ...p });
  };
}
function terminar(id, extra) {
  const t = trabajos.get(id);
  if (t) Object.assign(t, { fin: Date.now() }, extra);
}
const enCurso = (id) => { const t = trabajos.get(id); return t && !t.fin ? t : null; };

// ───────────────────────── previas y fotogramas ─────────────────────────
const cachePrevia = new Map(); // id → { clave, ruta }
const clavePlan = (p) => `${p.proyecto?.estilo}|${p.proyecto?.version}|${JSON.stringify(p.plan?.tramos || [])}|${(p.plan?.eventos || []).length}|${JSON.stringify(p.plan || {}).length}`;

const previasEnCurso = new Map(); // id → { clave, promesa }

/** Vista previa con el plan actual. Si ya se está generando la misma, reutiliza ese trabajo. */
async function previaActual(id, ctx) {
  const todo = await leerTodo(id);
  if (!todo.proyecto?.estilo) throw new Error(`elige_estilo_primero: ${ERRORES.elige_estilo_primero}`);
  const clave = clavePlan(todo);
  const c = cachePrevia.get(id);
  if (c && c.clave === clave && existsSync(c.ruta)) return c.ruta;
  const enMarcha = previasEnCurso.get(id);
  if (enMarcha && enMarcha.clave === clave) return enMarcha.promesa;
  if (enMarcha) await enMarcha.promesa.catch(() => {}); // otra versión a medias: que acabe antes
  const onProgreso = seguirProgreso(id, 'previsualizar', ctx);
  const promesa = (async () => {
    try {
      const ruta = await llamar('previsualizar', id, { calidad: 'baja', onProgreso });
      terminar(id, { resultado: ruta });
      cachePrevia.set(id, { clave, ruta });
      notificarPanel('previa', id, { ruta });
      return ruta;
    } catch (e) { terminar(id, { error: e.message }); throw e; } finally { if (previasEnCurso.get(id)?.promesa === promesa) previasEnCurso.delete(id); }
  })();
  previasEnCurso.set(id, { clave, promesa });
  promesa.catch(() => {});
  return promesa;
}

/** Espera como mucho `segundos`; si no acaba, devuelve SIGUE (el trabajo continúa en segundo plano). */
const SIGUE = Symbol('sigue');
async function conLimite(promesa, segundos) {
  if (segundos <= 0) { promesa.catch(() => {}); return SIGUE; }
  let t;
  const r = await Promise.race([promesa, new Promise((ok) => { t = setTimeout(() => ok(SIGUE), segundos * 1000); })]);
  clearTimeout(t);
  if (r === SIGUE) promesa.catch(() => {});
  return r;
}
/** esperar: true → 50 s (por defecto), false → 0, número → segundos (máx. 600). */
const segundosEspera = (v) => (v === false ? 0 : typeof v === 'number' ? Math.max(0, Math.min(600, v)) : 50);
const textoSigue = (id, que) => {
  const t = trabajos.get(id);
  return `${que} sigue en segundo plano${t ? ` (${t.nombre || t.tarea} ${t.paso || ''}${t.total ? `/${t.total}` : ''}, ${Math.round(t.pct || 0)} %)` : ''}. El panel enseña el progreso. Mira reelkit_estado dentro de un minuto (no hace falta lanzarlo otra vez).`;
};

const binFfmpeg = () => process.env.REELKIT_FFMPEG || 'ffmpeg';
const binFfprobe = () => process.env.REELKIT_FFPROBE || 'ffprobe';

function duracionVideo(ruta) {
  const r = spawnSync(binFfprobe(), ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', ruta], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
  const d = parseFloat(r.stdout);
  return Number.isFinite(d) ? d : null;
}

function extraerFotograma(ruta, t, ancho) {
  const r = spawnSync(binFfmpeg(), ['-hide_banner', '-loglevel', 'error', '-ss', String(Math.max(0, t)), '-i', ruta, '-frames:v', '1',
    '-vf', `scale=${ancho}:-2`, '-f', 'image2pipe', '-vcodec', 'png', '-'], { windowsHide: true, timeout: 60000, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw new Error(r.error.code === 'ENOENT' ? 'No encuentro ffmpeg. Instálalo (reelkit doctor) o pon su ruta en REELKIT_FFMPEG.' : r.error.message);
  if (r.status !== 0 || !r.stdout?.length) {
    throw new Error(`ffmpeg no pudo sacar el fotograma del segundo ${seg(t)}${r.stderr?.length ? `: ${String(r.stderr).slice(-300)}` : ' (¿está más allá del final del vídeo?)'}`);
  }
  return r.stdout.toString('base64');
}

// ───────────────────────── catálogos ─────────────────────────
const ESTILOS_BASE = [
  { id: 'limpio', nombre: 'Limpio', name: 'Clean', descripcion: 'Subtítulos de 2 palabras, zooms suaves, música tranquila.', description: 'Two-word captions, gentle zooms and calm music.' },
  { id: 'viral', nombre: 'Viral', name: 'Viral', descripcion: 'Gancho de pecho, cortes en J, flash, palabra gigante y más efectos de sonido.', description: 'Strong hook, J-cuts, flash, giant word and more sound effects.' },
  { id: 'animado', nombre: 'Animado', name: 'Animated', descripcion: 'Escenas animadas detrás o en tarjeta, en el estilo visual elegido (papel, neón…).', description: 'Animated scenes behind you or on a card, in the chosen visual style (paper, neon…).' },
];

function leerCarpetaJSON(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('_')).sort().map((f) => {
    const j = leerJSON(join(dir, f), {}) || {};
    return { id: j.id || basename(f, '.json'), nombre: j.nombre || j.id || basename(f, '.json'), name: j.name || j.nombre || j.id || basename(f, '.json'), descripcion: j.descripcion || '', description: j.description || j.descripcion || '', autor: j.autor };
  });
}

async function importarSiExiste(...partes) {
  const ruta = join(RAIZ, ...partes);
  if (!existsSync(ruta)) return null;
  try { return await import(pathToFileURL(ruta).href); } catch (e) { return { __error: e.message }; }
}

async function listarEfectos() {
  const dir = join(RAIZ, 'efectos');
  const out = [];
  if (existsSync(dir)) {
    for (const f of readdirSync(dir).filter((x) => /\.(m?js)$/.test(x) && !x.startsWith('_')).sort()) {
      try {
        const mod = await import(pathToFileURL(join(dir, f)).href);
        const e = mod.default && typeof mod.default === 'object' ? mod.default : mod;
        out.push({ id: e.id || f.replace(/\.m?js$/, ''), nombre: e.nombre, name: e.name || e.nombre, descripcion: e.descripcion, description: e.description || e.descripcion, params: e.params });
      } catch (err) {
        out.push({ id: f.replace(/\.m?js$/, ''), error: err.message });
      }
    }
  }
  return out;
}

const AYUDA_ORDENES = `Órdenes (tiempos en segundos del VÍDEO FINAL):
  {"tipo":"zoom","t":12,"dur":0.6,"params":{"escala":1.15}}
  {"tipo":"cortar","desde":30,"hasta":35}
  {"tipo":"volumen","pista":"musica|voz|sfx","db":3,"desde":10,"hasta":20}   (desde/hasta opcionales; db negativo = bajar)
  {"tipo":"efecto","t":8,"nombre":"flash|whip|palabra-gigante|…","params":{}}
  {"tipo":"sfx","t":8,"sonido":"whoosh"}
  {"tipo":"subtitulos","params":{"estilo":"…","posicionY":0.6,"escala":1.15,"visibles":true}}   (todo opcional; escala = tamaño de 0.6 a 1.6, 1 = normal; visibles:false = ocultarlos)
  {"tipo":"escena","t":20,"dur":4,"params":{"escena":"…","estilo":"…","modo":"fondo|completa|tarjeta"}}
  {"tipo":"quitar","id":"e3"}
  {"tipo":"musica","params":{"genero":"lofi","volumenDb":-20}}`;

// ───────────────────────── validación de órdenes ─────────────────────────
const TIPOS = ['zoom', 'cortar', 'volumen', 'efecto', 'sfx', 'subtitulos', 'escena', 'quitar', 'musica'];
function normalizarOrden(o, duracion) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('Cada orden tiene que ser un objeto JSON.');
  const orden = structuredClone(o);
  if (!TIPOS.includes(orden.tipo)) throw new Error(`Tipo de orden desconocido: "${orden.tipo}". Tipos válidos: ${TIPOS.join(', ')}.`);
  for (const k of ['t', 'dur', 'desde', 'hasta', 'db']) {
    if (orden[k] === undefined) continue;
    const n = aSegundos(orden[k]);
    if (!Number.isFinite(n)) throw new Error(`"${k}" no es un número válido: ${JSON.stringify(orden[k])}`);
    orden[k] = n;
  }
  const necesita = { zoom: ['t'], efecto: ['t', 'nombre'], sfx: ['t', 'sonido'], escena: ['t'], cortar: ['desde', 'hasta'], volumen: ['db'], quitar: ['id'] }[orden.tipo] || [];
  for (const k of necesita) if (orden[k] === undefined || orden[k] === '') throw new Error(`La orden "${orden.tipo}" necesita "${k}".`);
  if (orden.tipo === 'escena' && !orden.params?.escena) throw new Error('La orden "escena" necesita params.escena (mira reelkit_listar_escenas).');
  if (['subtitulos', 'musica'].includes(orden.tipo) && (!orden.params || typeof orden.params !== 'object')) throw new Error(`La orden "${orden.tipo}" necesita "params".`);
  if (duracion) {
    for (const k of ['t', 'desde', 'hasta']) {
      if (orden[k] !== undefined && (orden[k] < 0 || orden[k] > duracion + 0.05)) throw new Error(`"${k}"=${orden[k]} está fuera del vídeo (dura ${seg(duracion)} s).`);
    }
  }
  if (orden.tipo === 'volumen' && orden.pista && !['musica', 'voz', 'sfx'].includes(orden.pista)) throw new Error('"pista" tiene que ser musica, voz o sfx.');
  return orden;
}

// ───────────────────────── textos de estado ─────────────────────────
async function textoEstado(id, { detalle = 'frases' } = {}) {
  const { proyecto, plan, dir, puedeDeshacer, puedeRehacer } = await leerTodo(id);
  const L = [];
  L.push(`Proyecto activo: ${id} — "${proyecto?.nombre || 'sin nombre'}"`);
  L.push(`Estado: ${proyecto?.estado || 'desconocido'} · estilo: ${proyecto?.estilo || '(sin elegir)'} · versión: ${proyecto?.version ?? 0} · deshacer: ${puedeDeshacer ? 'sí' : 'no'} · rehacer: ${puedeRehacer ? 'sí' : 'no'}`);
  const t = enCurso(id);
  if (t) L.push(`Trabajo en curso: ${t.tarea} — ${t.nombre} ${t.paso}/${t.total} (${Math.round(t.pct || 0)} %, ${Math.round((Date.now() - t.inicio) / 1000)} s)`);
  else if (trabajos.get(id)?.fin && !trabajos.get(id).error) L.push(`Último trabajo (${trabajos.get(id).tarea}) terminado${typeof trabajos.get(id).resultado === 'string' ? `: ${trabajos.get(id).resultado}` : ''}.`);
  const ult = trabajos.get(id);
  if (ult?.fin && ult.error) L.push(`Último trabajo (${ult.tarea}) falló: ${ult.error}`);

  const planes = existsSync(join(dir, 'planes')) ? readdirSync(join(dir, 'planes')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)) : [];
  if (planes.length) L.push(`Estilos generados: ${planes.join(', ')}`);

  if (!plan) {
    L.push(proyecto?.estado === 'procesado' || planes.length
      ? 'Siguiente paso: mira los estilos (reelkit_fotograma con estilo=…) y elige uno con reelkit_elegir_estilo.'
      : 'Siguiente paso: reelkit_procesar (quita silencios, transcribe y crea los 3 estilos).');
  } else {
    L.push(`Duración final: ${seg(plan.duracion)} s · tramos del vídeo base: ${(plan.tramos || []).length}`);
    if (plan.subtitulos) L.push(`Subtítulos: ${JSON.stringify(plan.subtitulos)}`);
    if (plan.audio) L.push(`Audio: ${JSON.stringify(plan.audio)}`);
    const ev = [...(plan.eventos || [])].sort((a, b) => a.t - b.t);
    L.push(`Eventos (${ev.length}):`);
    for (const e of ev) L.push(lineaEvento(e));
  }

  const pal = palabrasFinales(dir, plan);
  if (pal.length) {
    L.push(`Transcripción en tiempos del vídeo final (${pal.length} palabras):`);
    if (detalle === 'palabras') for (const w of pal) L.push(`  ${seg(w.desde)}–${seg(w.hasta)} ${w.texto}`);
    else for (const f of frases(pal)) L.push(`  [${seg(f.desde)}–${seg(f.hasta)}] ${f.texto}`);
  } else if (proyecto?.estado !== 'nuevo') {
    L.push('Sin transcripción todavía.');
  }
  const final = join(dir, 'salida', 'final.mp4');
  if (existsSync(final)) L.push(`Exportado: ${final}`);
  L.push(`Panel: ${urlPanel()} (el usuario ve los cambios en directo)`);
  return L.join('\n');
}

const resumenPlan = (plan) => plan ? `Duración ${seg(plan.duracion)} s, ${(plan.eventos || []).length} eventos.` : '';

// ───────────────────────── herramientas ─────────────────────────
const P_PROYECTO = { type: 'string', description: 'Id del proyecto. Si no se pasa, se usa el proyecto activo (el que tiene abierto el panel). / Project id; defaults to the active project.' };
const LECTURA = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const CAMBIO = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

const herramientas = [
  {
    name: 'reelkit_estado',
    title: 'Estado del reel',
    description: 'Estado del proyecto activo de ReelKit Studio: estilo, versión, duración final, subtítulos, audio, eventos con su id y tiempo, y la transcripción con tiempos del VÍDEO FINAL (lo que usan las órdenes). Llámala antes de editar y para saber qué hay en cada segundo. / Active ReelKit Studio project state: style, version, duration, events with ids and times, and the transcript timed on the FINAL video.',
    inputSchema: { type: 'object', properties: { proyecto: P_PROYECTO, detalle: { type: 'string', enum: ['frases', 'palabras'], description: 'frases (por defecto) o palabra a palabra. / phrases (default) or word by word.' } }, additionalProperties: false },
    annotations: LECTURA,
    async ejecutar(a) { return texto(await textoEstado(idProyecto(a), a)); },
  },
  {
    name: 'reelkit_listar_proyectos',
    title: 'Listar proyectos',
    description: 'Lista los proyectos de ReelKit Studio (id, nombre, estado, estilo, duración) y marca el activo. / Lists ReelKit Studio projects and marks the active one.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: LECTURA,
    async ejecutar() {
      let lista;
      if (await tieneFn('listarProyectos')) lista = await llamar('listarProyectos');
      else {
        const base = join(home(), 'proyectos');
        lista = existsSync(base) ? readdirSync(base).filter((d) => existsSync(join(base, d, 'proyecto.json'))).map((d) => ({ id: d, ...leerJSON(join(base, d, 'proyecto.json'), {}) })) : [];
      }
      const activo = leerActivo();
      if (!lista.length) return texto('No hay proyectos todavía. Crea uno con reelkit_crear_proyecto (rutas de los vídeos).');
      return texto(lista.map((p) => `${p.id === activo ? '▶' : ' '} ${p.id} — "${p.nombre || ''}" · ${p.estado || ''}${p.estilo ? ` · ${p.estilo}` : ''}${p.duracion ? ` · ${seg(p.duracion)} s` : ''}${p.exportado ? ' · exportado' : ''}`).join('\n'));
    },
  },
  {
    name: 'reelkit_abrir_proyecto',
    title: 'Abrir proyecto',
    description: 'Hace activo un proyecto (el panel también salta a él) y devuelve su estado. / Makes a project active (the panel follows) and returns its state.',
    inputSchema: { type: 'object', properties: { proyecto: { type: 'string', description: 'Id del proyecto. / Project id.' } }, required: ['proyecto'], additionalProperties: false },
    annotations: { ...CAMBIO, idempotentHint: true },
    async ejecutar(a) { const id = idProyecto(a); return texto(await textoEstado(id)); },
  },
  {
    name: 'reelkit_crear_proyecto',
    title: 'Crear proyecto',
    description: 'Crea un proyecto con uno o varios vídeos (rutas en este ordenador, en orden) y, opcionalmente, el guion. Lo deja activo. Con procesar=true lo procesa a continuación (tarda minutos). / Creates a project from local video paths (and optional script) and makes it active.',
    inputSchema: {
      type: 'object',
      properties: {
        videos: { type: 'array', items: { type: 'string' }, minItems: 1, description: 'Rutas de los vídeos (absolutas o relativas a la carpeta actual). / Video file paths.' },
        guion: { type: 'string', description: 'Texto del guion, o ruta de un .txt/.md con él. Ayuda a transcribir bien nombres. / Script text or path to a text file.' },
        nombre: { type: 'string', description: 'Nombre del reel. / Reel name.' },
        procesar: { type: 'boolean', description: 'Procesar justo después (por defecto false). / Process right away.' },
      },
      required: ['videos'], additionalProperties: false,
    },
    annotations: CAMBIO,
    async ejecutar(a, ctx) {
      const videos = (a.videos || []).map((v) => (isAbsolute(v) ? v : resolve(process.cwd(), v)));
      const faltan = videos.filter((v) => !existsSync(v) || !statSync(v).isFile());
      if (faltan.length) throw new Error(`No encuentro estos vídeos: ${faltan.join(', ')}`);
      let guion = a.guion;
      if (guion && guion.length < 1000 && /\.(txt|md)$/i.test(guion.trim())) {
        const r = isAbsolute(guion.trim()) ? guion.trim() : resolve(process.cwd(), guion.trim());
        if (existsSync(r)) guion = readFileSync(r, 'utf8');
      }
      const { id } = await llamar('crearProyecto', { videos, ...(guion ? { guion } : {}), ...(a.nombre ? { nombre: a.nombre } : {}) });
      ponerActivo(id);
      notificarPanel('proyecto', id, { creado: true });
      if (!a.procesar) return texto(`Proyecto creado: ${id} (activo).\nSiguiente paso: reelkit_procesar.`);
      return herramientas.find((h) => h.name === 'reelkit_procesar').ejecutar({ proyecto: id }, ctx);
    },
  },
  {
    name: 'reelkit_procesar',
    title: 'Procesar el vídeo',
    description: 'Procesa el proyecto: quita silencios y tomas repetidas, pasa a 9:16, transcribe con Whisper local y crea un plan + vista previa por estilo (limpio, viral, animado). Tarda varios minutos: si no acaba en ~50 s, sigue en segundo plano y el progreso se ve en reelkit_estado y en el panel. / Processes the project (cuts silences, 9:16, local Whisper transcript, one plan + preview per style). Takes minutes.',
    inputSchema: {
      type: 'object',
      properties: {
        proyecto: P_PROYECTO,
        estilos: { type: 'array', items: { type: 'string' }, description: 'Estilos a generar (por defecto limpio, viral y animado). / Styles to build.' },
        esperar: { type: ['boolean', 'number'], description: 'Segundos que espero antes de devolver el control (50 por defecto; false = nada). Si no ha acabado, sigue en segundo plano y lo ves en reelkit_estado. / Seconds to wait before returning (default 50); the job keeps running.' },
      },
      additionalProperties: false,
    },
    annotations: CAMBIO,
    async ejecutar(a, ctx) {
      const id = idProyecto(a);
      if (enCurso(id)) throw new Error(`Ya hay un trabajo en curso en este proyecto (${enCurso(id).tarea}). Espera y mira reelkit_estado.`);
      const estilos = a.estilos?.length ? a.estilos : ['limpio', 'viral', 'animado'];
      const onProgreso = seguirProgreso(id, 'procesar', ctx);
      const trabajo = llamar('procesar', id, { estilos, onProgreso }).then((r) => {
        terminar(id, { resultado: r });
        notificarPanel('proyecto', id, { procesado: true, estilos });
        return r;
      }, (e) => { terminar(id, { error: e.message }); notificarPanel('proyecto', id, { error: e.message }); throw e; });
      if ((await conLimite(trabajo, segundosEspera(a.esperar))) === SIGUE) return texto(textoSigue(id, 'El procesado'));
      const dir = dirProyecto(id);
      const previas = estilos.map((e) => `  ${e}: ${join(dir, 'previas', `${e}.mp4`)}${existsSync(join(dir, 'previas', `${e}.mp4`)) ? '' : ' (sin vista previa)'}`);
      let aviso = '';
      try { aviso = JSON.parse(readFileSync(join(dir, 'proyecto.json'), 'utf8')).aviso || ''; } catch { /* */ }
      return texto(`Procesado.${aviso ? ` OJO: ${aviso}` : ''} Vistas previas:\n${previas.join('\n')}\nSiguiente paso: enseña los estilos al usuario (en el panel o con reelkit_fotograma estilo=…) y elige con reelkit_elegir_estilo.`);
    },
  },
  {
    name: 'reelkit_elegir_estilo',
    title: 'Elegir estilo',
    description: 'Elige el estilo con el que se sigue editando (limpio, viral, animado u otro de reelkit_listar_estilos). Reinicia el historial a ese plan. / Picks the style to keep editing; resets history to that plan.',
    inputSchema: { type: 'object', properties: { proyecto: P_PROYECTO, estilo: { type: 'string', description: 'Id del estilo. / Style id.' } }, required: ['estilo'], additionalProperties: false },
    annotations: CAMBIO,
    async ejecutar(a) {
      const id = idProyecto(a);
      const r = await llamar('elegirEstilo', id, a.estilo);
      cachePrevia.delete(id);
      notificarPanel('estilo', id, { estilo: a.estilo });
      return texto(`Estilo elegido: ${a.estilo}. ${resumenPlan(r?.plan)}\n${await textoEstado(id)}`);
    },
  },
  {
    name: 'reelkit_aplicar_orden',
    title: 'Aplicar órdenes de edición',
    description: `Aplica una o varias órdenes de edición al plan del proyecto activo. Cada orden es un paso que se puede deshacer. Los tiempos son segundos del VÍDEO FINAL (los de reelkit_estado), también valen "0:12" o "12,5". Tras cortar, los tiempos posteriores se desplazan: si mandas varias órdenes, ordénalas de la última a la primera o vuelve a mirar reelkit_estado. / Applies one or more edit commands (times in seconds of the FINAL video).\n${AYUDA_ORDENES}`,
    inputSchema: {
      type: 'object',
      properties: {
        proyecto: P_PROYECTO,
        orden: { type: 'object', description: 'Una orden (ver la lista). / One command.', properties: { tipo: { type: 'string', enum: TIPOS } }, required: ['tipo'], additionalProperties: true },
        ordenes: { type: 'array', description: 'Varias órdenes, se aplican en orden. / Several commands, applied in order.', items: { type: 'object', properties: { tipo: { type: 'string', enum: TIPOS } }, required: ['tipo'], additionalProperties: true } },
      },
      additionalProperties: false,
    },
    annotations: CAMBIO,
    async ejecutar(a) {
      const id = idProyecto(a);
      const lista = [...(a.orden ? [a.orden] : []), ...(a.ordenes || [])];
      if (!lista.length) throw new Error('Pasa "orden" o "ordenes".');
      if (lista.length > 50) throw new Error('Máximo 50 órdenes por llamada.');
      const hechos = [];
      let plan = (await leerTodo(id)).plan;
      if (!plan) throw new Error(`elige_estilo_primero: ${ERRORES.elige_estilo_primero}`);
      for (const [i, cruda] of lista.entries()) {
        try {
          const orden = normalizarOrden(cruda, plan?.duracion);
          const r = await llamar('aplicarOrden', id, orden);
          plan = r?.plan || plan;
          hechos.push(`✓ ${orden.tipo}${r?.cambio?.evento ? ` → ${lineaEvento(r.cambio.evento).trim()}` : r?.cambio ? ` ${JSON.stringify(r.cambio)}` : ''}`);
        } catch (e) {
          if (hechos.length) notificarPanel('plan', id, { ordenes: hechos.length });
          throw new Error(`${hechos.length ? `Aplicadas ${hechos.length}:\n${hechos.join('\n')}\n` : ''}Falló la orden ${i + 1} (${JSON.stringify(cruda)}): ${e.message}`);
        }
      }
      cachePrevia.delete(id);
      notificarPanel('plan', id, { ordenes: hechos.length });
      return texto(`${hechos.join('\n')}\n${resumenPlan(plan)} Comprueba el resultado con reelkit_fotograma si hace falta.`);
    },
  },
  {
    name: 'reelkit_deshacer',
    title: 'Deshacer',
    description: 'Deshace la última orden (o varias con pasos). / Undoes the last command(s).',
    inputSchema: { type: 'object', properties: { proyecto: P_PROYECTO, pasos: { type: 'integer', minimum: 1, maximum: 50, description: 'Cuántos pasos (1 por defecto). / How many steps.' } }, additionalProperties: false },
    annotations: CAMBIO,
    async ejecutar(a) { return moverHistorial(a, 'deshacer'); },
  },
  {
    name: 'reelkit_rehacer',
    title: 'Rehacer',
    description: 'Rehace lo último que se deshizo (o varios pasos). / Redoes the last undone command(s).',
    inputSchema: { type: 'object', properties: { proyecto: P_PROYECTO, pasos: { type: 'integer', minimum: 1, maximum: 50, description: 'Cuántos pasos (1 por defecto). / How many steps.' } }, additionalProperties: false },
    annotations: CAMBIO,
    async ejecutar(a) { return moverHistorial(a, 'rehacer'); },
  },
  {
    name: 'reelkit_previsualizar',
    title: 'Vista previa',
    description: 'Genera la vista previa rápida (baja calidad) con todos los cambios y devuelve la ruta del mp4. El panel la muestra. Puede tardar minutos: si no acaba en ~50 s, sigue en segundo plano. / Builds the quick low-quality preview and returns the mp4 path.',
    inputSchema: { type: 'object', properties: { proyecto: P_PROYECTO, esperar: { type: ['boolean', 'number'], description: 'Segundos que espero antes de devolver el control (50 por defecto; false = nada). Si no ha acabado, sigue en segundo plano y lo ves en reelkit_estado. / Seconds to wait before returning (default 50); the job keeps running.' }, }, additionalProperties: false },
    annotations: CAMBIO,
    async ejecutar(a, ctx) {
      const id = idProyecto(a);
      const ruta = await conLimite(previaActual(id, ctx), segundosEspera(a.esperar));
      if (ruta === SIGUE) return texto(textoSigue(id, 'La vista previa'));
      return texto(`Vista previa: ${ruta}\nPara mirarla, usa reelkit_fotograma con los segundos que quieras comprobar.`);
    },
  },
  {
    name: 'reelkit_render',
    title: 'Exportar el reel',
    description: 'Exporta el reel final a 1080x1920 y −14 LUFS (salida/final.mp4 del proyecto). Tarda minutos: si no acaba en ~50 s, sigue en segundo plano (reelkit_estado). / Renders the final 1080x1920 reel at −14 LUFS.',
    inputSchema: {
      type: 'object',
      properties: {
        proyecto: P_PROYECTO,
        calidad: { type: 'string', enum: ['final', 'baja'], description: 'final (por defecto) o baja. / final (default) or low.' },
        esperar: { type: ['boolean', 'number'], description: 'Segundos que espero antes de devolver el control (50 por defecto; false = nada). Si no ha acabado, sigue en segundo plano y lo ves en reelkit_estado. / Seconds to wait before returning (default 50); the job keeps running.' },
      },
      additionalProperties: false,
    },
    annotations: CAMBIO,
    async ejecutar(a, ctx) {
      const id = idProyecto(a);
      if (previasEnCurso.has(id)) await previasEnCurso.get(id).promesa.catch(() => {});
      if (enCurso(id)) throw new Error(`Ya hay un trabajo en curso en este proyecto (${enCurso(id).tarea}). Espera a que acabe (reelkit_estado).`);
      const onProgreso = seguirProgreso(id, 'render', ctx);
      const trabajo = llamar('render', id, { calidad: a.calidad || 'final', onProgreso }).then((ruta) => {
        terminar(id, { resultado: ruta });
        notificarPanel('render', id, { ruta });
        return ruta;
      }, (e) => { terminar(id, { error: e.message }); notificarPanel('render', id, { error: e.message }); throw e; });
      const ruta = await conLimite(trabajo, segundosEspera(a.esperar));
      if (ruta === SIGUE) return texto(textoSigue(id, 'La exportación'));
      const d = duracionVideo(ruta);
      return texto(`Reel exportado: ${ruta}${d ? ` (${seg(d)} s)` : ''}. Revisa algún fotograma con reelkit_fotograma fuente="final".`);
    },
  },
  {
    name: 'reelkit_listar_efectos',
    title: 'Efectos, sonidos y subtítulos',
    description: 'Lista los efectos visuales (para órdenes "efecto"), los efectos de sonido ("sfx"), los géneros de música ("musica") y los estilos de subtítulos ("subtitulos"), con los formatos de orden. / Lists visual effects, sound effects, music genres and caption styles.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: LECTURA,
    async ejecutar() {
      const L = [];
      const efectos = (await tieneFn('listarEfectos')) ? ((await llamar('listarEfectos')) || []) : await listarEfectos();
      L.push(`Efectos visuales (${efectos.length}):`);
      if (!efectos.length) L.push('  (todavía no hay archivos en efectos/; los habituales son flash, whip y palabra-gigante)');
      for (const e of efectos) L.push(e.error ? `  ${e.id} — no se pudo cargar: ${e.error}` : `  ${e.id} — ${e.nombre || ''}${e.descripcion ? `: ${e.descripcion}` : ''}${e.params ? ` · params: ${JSON.stringify(e.params)}` : ''}`);
      const sonido = await importarSiExiste('sonido', 'index.mjs');
      if (sonido && !sonido.__error) {
        try { const s = await sonido.listarSfx?.(); if (s) L.push(`Efectos de sonido: ${s.map((x) => (typeof x === 'string' ? x : x.id)).join(', ')}`); } catch (e) { L.push(`Efectos de sonido: error (${e.message})`); }
        try { const g = await sonido.listarGeneros?.(); if (g) L.push(`Géneros de música: ${g.map((x) => (typeof x === 'string' ? x : x.id)).join(', ')}`); } catch (e) { L.push(`Géneros de música: error (${e.message})`); }
      } else L.push(`Sonido: ${sonido?.__error ? `no se pudo cargar sonido/index.mjs (${sonido.__error})` : 'sonido/index.mjs todavía no existe'} (habituales: whoosh, golpe, pop; música lofi).`);
      const subs = (await tieneFn('listarSubtitulos')) ? ((await llamar('listarSubtitulos')) || []) : leerCarpetaJSON(join(RAIZ, 'estilos', 'subtitulos'));
      L.push(`Estilos de subtítulos: ${subs.length ? subs.map((s) => `${s.id}${s.descripcion ? ` (${s.descripcion})` : ''}`).join('; ') : '(todavía no hay en estilos/subtitulos/)'}`);
      L.push(AYUDA_ORDENES);
      return texto(L.join('\n'));
    },
  },
  {
    name: 'reelkit_listar_escenas',
    title: 'Escenas animadas',
    description: 'Lista las escenas animadas (para órdenes "escena"), sus estilos visuales (papel, neón, tiza…) y los modos (tarjeta: arriba sin tapar la cara; fondo: pantalla completa encima; completa: detrás de la cara). / Lists animated scenes, visual styles and modes.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: LECTURA,
    async ejecutar() {
      const reg = await importarSiExiste('escenas', 'registro.mjs');
      if (!reg) return texto('escenas/registro.mjs todavía no existe.');
      if (reg.__error) throw new Error(`No se pudo cargar escenas/registro.mjs: ${reg.__error}`);
      const escenas = (await reg.listarEscenas?.()) || [];
      const estilos = (await reg.listarEstilos?.()) || [];
      const L = [`Escenas (${escenas.length}):`];
      for (const e of escenas) L.push(`  ${e.id} — ${e.nombre || ''}${e.descripcion ? `: ${e.descripcion}` : ''}${e.params && Object.keys(e.params).length ? ` · params: ${JSON.stringify(e.params)}` : ''}`);
      L.push(`Estilos visuales: ${estilos.join(', ') || '(ninguno)'}`);
      L.push(`Modos: ${Object.keys(reg.MODOS || { tarjeta: 1, fondo: 1, completa: 1 }).join(', ')}`);
      L.push('Ejemplo: {"tipo":"escena","t":20,"dur":4,"params":{"escena":"crecimiento","estilo":"papel","modo":"tarjeta"}}');
      return texto(L.join('\n'));
    },
  },
  {
    name: 'reelkit_listar_estilos',
    title: 'Estilos de reel',
    description: 'Lista los estilos de reel (limpio, viral, animado…) y, para el proyecto activo, cuáles están generados y la ruta de su vista previa. / Lists reel styles and, for the active project, which ones are built.',
    inputSchema: { type: 'object', properties: { proyecto: P_PROYECTO }, additionalProperties: false },
    annotations: LECTURA,
    async ejecutar(a) {
      const delMotor = (await tieneFn('listarEstilos')) ? await llamar('listarEstilos') : null;
      const delRepo = delMotor?.length ? delMotor : leerCarpetaJSON(join(RAIZ, 'estilos'));
      const estilos = delRepo.length ? delRepo : ESTILOS_BASE;
      const L = ['Estilos de reel:'];
      for (const e of estilos) L.push(`  ${e.id} — ${e.nombre}${e.descripcion ? `: ${e.descripcion}` : ''}`);
      let id = null;
      try { id = idProyecto(a); } catch { /* sin proyecto */ }
      if (id) {
        const dir = dirProyecto(id);
        const p = leerJSON(join(dir, 'proyecto.json'), {});
        L.push(`Proyecto ${id} (estilo elegido: ${p.estilo || 'ninguno'}):`);
        for (const e of estilos) {
          const plan = existsSync(join(dir, 'planes', `${e.id}.json`));
          const previa = join(dir, 'previas', `${e.id}.mp4`);
          if (plan || existsSync(previa)) L.push(`  ${e.id}: plan ${plan ? 'sí' : 'no'} · previa ${existsSync(previa) ? previa : 'no'}`);
        }
      }
      return texto(L.join('\n'));
    },
  },
  {
    name: 'reelkit_fotograma',
    title: 'Mirar un fotograma',
    description: 'Saca la imagen (PNG) del vídeo en uno o varios segundos para que puedas MIRAR cómo queda: encuadre, subtítulos, efectos, escenas. fuente="previa" (por defecto: vista previa con los cambios actuales, se regenera si hace falta), "final" (el exportado) o "base" (el vídeo sin efectos; el tiempo se traduce solo). Con estilo=… mira la vista previa de un estilo antes de elegirlo. / Grabs PNG frames at given seconds so you can look at the video.',
    inputSchema: {
      type: 'object',
      properties: {
        proyecto: P_PROYECTO,
        segundo: { type: ['number', 'string'], description: 'Segundo del vídeo final (12, "12,5" o "0:12"). / Second of the final video.' },
        segundos: { type: 'array', items: { type: ['number', 'string'] }, maxItems: 6, description: 'Varios segundos (máx. 6). / Several seconds (max 6).' },
        fuente: { type: 'string', enum: ['previa', 'final', 'base'], description: 'previa (por defecto), final o base.' },
        estilo: { type: 'string', description: 'Ver la vista previa original de este estilo (antes de elegir). / Look at a style preview.' },
        ancho: { type: 'integer', minimum: 120, maximum: 1080, description: 'Ancho de la imagen en píxeles (360 por defecto). / Image width (default 360).' },
        esperar: { type: ['boolean', 'number'], description: 'Segundos que espero antes de devolver el control (50 por defecto; false = nada). Si no ha acabado, sigue en segundo plano y lo ves en reelkit_estado. / Seconds to wait before returning (default 50); the job keeps running.' },
      },
      additionalProperties: false,
    },
    annotations: { ...LECTURA, idempotentHint: true },
    async ejecutar(a, ctx) {
      const id = idProyecto(a);
      const dir = dirProyecto(id);
      const tiempos = [...(a.segundo !== undefined ? [a.segundo] : []), ...(a.segundos || [])].map(aSegundos);
      if (!tiempos.length) throw new Error('Pasa "segundo" o "segundos".');
      if (tiempos.some((t) => !Number.isFinite(t) || t < 0)) throw new Error('Algún segundo no es válido.');
      if (tiempos.length > 6) throw new Error('Máximo 6 fotogramas por llamada.');
      const ancho = Math.round(a.ancho || 360);
      const fuente = a.fuente || 'previa';
      let ruta;
      let mapa = (t) => t;
      if (a.estilo) {
        ruta = join(dir, 'previas', `${a.estilo}.mp4`);
        if (!existsSync(ruta) && existsSync(join(dir, 'planes', `${a.estilo}.json`)) && (await tieneFn('previsualizar'))) {
          const trabajo = llamar('previsualizar', id, { calidad: 'baja', estilo: a.estilo, onProgreso: seguirProgreso(id, 'previsualizar', ctx) })
            .then((r) => { terminar(id, { resultado: r }); return r; }, (e) => { terminar(id, { error: e.message }); throw e; });
          ruta = await conLimite(trabajo, segundosEspera(a.esperar));
          if (ruta === SIGUE) return texto(`${textoSigue(id, `La vista previa del estilo ${a.estilo}`)}\nVuelve a pedir el fotograma cuando acabe.`);
        }
        if (!existsSync(ruta)) throw new Error(`No hay vista previa del estilo "${a.estilo}". Procesa el proyecto antes (reelkit_procesar).`);
      } else if (fuente === 'final') {
        ruta = join(dir, 'salida', 'final.mp4');
        if (!existsSync(ruta)) throw new Error('Todavía no está exportado. Usa reelkit_render o mira fuente="previa".');
      } else if (fuente === 'base') {
        ruta = join(dir, 'base.mp4');
        if (!existsSync(ruta)) throw new Error('No existe base.mp4 (¿el proyecto está procesado?).');
        const { plan } = await leerTodo(id);
        mapa = (t) => aBase(t, plan?.tramos);
      } else {
        ruta = await conLimite(previaActual(id, ctx), segundosEspera(a.esperar));
        if (ruta === SIGUE) {
          return texto(`${textoSigue(id, 'La vista previa con los últimos cambios')}\nVuelve a pedir el fotograma cuando acabe, o usa fuente="base" para ver ya el vídeo sin efectos.`);
        }
      }
      const dur = duracionVideo(ruta);
      const contenido = [];
      for (const t of tiempos) {
        const tb = mapa(t);
        const tt = dur ? Math.min(tb, Math.max(0, dur - 0.05)) : tb;
        contenido.push({ type: 'text', text: `Segundo ${seg(t)}${tb !== t ? ` (base ${seg(tb)})` : ''} de ${basename(ruta)}${dur && t > dur ? ` — el vídeo dura ${seg(dur)} s, muestro el último fotograma` : ''}:` });
        contenido.push({ type: 'image', data: extraerFotograma(ruta, tt, ancho), mimeType: 'image/png' });
      }
      return { content: contenido };
    },
  },
  {
    name: 'reelkit_doctor',
    title: 'Comprobar instalación',
    description: 'Comprueba lo que necesita ReelKit Studio en este ordenador (FFmpeg, Chrome, Whisper local, GPU, claves opcionales) y dice cómo arreglar lo que falte. / Checks local requirements.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: LECTURA,
    async ejecutar() {
      const r = await llamar('doctor');
      const L = (r?.checks || []).map((c) => `${c.ok ? '✓' : c.opcional ? '·' : '✗'} ${c.nombre}: ${c.detalle || ''}${!c.ok && c.arreglo ? ` → ${c.arreglo}` : ''}`);
      return texto(L.join('\n') || 'Sin datos.');
    },
  },
];

async function moverHistorial(a, que) {
  const id = idProyecto(a);
  const pasos = Math.max(1, Math.min(50, Number(a.pasos) || 1));
  let hechos = 0;
  let r = null;
  for (let i = 0; i < pasos; i++) {
    try { r = await llamar(que, id); hechos++; } catch (e) {
      if (!hechos) throw e;
      break;
    }
  }
  cachePrevia.delete(id);
  notificarPanel('plan', id, { [que]: hechos });
  const { plan } = await leerTodo(id);
  return texto(`${que === 'deshacer' ? 'Deshecho' : 'Rehecho'}: ${hechos} paso${hechos === 1 ? '' : 's'}. Versión ${r?.version ?? '?'}. ${resumenPlan(r?.plan || plan)}`);
}

const INSTRUCCIONES = `ReelKit Studio edita reels verticales en local (gratis, sin API). Flujo: reelkit_crear_proyecto → reelkit_procesar → enseñar los 3 estilos → reelkit_elegir_estilo → reelkit_aplicar_orden (tiempos en segundos del VÍDEO FINAL, los de reelkit_estado) → reelkit_fotograma para comprobar → reelkit_render. Todo cambio aparece en directo en el panel (${urlPanel()}) y se puede deshacer. Si el usuario pide algo vago ("más dinámico"), conviértelo en órdenes concretas con tiempos y explica qué has hecho. / ReelKit Studio edits vertical reels locally. Times are seconds of the final video.`;

export function iniciar() {
  const srv = crearServidor({ nombre: 'reelkit', version: VERSION, instrucciones: INSTRUCCIONES, herramientas });
  srv.iniciar();
  process.stderr.write(`[reelkit] servidor MCP ${VERSION} listo (REELKIT_HOME=${home()})\n`);
  return srv;
}

export { herramientas, aFinal, aBase, frases, normalizarOrden, aSegundos };

const esPrincipal = (() => {
  try { return process.argv[1] && pathToFileURL(resolve(process.argv[1])).href.toLowerCase() === import.meta.url.toLowerCase(); } catch { return false; }
})();
if (esPrincipal) iniciar();
