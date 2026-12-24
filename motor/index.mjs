/**
 * Motor de ReelKit — API pública.
 *
 *   doctor() · crearProyecto() · procesar() · elegirEstilo() · aplicarOrden() · deshacer() · rehacer()
 *   previsualizar() · render() · transcribirFragmento() · listarProyectos() · leerProyecto()
 *   (extra) variarEstilo() · listarEstilos() · listarEfectos() · listarSubtitulos() · listarEscenas()
 *
 * Los datos van en REELKIT_HOME/proyectos/<id>/: proyecto.json, base.mp4, palabras.json, cara.json,
 * planes/<estilo>.json, historial/NNN.json, previas/<estilo>.mp4, salida/final.mp4.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync, statSync } from 'node:fs';
import { join, resolve, basename, extname } from 'node:path';
import { randomBytes } from 'node:crypto';
import { H, R, config, leerJSON, escribirJSON, slug, log, r3, sh, shAsync, idiomaWhisper } from './lib/util.mjs';
import { transcribirArchivo, transcribirFragmento as fragmento, motorWhisper, buscarPython, promptDeGuion, corregirConGuion } from './lib/transcribir.mjs';
import { preparar } from './lib/preparar.mjs';
import { crearPlan } from './lib/plan.mjs';
import { componer } from './lib/componer.mjs';
import { mezclar } from './lib/audio.mjs';
import { renderizar, abrirNavegador } from './lib/render.mjs';
import { renderizarMixto } from './lib/mixto.mjs';
import { previaLigera, proxyDe, dimPrevia } from './lib/ligera.mjs';
import { generarMusica } from './lib/puentes.mjs';
import { estilo as estiloDe } from './lib/catalogo.mjs';
import { aplicar } from './lib/ordenes.mjs';
import { palabrasFinales } from './lib/linea.mjs';
import { normalizarGustos, cortesConRitmo, resumenGustos } from './lib/gustos.mjs';
import { listarEscenas as escenasDisponibles } from './lib/puentes.mjs';
import { listarEstilos as estilosDisponibles, listarEfectos as efectosDisponibles, listarSubtitulos as subsDisponibles } from './lib/catalogo.mjs';
export { doctor } from './lib/doctor.mjs';
export { instalarNavegador } from './lib/navegador.mjs';

const EXT_VIDEO = new Set(['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi']);
const dirDe = (id) => {
  if (!id || /[\\/]|\.\./.test(id)) throw new Error('proyecto_no_existe');
  return H('proyectos', id);
};
const leerP = (id) => {
  const p = leerJSON(join(dirDe(id), 'proyecto.json'));
  if (!p) throw new Error('proyecto_no_existe');
  return p;
};
const guardarP = (id, p) => escribirJSON(join(dirDe(id), 'proyecto.json'), { ...p, actualizado: new Date().toISOString() });
const estiloActual = (p) => p.estilo || p.estilos?.[0] || 'limpio';
const rutaPlan = (id, estilo) => join(dirDe(id), 'planes', `${estilo}.json`);
const nombreHist = (n) => `${String(n).padStart(3, '0')}.json`;

// ---------------------------------------------------------------- proyectos

export async function crearProyecto({ videos = [], guion, nombre } = {}) {
  const fuentes = [];
  for (const v of [].concat(videos)) {
    const r = resolve(String(v));
    if (!existsSync(r)) throw new Error(`No existe el vídeo: ${v}`);
    if (statSync(r).isDirectory()) {
      fuentes.push(...readdirSync(r).filter((f) => EXT_VIDEO.has(extname(f).toLowerCase())).sort((a, b) => a.localeCompare(b, 'es', { numeric: true })).map((f) => join(r, f)));
    } else fuentes.push(r);
  }
  if (!fuentes.length) throw new Error('Falta al menos un vídeo');
  const base = nombre || basename(fuentes[0], extname(fuentes[0]));
  const id = `${slug(base)}-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${randomBytes(2).toString('hex')}`;
  const dir = dirDe(id);
  for (const d of ['planes', 'historial', 'previas', 'salida']) mkdirSync(join(dir, d), { recursive: true });
  guardarP(id, { id, nombre: nombre || base, fuentes, guion: guion || '', creado: new Date().toISOString(), estilo: null, estilos: [], version: 0, versionMax: 0, estado: 'nuevo' });
  return { id, dir };
}

export async function listarProyectos() {
  const dir = H('proyectos');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).map((id) => leerJSON(join(dir, id, 'proyecto.json'))).filter(Boolean)
    .map((p) => ({ id: p.id, nombre: p.nombre, estado: p.estado, estilo: p.estilo, estilos: p.estilos, duracion: p.duracion, creado: p.creado, actualizado: p.actualizado }))
    .sort((a, b) => String(b.creado).localeCompare(String(a.creado)));
}

export async function leerProyecto(id) {
  const p = leerP(id);
  const plan = leerJSON(rutaPlan(id, estiloActual(p)), null);
  const dir = dirDe(id);
  // palabras: en tiempo del base.mp4, [{ texto, inicio, fin }] (para pasarlas al vídeo final: tramos del plan)
  const palabras = leerJSON(join(dir, 'palabras.json'), []);
  const previas = Object.fromEntries((p.estilos || []).map((e) => [e, join(dir, 'previas', `${e}.mp4`)]).filter(([, r]) => existsSync(r)));
  return { ...p, dir, version: p.version || 0, palabras, plan, previas, puedeDeshacer: (p.version || 0) > 0, puedeRehacer: (p.versionMax || 0) > (p.version || 0) };
}

// ---------------------------------------------------------------- procesar

async function detectarCara(video) {
  const py = buscarPython();
  const porDefecto = { x: 0.5, y: 0.4, alto: 0.2, fuente: 'por defecto' };
  if (!py) return porDefecto;
  const r = await shAsync(py.cmd, [...py.pre, R('motor', 'lib', 'cara.py'), video]).catch(() => ({ stdout: '' }));
  try { const c = JSON.parse((r.stdout || '').trim()); if (Number.isFinite(c.y)) return { ...c, fuente: 'opencv' }; } catch { /* sin OpenCV */ }
  return porDefecto;
}

