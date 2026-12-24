// Catálogo declarativo de modelos de APIMart (imagen y vídeo).
// Parámetros revisados en docs.apimart.ai el 21/12/2026.
// Precios: los de la página pública de precios, sin descuento de miembro, consultada el 21/12/2026:
//   GET https://api.apimart.ai/api/pricing/models/all → data.models.{image|video}[id].fixed_prices.items[].after_discount
// (no necesita clave). Pueden cambiar: el coste real lo devuelve APIMart al terminar cada tarea (data.cost) y queda en la tarea.
//
// Para añadir un modelo, copia una entrada y cambia:
//   id         id corto de ReelKit (lo que usa el panel)
//   modelo     el `model` que espera APIMart
//   tipo       'imagen' | 'video'
//   campos     [{ k, etiqueta, tipo: 'select'|'num'|'bool', ops?, min?, max?, def, ayuda? }] → el panel pinta el formulario
//   fijos      claves que se envían siempre
//   refs       cómo se mandan las referencias: { imagenes: { max, como: 'image_urls'|'reference_image' }, videos: {max}, audios: {max} }
//   precio(v)  dólares aproximados con los valores del formulario (v ya trae los valores por defecto)

const r = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const RATIOS_IMAGEN = ['9:16', '1:1', '16:9', '4:5', '3:4', '4:3', '2:3', '3:2', '21:9'];
const formato = (ops, def = '9:16', k = 'size') => ({ k, etiqueta: 'Formato', tipo: 'select', ops, def });
const semilla = { k: 'seed', etiqueta: 'Semilla', tipo: 'num', min: 0, max: 2147483647, def: null, avanzado: true };

export const MODELOS = [
  // ---------------- imagen ----------------
  {
    id: 'nano-banana-pro', modelo: 'gemini-3-pro-image-preview', tipo: 'imagen', nombre: 'Nano Banana Pro', familia: 'Google',
    descripcion: 'El más fiel con caras y objetos. El mejor para hojas de personaje y fotos con referencia.',
    campos: [formato(RATIOS_IMAGEN), { k: 'resolution', etiqueta: 'Calidad', tipo: 'select', ops: ['1K', '2K', '4K'], def: '2K' }],
    refs: { imagenes: { max: 14, como: 'image_urls' } },
    precio: (v) => (v.resolution === '4K' ? 0.03 : 0.02), // precios: default (1K/2K) 0,02 $ · 4K 0,03 $
  },
  {
    id: 'seedream-5.5', modelo: 'seedream-5-5', tipo: 'imagen', nombre: 'Seedream 5.5', familia: 'ByteDance',
    descripcion: 'Fotorrealista y barato. Hasta 10 referencias (cada referencia se cobra aparte).',
    campos: [formato(['9:16', '1:1', '16:9', '4:3', '3:4', '3:2', '2:3', '21:9', '2:1', '1:2']),
      { k: 'resolution', etiqueta: 'Calidad', tipo: 'select', ops: ['1K', '1.5K', '2K'], def: '2K' }],
    fijos: { n: 1, watermark: false },
    refs: { imagenes: { max: 10, como: 'image_urls' } },
    // Precios: 1K 0,016 $ · 2K 0,028 $ (4K 0,0632 $, no lo ofrecemos). Se cobra por los píxeles reales que salen;
    // 1.5K cae en el tramo 1K. Cada referencia se cobra aparte a un precio que la página no publica: 0,003 $ estimado.
    precio: (v, n = {}) => (v.resolution === '2K' ? 0.028 : 0.016) + 0.003 * (n.imagenes || 0),
  },
  {
    id: 'gpt-image', modelo: 'gpt-image-2', tipo: 'imagen', nombre: 'GPT Image 2', familia: 'OpenAI',
    descripcion: 'Muy bueno con texto y tipografía dentro de la imagen, y editando a partir de referencias.',
    campos: [formato([...RATIOS_IMAGEN, '9:21', '2:1', '1:2']), { k: 'resolution', etiqueta: 'Calidad', tipo: 'select', ops: ['1k', '2k', '4k'], def: '2k' }],
    fijos: { n: 1 },
    refs: { imagenes: { max: 15, como: 'image_urls' } },
    // Precios: 1K 0,0085 $ · 2K 0,015 $ · 4K 0,022 $ (el ejemplo de la documentación cobró 0,0528 $ un 16:9 en 2k:
    // si el real sale distinto, se ve en `coste`).
    precio: (v) => ({ '1k': 0.0085, '2k': 0.015, '4k': 0.022 })[v.resolution],
  },

  // ---------------- vídeo ----------------
  {
    id: 'seedance-2.5', modelo: 'seedance-2.5', tipo: 'video', nombre: 'Seedance 2.5', familia: 'ByteDance',
    descripcion: 'Vídeo de 4 a 30 s con sonido. Modo referencias (personajes, lugares, objetos). Truco: borrador a 480p y, si te gusta, el final a 1080p desde el borrador.',
    campos: [
      { k: 'duration', etiqueta: 'Duración (s)', tipo: 'select', ops: r(4, 30), def: 5 },
      { k: 'resolution', etiqueta: 'Calidad', tipo: 'select', ops: ['480p', '720p', '1080p'], def: '480p' },
      formato(['9:16', '16:9', '1:1', '4:3', '3:4', '21:9', 'adaptive']),
      { k: 'generate_audio', etiqueta: 'Con sonido', tipo: 'bool', def: true },
      { k: 'draft', etiqueta: 'Borrador barato (480p) para aprobar antes', tipo: 'bool', def: false },
      semilla,
    ],
    fijos: { watermark: false },
    refs: { imagenes: { max: 30, como: 'image_urls' }, videos: { max: 10 }, audios: { max: 10 }, fotogramas: true },
    borrador: { campo: 'draft', resolucion: '480p', final: ['1080p'], desde: 'draft_task_id' },
    // Precios por segundo: 480P 0,09608 $ · 720P 0,216 $ · 1080P 0,5346 $ (con vídeos de referencia se cobra la tarifa
    // "-input" por los segundos de esos vídeos: 480P 0,0576 · 720P 0,1296 · 1080P 0,3192). El borrador se cobra a 480p.
    precio: (v) => ({ '480p': 0.09608, '720p': 0.216, '1080p': 0.5346 })[v.draft ? '480p' : v.resolution] * v.duration,
  },
  {
    id: 'magi-2', modelo: 'magi-2', tipo: 'video', nombre: 'MAGI-2', familia: 'Sand AI',
    descripcion: 'Siempre 1080p, de 4 a 30 s, mismo precio por segundo en todos los modos. Las imágenes van todas como referencia (reference_image).',
    campos: [
      { k: 'duration', etiqueta: 'Duración (s)', tipo: 'select', ops: r(4, 30), def: 5 },
      formato(['9:16', '16:9', '1:1', '4:3', '3:4', '21:9'], '9:16', 'aspect_ratio'),
      { k: 'generate_audio', etiqueta: 'Con sonido', tipo: 'bool', def: true },
      semilla,
    ],
    fijos: { resolution: '1080p' },
    refs: { imagenes: { max: 10, como: 'reference_image' }, videos: { max: 5 }, audios: { max: 5 } },
    precio: (v) => 0.08 * v.duration, // precios: 0,08 $/s, igual en todos los modos
  },
];

