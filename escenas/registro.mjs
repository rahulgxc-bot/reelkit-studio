/**
 * Registro de escenas de ReelKit: qué escenas y estilos hay, y cómo meter una escena en una composición de HyperFrames.
 *
 *   import { listarEscenas, listarEstilos, escenaParaHyperframes, MODOS } from './escenas/registro.mjs';
 *
 * Las escenas son scripts de navegador (escenas/escenas/<id>.js) que se registran en window.Escenas.
 * Aquí se leen en Node con un "window" falso (node:vm) solo para sacar su nombre, descripción y parámetros.
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

export const DIR = dirname(fileURLToPath(import.meta.url));
const DIR_ESCENAS = join(DIR, 'escenas');
const DIR_ESTILOS = join(DIR, 'estilos');
export const NUCLEO = join(DIR, 'nucleo.js');
export const FUENTES = [
  { archivo: join(DIR, 'fuentes', 'space-grotesk-latin-500-normal.woff2'), peso: 500 },
  { archivo: join(DIR, 'fuentes', 'space-grotesk-latin-700-normal.woff2'), peso: 700 },
];

/**
 * Modos de una escena dentro del reel (lienzo y zona donde va lo importante):
 *  tarjeta:  lienzo cuadrado en una tarjeta en la mitad de arriba; la cara sigue visible debajo.
 *  fondo:    lienzo a pantalla completa que tapa la cara (b-roll); lo importante arriba, los subtítulos encima abajo.
 *  completa: lienzo a pantalla completa DETRÁS de la cara (el motor pone la cámara en un círculo encima).
 */
export const MODOS = {
  tarjeta: { w: 1080, h: 1080, zona: { x: 50, y: 50, w: 980, h: 980 }, capa: 'encima' },
  fondo: { w: 1080, h: 1920, zona: { x: 40, y: 150, w: 1000, h: 960 }, capa: 'encima' },
  completa: { w: 1080, h: 1920, zona: { x: 110, y: 120, w: 860, h: 720 }, capa: 'detras' },
};

const ids = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.js') && !f.startsWith('_')).map((f) => f.slice(0, -3)).sort() : []);

/** Ids de los estilos visuales (óleo, acuarela, papel, tiza, neón, plano…). */
export const listarEstilos = () => ids(DIR_ESTILOS);


/** Carga los scripts en un window falso para leer los metadatos (no dibuja nada). */
function cargarMetadatos() {
  const ctx = { window: {}, console };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(NUCLEO, 'utf8'), ctx, { filename: NUCLEO });
  const errores = [];
  for (const id of ids(DIR_ESTILOS)) {
    const f = join(DIR_ESTILOS, `${id}.js`);
    try { vm.runInContext(readFileSync(f, 'utf8'), ctx, { filename: f }); } catch (e) { errores.push(`${id}: ${e.message}`); }
  }
  for (const id of ids(DIR_ESCENAS)) {
    const f = join(DIR_ESCENAS, `${id}.js`);
    try { vm.runInContext(readFileSync(f, 'utf8'), ctx, { filename: f }); } catch (e) { errores.push(`${id}: ${e.message}`); }
  }
  return { escenas: ctx.window.Escenas.escenas, estilos: ctx.window.Escenas.estilos, errores };
}

/**
 * Lista de escenas disponibles.
 * @returns {{id:string, nombre:string, name:string, autor:string, descripcion:string, description:string, params:object, estilos:string[], modos:string[]}[]}
 */
export function listarEscenas() {
  const { escenas } = cargarMetadatos();
  const estilos = listarEstilos();
  return ids(DIR_ESCENAS)
    .filter((id) => escenas[id])
    .map((id) => {
      const d = escenas[id];
      return {
        id,
        nombre: d.nombre || id,
        name: d.name || d.nombre || id,
        autor: d.autor || 'ReelKit',
        descripcion: d.descripcion || '',
        description: d.description || d.descripcion || '',
        params: JSON.parse(JSON.stringify(d.params || {})),
        estilos: d.estilos || estilos,
        modos: d.modos || Object.keys(MODOS),
      };
    });
}

/**
 * [{ id, nombre, name, descripcion, description, autor }] de los estilos visuales (name y description, en inglés).
 * Los estilos son funciones y `name` es de solo lectura en una función: su nombre en inglés va en `nameEn`.
 */