/**
 * preparar + transcribir + un plan por estilo + vista previa de baja calidad por estilo.
 * onProgreso({ paso, total, nombre, pct })
 * gustos: los de la bienvenida (ritmo, música, tamaño de subtítulos; ver lib/gustos.mjs). Si no llegan, los de
 * config.json (el mismo archivo que escribe el panel), así el panel, Claude por MCP y la CLI usan los mismos.
 */
export async function procesar(id, { estilos = ['limpio', 'viral', 'animado'], onProgreso = () => {}, previas = true, gustos } = {}) {
  const t0 = Date.now();
  const p = leerP(id);
  const dir = dirDe(id);
  const cfg0 = config();
  const G = normalizarGustos(gustos ?? cfg0.gustos);
  // el ritmo cambia cuánto silencio se quita y cuánto aire se deja en cada corte ("medio" = lo de siempre)
  const cfg = G.ritmo === 'medio' ? cfg0 : { ...cfg0, cortes: cortesConRitmo(cfg0.cortes, G.ritmo) };
  const total = previas ? 4 : 3;
  const prog = (paso, nombre, pct = 0, previa) => { try { onProgreso({ paso, total, nombre, pct, ...(previa ? { previa } : {}) }); } catch { /* el panel no puede tumbar el proceso */ } };
  guardarP(id, { ...p, estado: 'procesando' });
  const tiempos = {};
  try {
    // 1. transcribir cada clip en bruto (los tiempos por palabra deciden los cortes)
    prog(1, 'Transcribiendo', 0);
    let t = Date.now();
    let porClip = null, idioma = idiomaWhisper(cfg), motorUsado = null;
    // Solo un glosario (nombres propios y términos raros): con el guion entero Whisper se salta la voz.
    const prompt = promptDeGuion(p.guion);
    if (motorWhisper() && cfg.cortes.metodo === 'palabras') {
      porClip = [];
      for (const [i, clip] of p.fuentes.entries()) {
        try {
          const r = await transcribirArchivo(clip, { prompt });
          porClip.push(corregirConGuion(r.palabras, p.guion).map((w) => ({ ...w })));
          idioma = r.idioma || idioma; motorUsado = r.motor;
          log(`  ${basename(clip)}: ${r.palabras.length} palabras (${r.motor}, ${r.idioma})`);
        } catch (e) {
          log(`  [transcribir] ${basename(clip)}: ${e.message.split('\n')[0]} → corto por silencios`);
          porClip = null; break;
        }
        prog(1, 'Transcribiendo', Math.round(((i + 1) / p.fuentes.length) * 100));
      }
    }
    tiempos.transcribir = Date.now() - t;
    // sin voz (solo música o ruido; Whisper a veces se inventa 1-2 palabras): se deja entero y sin subtítulos
    // aviso: texto en español (CLI, MCP); avisoCodigo: clave para que el panel lo traduzca (i18n avisos.<codigo>)
    let aviso = null, avisoCodigo = null, cfgPrep = cfg, sinVoz = false;
    const nPal = porClip ? porClip.reduce((s2, x) => s2 + x.length, 0) : null;
    if (porClip && nPal < 3) {
      avisoCodigo = 'sin_voz';
      aviso = 'No he encontrado voz en el vídeo: lo dejo entero, sin quitar silencios ni poner subtítulos. Puedes cortar y añadir efectos con órdenes.';
      porClip = null; sinVoz = true;
      cfgPrep = { ...cfg, cortes: { ...cfg.cortes, metodo: 'ninguno' } };
      log(`  [transcribir] ${nPal} palabra(s): sin voz → vídeo entero, sin subtítulos`);
    } else if (!motorWhisper()) {
      avisoCodigo = 'sin_whisper';
      aviso = 'No hay Whisper local: he cortado los silencios por volumen y el reel sale sin subtítulos. Instala faster-whisper (el doctor te dice cómo) para tener subtítulos.';
    }

    // 2. cortar, 9:16, SDR, unir
    prog(2, 'Quitando silencios y pasando a vertical', 0);
    t = Date.now();
    const prep = await preparar({ clips: p.fuentes, dir, cfg: cfgPrep, palabrasPorClip: porClip });
    precalentarMusica(estilos, prep.duracion, G);
    let palabras = prep.palabras;
    if (!palabras) {
      if (motorWhisper() && cfgPrep.cortes.metodo !== 'ninguno') {
        prog(2, 'Transcribiendo el vídeo cortado', 60);
        const r = await transcribirArchivo(prep.base, { prompt });
        palabras = r.palabras; idioma = r.idioma || idioma; motorUsado = r.motor;
      } else palabras = [];
    }
    escribirJSON(join(dir, 'palabras.json'), palabras);
    writeFileSync(join(dir, 'transcripcion.txt'), palabras.map((w) => w.texto).join(' ') + '\n');
    // la cara y la copia pequeña para las vistas previas, a la vez
    const [cara] = await Promise.all([
      detectarCara(prep.base),
      previas && cfg.previa.modo !== 'fotogramas' ? proxyDe(prep.base, [{ desde: 0, hasta: r3(prep.duracion) }], join(dir, '.cache'), dimPrevia(cfg)).catch(() => null) : null,
    ]);
    escribirJSON(join(dir, 'cara.json'), cara);
    tiempos.preparar = Date.now() - t;
    prog(2, 'Quitando silencios y pasando a vertical', 100);

    // 3. planes
    prog(3, 'Diseñando los estilos', 0);
    const escenas = await escenasDisponibles();
    log(`  gustos: ${resumenGustos(G, cfg.cortes)}`);
    for (const e of estilos) {
      const plan = crearPlan({ estilo: e, palabras, duracion: prep.duracion, cara, guion: p.guion, semilla: 1, escenas, gustos: G });
      // sin voz, el audio del vídeo ya es música o ambiente: no se le pone otra música encima
      if (sinVoz && plan.audio?.musica) plan.audio.musica.activa = false;
      escribirJSON(rutaPlan(id, e), plan);
      log(`  plan ${e}: ${plan.eventos.length} eventos (${[...new Set(plan.eventos.map((x) => x.tipo))].join(', ')}), ${plan.subtitulos.claves.length} claves`);
    }
    guardarP(id, { ...leerP(id), estilos, gustos: { ritmo: G.ritmo, musica: { activa: G.musica.activa, genero: G.musica.genero }, subtitulos: { tamano: G.subtitulos.tamano } }, duracion: prep.duracion, idioma, whisper: motorUsado, cortes: { metodo: prep.metodo, numero: Math.max(0, prep.cortes.length - 1) }, cara, aviso, avisoCodigo, estado: previas ? 'previas' : 'listo' });
    prog(3, 'Diseñando los estilos', 100);

    // 4. vistas previas
    t = Date.now();
    if (previas) {
      prog(4, 'Vistas previas', 0);
      await previasEnParalelo(id, estilos, (pct, _e, previa) => prog(4, 'Vistas previas', pct, previa));
    }
    tiempos.previas = Date.now() - t;
    tiempos.total = Date.now() - t0;
    guardarP(id, { ...leerP(id), estado: 'listo', tiempos });
    log(`  listo en ${(tiempos.total / 1000).toFixed(1)} s (transcribir ${(tiempos.transcribir / 1000).toFixed(1)}, preparar ${(tiempos.preparar / 1000).toFixed(1)}, previas ${(tiempos.previas / 1000).toFixed(1)})`);
    return await leerProyecto(id);
  } catch (e) {
    guardarP(id, { ...leerP(id), estado: 'error', error: e.message.slice(0, 2000) });
    throw e;
  }
}

