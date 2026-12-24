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

/** Lista para el panel: [{ id, nombre, descripcion, autor, tipo, campos }]. */
export async function listarRecetas() {
  return [...(await cargar()).values()].map(({ construir, ...resto }) => resto);
}

export async function obtenerReceta(id) {
  return (await cargar()).get(id) || null;
}

/** Construye el prompt de una receta. Lanza Error con `campo` si falta algo. */
export async function construirReceta(id, valores = {}) {
  const r = await obtenerReceta(id);
  if (!r) throw Object.assign(new Error(`No existe la receta "${id}".`), { campo: 'receta' });
  return { receta: id, avisos: [], ...r.construir(valores) };
}
