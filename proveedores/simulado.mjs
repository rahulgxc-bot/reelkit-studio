// Modo simulado (REELKIT_SIMULADO=1): imita las respuestas de APIMart y ElevenLabs sin red ni gasto.
//
// Sirve para las pruebas y para que el panel enseñe la pestaña "Generar con IA" sin clave.
// Imita el formato que documentan (revisado el 21/12/2026):
//   APIMart  POST /v1/images/generations | /v1/videos/generations → { code: 200, data: [{ status: 'submitted', task_id }] }
//            GET  /v1/tasks/{id} → { code: 200, data: { id, status, progress, cost, result: { images|videos: [{ url: [..] }] } } }
//            POST /v1/uploads/images|videos|audios → { url, expires_at, ... }   GET /v1/user/balance → { remain_balance, ... }
//            POST /v1/responses (visión) → { output: [{ type: 'message', content: [{ type: 'output_text', text }] }] }
//            POST /v1/messages (visión, formato Claude) → { content: [{ type: 'text', text }] }
//   ElevenLabs POST /v1/sound-generation → audio mp3 (silencio válido de la duración pedida) + cabecera character-cost
// Las formas de las respuestas se han ajustado a las REALES vistas el 22/12/2026 (prueba con dinero de verdad).
//
// Palabras mágicas en el prompt, para probar casos raros desde el panel o los tests:
//   [fallar]  → la tarea termina en `failed`.          [colgar] → la tarea se queda en `processing` para siempre.
//   [moderar] → el envío responde 400 nsfw_content_detected.
// Y desde código: `forzarRespuesta(patron, { status, json, veces })` para colar un 429, un 500, etc.

import { deflateSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const HOST_ARCHIVOS = 'https://simulado.reelkit.invalid';

const estado = {
  tareas: new Map(),   // task_id → { tipo, modelo, cuerpo, consultas, final: 'completed'|'failed'|'colgar', n }
  forzadas: [],        // [{ patron: RegExp|string, status, json, cuerpo, veces }]
  llamadas: [],        // registro de lo que se ha pedido (sin cabeceras)
  pasos: 2,            // consultas a /tasks antes de completarse
  saldo: 12.5,
  descripcionVision: null, // texto o JSON que devolverá la visión simulada
  contador: 0,
};

/** Cambia el comportamiento: { pasos, saldo, descripcionVision }. */
export function configurarSimulado(opc = {}) {
  if (Number.isInteger(opc.pasos) && opc.pasos >= 0) estado.pasos = opc.pasos;
  if (typeof opc.saldo === 'number') estado.saldo = opc.saldo;
  if ('descripcionVision' in opc) estado.descripcionVision = opc.descripcionVision;
}

/** La próxima(s) petición(es) cuya URL contenga `patron` (o lo cumpla, si es RegExp) responderá(n) esto. */
export function forzarRespuesta(patron, { status = 500, json = null, cuerpo = null, veces = 1, cabeceras = {} } = {}) {
  estado.forzadas.push({ patron, status, json, cuerpo, veces, cabeceras });
}

export function reiniciarSimulado() {
  estado.tareas.clear(); estado.forzadas = []; estado.llamadas = []; estado.pasos = 2; estado.saldo = 12.5;
  estado.descripcionVision = null;
}

/** Lo que se ha pedido al simulador: [{ metodo, ruta, cuerpo }]. Nunca guarda cabeceras (ni claves). */
export const llamadasSimuladas = () => estado.llamadas.slice();

// ---------- respuestas ----------

const json = (status, obj, cabeceras = {}) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', ...cabeceras } });
const binario = (buf, tipo) => new Response(buf, { status: 200, headers: { 'content-type': tipo, 'content-length': String(buf.length) } });

function leerCuerpo(init) {
  const b = init?.body;
  if (b == null) return null;
  if (typeof b === 'string') { try { return JSON.parse(b); } catch { return b; } }
  if (typeof FormData !== 'undefined' && b instanceof FormData) {
    const f = b.get('file');
    return { _multipart: true, nombre: f?.name || null, tam: f?.size ?? null, tipo: f?.type || null };
  }
  if (b instanceof Uint8Array || Buffer.isBuffer(b)) return { _binario: true, tam: b.length };
  return null;
}

function usarForzada(url) {
  const i = estado.forzadas.findIndex((f) => (f.patron instanceof RegExp ? f.patron.test(url) : url.includes(f.patron)));
  if (i < 0) return null;
  const f = estado.forzadas[i];
  if (--f.veces <= 0) estado.forzadas.splice(i, 1);
  if (f.cuerpo != null) return new Response(f.cuerpo, { status: f.status, headers: f.cabeceras });
  return json(f.status, f.json ?? { error: { message: `simulado ${f.status}`, type: f.status === 429 ? 'rate_limit_error' : 'server_error' } }, f.cabeceras);
}

/** fetch falso. Firma igual que fetch(url, init). */
export async function fetchSimulado(url, init = {}) {
  const u = new URL(url);
  const metodo = (init.method || 'GET').toUpperCase();
  const cuerpo = leerCuerpo(init);
  estado.llamadas.push({ metodo, host: u.host, ruta: u.pathname, consulta: u.search, cuerpo });
  if (init.signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });

  const forzada = usarForzada(url);
  if (forzada) return forzada;

  if (u.host === 'api.elevenlabs.io') return elevenlabs(u, metodo, cuerpo);
  if (u.host === 'api.apimart.ai') return apimart(u, metodo, cuerpo);
  if (u.host === 'simulado.reelkit.invalid') return archivo(u);
  return json(404, { error: { message: 'host desconocido en simulado' } });
}

