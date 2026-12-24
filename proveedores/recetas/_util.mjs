// Ayudas compartidas por las recetas. Los archivos que empiezan por "_" no son recetas (el índice los salta).

import { estimarCoste } from '../catalogo.mjs';

/**
 * Palabras que estropean una foto realista: empujan al modelo a la estética de "imagen de IA"
 * o, en el caso de "smartphone photo", hacen que dibuje la interfaz del móvil encima.
 */
export const PROHIBIDAS_FOTO = [
  /\bbeautiful\b/gi, /\bstunning\b/gi, /\bcinematic\b/gi, /\b(?:8|16)\s?k\b/gi, /\bphoto-?realistic\b/gi,
  /\bphotorealism\b/gi, /\bhyper-?realistic\b/gi, /\bmasterpiece\b/gi, /\bsmartphone\s+photo\b/gi, /\biphone\s+photo\b/gi,
  /\bpreciosa?\b/gi, /\bespectacular\b/gi, /\bcinematogr[aá]fic[oa]\b/gi, /\bfotorrealista\b/gi,
];

/** Quita las palabras prohibidas de un texto del usuario. Devuelve { texto, quitadas }. */
export function limpiar(texto, prohibidas = PROHIBIDAS_FOTO) {
  let s = String(texto ?? '');
  const quitadas = [];
  for (const re of prohibidas) s = s.replace(re, (m) => { quitadas.push(m); return ''; });
  s = s.replace(/\s{2,}/g, ' ').replace(/\s+([,.;:])/g, '$1').replace(/^[\s,;.]+|[\s,;]+$/g, '').trim();
  return { texto: s, quitadas };
}

/** Comprueba que el prompt final no lleva palabras prohibidas (lo usan los tests y las recetas). */
export const tieneProhibidas = (texto, prohibidas = PROHIBIDAS_FOTO) => prohibidas.some((re) => { re.lastIndex = 0; const r = re.test(texto); re.lastIndex = 0; return r; });

/** Cierre obligatorio de las fotos realistas. */
export const CIERRE_FOTO = 'No retouching, no beauty lighting, no camera interface, no on-screen text, no watermark.';

/** Cámaras reales con sus defectos (C de CTLT). Nunca "smartphone photo". */
export const CAMARAS = {
  compacta: 'Shot on an early-2000s point-and-shoot compact digital camera, small CCD sensor: slight noise in the shadows, mild purple fringing on bright edges, auto white balance a little off',
  desechable: 'Shot on a disposable 35mm film camera with built-in flash: soft corners, visible film grain, slight light leak, a bit underexposed',
  reflex: 'Shot on a consumer DSLR with an 18-55mm kit lens at f/5.6, autofocus slightly behind the subject, a touch of motion blur in the hands',
  webcam: 'Captured by a laptop webcam: low dynamic range, blown-out window, compression blocks in the dark areas, slightly soft focus',
  movil: 'Taken with the main back camera of a mid-range phone held at chest height: aggressive auto HDR, smeared fine detail from noise reduction, slight wide-angle distortion near the edges',
};

/** Luces que NO favorecen (L de CTLT). */
export const LUCES = {
  flash: 'direct on-camera flash: hard shadow behind the subject, shiny forehead, red-ish skin, dark falloff in the background',
  fluorescente: 'overhead office fluorescent tubes: flat greenish light, shadows under the eyes',
  ventana: 'overcast daylight from one side window only: the side away from the window in shadow, dull colours',
  farola: 'sodium street lamp at night: orange cast, deep shadows, noisy sky',
  mediodia: 'harsh midday sun from above: squinting eyes, hard nose shadow, blown highlights on skin',
  bombilla: 'a single warm ceiling bulb in a small room: yellow cast, uneven light, dark corners',
};

/** Tonos (T de CTLT). */
export const TONOS = {
  neutro: 'neutral, slightly muted colours, nothing graded',
  calido: 'warm yellowish tone from the auto white balance',
  frio: 'cool bluish tone, slightly desaturated',
  verdoso: 'faint green-magenta cast typical of mixed artificial light',
  lavado: 'washed-out low-contrast colours, lifted blacks',
};

/** Texturas de ejemplo (2-4 detalles reales) por si el usuario no pone ninguna. */
export const TEXTURAS_POR_DEFECTO = [
  'visible skin pores and a couple of small blemishes', 'fabric with lint and creases', 'fingerprints on glossy surfaces',
  'dust in the air catching the light', 'scuffed edges on furniture',
];

/** Separa una lista escrita por el usuario (comas, punto y coma o saltos de línea). */
export const lista = (x) => (Array.isArray(x) ? x : String(x ?? '').split(/[,;\n]+/)).map((s) => String(s).trim()).filter(Boolean);

/** Elige de forma determinista (misma semilla → misma elección). */
export function elegir(arr, semilla, i = 0) {
  let h = 2166136261 ^ (Number(semilla) || 0) ^ (i * 16777619);
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return arr[h % arr.length];
}

/** Coste aproximado (null si el modelo no está en el catálogo). */
export function coste(modelo, parametros, n) {
  try { return estimarCoste(modelo, parametros, n); } catch { return null; }
}

/** Elige el texto según el idioma: const T = traductor(idioma); T('Hola', 'Hello'). */
export const traductor = (idioma = 'es') => (es, en) => (idioma === 'en' ? en : es);

/**
 * Comprueba los campos obligatorios y pone los valores por defecto.
 * Lanza Error con `campo` y `motivo` ('falta' | 'opcion' | 'rango', con valor/min/max): así el índice puede
 * rehacer el mensaje en inglés con la etiqueta inglesa.
 */
export function rellenar(campos, valores = {}) {
  const v = {};
  for (const c of campos) {
    let x = valores[c.k];
    if (x === undefined || x === null || x === '') x = c.def;
    if (c.obligatorio && (x === undefined || x === null || x === '' || (Array.isArray(x) && !x.length))) {
      throw Object.assign(new Error(`Falta "${c.etiqueta}".`), { campo: c.k, motivo: 'falta' });
    }
    if (c.tipo === 'select' && x !== undefined && c.ops && !c.ops.some((o) => (Array.isArray(o) ? o[0] : o) === x)) {
      throw Object.assign(new Error(`"${c.etiqueta}" no admite "${x}".`), { campo: c.k, motivo: 'opcion', valor: x });
    }
    if (c.tipo === 'num' && x !== undefined) {
      x = Number(x);
      if (!Number.isFinite(x) || (c.min != null && x < c.min) || (c.max != null && x > c.max)) throw Object.assign(new Error(`"${c.etiqueta}" va de ${c.min} a ${c.max}.`), { campo: c.k, motivo: 'rango', min: c.min, max: c.max });
    }
    if (c.tipo === 'bool') x = x === true || x === 'true';
    v[c.k] = x;
  }
  return v;
}
