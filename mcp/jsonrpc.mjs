/**
 * Servidor MCP mínimo por stdio, sin dependencias (JSON-RPC 2.0, un mensaje JSON por línea).
 * Lo usan mcp/servidor.mjs (herramientas de ReelKit Studio) y mcp/canal.mjs (canal del panel).
 *
 * Minimal zero-dependency MCP stdio server (JSON-RPC 2.0, newline-delimited JSON).
 *
 * Reglas del transporte stdio: por stdout SOLO van mensajes JSON-RPC. Todo lo demás (logs,
 * console.log de otros módulos) se desvía a stderr con protegerStdout().
 */

const VERSIONES = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

let escribirReal = null;

/** Desvía console.log/info/debug y process.stdout.write a stderr. Devuelve la escritura real de stdout. */
export function protegerStdout() {
  if (escribirReal) return escribirReal;
  const original = process.stdout.write.bind(process.stdout);
  escribirReal = original;
  const aStderr = (...a) => process.stderr.write(a.map((x) => (typeof x === 'string' ? x : require_inspect(x))).join(' ') + '\n');
  console.log = aStderr;
  console.info = aStderr;
  console.debug = aStderr;
  process.stdout.write = (chunk, enc, cb) => process.stderr.write(chunk, enc, cb);
  return original;
}

function require_inspect(x) {
  try { return typeof x === 'object' ? JSON.stringify(x) : String(x); } catch { return String(x); }
}

/**
 * crearServidor({ nombre, version, instrucciones, capacidades, herramientas, alNotificar, alIniciar, versiones? })
 *  versiones: versiones del protocolo MCP que acepta; si el cliente pide otra, se contesta 2025-06-18.
 *  herramientas: [{ name, title?, description, inputSchema, annotations?, ejecutar(args, ctx) }]
 *   ejecutar devuelve { content: [...], isError? } o un string (se envuelve como texto).
 *   ctx = { progreso(pct, total?, mensaje?), señal }.
 *  Devuelve { notificar(method, params), iniciar(), cerrar() }.
 */
export function crearServidor({ nombre, version, instrucciones, capacidades = {}, herramientas = [], alNotificar, alIniciar, alCerrar, versiones = VERSIONES }) {
  const escribir = protegerStdout();
  const porNombre = new Map(herramientas.map((h) => [h.name, h]));
  let buffer = '';
  let iniciado = false;
  const enCurso = new Map(); // id → AbortController

  const enviar = (msg) => {
    try { escribir(JSON.stringify(msg) + '\n'); } catch (e) { process.stderr.write(`[${nombre}] no se pudo escribir: ${e.message}\n`); }
  };
  const responder = (id, result) => enviar({ jsonrpc: '2.0', id, result });
  const fallar = (id, code, message, data) => enviar({ jsonrpc: '2.0', id, error: { code, message, ...(data !== undefined ? { data } : {}) } });

  async function manejar(msg) {
    if (!msg || msg.jsonrpc !== '2.0') return;
    const { id, method, params } = msg;
    const esPeticion = id !== undefined && id !== null && typeof method === 'string';

    if (!method) return; // respuesta a algo que no pedimos: se ignora

    if (!esPeticion) {
      if (method === 'notifications/cancelled') enCurso.get(params?.requestId)?.abort();
      if (method === 'notifications/initialized') iniciado = true;
      try { await alNotificar?.(method, params); } catch (e) { process.stderr.write(`[${nombre}] notificación ${method}: ${e.message}\n`); }
      return;
    }

    try {
      switch (method) {
        case 'initialize': {
          const pedida = params?.protocolVersion;
          // Si el cliente pide una versión que no está en la lista, se contesta con 2025-06-18 (la más probada).
          const protocolVersion = versiones.includes(pedida) ? pedida : (versiones.includes('2025-06-18') ? '2025-06-18' : versiones[0]);
          const caps = { ...capacidades };
          if (herramientas.length) caps.tools = { listChanged: false };
          responder(id, {
            protocolVersion,
            capabilities: caps,
            serverInfo: { name: nombre, version },
            ...(instrucciones ? { instructions: instrucciones } : {}),
          });
          try { alIniciar?.(params); } catch { /* nada */ }
          return;
        }
        case 'ping':
          return responder(id, {});
        case 'tools/list':
          return responder(id, {
            tools: herramientas.map(({ name, title, description, inputSchema, annotations }) => ({
              name, ...(title ? { title } : {}), description, inputSchema, ...(annotations ? { annotations } : {}),
            })),
          });
        case 'tools/call': {
          const h = porNombre.get(params?.name);
          if (!h) return fallar(id, -32602, `Herramienta desconocida / unknown tool: ${params?.name}`);
          const ac = new AbortController();
          enCurso.set(id, ac);
          const token = params?._meta?.progressToken;
          const ctx = {
            señal: ac.signal,
            progreso(progress, total, message) {
              if (token === undefined) return;
              enviar({ jsonrpc: '2.0', method: 'notifications/progress', params: { progressToken: token, progress, ...(total ? { total } : {}), ...(message ? { message } : {}) } });
            },
          };
          try {
            const r = await h.ejecutar(params?.arguments || {}, ctx);
            const result = typeof r === 'string' ? { content: [{ type: 'text', text: r }] } : r;
            responder(id, result);
          } catch (e) {
            responder(id, { content: [{ type: 'text', text: `Error: ${e?.message || e}` }], isError: true });
          } finally {
            enCurso.delete(id);
          }
          return;
        }
        case 'resources/list':
          return responder(id, { resources: [] });
        case 'prompts/list':
          return responder(id, { prompts: [] });
        default:
          return fallar(id, -32601, `Método no soportado: ${method}`);
      }
    } catch (e) {
      fallar(id, -32603, e?.message || String(e));
    }
  }

  function alDatos(trozo) {
    buffer += trozo;
    let i;
    while ((i = buffer.indexOf('\n')) >= 0) {
      const linea = buffer.slice(0, i).replace(/\r$/, '').trim();
      buffer = buffer.slice(i + 1);
      if (!linea) continue;
      let msg;
      try { msg = JSON.parse(linea); } catch { fallar(null, -32700, 'JSON no válido'); continue; }
      if (Array.isArray(msg)) msg.forEach((m) => manejar(m));
      else manejar(msg);
    }
  }

  return {
    get iniciado() { return iniciado; },
    notificar(method, params) { enviar({ jsonrpc: '2.0', method, params }); },
    iniciar() {
      process.stdin.setEncoding('utf8');
      process.stdin.on('data', alDatos);
      process.stdin.on('end', () => { try { alCerrar?.(); } finally { process.exit(0); } });
      process.stdin.resume();
    },
  };
}

export const texto = (t) => ({ content: [{ type: 'text', text: t }] });
export const error = (t) => ({ content: [{ type: 'text', text: t }], isError: true });