/**
 * Compone, mezcla y renderiza el plan de un estilo.
 * modo: 'baja' (vista previa ligera: ffmpeg + navegador solo en los tramos de diseño, segundos),
 *       'media' (vista previa fotograma a fotograma en pequeño, como el final), 'final'.
 */
// Carpeta de trabajo propia de cada render: el panel y el MCP de Claude Code son procesos distintos y pueden
// pedir la misma vista previa a la vez; con una carpeta compartida uno borraba la del otro (EPERM en Windows).
let contadorRenders = 0;
async function renderPlan(id, estilo, modo, onPct = () => {}, opciones = {}) {
  const trabajo = join(dirDe(id), `.trabajo-${modo}-${estilo}-${process.pid}-${++contadorRenders}`);
  try {
    return await renderPlanEn(trabajo, id, estilo, modo, onPct, opciones);
  } finally {
    try { rmSync(trabajo, { recursive: true, force: true, maxRetries: 3 }); } catch { /* se queda: no rompe el render */ }
  }
}

async function renderPlanEn(trabajo, id, estilo, modo, onPct, { navegador } = {}) {
  const dir = dirDe(id);
  const cfg = config();
  const plan = leerJSON(rutaPlan(id, estilo));
  if (!plan) throw new Error(`No hay plan para el estilo "${estilo}" (¿has procesado el proyecto?)`);
  const palabras = leerJSON(join(dir, 'palabras.json'), []);
  const cara = leerJSON(join(dir, 'cara.json'), {});
  rmSync(trabajo, { recursive: true, force: true });
  const comp = await componer({ plan, palabras, cara, dirComp: join(trabajo, 'comp') });
  const ligera = modo === 'baja' && cfg.previa.modo !== 'fotogramas';
  const baja = modo !== 'final';
  const mezcla = mezclar({ plan, base: join(dir, 'base.mp4'), sonidos: comp.sonidos, dir: join(trabajo, 'audio'), cfg, rapido: baja, dirCache: join(dir, '.cache') });
  mezcla.catch(() => {}); // el error se recoge abajo
  const salida = baja ? join(dir, 'previas', `${estilo}.mp4`) : join(dir, 'salida', 'final.mp4');
  let r, audio;
  if (ligera) {
    r = await previaLigera({ plan, palabras, cara, base: join(dir, 'base.mp4'), html: comp.html, brolls: comp.brolls, audio: mezcla.then((a) => a.wav), salida, tmp: join(trabajo, 'ligera'), dirCache: join(dir, '.cache'), cfg, navegador, onPct });
    audio = await mezcla;
  } else {
    audio = await mezcla;
    // final: mixto (navegador solo donde hay diseño + subtítulos; el resto con ffmpeg). Si falla, el de siempre.
    if (!baja && cfg.render.modo !== 'fotogramas') {
      try {
        r = await renderizarMixto({ html: comp.html, base: join(dir, 'base.mp4'), plan, cara, audio: audio.wav, salida, tmp: join(trabajo, 'mixto'), fps: cfg.video.fps,
          calidad: { jpeg: cfg.render.calidadJpeg, crf: cfg.render.crf, preset: cfg.render.preset }, brolls: comp.brolls, onPct });
      } catch (e) {
        log(`  [render] el modo mixto no ha podido (${e.message.split('\n')[0].slice(0, 200)}): uso el de fotograma a fotograma`);
        r = null;
      }
    }
    if (!r) r = await renderizar({
      html: comp.html, base: join(dir, 'base.mp4'), tramos: plan.tramos, duracion: plan.duracion, audio: audio.wav, salida,
      tmp: join(trabajo, 'render'), escala: baja ? cfg.previa.escala : 1, fps: baja ? cfg.previa.fps : cfg.video.fps,
      calidad: baja ? { jpeg: cfg.previa.calidadJpeg, crf: cfg.previa.crf, preset: 'veryfast' } : { jpeg: cfg.render.calidadJpeg, crf: cfg.render.crf, preset: cfg.render.preset },
      workers: cfg.render.workers, brolls: comp.brolls, onPct,
    });
  }
  if (!baja) {
    // la composición final se queda en el proyecto (se puede abrir y revisar)
    rmSync(join(dir, 'composicion'), { recursive: true, force: true });
    mkdirSync(join(dir, 'composicion'), { recursive: true });
    for (const f of readdirSync(join(trabajo, 'comp'), { recursive: true })) {
      const src = join(trabajo, 'comp', f);
      if (statSync(src).isFile()) { mkdirSync(join(dir, 'composicion', f, '..'), { recursive: true }); writeFileSync(join(dir, 'composicion', f), readFileSync(src)); }
    }
  }
  return { salida, audio: audio.medida, ms: r.ms };
}

