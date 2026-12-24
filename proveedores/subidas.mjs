// Subir archivos locales para que los modelos los lean (necesitan una URL pública).
//
// - IMÁGENES: siempre por APIMart (POST /v1/uploads/images, multipart `file`, ?retention_days=3).
// - VÍDEOS Y AUDIOS de referencia: adaptador `subidas`, DESACTIVADO por defecto, porque sube tus archivos
//   a un sitio público durante unos días. Se activa en REELKIT_HOME/config.json:
//
//     "proveedores": { "subidas": { "modo": "apimart" } }
//        → POST /v1/uploads/videos|audios de APIMart (la documentación del 21/12/2026 ya los ofrece:
//          3 días, cupo gratis compartido; fuera del cupo se cobra). Vídeo ≤ 50 MB, audio ≤ 15 MB.
//
//     "proveedores": { "subidas": { "modo": "http", "url": "https://mi-receptor.example/subir", "token": "…" } }
//        → POST del archivo en bruto a TU receptor (tu S3/R2 con una función, un túnel…). Cabeceras:
//          Authorization: Bearer <token>, Content-Type, X-Nombre-Archivo. Tiene que responder JSON { "url": "https://…" }.
//
// Las URLs se recuerdan por huella del archivo en REELKIT_HOME/cache/subidas.json hasta que caducan.

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { ajustes, clave, enHome, errorDeRespuesta, ErrorProveedor, escribirAtomico, pedir, reelkitHome } from './comun.mjs';
import { baseApimart } from './base-apimart.mjs';

const MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4',
};
export const tipoDeArchivo = (ruta) => {
  const m = MIME[extname(ruta).toLowerCase()] || '';
  return m.startsWith('image/') ? 'imagen' : m.startsWith('video/') ? 'video' : m.startsWith('audio/') ? 'audio' : null;
};

/** ¿Es ya una URL que el proveedor entiende? (http(s), data: o asset://) */
export const esURL = (s) => typeof s === 'string' && /^(https?:\/\/|data:|asset:\/\/)/i.test(s);

const RUTA_CACHE = () => join(reelkitHome(), 'cache', 'subidas.json');
const MARGEN = 6 * 3600; // no reutilizar una URL a menos de 6 h de caducar

function leerCache() {
  try { return existsSync(RUTA_CACHE()) ? JSON.parse(readFileSync(RUTA_CACHE(), 'utf8')) : {}; } catch { return {}; }
}
let colaCache = Promise.resolve();
function guardarEnCache(h, url, expira) {
  colaCache = colaCache.then(async () => {
    const c = leerCache();
    const ahora = Date.now() / 1000;
    for (const [k, v] of Object.entries(c)) if (!v.expira || v.expira < ahora) delete c[k];
    c[h] = { url, expira };
    enHome('cache', 'subidas.json');
    await escribirAtomico(RUTA_CACHE(), JSON.stringify(c, null, 2));
  }).catch(() => {});
  return colaCache;
}

/** Estado del adaptador para el panel: { modo, activo, explicacion } (sin el token). */
export function estadoSubidas(idioma = 'es') {
  const a = ajustes('subidas');
  const modo = ['apimart', 'http'].includes(a.modo) ? a.modo : 'desactivado';
  return {
    modo, activo: modo !== 'desactivado',
    explicacion: idioma === 'en'
      ? (modo === 'desactivado'
        ? 'Reference videos and audio need a public URL. This is off: turn it on in Settings (APIMart keeps the file for 3 days, or use your own receiver).'
        : modo === 'apimart' ? 'Videos and audio are uploaded to APIMart (public for 3 days).' : 'Videos and audio are uploaded to your own receiver.')
      : (modo === 'desactivado'
        ? 'Los vídeos y audios de referencia necesitan una URL pública. Está desactivado: actívalo en Ajustes (APIMart guarda el archivo 3 días, o usa tu propio receptor).'
        : modo === 'apimart' ? 'Los vídeos y audios se suben a APIMart (públicos durante 3 días).' : 'Los vídeos y audios se suben a tu receptor propio.'),
  };
}