export function listarEstilosConNombre() {
  const { estilos } = cargarMetadatos();
  return listarEstilos().map((id) => {
    const e = estilos[id] || {};
    return { id, nombre: e.nombre || id, name: e.nameEn || e.nombre || id, descripcion: e.descripcion || '', description: e.description || e.descripcion || '', autor: e.autor || 'ReelKit' };
  });
}

/** Rutas absolutas de los scripts que necesita una escena, en orden de carga. */
export function scriptsDe(escena, estilo) {
  // Solo ids simples: nada de "../" para cargar otro .js como <script>.
  if (!/^[a-z0-9_-]{1,40}$/i.test(String(escena))) throw new Error('Id de escena no válido');
  if (!/^[a-z0-9_-]{1,40}$/i.test(String(estilo))) throw new Error('Id de estilo visual no válido');
  const fEsc = join(DIR_ESCENAS, `${escena}.js`), fEst = join(DIR_ESTILOS, `${estilo}.js`);
  if (!existsSync(fEsc)) throw new Error(`No existe la escena "${escena}" (escenas/escenas/${escena}.js)`);
  if (!existsSync(fEst)) throw new Error(`No existe el estilo "${estilo}" (escenas/estilos/${estilo}.js)`);
  // el plano va siempre: es el estilo de reserva del núcleo
  const planos = estilo === 'plano' ? [] : [join(DIR_ESTILOS, 'plano.js')];
  return [NUCLEO, ...planos, fEst, fEsc];
}

let cssFuentes = null;
/** CSS con las fuentes incrustadas (data URL, ~35 KB), para que la composición no dependa de rutas. */
export function cssDeFuentes() {
  if (cssFuentes) return cssFuentes;
  cssFuentes = FUENTES.filter((f) => existsSync(f.archivo))
    .map((f) => `@font-face{font-family:"RK Grotesk";src:url(data:font/woff2;base64,${readFileSync(f.archivo).toString('base64')}) format("woff2");font-weight:${f.peso};font-style:normal;font-display:block}`)
    .join('\n');
  return cssFuentes;
}

const CSS_BASE = `
.rk-escena{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.rk-escena canvas{display:block;width:100%;height:100%}
.rk-escena__caja{position:absolute;inset:0}
.rk-escena--tarjeta .rk-escena__caja{inset:auto;left:90px;top:150px;width:900px;height:900px;border-radius:44px;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.35);transform-origin:50% 60%}
.rk-escena--fondo .rk-escena__caja{clip-path:circle(0% at 50% 42%)}
.rk-escena--completa .rk-escena__caja{opacity:0}
`;

/**
 * CSS común a TODAS las escenas (fuentes incrustadas + clases .rk-escena). El motor lo mete UNA sola vez en la
 * composición; el `css` de cada escena va vacío salvo que la escena necesite algo propio.
 */
export const cssComun = () => cssDeFuentes() + CSS_BASE;

const num = (x) => Math.round(x * 1000) / 1000;

/**
 * Una escena lista para meter en una composición de HyperFrames, como sub-composición en línea.
 * Es determinista: un "reloj" de GSAP (de 0 a dur, con setter) redibuja el lienzo en cada render; nada de requestAnimationFrame.
 *
 * @param {object} o
 * @param {string} o.escena     id de la escena (ver listarEscenas)
 * @param {string} [o.estilo]   id del estilo visual (por defecto 'plano')
 * @param {'tarjeta'|'fondo'|'completa'} [o.modo]
 * @param {number} o.t          segundo del vídeo final en que empieza
 * @param {number} o.dur        duración en segundos
 * @param {number} [o.semilla]  cambia el azar (posiciones, texturas) sin perder el determinismo
 * @param {object} [o.params]   parámetros de la escena (textos, números…)
 * @param {string} [o.id]       id del elemento (por defecto rk-esc-<escena>-<t>)
 * @param {number} [o.pista]    data-track-index (por defecto 20)
 * @param {boolean} [o.transiciones] entrada y salida animadas (por defecto true)
 * @returns {{ id:string, html:string, scripts:string[], css:string (vacío: usa cssComun() una vez), capa:'encima'|'detras', modo:string, ancho:number, alto:number }}
 */
