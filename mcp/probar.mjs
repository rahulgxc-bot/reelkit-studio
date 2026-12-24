#!/usr/bin/env node
/**
 * Prueba del servidor MCP, del canal y del lanzador del plugin, hablando con ellos por stdio
 * como lo haría Claude Code. Usa un REELKIT_HOME temporal (no toca tus proyectos) y un panel
 * falso en un puerto libre para comprobar los avisos en directo.
 *
 *   node mcp/probar.mjs            pruebas básicas + flujo completo con el motor de mentira (REELKIT_STUB=1)
 *   node mcp/probar.mjs --real --video ruta.mp4   el flujo completo con el motor real y un vídeo con voz
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import assert from 'node:assert/strict';
import { comprobarCopias } from './empaquetar-plugin.mjs';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const REAL = process.argv.includes('--real');
let fallos = 0;
let pasos = 0;

async function paso(nombre, f) {
  pasos++;
  try { await f(); console.log(`  ✓ ${nombre}`); } catch (e) { fallos++; console.log(`  ✗ ${nombre}\n      ${String(e?.stack || e).split('\n').slice(0, 4).join('\n      ')}`); }
}

// ───────── cliente MCP por stdio ─────────
class Cliente {
  constructor(script, env, args = []) {
    this.p = spawn(process.execPath, [script, ...args], { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    this.n = 0;
    this.pendientes = new Map();
    this.notificaciones = [];
    this.stderr = '';
    this.basura = [];
    let buf = '';
    this.p.stdout.setEncoding('utf8');
    this.p.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const linea = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!linea) continue;
        let m;
        try { m = JSON.parse(linea); } catch { this.basura.push(linea); continue; }
        if (m.id !== undefined && this.pendientes.has(m.id)) { this.pendientes.get(m.id)(m); this.pendientes.delete(m.id); }
        else if (m.method) this.notificaciones.push(m);
      }
    });
    this.p.stderr.on('data', (d) => { this.stderr += d; });
  }
  pedir(method, params = {}, ms = 120000) {
    const id = ++this.n;
    return new Promise((ok, mal) => {
      const t = setTimeout(() => { this.pendientes.delete(id); mal(new Error(`sin respuesta a ${method} en ${ms} ms. stderr: ${this.stderr.slice(-500)}`)); }, ms);
      this.pendientes.set(id, (m) => { clearTimeout(t); ok(m); });
      this.p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }
  avisar(method, params = {}) { this.p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n'); }
  async iniciar() {
    const r = await this.pedir('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'probar', version: '1' } });
    this.avisar('notifications/initialized');
    return r;
  }
  async herramienta(name, args = {}, ms) {
    const r = await this.pedir('tools/call', { name, arguments: args, _meta: { progressToken: `p${this.n + 1}` } }, ms);
    if (r.error) throw new Error(`error JSON-RPC: ${JSON.stringify(r.error)}`);
    return r.result;
  }
  cerrar() { try { this.p.stdin.end(); } catch { /* */ } setTimeout(() => this.p.kill(), 1500).unref(); }
}
/** Si la herramienta devolvió "sigue en segundo plano", consulta reelkit_estado hasta que acabe. */
async function hastaQueAcabe(cli, r, max = 1800000) {
  if (!/sigue en segundo plano/.test(textoDe(r))) return r;
  const fin = Date.now() + max;
  while (Date.now() < fin) {
    await espera(5000);
    const e = textoDe(await cli.herramienta('reelkit_estado'));
    if (!/Trabajo en curso/.test(e)) return { content: [{ type: 'text', text: e }], isError: /falló/.test(e) };
  }
  throw new Error('el trabajo no acabó a tiempo');
}
const textoDe = (r) => (r.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function hasta(cond, ms = 5000) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) { if (cond()) return true; await espera(50); }
  return false;
}

