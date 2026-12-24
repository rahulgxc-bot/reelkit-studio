/**
 * CATÁLOGO — lee los estilos de reel (estilos/*.json), los de subtítulos (estilos/subtitulos/*.json + .css)
 * y los efectos (efectos/*.js). Todo son archivos sueltos: para añadir uno basta con copiar otro.
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { R, leerJSON } from './util.mjs';

export function listarEstilos() {
  const dir = R('estilos');
  return readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => leerJSON(join(dir, f))).filter((e) => e?.id)
    .sort((a, b) => ['limpio', 'viral', 'animado'].indexOf(a.id) - ['limpio', 'viral', 'animado'].indexOf(b.id));
}
/** Ids de estilos, subtítulos, escenas…: solo letras, números y guiones (nada de ../ para salir de la carpeta). */
export const ID_SEGURO = /^[a-z0-9_-]{1,40}$/i;

export function estilo(id) {
  if (!ID_SEGURO.test(String(id))) throw new Error(`Estilo no válido: "${String(id).slice(0, 40)}"`);
  const e = leerJSON(R('estilos', `${id}.json`));
  if (!e) throw new Error(`No existe el estilo "${id}" (estilos/${id}.json)`);
  return e;
}

export function listarSubtitulos() {
  const dir = R('estilos', 'subtitulos');
  return readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => leerJSON(join(dir, f))).filter((e) => e?.id);
}
export function estiloSubtitulos(id) {
  const base = R('estilos', 'subtitulos');
  const j = (ID_SEGURO.test(String(id)) && leerJSON(join(base, `${id}.json`))) || leerJSON(join(base, 'dos-palabras-blanco.json'));
  const css = existsSync(join(base, `${j.id}.css`)) ? readFileSync(join(base, `${j.id}.css`), 'utf-8') : '';
  return { ...j, css };
}

let efectosCache = null;
/** { id: módulo } de efectos/*.js. Un efecto roto no tumba a los demás: se avisa y se salta. */
export async function cargarEfectos() {
  if (efectosCache) return efectosCache;
  const dir = R('efectos');
  const out = {};
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.js') && !x.startsWith('_'))) {
    try {
      const m = (await import(pathToFileURL(join(dir, f)).href)).default;
      if (!m?.id || typeof m.html !== 'function') throw new Error('le falta id o html()');
      out[m.id] = m;
    } catch (e) {
      console.warn(`[efectos] ${f} no se carga: ${e.message}`);
    }
  }
  efectosCache = out;
  return out;
}

export async function listarEfectos() {
  const ef = await cargarEfectos();
  return Object.values(ef).map((e) => ({ id: e.id, nombre: e.nombre, name: e.name || e.nombre, descripcion: e.descripcion, description: e.description || e.descripcion, autor: e.autor || null, capa: e.capa || 'encima', params: e.params || {}, durPorDefecto: e.durPorDefecto ?? 0.6 }));
}

/** Colores CSS permitidos en los parámetros (nada que pueda cerrar un bloque de CSS o meter otra regla). */
export const COLOR_SEGURO = /^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\([\d.\s,%]+\)|hsla?\([\d.\s,%deg]+\))$/i;

/** Texto que va a la composición: sin controles, sin < > ` \ (no puede abrir etiquetas ni salirse de un literal JS). */
export const textoSeguro = (v, max = 200) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>`\\]/g, ' ').slice(0, max);

/** Un valor de parámetro validado según su definición en el efecto. Devuelve el defecto si no vale. */
function validarParam(def, v) {
  const d = def && typeof def === 'object' && 'defecto' in def ? def.defecto : def;
  if (!def || typeof def !== 'object' || !def.tipo) {
    // parámetro sin tipo declarado: solo números finitos, booleanos o texto saneado
    if (typeof v === 'number') return Number.isFinite(v) ? v : d;
    if (typeof v === 'boolean') return v;
    return typeof v === 'string' ? textoSeguro(v) : d;
  }
  switch (def.tipo) {
    case 'numero': {
      const n = Number(v);
      if (v === null || v === '' || !Number.isFinite(n)) return d;
      return Math.min(def.max ?? Infinity, Math.max(def.min ?? -Infinity, n));
    }
    case 'color': {
      const c = String(v ?? '').trim();
      if (c === '' && d === '') return '';
      return COLOR_SEGURO.test(c) ? c : d;
    }
    case 'opcion': return (def.opciones || []).includes(v) ? v : d;
    case 'bool': case 'booleano': return typeof v === 'boolean' ? v : d;
    case 'texto': default: return textoSeguro(v);
  }
}

/**
 * Parámetros por defecto del efecto + los del evento, VALIDADOS por tipo (numero: número dentro de min/max;
 * color: color CSS; opcion: una de las opciones; texto: sin < > ` \ ni controles). Las claves que el efecto no
 * declara se descartan: los parámetros llegan de órdenes (panel, Claude por MCP) y acaban en el HTML que renderiza Chrome.
 */
export function paramsDe(efecto, params = {}) {
  const out = {};
  const defs = efecto?.params || {};
  for (const [k, def] of Object.entries(defs)) out[k] = def && typeof def === 'object' && 'defecto' in def ? def.defecto : def;
  if (params && typeof params === 'object') {
    for (const [k, v] of Object.entries(params)) if (Object.hasOwn(defs, k) && v !== undefined) out[k] = validarParam(defs[k], v);
  }
  return out;
}
