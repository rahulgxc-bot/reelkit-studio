/**
 * COMPONER — plan.json → composición HTML con la estructura de HyperFrames (data-composition-id, clips con
 * data-start/data-duration, línea de tiempo de GSAP en window.__timelines.main, sub-composiciones de escenas).
 *
 * Capas (de abajo arriba): #fondo · escenas "detrás" · cámara (una capa .rk-cam por cada efecto de cámara,
 * anidadas, con el fotograma del vídeo dentro) · escenas "encima" · subtítulos · efectos encima.
 *
 * El vídeo base no va como <video>: el renderizador pone en <img id="rk-base"> el fotograma exacto de cada instante
 * (window.__rk.fotograma), así el render es determinista y no depende de cómo Chrome busque en un vídeo.
 */
import { mkdirSync, writeFileSync, copyFileSync, readFileSync, existsSync } from 'node:fs';
import { join, relative, basename } from 'node:path';
import { createRequire } from 'node:module';
import { R, esc, r3, log, clamp } from './util.mjs';
import { cargarEfectos, estiloSubtitulos, paramsDe } from './catalogo.mjs';
import { palabrasFinales } from './linea.mjs';
import { escenaHtml, cssEscenas } from './puentes.mjs';
import { ESCALA_MIN, ESCALA_MAX } from './gustos.mjs';

const W = 1080, H = 1920;
const require = createRequire(import.meta.url);

function rutaGsap() {
  try { return require.resolve('gsap/dist/gsap.min.js'); } catch { return R('node_modules', 'gsap', 'dist', 'gsap.min.js'); }
}

let fuentesCss = null;
function cssFuentes() {
  if (fuentesCss) return fuentesCss;
  const b64 = (f) => readFileSync(R('estilos', 'fuentes', f)).toString('base64');
  fuentesCss = `@font-face { font-family: 'RK Sans'; src: url(data:font/ttf;base64,${b64('Montserrat-Variable.ttf')}) format('truetype'); font-weight: 100 900; font-display: block; }
@font-face { font-family: 'RK Display'; src: url(data:font/ttf;base64,${b64('BebasNeue-Regular.ttf')}) format('truetype'); font-weight: 400; font-display: block; }`;
  return fuentesCss;
}

/** Grupos de subtítulos (1-3 palabras) a partir de las palabras del vídeo final. */
export function gruposSubtitulos(palabras, conf) {
  const max = Math.max(1, Math.min(3, conf.palabrasMax ?? 2)), maxC = conf.maxCaracteres ?? 16;
  const grupos = [];
  let cur = [];
  const cerrar = () => { if (cur.length) grupos.push(cur); cur = []; };
  for (const w of palabras) {
    const u = cur.at(-1);
    if (u) {
      const chars = cur.reduce((s, x) => s + x.texto.length + 1, 0) + w.texto.length;
      if (cur.length >= max || chars > maxC || w.inicio - u.fin > 0.35 || /[.,;:?!…]$/.test(u.texto)) cerrar();
    }
    cur.push(w);
  }
  cerrar();
  return grupos.map((g, i) => {
    const sig = grupos[i + 1];
    const fin = Math.min(sig ? sig[0].inicio : Infinity, Math.max(g.at(-1).fin + 0.4, g[0].inicio + 0.35));
    return { inicio: r3(g[0].inicio), fin: r3(fin), palabras: g.map((w) => ({ ...w, texto: w.texto.replace(/[.,;:…"]+$/g, '').replace(/^[¿¡"]+/, '') })) };
  });
}

const color = (c, acento) => (!c || c === 'acento' ? acento : c);

/** Multiplica todas las medidas en px de un CSS (tamaño de letra, trazo, huecos, rellenos, sombras) por k. */
export const escalarPx = (css, k) => String(css || '').replace(/(-?\d*\.?\d+)px\b/g, (_, n) => `${+(Number(n) * k).toFixed(2)}px`);

/**
 * Estilo de subtítulos del plan con su tamaño (plan.subtitulos.escala, 0,6-1,6) y si se ven (plan.subtitulos.visibles).
 * Lo usan la composición (render final y tramos de diseño) y la previa ligera (ASS): así las dos salen igual.
 * Con la letra más grande, los grupos llevan menos letras (si no, casi siempre irían en dos filas).
 */