/** Vistas previas de varios estilos a la vez, con un solo navegador para todas. */
async function previasEnParalelo(id, estilos, prog = () => {}) {
  let nav = null;
  try { nav = await abrirNavegador(); } catch (e) { log(`  [previa] sin navegador: ${e.message.split('\n')[0]} (las escenas no saldrán en la vista previa)`); }
  const pct = Object.fromEntries(estilos.map((e) => [e, 0]));
  try {
    return await Promise.all(estilos.map(async (e) => {
      const r = await renderPlan(id, e, 'baja', (p) => {
        pct[e] = p;
        prog(Math.round(estilos.reduce((s, x) => s + pct[x], 0) / estilos.length), e);
      }, { navegador: nav });
      pct[e] = 100;
      // cada vista previa avisa en cuanto está (la de "limpio" suele llegar la primera)
      prog(Math.round(estilos.reduce((s, x) => s + pct[x], 0) / estilos.length), e, { estilo: e, ruta: r.salida });
      return r;
    }));
  } finally { if (nav) await nav.close().catch(() => {}); }
}

/** Empieza a sintetizar la música de los estilos mientras se transcribe (queda en la caché de sonido/). */
function precalentarMusica(estilos, duracion, G) {
  if (G && !G.musica.activa) return;
  for (const g of new Set(estilos.map((e) => G?.musica.genero || estiloDe(e)?.musica?.genero))) {
    if (!g || g === 'ninguna') continue;
    generarMusica({ genero: g, duracion: duracion + 1, semilla: 1 }).catch(() => {});
  }
}