// ───────── panel falso ─────────
function panelFalso() {
  const avisos = [];
  const respuestas = [];
  const clientesSSE = new Set();
  const srv = http.createServer((req, res) => {
    let cuerpo = '';
    req.on('data', (d) => { cuerpo += d; });
    req.on('end', () => {
      if (req.method === 'POST' && req.url === '/api/notificar') { avisos.push(JSON.parse(cuerpo)); res.end('ok'); return; }
      if (req.method === 'POST' && req.url === '/api/claude/respuesta') { respuestas.push(JSON.parse(cuerpo)); res.end('{"ok":true}'); return; }
      if (req.method === 'GET' && req.url.startsWith('/api/claude/eventos')) {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
        res.write(': hola\n\n');
        clientesSSE.add(res);
        res.on('close', () => clientesSSE.delete(res));
        return;
      }
      res.statusCode = 404; res.end();
    });
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({
    puerto: srv.address().port, avisos, respuestas, clientesSSE,
    enviar(evento, datos) { for (const c of clientesSSE) c.write(`event: ${evento}\ndata: ${JSON.stringify(datos)}\n\n`); },
    cerrar() { for (const c of clientesSSE) c.destroy(); srv.close(); },
  })));
}

const hayFfmpeg = () => spawnSync('ffmpeg', ['-version'], { windowsHide: true }).status === 0;

// ───────── pruebas ─────────
const HOME = mkdtempSync(join(tmpdir(), 'reelkit-prueba-'));
const panel = await panelFalso();
const ENV = { REELKIT_HOME: HOME, REELKIT_PUERTO: String(panel.puerto) };
console.log(`REELKIT_HOME temporal: ${HOME} · panel falso en 127.0.0.1:${panel.puerto}`);

console.log('\n1. Servidor MCP (mcp/servidor.mjs)');
const c = new Cliente(join(RAIZ, 'mcp', 'servidor.mjs'), { ...ENV, ...(REAL ? {} : { REELKIT_STUB: '1' }) });
let lista = [];
await paso('initialize', async () => {
  const r = await c.iniciar();
  assert.ok(r.result, JSON.stringify(r));
  assert.equal(r.result.serverInfo.name, 'reelkit');
  assert.ok(r.result.capabilities.tools);
  assert.ok(r.result.instructions?.includes('reelkit_procesar'));
});
await paso('tools/list trae todas las herramientas con esquema y descripción', async () => {
  const r = await c.pedir('tools/list');
  lista = r.result.tools;
  const nombres = lista.map((t) => t.name);
  for (const n of ['reelkit_estado', 'reelkit_listar_proyectos', 'reelkit_crear_proyecto', 'reelkit_procesar', 'reelkit_elegir_estilo', 'reelkit_aplicar_orden',
    'reelkit_deshacer', 'reelkit_rehacer', 'reelkit_previsualizar', 'reelkit_render', 'reelkit_listar_efectos', 'reelkit_listar_escenas', 'reelkit_listar_estilos', 'reelkit_fotograma']) {
    assert.ok(nombres.includes(n), `falta ${n}`);
  }
  for (const t of lista) {
    assert.equal(t.inputSchema.type, 'object', t.name);
    assert.ok(t.description.length > 40 && t.description.includes('/'), `${t.name}: descripción corta o sin inglés`);
  }
});
await paso('reelkit_listar_estilos devuelve limpio, viral y animado', async () => {
  const r = await c.herramienta('reelkit_listar_estilos');
  assert.ok(!r.isError, textoDe(r));
  for (const e of ['limpio', 'viral', 'animado']) assert.ok(textoDe(r).includes(e), `falta ${e}`);
});
await paso('reelkit_estado sin proyecto activo da un error claro', async () => {
  const r = await c.herramienta('reelkit_estado');
  assert.equal(r.isError, true);
  assert.match(textoDe(r), /No hay proyecto activo/);
});
await paso('reelkit_listar_escenas lista escenas del registro', async () => {
  const r = await c.herramienta('reelkit_listar_escenas');
  assert.ok(!r.isError, textoDe(r));
  assert.match(textoDe(r), /Escenas \(\d+\)/);
});
await paso('reelkit_listar_efectos no falla aunque falten carpetas', async () => {
  const r = await c.herramienta('reelkit_listar_efectos');
  assert.ok(!r.isError, textoDe(r));
  assert.match(textoDe(r), /Órdenes/);
});
await paso('herramienta desconocida → error JSON-RPC -32602', async () => {
  const r = await c.pedir('tools/call', { name: 'no_existe', arguments: {} });
  assert.equal(r.error?.code, -32602);
});
await paso('orden inválida se rechaza antes de llegar al motor', async () => {
  const { normalizarOrden, aBase, aFinal } = await import('./servidor.mjs');
  assert.throws(() => normalizarOrden({ tipo: 'volar' }), /desconocido/);
  assert.throws(() => normalizarOrden({ tipo: 'zoom' }), /necesita "t"/);
  assert.throws(() => normalizarOrden({ tipo: 'zoom', t: 99 }, 20), /fuera del vídeo/);
  assert.equal(normalizarOrden({ tipo: 'zoom', t: '0:12' }).t, 12);
  assert.equal(normalizarOrden({ tipo: 'zoom', t: '12,5' }).t, 12.5);
  const tramos = [{ desde: 0, hasta: 5 }, { desde: 8, hasta: 10 }];
  assert.equal(aFinal(9, tramos), 6);
  assert.equal(aFinal(6, tramos), null);
  assert.equal(aBase(6, tramos), 9);
});

