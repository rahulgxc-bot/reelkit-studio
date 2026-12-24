/**
 * PLAN — propuesta automática de edición para un estilo (estilos/<id>.json) a partir de las palabras.
 * Sale un plan.json: tramos, subtítulos, eventos y audio. El montaje solo lee el plan,
 * así que cualquiera (el panel, Claude, una persona) puede corregirlo a mano antes de renderizar.
 */
import { r3, clamp, normal, azar, hash } from './util.mjs';
import { estilo as leerEstilo } from './catalogo.mjs';
import { frasesDe } from './linea.mjs';
import { normalizarGustos, estiloConRitmo } from './gustos.mjs';

const NUMEROS = new Set(['dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'quince', 'veinte',
  'treinta', 'cuarenta', 'cincuenta', 'cien', 'cientos', 'mil', 'millon', 'millones', 'doble', 'mitad', 'triple',
  'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'hundred', 'thousand', 'million']);
const VACIAS = new Set(('a al algo algun alguna alguno algunos ante antes aqui asi aun aunque bien cada casi como con contra cual cuando de del desde donde dos el ella ellas ellos en entre era eres es esa ese eso esta estaba estan estar este esto estos fue fueron ha hace hacer has hay he la las le les lo los mas me mi mis mucho muy nada ni no nos nosotros o os otra otro para pero poco por porque pues que quien se sea ser si sin sobre solo son su sus tambien tan tanto te tener tengo ti tiene tienen todo todos tu tus un una uno unos usted va vamos voy y ya yo ' +
  'entonces tambien cosas cosa ahora siempre nunca hacerlo estoy estas estamos tenemos puedes puede pueden quiero quieres porque realmente basicamente simplemente ' +
  'the and you that this with have for not are but was what your from they will just about there their would could should').split(/\s+/));

const esNumero = (n) => /\d/.test(n) || NUMEROS.has(n);
const limpio = (s) => normal(s).replace(/[^a-z0-9ñ]/g, '');

/** Palabras clave: números, *palabras* marcadas en el guion y la palabra con más peso de cada frase. */
export function clavesDe(palabras, guion = '') {
  const claves = new Set();
  for (const m of String(guion || '').matchAll(/\*([^*]+)\*/g)) for (const w of m[1].split(/\s+/)) if (limpio(w)) claves.add(limpio(w));
  for (const w of palabras) if (esNumero(limpio(w.texto))) claves.add(limpio(w.texto));
  for (const f of frasesDe(palabras)) {
    if (f.palabras.length < 4) continue;
    const cand = f.palabras.map((w) => limpio(w.texto)).filter((n) => n.length >= 6 && !VACIAS.has(n));
    if (cand.length) claves.add(cand.sort((a, b) => b.length - a.length)[0]);
  }
  return [...claves];
}

/** Segmentos cortos (frases partidas por comas y pausas) para los cambios de encuadre rápidos. */
function segmentos(palabras, minimo) {
  const out = [];
  let cur = [];
  palabras.forEach((w, i) => {
    cur.push(w);
    const sig = palabras[i + 1];
    const corta = !sig || /[.,;:?!…]$/.test(w.texto) || sig.inicio - w.fin > 0.25;
    if (corta && (w.fin - cur[0].inicio >= minimo || !sig)) { out.push({ inicio: cur[0].inicio, fin: w.fin }); cur = []; }
  });
  return out;
}

/** El gancho de pecho: 3-5 palabras del arranque (hasta la primera coma si cabe). */
function ganchoDe(palabras, conf) {
  const min = conf.palabrasMin ?? 3, max = conf.palabrasMax ?? 5;
  const ws = palabras.slice(0, 12);
  if (ws.length < 2) return null;
  let n = ws.findIndex((w, i) => i + 1 >= min && /[,.;:?!…]$/.test(w.texto));
  n = n >= 0 && n + 1 <= max ? n + 1 : Math.min(max, Math.max(min, 4), ws.length);
  const sel = ws.slice(0, n);
  const texto = sel.map((w) => w.texto.replace(/[.,;:…!?¡¿"]+/g, '')).join(' ').toUpperCase();
  const fuertes = sel.map((w) => limpio(w.texto)).filter((x) => !VACIAS.has(x));
  const destacar = (fuertes.sort((a, b) => b.length - a.length)[0] || limpio(sel.at(-1).texto)).toUpperCase();
  const fin = sel.at(-1).fin;
  return { texto, destacar, dur: r3(clamp(fin + 0.35, 1.2, 2.6)), palabraDestacada: sel.find((w) => limpio(w.texto) === destacar.toLowerCase()) };
}

// ---------------- escenas automáticas ----------------
// Solo se eligen solas las que no se inventan datos; las de números, solo si la frase dice un número.
const SEGURAS = ['idea', 'crecimiento', 'comunidad', 'mensajes'];
const CON_NUMERO = ['dinero', 'tiempo', 'nota', 'crecimiento', 'comunidad'];
const numeroDe = (f) => {
  for (const w of f.palabras) { const m = w.texto.replace(/\./g, '').match(/\d+(?:,\d+)?/); if (m) return Number(m[0].replace(',', '.')); }
  return null;
};
function paramsEscena(id, frase, clave) {
  const n = numeroDe(frase);
  switch (id) {
    case 'idea': return { texto: (clave || '').toUpperCase().slice(0, 16) };
    case 'crecimiento': return n !== null ? { desde: Math.round(n * 0.2), hasta: n, sufijo: '', texto: '' } : { hasta: null, sufijo: '', texto: '', grafica: true };
    case 'comunidad': return { miembros: n !== null ? clamp(Math.round(n), 3, 14) : 8, nuevos: 0, bajas: 0, texto: '' };
    case 'mensajes': return { texto: '', boton: '' };
    case 'dinero': return { desde: 0, hasta: n, texto: '' };
    case 'tiempo': return { horas: n, texto: '' };
    case 'nota': return n <= 100 ? { valor: n, titulo: '' } : null;
    default: return {};
  }
}
function elegirEscena(frase, lista, usadas, rnd) {
  const n = numeroDe(frase);
  const permitidas = lista.filter((e) => SEGURAS.includes(e.id) || (n !== null && CON_NUMERO.includes(e.id)));
  if (!permitidas.length) return null;
  const pal = new Set(frase.palabras.map((w) => limpio(w.texto).slice(0, 5)).filter((x) => x.length >= 4));
  let mejor = null, pm = 0;
  for (const e of permitidas) {
    const toks = `${e.nombre} ${e.descripcion}`.split(/\s+/).map((x) => limpio(x).slice(0, 5)).filter((x) => x.length >= 4);
    const p = toks.filter((x) => pal.has(x)).length - (usadas.has(e.id) ? 3 : 0);
    if (p > pm) { pm = p; mejor = e; }
  }
  if (mejor) return mejor;
  const libres = permitidas.filter((e) => !usadas.has(e.id));
  const pool = libres.length ? libres : permitidas;
  return pool[Math.floor(rnd() * pool.length)];
}

/**
 * @param {object} o
 * @param {string} o.estilo        id del estilo (limpio | viral | animado | …)
 * @param {Array} o.palabras       palabras en tiempo del base.mp4
 * @param {number} o.duracion      duración del base.mp4
 * @param {object} o.cara          { x, y, alto } en fracciones
 * @param {string} [o.guion]
 * @param {number} [o.semilla]
 * @param {Array} [o.escenas]      listarEscenas()
 * @param {object} [o.gustos]      gustos de la bienvenida (config.json → gustos; ver gustos.mjs): ritmo, música, tamaño de subtítulos
 */
export function crearPlan({ estilo: estiloId, palabras, duracion, cara = { y: 0.4 }, guion = '', semilla = 1, escenas = [], gustos = null }) {
  const G = normalizarGustos(gustos);
  const E = estiloConRitmo(leerEstilo(estiloId), G.ritmo);
  const rnd = azar(hash(estiloId) + semilla * 7919);
  const D = r3(duracion);
  const eventos = [];
  let n = 1;
  const add = (o) => { const e = { id: `e${n++}`, ...o, t: r3(o.t), dur: r3(o.dur ?? 0) }; eventos.push(e); return e; };
  const frases = frasesDe(palabras);
  const claves = clavesDe(palabras, guion);
  const esClave = (w) => claves.includes(limpio(w.texto));
  const ocupado = []; // tramos con algo fuerte en pantalla (gancho, palabra gigante, escenas)
  const libre = (a, b) => !ocupado.some(([x, y]) => a < y && b > x);
  const sfxMomentos = [];

  // --- gancho de pecho (viral)
  let gancho = null;
  if (E.gancho && palabras.length >= 3) {
    gancho = ganchoDe(palabras, E.gancho);
    if (gancho) {
      add({ t: 0, dur: gancho.dur, tipo: 'gancho', params: { texto: gancho.texto, destacar: gancho.destacar, escalaInicial: E.gancho.escalaInicial ?? 1.35 } });
      ocupado.push([0, gancho.dur + 0.4]);
      if (E.sfx?.gancho) {
        add({ t: 0, dur: 0.4, tipo: 'sfx', params: { sonido: 'golpe', volumen: E.sfx.volumen ?? 0.3 } });
        if (gancho.palabraDestacada && gancho.palabraDestacada.inicio > 0.15) add({ t: gancho.palabraDestacada.inicio, dur: 0.2, tipo: 'sfx', params: { sonido: 'pop', volumen: E.sfx.volumen ?? 0.3 } });
      }
      if (E.flash) { const f = add({ t: Math.max(0, gancho.dur - 0.05), dur: 0.22, tipo: 'flash', params: { intensidad: 0.55 } }); sfxMomentos.push({ t: f.t, sonido: 'whoosh', p: 1 }); }
    }
  }

  // --- palabra gigante (en números o claves fuertes, lejos del gancho)
  const pg = E.palabraGigante?.max || 0;
  if (pg) {
    const cand = palabras.filter((w) => esClave(w) && w.inicio > (gancho?.dur ?? 0) + 2 && w.fin < D - 1.5)
      .sort((a, b) => (esNumero(limpio(b.texto)) - esNumero(limpio(a.texto))) || (b.texto.length - a.texto.length));
    let k = 0;
    for (const w of cand) {
      if (k >= pg) break;
      const a = r3(w.inicio - 0.05), b = a + 0.9;
      if (!libre(a - 6, b + 6)) continue;
      add({ t: a, dur: 0.9, tipo: 'palabra-gigante', params: { texto: w.texto.replace(/[.,;:…!?¡¿"]+/g, '').toUpperCase(), fondo: E.palabraGigante.fondo || 'acento', sub: '' } });
      ocupado.push([a, b]);
      sfxMomentos.push({ t: a, sonido: 'golpe', p: 3 });
      k++;
    }
  }

  // --- escenas (animado)
  const esc = E.escenas || {};
  if (esc.cada > 0 && escenas.length) {
    const usadas = new Set();
    let proximo = Math.max(2.5, (gancho?.dur ?? 0) + 1);
    let k = 0;
    for (const f of frases) {
      if (k >= (esc.max ?? 4)) break;
      if (f.inicio < proximo || f.inicio > D - 2.5) continue;
      const dur = r3(clamp(Math.max(esc.dur ?? 3.6, f.fin - f.inicio + 0.3), 2.6, 4.5));
      if (f.inicio + dur > D - 0.6 || !libre(f.inicio, f.inicio + dur)) continue;
      const e = elegirEscena(f, escenas, usadas, rnd);
      if (!e) continue;
      const clave = f.palabras.map((w) => limpio(w.texto)).find((x) => claves.includes(x) && !esNumero(x));
      const params = paramsEscena(e.id, f, clave);
      if (params === null) continue;
      const modos = (esc.modos || ['tarjeta']).filter((m) => !e.modos || e.modos.includes(m));
      let modo = modos[k % modos.length] || 'tarjeta';
      // la tarjeta ocupa y≈0,08-0,55: si la cara está ahí, la taparía mientras habla → pantalla completa + cara en círculo
      if (modo === 'tarjeta' && (cara?.y ?? 0.4) < 0.6 && (!e.modos || e.modos.includes('completa'))) modo = 'completa';
      const estiloVisual = (e.estilos || []).includes(esc.estiloVisual) ? esc.estiloVisual : (e.estilos?.[0] || 'plano');
      const t = r3(Math.max(0, f.inicio - 0.1));
      add({ t, dur, tipo: 'escena', params: { escena: e.id, estilo: estiloVisual, modo, semilla: k + 1, params } });
      if (modo === 'completa') add({ t, dur, tipo: 'circulo-cara', params: {} });
      ocupado.push([t, t + dur]);
      sfxMomentos.push({ t, sonido: 'whoosh', p: 2 });
      usadas.add(e.id);
      proximo = t + dur + (esc.cada ?? 8);
      k++;
    }
  }

  // --- whip en un paso de frase hacia la mitad
  if (E.whip?.max && frases.length > 3) {
    const cand = frases.slice(1).map((f) => f.inicio).filter((t) => t > D * 0.3 && t < D * 0.8 && libre(t - 1, t + 1))
      .sort((a, b) => Math.abs(a - D * 0.55) - Math.abs(b - D * 0.55));
    for (const t of cand.slice(0, E.whip.max)) {
      add({ t: Math.max(0, t - 0.12), dur: 0.3, tipo: 'whip', params: { direccion: rnd() < 0.5 ? 'izquierda' : 'derecha' } });
      ocupado.push([t - 0.4, t + 0.4]);
      sfxMomentos.push({ t, sonido: 'whoosh', p: 2 });
    }
  }

  // --- encuadres: suaves por frase (limpio, animado) o cortes rápidos por grupo (viral)
  const z = E.zoom || {};
  const zonasZoom = [];
  if (z.escala && z.escala > 1) {
    const trozos = z.cada === 'grupo' ? segmentos(palabras, z.minimo ?? 1.1) : frases.map((f) => ({ inicio: f.inicio, fin: f.fin }));
    trozos.forEach((s, i) => {
      if (z.alternar !== false && i % 2 === 0) return;
      const sig = trozos[i + 1];
      const a = r3(z.modo === 'corte' ? s.inicio : Math.max(0, s.inicio - 0.1));
      const b = r3(Math.min(D, sig ? sig.inicio : D));
      if (b - a < (z.modo === 'corte' ? 0.5 : 1.5)) return;
      if (!libre(a, b) && z.modo !== 'corte') return;
      add({ t: a, dur: r3(b - a), tipo: 'zoom', params: { escala: z.escala, modo: z.modo || 'suave' } });
      zonasZoom.push([a, b]);
    });
  }

  // --- punch en palabras clave (fuera de los encuadres cerrados y de lo ocupado)
  const pu = E.punch || {};
  if (pu.max) {
    const cand = palabras.filter((w) => esClave(w) && w.inicio > (gancho?.dur ?? 0) + 0.5 && w.fin < D - 1
      && !zonasZoom.some(([a, b]) => w.inicio < b && w.inicio + 0.6 > a) && libre(w.inicio - 0.3, w.inicio + 0.8))
      .sort((a, b) => (esNumero(limpio(b.texto)) - esNumero(limpio(a.texto))) || (b.texto.length - a.texto.length));
    const elegidas = [];
    for (const w of cand) {
      if (elegidas.length >= pu.max) break;
      if (elegidas.some((x) => Math.abs(x.inicio - w.inicio) < (pu.separacion ?? 4))) continue;
      elegidas.push(w);
    }
    for (const w of elegidas) {
      add({ t: w.inicio, dur: 0.6, tipo: 'zoom', params: { escala: pu.escala ?? 1.2, modo: 'golpe' } });
      sfxMomentos.push({ t: w.inicio, sonido: 'pop', p: 2 });
    }
  }

  // --- efectos de sonido: solo los momentos clave (y como mucho los que diga el estilo)
  const maxSfx = E.sfx?.momentos ?? 0;
  sfxMomentos.sort((a, b) => b.p - a.p).slice(0, maxSfx).sort((a, b) => a.t - b.t)
    .forEach((s) => add({ t: Math.max(0, s.t), dur: 0.4, tipo: 'sfx', params: { sonido: s.sonido, volumen: E.sfx?.volumen ?? 0.3 } }));

  eventos.sort((a, b) => a.t - b.t || a.id.localeCompare(b.id, 'es', { numeric: true }));
  const subtitulos = { estilo: E.subtitulos?.estilo || 'dos-palabras-blanco', posicionY: (cara?.y ?? 0.4) > 0.55 ? 0.47 : 0.7, claves };
  if (G.subtitulos.escala !== 1) subtitulos.escala = G.subtitulos.escala;
  const musica = { genero: G.musica.genero || E.musica?.genero || 'ambiente', volumenDb: E.musica?.volumenDb ?? -17.5, fundidoFinal: E.musica?.fundidoFinal ?? 2, semilla };
  if (!G.musica.activa) musica.activa = false;
  return {
    version: 1,
    estilo: estiloId,
    duracion: D,
    acento: E.acento || '#FFD84D',
    tramos: [{ desde: 0, hasta: D }],
    subtitulos,
    eventos,
    audio: {
      musica,
      voz: { ganancia: 0 },
      sfx: { ganancia: 0 },
      ajustes: [],
    },
    semilla,
    ...(G.ritmo !== 'medio' ? { ritmo: G.ritmo } : {}),
  };
}