function elevenlabs(u, metodo, c) {
  if (metodo !== 'POST' || u.pathname !== '/v1/sound-generation') return json(404, { detail: { message: 'Not found' } });
  const errores = [];
  if (!c || typeof c.text !== 'string' || !c.text.trim()) errores.push({ loc: ['body', 'text'], msg: 'Field required', type: 'missing' });
  if (c?.duration_seconds != null && (c.duration_seconds < 0.5 || c.duration_seconds > 30)) errores.push({ loc: ['body', 'duration_seconds'], msg: 'must be between 0.5 and 30', type: 'value_error' });
  if (c?.prompt_influence != null && (c.prompt_influence < 0 || c.prompt_influence > 1)) errores.push({ loc: ['body', 'prompt_influence'], msg: 'must be between 0 and 1', type: 'value_error' });
  if (errores.length) return json(422, { detail: errores });
  // Como la API real (medido el 22/12/2026): cabecera character-cost = 10 créditos/s con duración fijada, 50 en automática.
  const coste = c.duration_seconds == null ? 50 : Math.ceil(c.duration_seconds * 10);
  return new Response(mp3Silencio(c.duration_seconds ?? 2), { status: 200, headers: { 'content-type': 'audio/mpeg', 'character-cost': String(coste), 'access-control-expose-headers': 'character-cost' } });
}