const POR_ID = new Map(MODELOS.map((m) => [m.id, m]));
const POR_MODELO = new Map(MODELOS.map((m) => [m.modelo, m]));

/** Busca por id de ReelKit o por `model` de APIMart. */
export function modelo(id) {
  return POR_ID.get(id) || POR_MODELO.get(id) || null;
}

/** Lista pública para el panel (sin funciones). */
export function listarModelos(tipo) {
  return MODELOS.filter((m) => !tipo || m.tipo === tipo).map(({ precio, ...resto }) => ({
    ...resto, borrador: resto.borrador ? true : false, precioDesde: redondear(precio(valoresPorDefecto(resto), {})),
  }));
}

export function valoresPorDefecto(m) {
  return Object.fromEntries(m.campos.map((c) => [c.k, c.def]));
}

/** Valores del usuario validados y con los por defecto puestos. Lanza Error con `campo` si algo no vale. */
export function validarValores(m, valores = {}) {
  const v = valoresPorDefecto(m);
  for (const c of m.campos) {
    if (!(c.k in valores) || valores[c.k] === undefined) continue;
    let x = valores[c.k];
    if (c.tipo === 'bool') x = x === true || x === 'true' || x === 1;
    else if (c.tipo === 'num' || (c.tipo === 'select' && typeof c.ops[0] === 'number')) {
      if (x === null || x === '') { v[c.k] = c.def; continue; }
      x = Number(x);
      if (!Number.isFinite(x)) throw Object.assign(new Error(`"${c.etiqueta}" tiene que ser un número.`), { campo: c.k });
    }
    if (c.tipo === 'select' && !c.ops.includes(x)) throw Object.assign(new Error(`"${c.etiqueta}" no admite ${x}. Opciones: ${c.ops.join(', ')}.`), { campo: c.k });
    if (c.tipo === 'num' && ((c.min != null && x < c.min) || (c.max != null && x > c.max))) throw Object.assign(new Error(`"${c.etiqueta}" va de ${c.min} a ${c.max}.`), { campo: c.k });
    v[c.k] = x;
  }
  for (const k of Object.keys(valores)) if (!m.campos.some((c) => c.k === k)) throw Object.assign(new Error(`El modelo ${m.nombre} no tiene el ajuste "${k}".`), { campo: k });
  if (m.borrador && v[m.borrador.campo]) v.resolution = m.borrador.resolucion;
  return v;
}