/**
 * Sube un archivo local y devuelve su URL pública. Si ya es una URL, la devuelve tal cual.
 * @param {string} ruta
 * @param {{ fetch?: Function, signal?: AbortSignal }} [opc]
 */
export async function subirArchivo(ruta, opc = {}) {
  if (esURL(ruta)) return ruta;
  if (!existsSync(ruta)) throw new ErrorProveedor('parametros', `No existe el archivo: ${basename(ruta)}`);
  const tipo = tipoDeArchivo(ruta);
  if (!tipo) throw new ErrorProveedor('parametros', `Tipo de archivo no admitido: ${extname(ruta) || basename(ruta)}`);
  const datos = await readFile(ruta);
  const h = createHash('sha1').update(datos).digest('hex');
  const cache = leerCache()[h];
  if (cache && cache.expira - MARGEN > Date.now() / 1000) return cache.url;
  // El mismo archivo pedido dos veces a la vez se sube una sola vez.
  if (enCurso.has(h)) return enCurso.get(h);
  const p = subirNuevo(h, tipo, datos, ruta, opc).finally(() => enCurso.delete(h));
  enCurso.set(h, p);
  return p;
}

const enCurso = new Map();

async function subirNuevo(h, tipo, datos, ruta, opc) {
  let url, expira;
  if (tipo === 'imagen') ({ url, expira } = await subirAApimart('images', datos, ruta, opc));
  else {
    const a = ajustes('subidas');
    if (a.modo === 'apimart') ({ url, expira } = await subirAApimart(tipo === 'video' ? 'videos' : 'audios', datos, ruta, opc));
    else if (a.modo === 'http') ({ url, expira } = await subirAReceptor(a, datos, ruta, opc));
    else throw new ErrorProveedor('subidas_desactivadas', estadoSubidas().explicacion);
  }
  await guardarEnCache(h, url, expira);
  return url;
}

async function subirAApimart(clase, datos, ruta, opc) {
  const form = new FormData();
  form.append('file', new Blob([datos], { type: MIME[extname(ruta).toLowerCase()] }), basename(ruta));
  const r = await pedir(`${baseApimart()}/uploads/${clase}?retention_days=3`, {
    method: 'POST', headers: { Authorization: `Bearer ${clave('apimart')}` }, body: form, signal: opc.signal,
  }, opc);
  if (!r.ok) throw await errorDeRespuesta(r, 'apimart');
  const j = await r.json().catch(() => ({}));
  const url = j.url || j.data?.url;
  if (!url) throw new ErrorProveedor('servidor', 'APIMart no ha devuelto la URL de la subida.', { proveedor: 'apimart' });
  return { url, expira: Number(j.expires_at || j.data?.expires_at) || Math.floor(Date.now() / 1000) + 3 * 86400 };
}

async function subirAReceptor(a, datos, ruta, opc) {
  if (!a.url) throw new ErrorProveedor('subidas_desactivadas', 'Falta la URL de tu receptor de subidas (proveedores.subidas.url).');
  const r = await pedir(a.url, {
    method: 'POST',
    headers: { ...(a.token ? { Authorization: `Bearer ${a.token}` } : {}), 'content-type': MIME[extname(ruta).toLowerCase()], 'x-nombre-archivo': encodeURIComponent(basename(ruta)) },
    body: datos, signal: opc.signal,
  }, opc);
  if (!r.ok) throw await errorDeRespuesta(r, 'receptor');
  const j = await r.json().catch(() => ({}));
  if (!j.url) throw new ErrorProveedor('servidor', 'Tu receptor de subidas no ha devuelto { url }.');
  return { url: j.url, expira: Number(j.expires_at) || Math.floor(Date.now() / 1000) + 24 * 3600 };
}
