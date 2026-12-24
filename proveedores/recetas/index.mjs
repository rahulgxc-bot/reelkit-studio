// Índice de recetas: carga TODOS los .mjs de esta carpeta (salvo index, los que empiezan por "_" y los tests).
// Para añadir una receta basta con dejar aquí un archivo nuevo que exporte por defecto
// { id, nombre, descripcion, autor, tipo, campos, construir(campos) → { prompt, modeloRecomendado, parametros, costeAprox } }.

import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DIR = dirname(fileURLToPath(import.meta.url));
let cargadas = null;

async function cargar() {
  if (cargadas) return cargadas;
  const archivos = readdirSync(DIR).filter((f) => f.endsWith('.mjs') && f !== 'index.mjs' && !f.startsWith('_') && !f.includes('.test.')).sort();
  const mapa = new Map();
  for (const f of archivos) {
    const mod = await import(pathToFileURL(join(DIR, f)).href);
    const r = mod.default;
    if (!r?.id || typeof r.construir !== 'function' || !Array.isArray(r.campos)) {
      throw new Error(`La receta ${f} no tiene el formato esperado (id, campos, construir).`);
    }
    if (mapa.has(r.id)) throw new Error(`Hay dos recetas con el id "${r.id}".`);
    mapa.set(r.id, r);
  }
  cargadas = mapa;
  return mapa;
}

/** Textos en inglés de una receta: los que lleve dentro (name, description, label, help) o los de _en.mjs. */
async function textosEn(r) {
  const { default: EN, OPCIONES } = await import('./_en.mjs');
  const tr = EN[r.id] || {};
  return {
    nombre: r.name || tr.nombre,
    descripcion: r.description || tr.descripcion,
    campo: (c) => {
      const [etiqueta, ayuda] = tr.campos?.[c.k] || [];
      return { etiqueta: c.label || etiqueta, ayuda: c.help || ayuda };
    },
    opcion: (valor) => OPCIONES[valor],
  };
}

/**
 * Lista para el panel: [{ id, nombre, descripcion, autor, tipo, campos }].
 * Con idioma 'en' los textos salen en inglés (lo que falte, en español) y las opciones de los select
 * que son palabras en español pasan a [valor, etiqueta].
 */
export async function listarRecetas(idioma = 'es') {
  const lista = [...(await cargar()).values()].map(({ construir, ...resto }) => ({ ...resto, campos: resto.campos.map((c) => ({ ...c })) }));
  if (idioma !== 'en') return lista;
  for (const r of lista) {
    const en = await textosEn(r);
    if (en.nombre) r.nombre = en.nombre;
    if (en.descripcion) r.descripcion = en.descripcion;
    for (const c of r.campos) {
      const { etiqueta, ayuda } = en.campo(c);
      if (etiqueta) c.etiqueta = etiqueta;
      if (ayuda) c.ayuda = ayuda;
      if (Array.isArray(c.ops)) c.ops = c.ops.map((o) => (Array.isArray(o) || !en.opcion(o) ? o : [o, en.opcion(o)]));
    }
  }
  return lista;
}

export async function obtenerReceta(id) {
  return (await cargar()).get(id) || null;
}

/**
 * Construye el prompt de una receta (el prompt va siempre en inglés; los avisos, en `idioma`).
 * Lanza Error con `campo` si falta algo; con idioma 'en' el mensaje sale en inglés y el error lleva `idioma: 'en'`.
 */
export async function construirReceta(id, valores = {}, idioma = 'es') {
  const en = idioma === 'en';
  const r = await obtenerReceta(id);
  if (!r) throw Object.assign(new Error(en ? `There is no recipe "${id}".` : `No existe la receta "${id}".`), { campo: 'receta', idioma });
  try {
    return { receta: id, avisos: [], ...r.construir(valores, { idioma }) };
  } catch (e) {
    if (!e?.motivo || !en) throw e;
    // Error de rellenar(): se rehace con la etiqueta en inglés.
    const c = r.campos.find((x) => x.k === e.campo) || {};
    const etiqueta = (await textosEn(r)).campo(c).etiqueta || c.etiqueta || e.campo;
    e.message = e.motivo === 'falta' ? `Missing "${etiqueta}".`
      : e.motivo === 'opcion' ? `"${etiqueta}" doesn't accept "${e.valor}".`
        : `"${etiqueta}" goes from ${e.min} to ${e.max}.`;
    e.idioma = 'en';
    throw e;
  }
}