function apimart(u, metodo, c) {
  const ruta = u.pathname.replace(/^\/api/, '');
  if (metodo === 'GET' && ruta === '/v1/user/balance') {
    return json(200, { success: true, remain_balance: estado.saldo, remain_credits: Math.round(estado.saldo * 10), used_balance: 0, used_credits: 0 });
  }
  if (metodo === 'POST' && (ruta === '/v1/images/generations' || ruta === '/v1/videos/generations')) {
    if (!c?.model) return json(400, { error: { message: 'model is required', type: 'invalid_request_error' } });
    if (!c.prompt && !c.draft_task_id) return json(400, { error: { message: 'prompt is required', type: 'invalid_request_error' } });
    if (c.draft_task_id && c.prompt) return json(400, { error: { message: 'prompt must be omitted with draft_task_id', type: 'invalid_request_error' } });
    if (c.draft_task_id && !estado.tareas.has(c.draft_task_id)) return json(400, { error: { message: 'draft task not found', type: 'invalid_request_error' } });
    if (String(c.prompt || '').includes('[moderar]')) return json(400, { error: { message: 'Content flagged', type: 'nsfw_content_detected' } });
    const id = `task_sim_${Date.now().toString(36)}_${(++estado.contador).toString(36)}`;
    const p = String(c.prompt || (c.draft_task_id && estado.tareas.get(c.draft_task_id)?.cuerpo.prompt) || '');
    estado.tareas.set(id, {
      tipo: ruta.includes('videos') ? 'video' : 'imagen', modelo: c.model, cuerpo: c, consultas: 0,
      final: p.includes('[fallar]') ? 'failed' : p.includes('[colgar]') ? 'colgar' : 'completed', n: Math.max(1, Number(c.n) || 1),
    });
    return json(200, { code: 200, data: [{ status: 'submitted', task_id: id }] });
  }
  const m = ruta.match(/^\/v1\/tasks\/([^/]+)$/);
  if (metodo === 'GET' && m) {
    const t = estado.tareas.get(m[1]);
    if (!t) return json(404, { error: { code: 404, message: 'task not found', type: 'not_found' } });
    t.consultas++;
    const listo = t.consultas > estado.pasos;
    const ahora = Math.floor(Date.now() / 1000);
    t.creada ??= ahora;
    // Forma real (22/12/2026): mientras procesa ya trae cost/credits_cost y billing_status 'held'.
    if (!listo || t.final === 'colgar') {
      return json(200, { code: 200, data: { billing_status: 'held', cost: costeSimulado(t), created: t.creada, credits_cost: costeSimulado(t) * 10, estimated_time: 30, id: m[1], progress: Math.min(95, t.consultas * 30), status: t.consultas <= 1 ? 'pending' : 'processing' } });
    }
    if (t.final === 'failed') {
      return json(200, { code: 200, data: { id: m[1], status: 'failed', progress: 100, cost: 0, error: { code: 500, message: 'simulated failure', type: 'generation_failed' } } });
    }
    const ext = t.tipo === 'video' ? 'mp4' : 'png';
    const urls = Array.from({ length: t.n }, (_, i) => `${HOST_ARCHIVOS}/archivo/${m[1]}/${i}.${ext}`);
    const clave = t.tipo === 'video' ? 'videos' : 'images';
    return json(200, {
      code: 200,
      data: {
        actual_time: 23, billing_status: 'settled', completed: ahora, cost: costeSimulado(t), created: t.creada, credits_cost: costeSimulado(t) * 10,
        estimated_time: 30, id: m[1], progress: 100, status: 'completed',
        result: { [clave]: urls.map((url) => ({ expires_at: ahora + 3 * 86400, url: [url] })) },
      },
    });
  }
  const s = ruta.match(/^\/v1\/uploads\/(images|videos|audios)$/);
  if (metodo === 'POST' && s) {
    if (!c?._multipart) return json(400, { error: { message: 'file is required' } });
    const ext = (c.nombre || 'archivo').split('.').pop();
    return json(200, {
      url: `${HOST_ARCHIVOS}/subido/${Date.now().toString(36)}.${ext}`, filename: c.nombre, content_type: c.tipo,
      file_type: s[1].replace(/s$/, ''), bytes: c.tam, created_at: Math.floor(Date.now() / 1000),
      retention_days: Number(u.searchParams.get('retention_days')) || 3, expires_at: Math.floor(Date.now() / 1000) + 3 * 86400,
    });
  }
  if (metodo === 'POST' && (ruta === '/v1/responses' || ruta === '/v1/messages')) {
    const d = estado.descripcionVision;
    const contenido = d == null ? 'Una persona en una habitación.' : typeof d === 'string' ? d : JSON.stringify(d);
    if (ruta === '/v1/messages') return json(200, { id: 'msg_sim', type: 'message', role: 'assistant', model: c?.model, content: [{ type: 'text', text: contenido }], stop_reason: 'end_turn' });
    // Forma real de /v1/responses con gpt-6-luna (22/12/2026): primero un bloque `reasoning` (cifrado) y luego el mensaje.
    return json(200, {
      id: 'resp_sim', object: 'response', status: 'completed', model: c?.model, error: null,
      output: [{ type: 'reasoning', id: 'rs_sim', summary: [], content: [], encrypted_content: 'cifrado' }, { type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: contenido, annotations: [] }] }],
      usage: { input_tokens: 1993, input_tokens_details: { cached_tokens: 0 }, output_tokens: 106, output_tokens_details: { reasoning_tokens: 72 }, total_tokens: 2099 },
    });
  }
  return json(404, { error: { message: `ruta simulada desconocida: ${metodo} ${ruta}` } });
}

