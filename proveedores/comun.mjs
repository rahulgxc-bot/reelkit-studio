// Piezas comunes de los proveedores de IA (opcionales) de ReelKit.
//
// - Las claves viven SOLO en REELKIT_HOME/config.json (`claves.elevenlabs`, `claves.apimart`), que escribe el panel.
//   Se leen en cada llamada (si el usuario cambia la clave en el panel, vale al momento) y nunca se escriben
//   en logs, errores, tareas.json ni respuestas: `ErrorProveedor` tapa la clave si apareciera en un mensaje.
// - Con REELKIT_SIMULADO=1 todas las peticiones van a `simulado.mjs`: sin red y sin gasto. Además, en modo
//   simulado se rechaza cualquier URL que no sea de un proveedor conocido o del dominio simulado.
// - Sin dependencias: fetch nativo de Node 20 o superior.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { rename, writeFile, mkdir, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

/** Carpeta de datos del usuario: REELKIT_HOME o ~/ReelKit. Nunca dentro del repo. */
export function reelkitHome() {
  return resolve(process.env.REELKIT_HOME || join(homedir(), 'ReelKit'));
}

/** Ruta dentro de REELKIT_HOME, creando la carpeta padre si hace falta. */
export function enHome(...partes) {
  const ruta = join(reelkitHome(), ...partes);
  mkdirSync(dirname(ruta), { recursive: true });
  return ruta;
}

export const esSimulado = () => process.env.REELKIT_SIMULADO === '1' || process.env.REELKIT_SIMULADO === 'true';

/** config.json del usuario (sin cachear). Si no existe o está roto, objeto vacío. */
export function leerConfig() {
  const ruta = join(reelkitHome(), 'config.json');
  if (!existsSync(ruta)) return {};
  try { return JSON.parse(readFileSync(ruta, 'utf8')) || {}; } catch { return {}; }
}

/** Ajustes opcionales de los proveedores: config.json → `proveedores.<nombre>`. */
export function ajustes(nombre) {
  const c = leerConfig();
  return (c.proveedores && typeof c.proveedores[nombre] === 'object' && c.proveedores[nombre]) || {};
}

/**
 * Clave de un proveedor. En modo simulado devuelve una clave falsa (nunca la real).
 * `explicita` permite pasarla a mano (p. ej. desde el panel al probar una clave nueva).
 */
export function clave(proveedor, explicita) {
  if (esSimulado()) return `simulada-${proveedor}`;
  const k = explicita ?? leerConfig().claves?.[proveedor];
  if (!k || typeof k !== 'string') {
    throw new ErrorProveedor('sin_clave', `No hay clave de ${NOMBRES[proveedor] || proveedor}. Añádela en el panel (Ajustes → Claves). Es opcional: ReelKit funciona sin ella.`, { proveedor });
  }
  return k.trim();
}

/** ¿Hay clave configurada? (para el panel y el doctor; no la devuelve). */
export function hayClave(proveedor) {
  if (esSimulado()) return true;
  const k = leerConfig().claves?.[proveedor];
  return typeof k === 'string' && k.trim().length > 0;
}

const NOMBRES = { elevenlabs: 'ElevenLabs', apimart: 'APIMart', openai: 'OpenAI' };

// ---------- errores ----------

/**
 * Error con un `codigo` estable que el panel puede traducir:
 * sin_clave, clave_invalida, sin_saldo, limite (429), parametros (400/422), contenido (moderación),
 * fallida (la tarea falló en el proveedor), tiempo (timeout), red, servidor (5xx), coste_alto,
 * subidas_desactivadas, no_encontrado, cancelada.
 */
export class ErrorProveedor extends Error {
  constructor(codigo, mensaje, extra = {}) {
    super(taparSecretos(mensaje));
    this.name = 'ErrorProveedor';
    this.codigo = codigo;
    for (const [k, v] of Object.entries(extra)) if (k !== 'clave') this[k] = v;
  }
  toJSON() { return { codigo: this.codigo, mensaje: this.message, estado: this.estado, proveedor: this.proveedor }; }
}

/** Quita de un texto cualquier clave configurada y cualquier cosa con pinta de token Bearer. */
export function taparSecretos(texto) {
  let s = String(texto ?? '');
  try {
    const claves = Object.values(leerConfig().claves || {}).filter((k) => typeof k === 'string' && k.length >= 6);
    for (const k of claves) s = s.split(k).join('••••');
  } catch { /* sin config */ }
  return s.replace(/(Bearer\s+)[^\s"']+/gi, '$1••••').replace(/(xi-api-key["':\s]+)[^\s"',}]+/gi, '$1••••');
}