// ---------------------------------------------------------------- estilo, órdenes e historial

export async function elegirEstilo(id, estilo) {
  const p = leerP(id);
  if (!existsSync(rutaPlan(id, estilo))) throw new Error('estilo_no_existe');
  guardarP(id, { ...p, estilo });
  return leerProyecto(id);
}

function snapshot(id, n, datos) { escribirJSON(join(dirDe(id), 'historial', nombreHist(n)), datos); }

export async function aplicarOrden(id, orden) {
  const p = leerP(id);
  const estilo = estiloActual(p);
  const plan = leerJSON(rutaPlan(id, estilo));
  if (!plan) throw new Error('El proyecto todavía no tiene plan (¿has hecho procesar?)');
  // los cortes se ajustan a las palabras (tiempo final) para no partir ninguna
  const ctx = orden?.tipo === 'cortar' ? { palabras: palabrasFinales(leerJSON(join(dirDe(id), 'palabras.json'), []), plan.tramos) }
    : orden?.tipo === 'escena' ? { cara: leerJSON(join(dirDe(id), 'cara.json'), { y: 0.4 }) } : {};
  const { plan: nuevo, cambio } = await aplicar(plan, orden, ctx);
  const v = p.version || 0;
  if (!existsSync(join(dirDe(id), 'historial', nombreHist(v)))) snapshot(id, v, { estilo, plan, cambio: null, fecha: new Date().toISOString() });
  // una orden nueva borra lo que se podía rehacer
  for (let k = v + 1; k <= (p.versionMax || 0); k++) rmSync(join(dirDe(id), 'historial', nombreHist(k)), { force: true });
  snapshot(id, v + 1, { estilo, plan: nuevo, orden, cambio, fecha: new Date().toISOString() });
  escribirJSON(rutaPlan(id, estilo), nuevo);
  guardarP(id, { ...p, estilo, version: v + 1, versionMax: v + 1 });
  return { plan: nuevo, cambio: { ...cambio, version: v + 1 } };
}

