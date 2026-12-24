// Sincronía con Claude Code:
//  - POST /api/notificar          el servidor MCP avisa de cada cambio → se reenvía al navegador por SSE.
//  - REELKIT_HOME/activo.json     proyecto activo compartido { id, origen: 'panel'|'claude', t }.
//  - Canal (experimental): el canal de Claude Code se conecta a GET /api/claude/eventos y contesta
//    con POST /api/claude/respuesta. El navegador manda los mensajes con POST /api/claude/mensaje.
// Las rutas "local" rechazan cualquier petición con cabecera Origin (solo procesos de este ordenador).
//
// Seguridad del canal (ver docs/SEGURIDAD.md): el canal mete texto en la sesión de Claude Code del usuario, así que
//  - /api/claude/mensaje solo lo acepta del propio panel (X-ReelKit + Origin del panel; server.mjs);
//  - /api/claude/eventos y /api/claude/respuesta no aceptan nada que venga de un navegador y, además, van firmados
//    con una clave de sesión que el panel crea al arrancar en REELKIT_HOME/canal.clave (solo legible por el usuario).
//    El canal firma un reto (`x-reelkit-reto` = "<ms>.<aleatorio>", `x-reelkit-firma` = HMAC(clave, "canal:"+reto)) y el
//    panel contesta con `x-reelkit-prueba` = HMAC(clave, "panel:"+reto): así el canal sabe que habla con el panel de
//    verdad y no con otro programa que se haya puesto en el puerto 4777 mientras el panel estaba cerrado.
import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const ARCHIVO_CLAVE_CANAL = 'canal.clave';
const RETO_RE = /^(\d{13})\.[a-f0-9]{16,64}$/;
const VIGENCIA_RETO = 120000; // ms

const TIPOS = new Set(['plan', 'estilo', 'progreso', 'previa', 'render', 'proyecto', 'activo']);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;

let HOME_ = null;

export function rutaActivo() { return join(HOME_, 'activo.json'); }

export function leerActivo() {
  try { return existsSync(rutaActivo()) ? JSON.parse(readFileSync(rutaActivo(), 'utf8')) : null; } catch { return null; }
}

export function escribirActivo(id, origen = 'panel') {
  if (!HOME_ || !ID_RE.test(String(id))) return;
  const actual = leerActivo();
  // No reescribimos si ya está y es del panel: evita pisar el aviso de Claude al recargar.
  if (actual?.id === id && actual?.origen === origen) return;
  const tmp = `${rutaActivo()}.tmp`;
  writeFileSync(tmp, JSON.stringify({ id, origen, t: new Date().toISOString() }));
  renameSync(tmp, rutaActivo());
}

// Recorta y limpia un objeto que viene de fuera antes de reenviarlo al navegador.
function datosSeguros(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return {};
  const texto = JSON.stringify(d);
  if (texto.length > 4000) return { recortado: true };
  return JSON.parse(texto);
}

// Clave de sesión del canal: nueva en cada arranque del panel, en un archivo que solo puede leer el usuario.
// Se escribe cuando el servidor ya escucha (si otro panel tiene el puerto, no se pisa su clave).
function publicarClaveCanal(home, clave) {
  const ruta = join(home, ARCHIVO_CLAVE_CANAL);
  const tmp = `${ruta}.tmp`;
  writeFileSync(tmp, clave, { encoding: 'utf8', mode: 0o600 });
  try { chmodSync(tmp, 0o600); } catch { /* Windows: el perfil del usuario ya está protegido por ACL */ }
  renameSync(tmp, ruta);
}

export function firmarCanal(clave, texto) {
  return createHmac('sha256', clave).update(texto).digest('hex');
}