if (!hayFfmpeg()) {
  console.log('\n2. Flujo completo: SALTADO (no hay ffmpeg en el PATH)');
} else {
  console.log(`\n2. Flujo completo con el motor ${REAL ? 'REAL' : 'de mentira (panel/stub-motor.mjs)'}`);
  const iv = process.argv.indexOf('--video');
  const video = iv > 0 ? process.argv[iv + 1] : join(HOME, 'prueba.mp4');
  if (iv < 0) spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=720x1280:d=8:r=30', '-f', 'lavfi', '-i', 'sine=f=300:d=8',
    '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', video], { windowsHide: true });
  let id = null;
  await paso('crear proyecto → activo + aviso al panel', async () => {
    const r = await c.herramienta('reelkit_crear_proyecto', { videos: [video], nombre: 'Prueba', guion: 'Hoy te enseño a editar un reel gratis en tu ordenador. Guárdalo para luego.' });
    assert.ok(!r.isError, textoDe(r));
    id = textoDe(r).match(/Proyecto creado: (\S+)/)?.[1];
    assert.ok(id);
    assert.equal(JSON.parse(readFileSync(join(HOME, 'activo.json'), 'utf8')).id, id);
    assert.ok(await hasta(() => panel.avisos.some((a) => a.tipo === 'proyecto' && a.proyecto === id)), 'el panel no recibió el aviso');
  });
  await paso('procesar con progreso (notifications/progress y avisos al panel)', async () => {
    const r = await hastaQueAcabe(c, await c.herramienta('reelkit_procesar', {}, 120000));
    assert.ok(!r.isError, textoDe(r));
    assert.ok(c.notificaciones.some((n) => n.method === 'notifications/progress'), 'sin notifications/progress');
    assert.ok(panel.avisos.some((a) => a.tipo === 'progreso'), 'sin avisos de progreso al panel');
  });
  await paso('fotograma de la vista previa de un estilo (PNG)', async () => {
    const r = await c.herramienta('reelkit_fotograma', { estilo: 'viral', segundos: [1, '0:02'] });
    assert.ok(!r.isError, textoDe(r));
    const imgs = r.content.filter((x) => x.type === 'image');
    assert.equal(imgs.length, 2);
    assert.equal(imgs[0].mimeType, 'image/png');
    assert.ok(Buffer.from(imgs[0].data, 'base64').subarray(1, 4).toString() === 'PNG');
  });
  await paso('elegir estilo', async () => {
    const r = await c.herramienta('reelkit_elegir_estilo', { estilo: 'viral' });
    assert.ok(!r.isError, textoDe(r));
    assert.match(textoDe(r), /Eventos \(\d+\)/);
  });
  await paso('estado con transcripción en tiempos del vídeo final', async () => {
    const r = await c.herramienta('reelkit_estado');
    assert.ok(!r.isError, textoDe(r));
    assert.match(textoDe(r), /Transcripción en tiempos del vídeo final/);
    assert.match(textoDe(r), /\[\d+\.\d\d–\d+\.\d\d\]/);
  });
  await paso('aplicar varias órdenes → aviso "plan" al panel', async () => {
    const antes = panel.avisos.length;
    const r = await c.herramienta('reelkit_aplicar_orden', { ordenes: [{ tipo: 'zoom', t: 2, params: { escala: 1.2 } }, { tipo: 'sfx', t: '0:03', sonido: 'whoosh' }, { tipo: 'cortar', desde: 5, hasta: 6 }] });
    assert.ok(!r.isError, textoDe(r));
    assert.equal((textoDe(r).match(/✓/g) || []).length, 3);
    assert.ok(await hasta(() => panel.avisos.slice(antes).some((a) => a.tipo === 'plan')), 'sin aviso plan');
  });
  await paso('orden fuera de rango → error claro y nada aplicado', async () => {
    const r = await c.herramienta('reelkit_aplicar_orden', { orden: { tipo: 'zoom', t: 500 } });
    assert.equal(r.isError, true);
    assert.match(textoDe(r), /fuera del vídeo/);
  });
  await paso('deshacer 2 y rehacer 1', async () => {
    const d = await c.herramienta('reelkit_deshacer', { pasos: 2 });
    assert.ok(!d.isError, textoDe(d));
    assert.match(textoDe(d), /2 pasos/);
    const h = await c.herramienta('reelkit_rehacer');
    assert.ok(!h.isError, textoDe(h));
  });
  await paso('fotograma de la vista previa actual (se regenera con los cambios)', async () => {
    let r = await c.herramienta('reelkit_fotograma', { segundo: 1 });
    if (/sigue en segundo plano/.test(textoDe(r))) { await hastaQueAcabe(c, r); r = await c.herramienta('reelkit_fotograma', { segundo: 1 }); }
    assert.ok(!r.isError, textoDe(r));
    assert.ok(r.content.some((x) => x.type === 'image'));
  });
  await paso('render final + aviso "render"', async () => {
    const r = await hastaQueAcabe(c, await c.herramienta('reelkit_render', {}, 120000));
    assert.ok(!r.isError, textoDe(r));
    const ruta = textoDe(r).match(/(?:Reel exportado|terminado): (.+?\.mp4)/)?.[1];
    assert.ok(ruta && existsSync(ruta), textoDe(r));
    assert.ok(await hasta(() => panel.avisos.some((a) => a.tipo === 'render')));
  });
  await paso('esperar=0 devuelve el control enseguida y el trabajo sigue', async () => {
    const t0 = Date.now();
    const r = await c.herramienta('reelkit_render', { esperar: 0 });
    assert.ok(Date.now() - t0 < 5000, 'tardó demasiado');
    assert.match(textoDe(r), /sigue en segundo plano/);
    assert.match(textoDe(await c.herramienta('reelkit_estado')), /Trabajo en curso: render/);
    await hastaQueAcabe(c, r);
  });
  await paso('listar proyectos marca el activo', async () => {
    const r = await c.herramienta('reelkit_listar_proyectos');
    assert.match(textoDe(r), new RegExp(`▶ ${id}`));
  });
}
await paso('stdout limpio: solo JSON-RPC', async () => { assert.deepEqual(c.basura, []); });
c.cerrar();