function irAVersion(id, p, n) {
  const s = leerJSON(join(dirDe(id), 'historial', nombreHist(n)));
  if (!s) throw new Error('historial_roto');
  escribirJSON(rutaPlan(id, s.estilo), s.plan);
  guardarP(id, { ...p, estilo: s.estilo, version: n });
  return s;
}

export async function deshacer(id) {
  const p = leerP(id);
  const v = p.version || 0;
  if (v <= 0) throw new Error('nada_que_deshacer');
  const deshecho = leerJSON(join(dirDe(id), 'historial', nombreHist(v)));
  const s = irAVersion(id, p, v - 1);
  return { plan: s.plan, cambio: { tipo: 'deshacer', descripcion: `Deshecho: ${deshecho?.cambio?.descripcion || 'último cambio'}`, version: v - 1 } };
}

export async function rehacer(id) {
  const p = leerP(id);
  const v = p.version || 0;
  if (v >= (p.versionMax || 0)) throw new Error('nada_que_rehacer');
  const s = irAVersion(id, p, v + 1);
  return { plan: s.plan, cambio: { tipo: 'rehacer', descripcion: `Rehecho: ${s.cambio?.descripcion || 'cambio'}`, version: v + 1 } };
}

/** Otra versión del mismo estilo: "poco" cambia la semilla; "mucho" también los subtítulos y su altura. */
export async function variarEstilo(id, estilo, { cuanto = 'poco' } = {}) {
  const p = leerP(id);
  const dir = dirDe(id);
  const viejo = leerJSON(rutaPlan(id, estilo));
  if (!viejo) throw new Error('estilo_no_existe');
  const semilla = (viejo.semilla || 1) + 1;
  // con los mismos gustos con los que se procesó (si es de antes, los de config.json)
  let plan = crearPlan({ estilo, palabras: leerJSON(join(dir, 'palabras.json'), []), duracion: p.duracion ?? viejo.duracion, cara: leerJSON(join(dir, 'cara.json'), {}), guion: p.guion, semilla, escenas: await escenasDisponibles(), gustos: p.gustos ?? config().gustos });
  // lo que el usuario cambió con órdenes (tamaño y visibilidad de los subtítulos, música) se mantiene
  for (const k of ['escala', 'visibles']) if (viejo.subtitulos?.[k] !== undefined) plan.subtitulos[k] = viejo.subtitulos[k];
  for (const k of ['genero', 'activa', 'volumenDb']) if (viejo.audio?.musica?.[k] !== undefined) plan.audio.musica[k] = viejo.audio.musica[k];
  // los cortes que ya había se vuelven a aplicar (de atrás adelante: así los tiempos de antes no se mueven)
  const huecos = [];
  let pos = 0;
  for (const t of viejo.tramos) { if (t.desde > pos + 0.01) huecos.push([pos, t.desde]); pos = t.hasta; }
  if (pos < (p.duracion ?? pos) - 0.01) huecos.push([pos, p.duracion]);
  for (const [a, b] of huecos.reverse()) plan = (await aplicar(plan, { tipo: 'cortar', desde: a, hasta: b })).plan;
  if (cuanto === 'mucho') {
    const subs = subsDisponibles().map((s) => s.id).filter((s) => s !== viejo.subtitulos.estilo);
    plan.subtitulos.estilo = subs[semilla % subs.length] || plan.subtitulos.estilo;
    plan.audio.musica.semilla = semilla * 13;
  }
  escribirJSON(rutaPlan(id, estilo), plan);
  const r = await renderPlan(id, estilo, 'baja');
  return { plan, previa: r.salida };
}