function costeSimulado(t) {
  const c = t.cuerpo;
  if (t.tipo === 'imagen') return 0.03 * t.n;
  const dur = Number(c.duration) || 5;
  return Math.round(dur * (c.model === 'magi-2' ? 0.08 : c.draft ? 0.0961 : 0.2) * 10000) / 10000;
}

function archivo(u) {
  if (u.pathname.endsWith('.png')) return binario(pngLiso(64, 64, colorDe(u.pathname)), 'image/png');
  if (u.pathname.endsWith('.mp4')) return binario(mp4Simulado(), 'video/mp4');
  if (u.pathname.endsWith('.mp3')) return binario(mp3Silencio(1), 'audio/mpeg');
  return json(404, { error: { message: 'no existe' } });
}

// ---------- archivos falsos pero válidos ----------

const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = TABLA_CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

function colorDe(texto) {
  let h = 0; for (const ch of texto) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return [80 + (h & 0x7f), 80 + ((h >> 7) & 0x7f), 80 + ((h >> 14) & 0x7f)];
}

/** PNG RGB de un solo color. */
export function pngLiso(ancho, alto, [r, g, b] = [128, 128, 128]) {
  const fila = Buffer.alloc(1 + ancho * 3);
  for (let x = 0; x < ancho; x++) { fila[1 + x * 3] = r; fila[2 + x * 3] = g; fila[3 + x * 3] = b; }
  const crudo = Buffer.concat(Array.from({ length: alto }, () => fila));
  const trozo = (tipo, datos) => {
    const t = Buffer.from(tipo, 'ascii');
    const largo = Buffer.alloc(4); largo.writeUInt32BE(datos.length);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, datos])));
    return Buffer.concat([largo, t, datos, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(ancho, 0); ihdr.writeUInt32BE(alto, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), trozo('IHDR', ihdr), trozo('IDAT', deflateSync(crudo)), trozo('IEND', Buffer.alloc(0))]);
}

/** MP3 válido de silencio (MPEG-1 Layer III, 128 kbps, 44,1 kHz, mono): tramas de 417 bytes con datos a cero. */
export function mp3Silencio(segundos = 1) {
  const tramas = Math.max(1, Math.ceil((Math.min(30, Math.max(0.1, segundos)) * 44100) / 1152));
  const trama = Buffer.alloc(417);
  trama[0] = 0xff; trama[1] = 0xfb; trama[2] = 0x90; trama[3] = 0xc4;
  return Buffer.concat(Array.from({ length: tramas }, () => trama));
}

let mp4Cache = null;
/** MP4 de 1 s (gris, 9:16 pequeño). Con FFmpeg si está; si no, una cabecera mínima (no reproducible). */
export function mp4Simulado() {
  if (mp4Cache) return mp4Cache;
  const dir = join(tmpdir(), 'reelkit-simulado'); mkdirSync(dir, { recursive: true });
  const ruta = join(dir, 'simulado-v1.mp4');
  if (!existsSync(ruta)) {
    try {
      spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=gray:s=180x320:d=1:r=15', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', ruta], { timeout: 20000, windowsHide: true });
    } catch { /* sin ffmpeg */ }
  }
  mp4Cache = existsSync(ruta) ? readFileSync(ruta)
    : Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom', 'ascii'), Buffer.from([0, 0, 2, 0]), Buffer.from('isomiso2', 'ascii')]);
  return mp4Cache;
}