export function confSubtitulos(plan) {
  const base = estiloSubtitulos(plan.subtitulos?.estilo || 'dos-palabras-blanco');
  const escala = clamp(Number(plan.subtitulos?.escala) || 1, ESCALA_MIN, ESCALA_MAX);
  const visibles = plan.subtitulos?.visibles !== false;
  if (escala === 1) return { sub: base, escala, visibles };
  const sub = { ...base, css: escalarPx(base.css, escala) };
  if (escala > 1) sub.maxCaracteres = Math.max(6, Math.round((base.maxCaracteres ?? 16) / escala));
  return { sub, escala, visibles };
}

/** Golpe de escala máximo de la palabra que suena en "pop-palabra" (si hay sitio a los lados). */
export const POP_PALABRA = 1.25;

/**
 * Código de la página (va dentro de la composición): antes del primer fotograma, con las fuentes ya cargadas,
 *  - encaja: un elemento con data-encajar="s" (la escala máxima a la que llega) se achica si, a esa escala, no cabe
 *    en el ancho del vídeo; las palabras de los subtítulos (.rk-pal) se achican si no caben en su franja;
 *  - prepara los golpes: un elemento con data-pop="s" crece como mucho hasta s, pero solo lo que deje el hueco con
 *    sus vecinas de la misma fila (la mitad cada una, descontando el trazo) y con los bordes del vídeo; el origen de
 *    la escala se reparte según el sitio libre a cada lado. Así una palabra que salta no pisa a la de al lado.
 * Usa medidas de maquetación (offsetLeft/offsetWidth), que no cambian con las transformaciones de GSAP.
 */
export function jsAjustes(W, H = 1920) {
  return `
  var RK_W = ${W}, RK_H = ${H}, RK_MARGEN = 30, RK_MARGEN_V = 48;
  function rkX(el) { var x = 0; while (el && el.id !== 'root') { x += el.offsetLeft; el = el.offsetParent; } return x; }
  function rkY(el) { var y = 0; while (el && el.id !== 'root') { y += el.offsetTop; el = el.offsetParent; } return y; }
  function rkTrazo(el) { return parseFloat(getComputedStyle(el).webkitTextStrokeWidth) || 0; }
  function rkEncajar() {
    var els = document.querySelectorAll('[data-encajar]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i], s = +el.getAttribute('data-encajar') || 1, w = el.offsetWidth;
      var max = (RK_W - 2 * RK_MARGEN) / s;
      if (w > max) el.style.fontSize = (parseFloat(getComputedStyle(el).fontSize) * max / w).toFixed(2) + 'px';
    }
    var pals = document.querySelectorAll('#rk-subs .rk-pal');
    for (var j = 0; j < pals.length; j++) {
      var p = pals[j], caja = p.parentNode.offsetWidth - rkTrazo(p);
      if (caja > 0 && p.offsetWidth > caja) p.style.fontSize = (parseFloat(getComputedStyle(p).fontSize) * caja / p.offsetWidth).toFixed(2) + 'px';
    }
    // un grupo que por su tamaño (escala) o su altura (posicionY) se saldría por arriba o por abajo se mete dentro
    var gs = document.querySelectorAll('#rk-subs .rk-sub');
    for (var k = 0; k < gs.length; k++) {
      var g = gs[k], ch = g.children, y0 = Infinity, y1 = -Infinity;
      for (var c = 0; c < ch.length; c++) { if (!ch[c].offsetHeight) continue; var yy = rkY(ch[c]); y0 = Math.min(y0, yy); y1 = Math.max(y1, yy + ch[c].offsetHeight); }
      if (!isFinite(y0)) continue;
      var d = y0 < RK_MARGEN_V ? RK_MARGEN_V - y0 : (y1 > RK_H - RK_MARGEN_V ? RK_H - RK_MARGEN_V - y1 : 0);
      if (d) g.style.top = d.toFixed(1) + 'px';
    }
  }
  function rkMedirPop(el) {
    var max = +el.getAttribute('data-pop') || 1, w = el.offsetWidth, h = el.offsetHeight;
    if (!w || !h) return { s: 1, o: '50% 70%' };
    var x = rkX(el), y = rkY(el), tr = rkTrazo(el);
    var izq = x - RK_MARGEN - tr / 2, der = RK_W - RK_MARGEN - (x + w) - tr / 2, otraFila = false;
    var hs = el.parentNode.children;
    for (var i = 0; i < hs.length; i++) {
      var v = hs[i];
      if (v === el || !v.offsetWidth) continue;
      var vx = rkX(v), vy = rkY(v);
      if (Math.abs(vy - y) > h / 2) { otraFila = true; continue; }
      var hueco = (vx >= x + w ? vx - (x + w) : x - (vx + v.offsetWidth)) - tr; // entre los dos trazos
      if (vx >= x + w) der = Math.min(der, hueco / 2); else izq = Math.min(izq, hueco / 2);
    }
    izq = Math.max(0, izq); der = Math.max(0, der);
    var s = Math.min(max, 1 + (izq + der) / w);
    if (otraFila) s = Math.min(s, 1.15); // hay otra fila encima o debajo: poco golpe en vertical
    var ox = izq + der > 0 ? izq / (izq + der) : 0.5;
    return { s: Math.max(1, s), o: (ox * 100).toFixed(2) + '% 70%' };
  }
  function rkPrepararPops() {
    var els = document.querySelectorAll('[data-pop]');
    for (var i = 0; i < els.length; i++) {
      var m = rkMedirPop(els[i]);
      els[i].style.transformOrigin = m.o;
      els[i].setAttribute('data-s', m.s.toFixed(4));
    }
  }
  var rkPreparado = false;
  function rkPreparar() { if (rkPreparado) return; rkPreparado = true; rkEncajar(); rkPrepararPops(); }
  // valor de GSAP (se evalúa al iniciar el tween): la escala de golpe que cabe
  window.__rkPop = function (i, el) {
    if (!el.hasAttribute('data-s')) { var m = rkMedirPop(el); el.style.transformOrigin = m.o; el.setAttribute('data-s', m.s.toFixed(4)); }
    return +el.getAttribute('data-s') || 1;
  };`;
}