/** Traduce un estado HTTP a un código de ReelKit. */
export function codigoDeEstado(estado, tipo = '') {
  if (tipo === 'nsfw_content_detected') return 'contenido';
  if (estado === 401 || estado === 403) return 'clave_invalida';
  if (estado === 402) return 'sin_saldo';
  if (estado === 429) return 'limite';
  if (estado === 400 || estado === 422) return 'parametros';
  if (estado === 404) return 'no_encontrado';
  if (estado >= 500) return 'servidor';
  return 'red';
}

const PISTAS = {
  clave_invalida: 'La clave no es válida o no tiene permiso.',
  sin_saldo: 'No te queda saldo en el proveedor.',
  limite: 'Demasiadas peticiones seguidas: espera un poco.',
  parametros: 'El proveedor no acepta esos parámetros.',
  contenido: 'El proveedor ha rechazado el contenido (moderación).',
  servidor: 'El proveedor ha fallado por su lado; prueba en un rato.',
  no_encontrado: 'El proveedor no encuentra eso.',
};

/** Error a partir de una respuesta HTTP fallida (lee el cuerpo sin romperse). */
export async function errorDeRespuesta(r, proveedor) {
  let texto = '';
  try { texto = await r.text(); } catch { /* nada */ }
  let json = null;
  try { json = JSON.parse(texto); } catch { /* no es JSON */ }
  const det = json?.error?.message || json?.message || json?.msg
    || (Array.isArray(json?.detail) ? json.detail.map((d) => d.msg).join('; ') : json?.detail?.message || json?.detail)
    || texto.slice(0, 300) || r.statusText;
  const tipo = json?.error?.type || json?.type || '';
  const codigo = codigoDeEstado(r.status, tipo);
  const espera = Number(r.headers?.get?.('retry-after')) || undefined;
  return new ErrorProveedor(codigo, `${NOMBRES[proveedor] || proveedor}: ${PISTAS[codigo] || 'error'} (${r.status}: ${typeof det === 'string' ? det : JSON.stringify(det)})`, { estado: r.status, proveedor, esperaSeg: espera });
}

// ---------- red ----------

const HOSTS_CONOCIDOS = ['api.elevenlabs.io', 'api.apimart.ai', 'simulado.reelkit.invalid'];

/**
 * fetch de los proveedores. En modo simulado va a `simulado.mjs` (import dinámico para no cargarlo en real).
 * `opciones.fetch` permite inyectar otro fetch en pruebas.
 */
export async function pedir(url, init = {}, opciones = {}) {
  if (opciones.fetch) return opciones.fetch(url, init);
  if (esSimulado()) {
    const host = new URL(url).host;
    if (!HOSTS_CONOCIDOS.includes(host)) throw new ErrorProveedor('red', `Modo simulado: no se sale a la red (${host}).`);
    const { fetchSimulado } = await import('./simulado.mjs');
    return fetchSimulado(url, init);
  }
  try {
    return await fetch(url, init);
  } catch (e) {
    if (e?.name === 'AbortError') throw new ErrorProveedor('cancelada', 'Cancelado.');
    throw new ErrorProveedor('red', `Sin conexión con ${new URL(url).host}: ${e?.cause?.code || e?.message || e}`);
  }
}

export const esperar = (ms, signal) => new Promise((ok, mal) => {
  if (signal?.aborted) return mal(new ErrorProveedor('cancelada', 'Cancelado.'));
  const t = setTimeout(ok, ms);
  signal?.addEventListener?.('abort', () => { clearTimeout(t); mal(new ErrorProveedor('cancelada', 'Cancelado.')); }, { once: true });
});

/** Huella estable de un objeto (orden de claves incluido) para cachés. */
export function huella(obj) {
  const ordenar = (v) => (Array.isArray(v) ? v.map(ordenar)
    : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordenar(v[k])])) : v);
  return createHash('sha256').update(JSON.stringify(ordenar(obj))).digest('hex');
}

/** Escritura atómica (tmp + rename), para que un cierre a medias no deje un archivo roto. */
export async function escribirAtomico(ruta, datos) {
  await mkdir(dirname(ruta), { recursive: true });
  const tmp = `${ruta}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  await writeFile(tmp, datos);
  try { await rename(tmp, ruta); } catch (e) { await unlink(tmp).catch(() => {}); throw e; }
}

export const redondear = (n, dec = 4) => (n == null || Number.isNaN(n) ? null : Math.round(n * 10 ** dec) / 10 ** dec);