// ---------------------------------------------------------------- render

export async function previsualizar(id, { calidad = 'baja', estilo, onProgreso } = {}) {
  const p = leerP(id);
  const e = estilo || estiloActual(p);
  // 'baja' = ligera (segundos); 'media' = fotograma a fotograma en pequeño (igual que el final); 'final'
  const r = await renderPlan(id, e, calidad === 'final' ? 'final' : calidad === 'media' ? 'media' : 'baja', (pct) => onProgreso?.({ paso: 1, total: 1, nombre: `Vista previa: ${e}`, pct }));
  return r.salida;
}

/** Las vistas previas de varios estilos a la vez (un solo navegador). Devuelve { estilo: ruta }. */
export async function previsualizarEstilos(id, { estilos, onProgreso } = {}) {
  const p = leerP(id);
  const lista = estilos || p.estilos || ['limpio', 'viral', 'animado'];
  const r = await previasEnParalelo(id, lista, (pct, _e, previa) => onProgreso?.({ paso: 1, total: 1, nombre: 'Vistas previas', pct, ...(previa ? { previa } : {}) }));
  return Object.fromEntries(lista.map((e, i) => [e, r[i].salida]));
}

export async function render(id, { calidad = 'final', onProgreso } = {}) {
  const p = leerP(id);
  const e = estiloActual(p);
  guardarP(id, { ...p, estado: 'renderizando' });
  try {
    const r = await renderPlan(id, e, calidad === 'baja' ? 'baja' : 'final', (pct) => onProgreso?.({ paso: 1, total: 1, nombre: 'Exportando', pct }));
    guardarP(id, { ...leerP(id), estado: 'listo', ultimoRender: { ruta: r.salida, lufs: r.audio?.I, picoDbtp: r.audio?.TP, ms: r.ms, fecha: new Date().toISOString() } });
    return r.salida;
  } catch (err) {
    guardarP(id, { ...leerP(id), estado: 'error', error: err.message.slice(0, 2000) });
    throw err;
  }
}

// ---------------------------------------------------------------- voz y catálogo

export async function transcribirFragmento(rutaAudio) { return fragmento(rutaAudio); }

export async function listarEstilos() { return estilosDisponibles().map(({ id, nombre, name, descripcion, description, autor }) => ({ id, nombre, name: name || nombre, descripcion, description: description || descripcion, autor: autor || null })); }
export async function listarSubtitulos() { return subsDisponibles().map(({ id, nombre, name, descripcion, description, autor }) => ({ id, nombre, name: name || nombre, descripcion, description: description || descripcion, autor: autor || null })); }
export async function listarEfectos() { return efectosDisponibles(); }
export async function listarEscenas() { return escenasDisponibles(); }
export { r3 };