function jsSubtitulos(grupos, conf, claves, acento) {
  const L = [];
  const anim = conf.animacion || 'pop';
  const act = color(conf.colorActiva, acento);
  grupos.forEach((g, gi) => {
    const s = `#rk-g${gi}`;
    if (anim === 'pop' || anim === 'pop-palabra') L.push(`tl.fromTo('${s}', { scale: ${anim === 'pop' ? 0.86 : 0.8}, y: 14 }, { scale: 1, y: 0, duration: 0.12, ease: 'back.out(3)', immediateRender: false }, ${g.inicio});`);
    else L.push(`tl.fromTo('${s}', { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.1, ease: 'power2.out', immediateRender: false }, ${g.inicio});`);
    g.palabras.forEach((w, wi) => {
      const p = `#rk-g${gi}w${wi}`;
      const base = claves.has(w._n) ? 'var(--rk-clave)' : '#ffffff';
      if (anim === 'pop-palabra') {
        // golpe de escala de la palabra que suena: hasta POP_PALABRA, pero sin pisar a la de al lado ni salirse del
        // encuadre (la escala y el origen los calcula la página con el hueco que hay: data-pop + __rkPop)
        L.push(`tl.fromTo('${p}', { scale: window.__rkPop }, { scale: 1, duration: 0.12, ease: 'back.out(2.5)', immediateRender: false }, ${w.inicio});`);
        L.push(`tl.to('${p}', { color: '${act}', duration: 0.04 }, ${w.inicio});`);
        L.push(`tl.to('${p}', { color: '${base}', duration: 0.08 }, ${r3(Math.max(w.inicio + 0.08, w.fin))});`);
      } else if (anim === 'karaoke') {
        L.push(`tl.to('${p}', { color: '${act}', duration: 0.05 }, ${w.inicio});`);
        L.push(`tl.to('${p}', { color: '${base}', duration: 0.1 }, ${r3(Math.max(w.inicio + 0.1, w.fin))});`);
      } else if (anim === 'caja') {
        L.push(`tl.fromTo('${p} .rk-caja', { scaleX: 0 }, { scaleX: 1, duration: 0.12, ease: 'power3.out', immediateRender: false }, ${w.inicio});`);
        const sig = g.palabras[wi + 1];
        if (sig) L.push(`tl.to('${p} .rk-caja', { scaleX: 0, duration: 0.08 }, ${sig.inicio});`);
      }
    });
  });
  return L.join('\n');
}

/**
 * @param {object} o
 * @param {object} o.plan
 * @param {Array} o.palabras     palabras en tiempo del base.mp4
 * @param {object} o.cara        { x, y, alto } en fracciones
 * @param {string} o.dirComp     carpeta donde se escribe index.html
 * @returns {Promise<{ html: string, sonidos: Array }>}   sonidos: [{ t, sonido, volumen, dur }] que piden los eventos
 */