console.log('\n3. Canal (mcp/canal.mjs)');
const canal = new Cliente(join(RAIZ, 'mcp', 'canal.mjs'), ENV);
await paso('initialize declara experimental["claude/channel"] y la herramienta reply', async () => {
  const r = await canal.iniciar();
  assert.deepEqual(r.result.capabilities.experimental, { 'claude/channel': {} });
  assert.ok(!('claude/channel/permission' in r.result.capabilities.experimental));
  assert.ok(r.result.instructions.includes('reply'));
  const t = await canal.pedir('tools/list');
  assert.deepEqual(t.result.tools.map((x) => x.name), ['reply']);
});
await paso('el canal no negocia el protocolo MCP 2026-07-28 (con él Claude Code ≥ 2.1.323 no entrega los mensajes)', async () => {
  const r = await canal.pedir('initialize', { protocolVersion: '2026-07-28', capabilities: {}, clientInfo: { name: 'probar', version: '1' } });
  assert.equal(r.result.protocolVersion, '2025-06-18');
  const r2 = await canal.pedir('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'probar', version: '1' } });
  assert.equal(r2.result.protocolVersion, '2025-11-25');
});
await paso('mensaje del panel → notifications/claude/channel (sin duplicados)', async () => {
  assert.ok(await hasta(() => panel.clientesSSE.size > 0, 8000), `el canal no se conectó al SSE del panel. stderr: ${canal.stderr}`);
  panel.enviar('mensaje', { id: 'm1', texto: 'en el segundo 3 pon un zoom', proyecto: 'p-prueba' });
  panel.enviar('mensaje', { id: 'm1', texto: 'en el segundo 3 pon un zoom', proyecto: 'p-prueba' });
  panel.enviar('otro', { id: 'm2', texto: 'esto no es un mensaje' });
  assert.ok(await hasta(() => canal.notificaciones.some((n) => n.method === 'notifications/claude/channel')));
  await espera(300);
  const ns = canal.notificaciones.filter((n) => n.method === 'notifications/claude/channel');
  assert.equal(ns.length, 1);
  assert.equal(ns[0].params.content, 'en el segundo 3 pon un zoom');
  assert.deepEqual(ns[0].params.meta, { chat_id: 'm1', proyecto: 'p-prueba' });
});
await paso('reply → POST /api/claude/respuesta', async () => {
  const r = await canal.herramienta('reply', { chat_id: 'm1', text: 'Hecho: zoom en el segundo 3.' });
  assert.ok(!r.isError, textoDe(r));
  assert.deepEqual(panel.respuestas.at(-1), { chat_id: 'm1', texto: 'Hecho: zoom en el segundo 3.' });
});
await paso('stdout del canal limpio', async () => { assert.deepEqual(canal.basura, []); });
canal.cerrar();

console.log('\n4. Plugin');
await paso('copias del plugin al día (mcp/empaquetar-plugin.mjs)', async () => { assert.deepEqual(comprobarCopias(), []); });
await paso('el lanzador del plugin encuentra el repo y arranca el servidor', async () => {
  const l = new Cliente(join(RAIZ, 'plugin', 'servidor', 'lanzador.mjs'), { ...ENV, REELKIT_STUB: '1' });
  const r = await l.iniciar();
  assert.equal(r.result.serverInfo.name, 'reelkit');
  const t = await l.pedir('tools/list');
  assert.ok(t.result.tools.length >= 14, `solo ${t.result.tools.length} herramientas`);
  l.cerrar();
});
await paso('sin instalación, el lanzador explica cómo instalar', async () => {
  const otra = mkdtempSync(join(tmpdir(), 'reelkit-vacio-'));
  const p = spawn(process.execPath, [join(RAIZ, 'plugin', 'servidor', 'lanzador.mjs')], { cwd: otra, env: { ...process.env, REELKIT_HOME: otra, CLAUDE_PLUGIN_ROOT: join(otra, 'x', 'y'), REELKIT_DIR: '' }, windowsHide: true });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'p', version: '1' } } }) + '\n');
  p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'reelkit_estado', arguments: {} } }) + '\n');
  assert.ok(await hasta(() => out.split('\n').filter(Boolean).length >= 2, 8000), `sin respuesta: ${out}`);
  p.stdin.end(); p.kill();
  const r2 = JSON.parse(out.split('\n').filter(Boolean)[1]);
  assert.match(r2.result.content[0].text, /no está instalado/);
  try { rmSync(otra, { recursive: true, force: true }); } catch { /* Windows: carpeta aún en uso */ }
});

panel.cerrar();
await espera(500);
try { rmSync(HOME, { recursive: true, force: true }); } catch { /* Windows puede tener archivos abiertos */ }
console.log(`\n${pasos - fallos}/${pasos} pasos bien${fallos ? ` · ${fallos} FALLOS` : ''}`);
process.exit(fallos ? 1 : 0);
