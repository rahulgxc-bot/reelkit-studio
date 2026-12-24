// Revisión a ciegas (OPCIONAL) de una imagen generada.
//
// Idea: si le enseñas la referencia al revisor, "ve" lo que espera ver. Aquí un modelo de visión describe la
// imagen SIN la referencia y SIN los valores esperados: solo sabe QUÉ mirar (pelo, ojos, edad…), no CÓMO debería ser.
// Después el código compara su descripción con los rasgos guardados del personaje. Si no pasa, se regenera UNA
// sola vez (con la función `regenerar` que le pases) y se vuelve a revisar. Nunca más de un reintento: así el gasto
// está acotado.
//
// Visión por APIMart. Revisado en docs.apimart.ai el 21/12/2026 y PROBADO con la API real el 22/12/2026:
//  - /v1/chat/completions NO documenta imágenes (en su documentación `content` es solo texto). No lo usamos.
//  - /v1/responses (formato OpenAI Responses) SÍ: content con { type: 'input_image', image_url: URL o data URI }.
//    gpt-6-luna VE las imágenes (probado: describió bien una foto de una taza). Es el más barato (0,08 $ / 0,4 $ por
//    millón de tokens): una revisión real gastó ~2.000 tokens de entrada y ~100 de salida → unos 0,0002 $.
//    La respuesta trae primero un bloque `reasoning` (cifrado) y después el `message` con `output_text`.
//  - /v1/messages (formato Claude) también documenta imágenes ({ type: 'image', source: { type: 'base64'|'url' } }).
//    Modelos que lista: claude-sonnet-4-6 (por defecto) y varios Opus. Es unas 35 veces más caro.
//  - Velocidad (medida): con la imagen en base64 (PNG de 2,4 MB) tardó 36 s; con la URL de la subida a APIMart, 7 s
//    (más 10 s de subida, que se aprovechan: la subida queda en caché 3 días y el vídeo con esa imagen de primer
//    fotograma ya no la vuelve a subir). Por eso las rutas locales se SUBEN primero y solo si falla la subida se manda
//    en base64. `proveedores.revision.subir: false` obliga a usar base64 (no deja la imagen pública 3 días).
// Se cambia en config.json:  "proveedores": { "revision": { "formato": "responses" | "claude", "modelo": "…", "subir": true } }
// También puedes pasar tu propia función `describir(imagen, categorias, idioma)` (otro proveedor, un modelo local…).

import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { ajustes, clave, errorDeRespuesta, ErrorProveedor, pedir } from './comun.mjs';
import { baseApimart } from './base-apimart.mjs';
import { esURL, subirArchivo } from './subidas.mjs';

export const MODELO_VISION = 'gpt-6-luna';
export const MODELO_VISION_CLAUDE = 'claude-sonnet-4-6';
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

async function comoURL(imagen, { subir = true, fetch, signal } = {}) {
  if (esURL(imagen)) return imagen;
  const mime = MIME[extname(imagen).toLowerCase()];
  if (!mime) throw new ErrorProveedor('parametros', 'La revisión solo admite imágenes PNG, JPG o WEBP.');
  if (subir) {
    try { return await subirArchivo(imagen, { ...(fetch ? { fetch } : {}), signal }); } catch (e) {
      if (e?.codigo === 'cancelada' || e?.codigo === 'clave_invalida' || e?.codigo === 'sin_clave') throw e;
      // Si la subida falla por otra cosa, se manda en base64 (más lento, pero funciona).
    }
  }
  return `data:${mime};base64,${(await readFile(imagen)).toString('base64')}`;
}