/** Precio aproximado en dólares. `n` = número de referencias { imagenes, videos, audios }. */
export function estimarCoste(id, valores = {}, n = {}) {
  const m = modelo(id);
  if (!m) return null;
  return redondear(m.precio(validarValores(m, valores), n));
}

/**
 * Cuerpo para APIMart a partir de valores y referencias YA convertidas en URL públicas.
 * refs: { imagenes: [url], videos: [url], audios: [url], primerFotograma?: url, ultimoFotograma?: url }
 */
export function construirCuerpo(id, { prompt, valores = {}, refs = {} } = {}) {
  const m = modelo(id);
  if (!m) throw Object.assign(new Error(`Modelo desconocido: ${id}`), { campo: 'modelo' });
  const texto = String(prompt ?? '').trim();
  if (!texto) throw Object.assign(new Error('Falta el prompt.'), { campo: 'prompt' });
  const v = validarValores(m, valores);
  const cuerpo = { model: m.modelo, prompt: texto, ...(m.fijos || {}) };
  for (const [k, x] of Object.entries(v)) if (x !== null && x !== undefined) cuerpo[k] = x;
  if (m.borrador && !v[m.borrador.campo]) delete cuerpo[m.borrador.campo];

  const imagenes = refs.imagenes || [];
  const videos = refs.videos || [];
  const audios = refs.audios || [];
  const limite = (lista, def, nombre) => {
    if (!lista.length) return;
    if (!def) throw Object.assign(new Error(`${m.nombre} no admite ${nombre} de referencia.`), { campo: nombre });
    if (lista.length > def.max) throw Object.assign(new Error(`${m.nombre} admite como mucho ${def.max} ${nombre} de referencia.`), { campo: nombre });
  };
  limite(imagenes, m.refs?.imagenes, 'imágenes');
  limite(videos, m.refs?.videos, 'vídeos');
  limite(audios, m.refs?.audios, 'audios');

  const roles = [];
  if (refs.primerFotograma || refs.ultimoFotograma) {
    if (!m.refs?.fotogramas) throw Object.assign(new Error(`${m.nombre} no admite fotograma inicial/final en ReelKit; usa referencias.`), { campo: 'primerFotograma' });
    if (refs.primerFotograma) roles.push({ url: refs.primerFotograma, role: 'first_frame' });
    if (refs.ultimoFotograma) roles.push({ url: refs.ultimoFotograma, role: 'last_frame' });
    cuerpo.size = 'adaptive'; // Seedance: los trabajos con primer/último fotograma piden "adaptive"
  }
  if (imagenes.length) {
    if (m.refs.imagenes.como === 'reference_image' || roles.length) roles.push(...imagenes.map((url) => ({ url, role: 'reference_image' })));
    else cuerpo.image_urls = imagenes;
  }
  if (roles.length) cuerpo.image_with_roles = roles;
  if (videos.length) cuerpo.video_urls = videos;
  if (audios.length) cuerpo.audio_urls = audios;
  if (m.id === 'magi-2' && roles.length) cuerpo.omni_reference_task_type = 'reference';
  return cuerpo;
}

/** Cuerpo del final desde un borrador de Seedance: solo model + draft_task_id + resolution (lo demás se hereda). */
export function cuerpoDesdeBorrador(id, taskIdBorrador, { resolution } = {}) {
  const m = modelo(id);
  if (!m?.borrador) throw Object.assign(new Error(`${m?.nombre || id} no tiene modo borrador.`), { campo: 'modelo' });
  const res = resolution || m.borrador.final[0];
  if (!m.borrador.final.includes(res)) throw Object.assign(new Error(`El final desde borrador admite: ${m.borrador.final.join(', ')}.`), { campo: 'resolution' });
  return { model: m.modelo, [m.borrador.desde]: taskIdBorrador, resolution: res };
}

function redondear(n) { return n == null || Number.isNaN(n) ? null : Math.round(n * 10000) / 10000; }