export function escenaParaHyperframes(o) {
  const { escena, estilo = 'plano', modo = 'tarjeta', t = 0, dur = 4, semilla = 1, params = {}, pista = 20, transiciones = true } = o || {};
  const M = MODOS[modo];
  if (!M) throw new Error(`Modo desconocido: ${modo} (tarjeta, fondo o completa)`);
  if (!(dur > 0)) throw new Error('dur tiene que ser > 0');
  const scripts = scriptsDe(escena, estilo);
  const id = String(o.id || `rk-esc-${escena}-${String(num(t)).replace('.', '_')}`).replace(/[^a-zA-Z0-9_-]/g, '-');
  const D = num(dur);
  const conf = { escena, estilo, params, semilla, zona: M.zona, dur: D };

  const tw = [];
  const sel = `#${id} .rk-escena__caja`;
  if (transiciones) {
    if (modo === 'tarjeta') {
      tw.push(`tl.fromTo(${JSON.stringify(sel)}, { y: 180, scale: 0.8, rotation: -7, opacity: 0 }, { y: 0, scale: 1, rotation: -1.5, opacity: 1, duration: ${num(Math.min(0.5, D / 3))}, ease: 'back.out(1.6)' }, 0);`);
      tw.push(`tl.to(${JSON.stringify(sel)}, { y: -70, scale: 0.9, opacity: 0, duration: ${num(Math.min(0.3, D / 4))}, ease: 'power2.in' }, ${num(Math.max(0, D - Math.min(0.32, D / 4)))});`);
    } else if (modo === 'fondo') {
      tw.push(`tl.fromTo(${JSON.stringify(sel)}, { clipPath: 'circle(0% at 50% 42%)' }, { clipPath: 'circle(95% at 50% 42%)', duration: ${num(Math.min(0.6, D / 3))}, ease: 'power3.inOut' }, 0);`);
      tw.push(`tl.to(${JSON.stringify(sel)}, { clipPath: 'circle(0% at 50% 42%)', duration: ${num(Math.min(0.45, D / 4))}, ease: 'power3.in' }, ${num(Math.max(0, D - Math.min(0.47, D / 4)))});`);
    } else {
      tw.push(`tl.fromTo(${JSON.stringify(sel)}, { opacity: 0 }, { opacity: 1, duration: ${num(Math.min(0.4, D / 4))}, ease: 'power1.out' }, 0);`);
      tw.push(`tl.to(${JSON.stringify(sel)}, { opacity: 0, duration: ${num(Math.min(0.4, D / 4))}, ease: 'power1.in' }, ${num(Math.max(0, D - Math.min(0.4, D / 4)))});`);
    }
  } else {
    tw.push(`tl.set(${JSON.stringify(sel)}, { opacity: 1, clipPath: 'none' }, 0);`);
  }

  const html = `<div id="${id}" class="rk-escena rk-escena--${modo}" data-composition-id="${id}" data-start="${num(t)}" data-duration="${D}" data-track-index="${pista}" data-width="1080" data-height="1920">
  <div class="rk-escena__caja"><canvas width="${M.w}" height="${M.h}"></canvas></div>
  <script>
  (function () {
    var cv = document.querySelector('#${id} canvas');
    var esc = window.Escenas.crear(cv, ${JSON.stringify(conf).replace(/</g, '\\u003c')});
    // reloj con setter: GSAP escribe reloj.t en cada render (también en seek() con los eventos suprimidos),
    // así que el lienzo se redibuja siempre, sin depender de onUpdate
    var ahora = 0;
    var reloj = { get t() { return ahora; }, set t(v) { ahora = v; esc.dibujar(v); } };
    esc.dibujar(0);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { esc.dibujar(ahora); });
    var tl = gsap.timeline({ paused: true });
    tl.fromTo(reloj, { t: 0 }, { t: ${D}, duration: ${D}, ease: 'none', immediateRender: false }, 0);
    ${tw.join('\n    ')}
    window.__timelines = window.__timelines || {};
    window.__timelines[${JSON.stringify(id)}] = tl;
  })();
  </script>
</div>`;

  // css: lo propio de esta escena (hoy nada); lo común va en cssComun(), una vez por composición
  return { id, html, scripts, css: '', capa: M.capa, modo, ancho: M.w, alto: M.h };
}