/** Saca el primer objeto JSON de un texto (quita ```json … ```). */
export function extraerJSON(texto) {
  const s = String(texto ?? '').replace(/```(?:json)?/gi, '');
  const i = s.indexOf('{'); const f = s.lastIndexOf('}');
  if (i < 0 || f <= i) return null;
  try { return JSON.parse(s.slice(i, f + 1)); } catch { return null; }
}

/**
 * Describe la imagen sin ver la referencia. Solo recibe los NOMBRES de las categorías.
 * @returns {Promise<Record<string,string>>}
 */
export async function describirACiegas(imagen, categorias, { idioma = 'es', modelo, signal, fetch } = {}) {
  const conf = ajustes('revision');
  const url = await comoURL(imagen, { subir: conf.subir !== false, fetch, signal });
  const instrucciones = idioma === 'es'
    ? `Describe a la persona de la imagen (o, si no hay ninguna, lo que se ve) de forma objetiva y breve. Responde SOLO con un JSON con estas claves: ${categorias.join(', ')}. En cada clave, lo que ves en pocas palabras, en español. Para sí/no responde "sí" o "no". Para la edad, un número aproximado. Si no se ve, pon "no se ve".`
    : `Describe the person in the image (or, if there is none, what you see) objectively and briefly. Answer ONLY with a JSON object with these keys: ${categorias.join(', ')}. For each key, what you see in a few words. For yes/no answer "yes" or "no". For age, an approximate number. If not visible, write "not visible".`;
  const claude = (conf.formato || 'responses') === 'claude';
  const nombreModelo = modelo || conf.modelo || (claude ? MODELO_VISION_CLAUDE : MODELO_VISION);
  let cuerpo;
  if (claude) {
    const m = url.match(/^data:([^;]+);base64,(.*)$/s);
    const fuente = m ? { type: 'base64', media_type: m[1], data: m[2] } : { type: 'url', url };
    cuerpo = { model: nombreModelo, max_tokens: 400, messages: [{ role: 'user', content: [{ type: 'text', text: instrucciones }, { type: 'image', source: fuente }] }] };
  } else {
    cuerpo = { model: nombreModelo, input: [{ role: 'user', content: [{ type: 'input_text', text: instrucciones }, { type: 'input_image', image_url: url }] }] };
  }
  const r = await pedir(`${baseApimart()}${claude ? '/messages' : '/responses'}`, {
    method: 'POST', headers: { Authorization: `Bearer ${clave('apimart')}`, 'content-type': 'application/json' }, body: JSON.stringify(cuerpo), signal,
  }, fetch ? { fetch } : {});
  if (!r.ok) throw await errorDeRespuesta(r, 'apimart');
  const j = await r.json().catch(() => ({}));
  const texto = textoDeRespuesta(j.data && typeof j.data === 'object' && !Array.isArray(j.data) ? j.data : j);
  const obj = extraerJSON(texto);
  if (!obj) throw new ErrorProveedor('servidor', 'El modelo de visión no ha devuelto un JSON válido.');
  return Object.fromEntries(categorias.map((c) => [c, String(obj[c] ?? '')]));
}

/** Texto de una respuesta de /v1/responses (output[].content[].output_text) o de /v1/messages (content[].text). */
export function textoDeRespuesta(j) {
  if (Array.isArray(j?.output)) {
    return j.output.filter((o) => o.type === 'message').flatMap((o) => o.content || []).filter((c) => c.type === 'output_text').map((c) => c.text).join('');
  }
  if (Array.isArray(j?.content)) return j.content.filter((c) => c.type === 'text').map((c) => c.text).join('');
  if (typeof j?.output_text === 'string') return j.output_text;
  return '';
}

// ---------- comparación (sin IA, determinista) ----------

const VACIAS = new Set(['de', 'la', 'el', 'los', 'las', 'un', 'una', 'con', 'y', 'muy', 'algo', 'poco', 'the', 'and', 'with', 'very', 'a', 'of', 'en', 'del', 'por', 'lleva', 'tiene']);
const SI = new Set(['si', 'sí', 'yes', 'true', 'lleva', 'tiene', 'con']);
const NEGACION = /\b(no|sin|ninguna?|nada|none|without|not)\b/;

export const normalizar = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ\s.-]/g, ' ').replace(/\s+/g, ' ').trim();
const palabras = (s) => normalizar(s).split(' ').filter((w) => w.length >= 3 && !VACIAS.has(w));
const raiz = (w) => w.slice(0, Math.min(5, w.length));

/**
 * Compara un rasgo esperado con lo visto. Números: ±tolerancia. Sí/no: negación. Texto: palabras en común (por raíz).
 * @returns {{ ok: boolean, parecido: number }}
 */
export function compararRasgo(esperado, visto, { tolerancia = 8 } = {}) {
  const e = normalizar(esperado);
  const v = normalizar(visto);
  // "No se ve" cuenta como "no" cuando se espera que NO esté (gafas: no → no se ven gafas). Visto con la API real.
  if ((e === 'no' || e === 'false') && /no se ve|not visible/.test(v)) return { ok: true, parecido: 1 };
  if (!v || /no se ve|not visible/.test(v)) return { ok: false, parecido: 0 };
  const num = e.match(/^\d+(?:[.,]\d+)?$/);
  if (num) {
    const n = v.match(/\d+(?:[.,]\d+)?/);
    if (!n) return { ok: false, parecido: 0 };
    const d = Math.abs(parseFloat(n[0].replace(',', '.')) - parseFloat(num[0].replace(',', '.')));
    return { ok: d <= tolerancia, parecido: Math.max(0, 1 - d / (tolerancia * 2)) };
  }
  if (e === 'no' || e === 'false') { const ok = NEGACION.test(v); return { ok, parecido: ok ? 1 : 0 }; }
  if (SI.has(e)) { const ok = !NEGACION.test(v); return { ok, parecido: ok ? 1 : 0 }; }
  const pe = palabras(e);
  if (!pe.length) return { ok: true, parecido: 1 };
  const rv = new Set(palabras(v).map(raiz));
  const comunes = pe.filter((w) => rv.has(raiz(w))).length;
  const parecido = comunes / pe.length;
  return { ok: parecido >= 0.5, parecido: Math.round(parecido * 100) / 100 };
}

/** Compara todos los rasgos. `rasgos`: { pelo: 'castaño corto', edad: '35', gafas: 'no', … } */
export function compararRasgos(rasgos, descripcion, opc = {}) {
  const detalle = Object.entries(rasgos).map(([k, esperado]) => {
    const visto = descripcion[k] ?? '';
    return { rasgo: k, esperado: String(esperado), visto, ...compararRasgo(esperado, visto, opc) };
  });
  const puntuacion = detalle.length ? detalle.filter((d) => d.ok).length / detalle.length : 1;
  return { puntuacion: Math.round(puntuacion * 100) / 100, detalle };
}

/**
 * Revisa una imagen contra los rasgos guardados. Si no pasa y das `regenerar`, regenera UNA vez y revisa otra vez.
 * @param {{ imagen: string, rasgos: Record<string,string>, umbral?: number, idioma?: string,
 *           regenerar?: (fallos: object[]) => Promise<string>, describir?: Function, signal?: AbortSignal }} opc
 * @returns {Promise<{ ok: boolean, puntuacion: number, detalle: object[], intentos: number, imagen: string, descripcion: object }>}
 */
export async function revisarACiegas(opc) {
  const { rasgos, umbral = 0.75, idioma = 'es', regenerar } = opc;
  if (!rasgos || typeof rasgos !== 'object' || Array.isArray(rasgos) || !Object.keys(rasgos).length) {
    throw new ErrorProveedor('parametros', 'Faltan los rasgos guardados del personaje ({ pelo: "…", edad: "35", … }).');
  }
  const categorias = Object.keys(rasgos);
  const describir = opc.describir || ((img) => describirACiegas(img, categorias, { idioma, signal: opc.signal, fetch: opc.fetch }));
  let imagen = opc.imagen;
  let intentos = 0;
  let resultado;
  for (;;) {
    intentos++;
    const descripcion = await describir(imagen, categorias, idioma);
    const c = compararRasgos(rasgos, descripcion);
    resultado = { ok: c.puntuacion >= umbral, ...c, intentos, imagen, descripcion };
    if (resultado.ok || intentos >= 2 || typeof regenerar !== 'function') return resultado;
    imagen = await regenerar(c.detalle.filter((d) => !d.ok)); // un solo reintento
  }
}