export async function componer({ plan, palabras, cara = {}, dirComp }) {
  mkdirSync(join(dirComp, 'lib'), { recursive: true });
  copyFileSync(rutaGsap(), join(dirComp, 'lib', 'gsap.min.js'));
  const D = plan.duracion;
  const acento = plan.acento || '#FFD84D';
  const efectos = await cargarEfectos();
  const { sub, visibles } = confSubtitulos(plan);
  const claves = new Set((plan.subtitulos?.claves || []).map((c) => String(c).toLowerCase()));
  const finales = palabrasFinales(palabras, plan.tramos).map((w) => ({ ...w, _n: w.texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ]/g, '') }));
  // ocultos (orden "quita los subtítulos"): sin grupos; las palabras siguen ahí para los efectos que las usan
  const grupos = visibles ? gruposSubtitulos(finales, sub) : [];
  const posY = plan.subtitulos?.posicionY ?? 0.7;
  const fc = { x: Math.round((cara.x ?? 0.5) * W), y: Math.round((cara.y ?? 0.4) * H), alto: Math.round((cara.alto ?? 0.2) * H) };

  const css = [], jsEfectos = [], camaras = [], encima = [], escDetras = [], escEncima = [], scripts = new Map(), sonidos = [];
  const ocultos = [];
  let hayEscenas = false;
  const brolls = [];
  const ctxBase = {
    W, H, acento, r3, esc, duracion: D, palabras: finales, cara: fc, subtitulosY: posY, fondo: '#rk-fondo', subtitulos: '#rk-subs',
    ocultarSubtitulos: (a, b) => { ocultos.push([r3(a), r3(b)]); return ''; },
    moverSubtitulos: (a, b, y) => `tl.to('#rk-subs', { y: ${Math.round((y - posY) * H)}, duration: 0.4, ease: 'power3.inOut' }, ${r3(a)}); tl.to('#rk-subs', { y: 0, duration: 0.4, ease: 'power3.inOut' }, ${r3(Math.max(a, b - 0.45))});`,
  };

  for (const e of plan.eventos || []) {
    if (e.t >= D) continue;
    const dur = r3(Math.min(Math.max(0.05, e.dur || 0), D - e.t));
    if (e.tipo === 'sfx') { sonidos.push({ t: e.t, sonido: e.params?.sonido || 'pop', volumen: e.params?.volumen, dur, ia: e.params?.ia || null }); continue; }
    if (e.tipo === 'escena') {
      const p = e.params || {};
      try {
        const r = await escenaHtml({ escena: p.escena, estilo: p.estilo || 'plano', modo: p.modo || 'tarjeta', t: e.t, dur, semilla: p.semilla ?? 1, params: p.params || {}, id: `rk-esc-${e.id}`, pista: 20 });
        if (!r) { log(`  [escenas] no hay módulo de escenas: ${e.id} sale sin escena`); continue; }
        for (const s of r.scripts) scripts.set(s, s);
        if (!hayEscenas) { hayEscenas = true; const c = await cssEscenas(); if (c) css.unshift(c); }
        if (r.css && !css.includes(r.css)) css.push(r.css);
        (r.capa === 'detras' ? escDetras : escEncima).push(r.html);
      } catch (err) { log(`  [escenas] ${e.id}: ${err.message.split('\n')[0]}`); }
      continue;
    }
    if (e.tipo === 'broll') {
      // vídeo propio o generado (sin audio), en tarjeta o a pantalla completa. Sus fotogramas los pone el renderizador.
      const p = e.params || {};
      if (!p.archivo || !existsSync(p.archivo)) { log(`  [broll] ${e.id}: no existe el archivo ${p.archivo || '(vacío)'}`); continue; }
      const k = brolls.length, modo = p.modo === 'completa' ? 'completa' : 'tarjeta', id = `rk-broll-${k}`;
      brolls.push({ k, archivo: p.archivo, t: r3(e.t), dur, modo, desde: Number(p.desde) || 0 });
      escEncima.push(`<div id="${id}" class="clip rk-broll rk-broll--${modo}" data-start="${r3(e.t)}" data-duration="${dur}" data-track-index="25"><div class="rk-broll__caja"><img data-broll="${k}" alt="" /></div></div>`);
      const a = r3(e.t), b = r3(e.t + dur);
      jsEfectos.push(modo === 'tarjeta'
        ? `tl.fromTo('#${id} .rk-broll__caja', { scale: 0.82, opacity: 0, y: 40 }, { scale: 1, opacity: 1, y: 0, duration: 0.35, ease: 'back.out(1.6)', immediateRender: false }, ${a}); tl.to('#${id} .rk-broll__caja', { scale: 0.9, opacity: 0, duration: 0.2, ease: 'power2.in' }, ${r3(Math.max(e.t, b - 0.2))});`
        : `tl.fromTo('#${id}', { opacity: 0 }, { opacity: 1, duration: 0.15, immediateRender: false }, ${a}); tl.to('#${id}', { opacity: 0, duration: 0.15 }, ${r3(Math.max(e.t, b - 0.15))});`);
      if (modo === 'completa') ctxBase.ocultarSubtitulos(e.t, b);
      continue;
    }
    const ef = efectos[e.tipo];
    if (!ef) { log(`  [efectos] no existe el efecto "${e.tipo}" (${e.id}): se salta`); continue; }
    const id = `fx-${e.id}`.replace(/[^a-zA-Z0-9_-]/g, '-');
    const ev = { ...e, dur, params: paramsDe(ef, e.params) };
    const ctx = { ...ctxBase, id, sel: `#${id}`, cam: `#cam-${id}` };
    let r;
    try { r = ef.html(ev, ctx) || {}; } catch (err) { log(`  [efectos] ${e.tipo} (${e.id}) falló: ${err.message}`); continue; }
    if (typeof r === 'string') r = { html: r };
    if (r.css) css.push(r.css);
    if (r.js) jsEfectos.push(r.js);
    if (ef.capa === 'camara') camaras.push({ id: `cam-${id}`, dentro: r.camara || '' });
    if (r.html) encima.push(`<div id="${id}" class="clip rk-fx" data-start="${r3(e.t)}" data-duration="${dur}" data-track-index="${30 + (encima.length % 8)}">${r.html}</div>`);
  }

  // subtítulos ocultos (gancho, palabra gigante…): se apagan por encima de su animación
  for (const [a, b] of ocultos) jsEfectos.push(`tl.set('#rk-subs', { opacity: 0 }, ${a}); tl.set('#rk-subs', { opacity: 1 }, ${b});`);

  const mayus = sub.mayusculas !== false;
  const subsHtml = grupos.map((g, gi) => `<div id="rk-g${gi}" class="clip rk-sub" data-start="${g.inicio}" data-duration="${r3(g.fin - g.inicio)}" data-track-index="9">` +
    g.palabras.map((w, wi) => `<span id="rk-g${gi}w${wi}" class="rk-pal${claves.has(w._n) ? ' clave' : ''}"${sub.animacion === 'pop-palabra' ? ` data-pop="${POP_PALABRA}"` : ''}>${sub.animacion === 'caja' ? '<span class="rk-caja"></span>' : ''}${esc(mayus ? w.texto.toUpperCase() : w.texto)}</span>`).join('') + '</div>').join('\n');

  // escenas: sus scripts se copian al lado (la composición se puede abrir tal cual)
  const scriptTags = [];
  if (scripts.size) {
    mkdirSync(join(dirComp, 'escenas'), { recursive: true });
    for (const s of scripts.keys()) {
      const nombre = relative(R('escenas'), s).replace(/[\\/]/g, '__') || basename(s);
      copyFileSync(s, join(dirComp, 'escenas', nombre));
      scriptTags.push(`<script src="escenas/${nombre}"></script>`);
    }
  }

  let cam = '<img id="rk-base" alt="" />';
  for (const c of camaras.reverse()) cam = `<div class="rk-cam" id="${c.id}">${c.dentro}${cam}</div>`;

  const html = `<!doctype html>
<html lang="es" data-resolution="portrait">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=${W}, height=${H}" />
<title>ReelKit · ${esc(plan.estilo)}</title>
<script src="lib/gsap.min.js"></script>
${scriptTags.join('\n')}
<style>
${cssFuentes()}
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body { width: ${W}px; height: ${H}px; overflow: hidden; background: #000; }
#root { position: relative; width: ${W}px; height: ${H}px; overflow: hidden; font-family: 'RK Sans', sans-serif;
  --rk-acento: ${acento}; --rk-clave: ${color(sub.colorClave, acento)}; --rk-activa: ${color(sub.colorActiva, acento)}; }
#rk-fondo { position: absolute; inset: 0; opacity: 0; background: radial-gradient(circle at 50% 35%, #2b2b33, #0d0d10 70%); }
#rk-cam { position: absolute; inset: 0; }
.rk-cam { position: absolute; inset: 0; transform-origin: ${fc.x}px ${fc.y}px; will-change: transform; }
#rk-base { position: absolute; left: 0; top: 0; width: ${W}px; height: ${H}px; display: block; }
.rk-fx { position: absolute; inset: 0; pointer-events: none; }
#rk-subs { position: absolute; left: 40px; right: 40px; top: ${Math.round(posY * H)}px; height: 0; }
.rk-sub { position: absolute; left: 0; right: 0; top: 0; height: 0; display: flex; flex-wrap: wrap; justify-content: center; align-items: center; align-content: center; text-align: center; transform-origin: 50% 0; }
.rk-pal { display: inline-block; white-space: nowrap; }
.rk-broll { position: absolute; inset: 0; pointer-events: none; }
.rk-broll__caja { position: absolute; inset: 0; overflow: hidden; background: #000; }
.rk-broll--tarjeta .rk-broll__caja { inset: auto; left: 110px; top: 170px; width: 860px; height: 1040px; border-radius: 44px; box-shadow: 0 30px 80px rgba(0,0,0,.4); }
.rk-broll img { width: 100%; height: 100%; object-fit: cover; display: block; }
${sub.css}
${css.join('\n')}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${D}" data-width="${W}" data-height="${H}">
<div id="rk-fondo"></div>
${escDetras.join('\n')}
<div id="rk-cam">${cam}</div>
${escEncima.join('\n')}
<div id="rk-subs">
${subsHtml}
</div>
${encima.join('\n')}
</div>
<script>
(function () {
${jsAjustes(W, H)}
  var tl = gsap.timeline({ paused: true });
${jsEfectos.join('\n')}
${jsSubtitulos(grupos, sub, claves, acento)}
  window.__timelines = window.__timelines || {};
  window.__timelines.main = tl;

  // Mini-runtime de ReelKit (compatible con la estructura de HyperFrames): visibilidad de los clips,
  // búsqueda en la línea de tiempo principal y en las de las sub-composiciones.
  var clips = Array.prototype.slice.call(document.querySelectorAll('#root [data-start][data-duration]'));
  var base = document.getElementById('rk-base');
  function seek(t) {
    for (var i = 0; i < clips.length; i++) {
      var el = clips[i], s = +el.getAttribute('data-start'), d = +el.getAttribute('data-duration');
      el.style.visibility = (t >= s && t < s + d) ? 'visible' : 'hidden';
    }
    // nunca en 0 exacto: la línea de tiempo nace en 0 y GSAP no repinta si no se mueve, así que lo que empieza en 0
    // (un set, un fromTo) no se aplicaba en el primer fotograma
    tl.seek(Math.max(t, 1e-4), false);
    for (var id in window.__timelines) {
      if (id === 'main') continue;
      var sub = document.getElementById(id), tli = window.__timelines[id];
      if (!sub || !tli) continue;
      var s0 = +sub.getAttribute('data-start') || 0;
      tli.seek(Math.max(0, Math.min(t - s0, tli.duration())), false);
    }
  }
  window.__rk = {
    duracion: ${D},
    listo: function () { return document.fonts.ready.then(function () { return Promise.all([document.fonts.load("900 80px 'RK Sans'"), document.fonts.load("80px 'RK Display'")]); }).then(function () { rkPreparar(); seek(0); return true; }); },
    seek: seek,
    // extras: { k: url } fotogramas de los b-roll activos en t
    fotograma: function (t, src, extras) {
      seek(t);
      var cargas = [];
      function poner(img, url) {
        if (!img || !url || img.getAttribute('src') === url) return;
        cargas.push(new Promise(function (ok) {
          img.onload = function () { (img.decode ? img.decode() : Promise.resolve()).then(function () { ok(true); }, function () { ok(true); }); };
          img.onerror = function () { ok(false); };
          img.setAttribute('src', url);
        }));
      }
      poner(base, src);
      if (extras) for (var k in extras) poner(document.querySelector('img[data-broll="' + k + '"]'), extras[k]);
      return Promise.all(cargas).then(function () { return true; });
    },
  };
})();
</script>
</body>
</html>
`;
  writeFileSync(join(dirComp, 'index.html'), html);
  return { html: join(dirComp, 'index.html'), sonidos, brolls, grupos: grupos.length, efectos: (plan.eventos || []).length };
}

export const existeGsap = () => existsSync(rutaGsap());