function igualSeguro(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

export function montarClaude({ ruta, ErrorHttp, HOME, emitirGlobal, emitirSuelto, validarId, sse }) {
  HOME_ = HOME;
  const canal = new Set(); // respuestas SSE del canal de Claude Code
  const pendientes = new Map(); // id del mensaje → { proyecto, t }
  const clave = randomBytes(32).toString('hex');
  const retosUsados = new Map(); // reto → caducidad (contra repeticiones)

  // Comprueba la firma del canal y deja en la respuesta la prueba de que somos el panel.
  function firmada(req, res) {
    const reto = String(req.headers['x-reelkit-reto'] || '');
    const firma = String(req.headers['x-reelkit-firma'] || '');
    const m = RETO_RE.exec(reto);
    const ahora = Date.now();
    for (const [r, cad] of retosUsados) if (cad < ahora) retosUsados.delete(r);
    if (!m || Math.abs(ahora - Number(m[1])) > VIGENCIA_RETO || retosUsados.has(reto) || !igualSeguro(firma, firmarCanal(clave, `canal:${reto}`))) {
      throw new ErrorHttp(403, 'canal_no_autorizado');
    }
    retosUsados.set(reto, ahora + VIGENCIA_RETO * 2);
    if (retosUsados.size > 5000) retosUsados.delete(retosUsados.keys().next().value);
    res.setHeader('x-reelkit-prueba', firmarCanal(clave, `panel:${reto}`));
  }

  const avisarCanal = () => emitirGlobal('canal', { canal: canal.size });

  // ── Claude → panel ──
  ruta('POST', '/api/notificar', async ({ cuerpo }) => {
    const tipo = String(cuerpo.tipo || '');
    if (!TIPOS.has(tipo)) throw new ErrorHttp(400, 'aviso_no_valido');
    const proyecto = cuerpo.proyecto == null ? null : String(cuerpo.proyecto);
    if (proyecto !== null && !ID_RE.test(proyecto)) throw new ErrorHttp(400, 'id_no_valido');
    const aviso = {
      origen: cuerpo.origen === 'panel' ? 'panel' : 'claude',
      proyecto, tipo, datos: datosSeguros(cuerpo.datos), t: new Date().toISOString(),
    };
    emitirGlobal('aviso', aviso);
    if (proyecto) emitirSuelto(proyecto, { tipo: 'externo', aviso });
    return { ok: true };
  }, { local: true });

  ruta('GET', '/api/activo', async () => leerActivo() || {});
  ruta('POST', '/api/activo', async ({ cuerpo }) => {
    const id = validarId(cuerpo.id);
    escribirActivo(id, 'panel');
    return { ok: true };
  });

  // ── Canal: panel → Claude Code ──
  ruta('GET', '/api/claude/eventos', async ({ res }) => {
    sse(res, canal, { alCerrar: avisarCanal });
    avisarCanal();
    return undefined;
  }, { local: true, firmada });

  ruta('GET', '/api/claude/estado', async () => ({ canal: canal.size }));

  ruta('POST', '/api/claude/mensaje', async ({ cuerpo }) => {
    const texto = typeof cuerpo.texto === 'string' ? cuerpo.texto.trim() : '';
    if (!texto) throw new ErrorHttp(400, 'mensaje_vacio');
    if (texto.length > 8000) throw new ErrorHttp(400, 'mensaje_largo');
    const proyecto = cuerpo.proyecto ? validarId(cuerpo.proyecto) : null;
    const id = `m-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
    const linea = `event: mensaje\ndata: ${JSON.stringify({ id, texto, proyecto })}\n\n`;
    for (const res of canal) if (!res.writableEnded && !res.destroyed) res.write(linea);
    pendientes.set(id, { proyecto, t: Date.now() });
    if (pendientes.size > 200) pendientes.delete(pendientes.keys().next().value);
    return { id, entregado: canal.size };
  }, { mismoOrigen: true });

  // ── Canal: Claude Code → panel ──
  ruta('POST', '/api/claude/respuesta', async ({ cuerpo }) => {
    const chatId = String(cuerpo.chat_id ?? '').slice(0, 100);
    const texto = typeof cuerpo.texto === 'string' ? cuerpo.texto.trim().slice(0, 8000) : '';
    if (!chatId || !texto) throw new ErrorHttp(400, 'mensaje_vacio');
    let proyecto = cuerpo.proyecto ? String(cuerpo.proyecto) : (pendientes.get(chatId)?.proyecto ?? null);
    if (proyecto && !ID_RE.test(proyecto)) proyecto = null;
    emitirGlobal('claude', { chat_id: chatId, texto, proyecto, t: new Date().toISOString() });
    return { ok: true };
  }, { local: true, firmada });

  return { escribirActivo, publicarClaveCanal: () => publicarClaveCanal(HOME, clave) };
}
