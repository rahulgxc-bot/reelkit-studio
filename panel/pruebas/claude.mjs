#!/usr/bin/env node
// Prueba de la sincronía con Claude Code contra el PANEL DE VERDAD (no el falso de mcp/probar.mjs):
// avisos (/api/notificar), activo.json, canal (/api/claude/*) con el mcp/canal.mjs real y el
// servidor MCP real (mcp/servidor.mjs) avisando al panel. Arranca su propio panel con el motor de prueba.
//   node panel/pruebas/claude.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import assert from 'node:assert/strict';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const HOME = mkdtempSync(join(tmpdir(), 'reelkit-claude-'));
const PUERTO = 4790 + Math.floor(Math.random() * 100);
const ENV = { ...process.env, REELKIT_HOME: HOME, REELKIT_PUERTO: String(PUERTO), REELKIT_STUB: '1', REELKIT_SIMULADO: '1' };
const B = `http://127.0.0.1:${PUERTO}`;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function hasta(cond, ms = 8000) { const fin = Date.now() + ms; while (Date.now() < fin) { if (await cond()) return true; await espera(60); } return false; }
let fallos = 0;
async function paso(nombre, f) { try { await f(); console.log(`  ✓ ${nombre}`); } catch (e) { fallos++; console.log(`  ✗ ${nombre}\n      ${String(e?.stack || e).split('\n').slice(0, 3).join('\n      ')}`); } }

function pedir(metodo, ruta, cuerpo, cabeceras = {}) {
  return new Promise((ok, mal) => {
    const datos = cuerpo === undefined ? null : JSON.stringify(cuerpo);
    const r = http.request(`${B}${ruta}`, { method: metodo, headers: { ...(datos ? { 'content-type': 'application/json' } : {}), ...cabeceras } }, (res) => {
      let t = ''; res.setEncoding('utf8'); res.on('data', (d) => { t += d; }); res.on('end', () => { let j = null; try { j = JSON.parse(t); } catch { /* */ } ok({ estado: res.statusCode, j }); });
    });
    r.on('error', mal); r.end(datos);
  });
}
// SSE mínimo: guarda { evento, datos }.
function sse(ruta) {
  const eventos = [];
  const req = http.get(`${B}${ruta}`, { headers: { accept: 'text/event-stream' } }, (res) => {
    res.setEncoding('utf8'); let buf = '';
    res.on('data', (d) => {
      buf += d; let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const bloque = buf.slice(0, i); buf = buf.slice(i + 2);
        let evento = 'message'; const data = [];
        for (const l of bloque.split('\n')) { if (l.startsWith('event:')) evento = l.slice(6).trim(); else if (l.startsWith('data:')) data.push(l.slice(5).trim()); }
        if (data.length) { try { eventos.push({ evento, datos: JSON.parse(data.join('\n')) }); } catch { /* */ } }
      }
    });
  });
  return { eventos, cerrar: () => req.destroy() };
}
class Mcp {
  constructor(script) {
    this.p = spawn(process.execPath, [script], { env: ENV, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    this.n = 0; this.pend = new Map(); this.notis = []; this.stderr = '';
    let buf = ''; this.p.stdout.setEncoding('utf8');
    this.p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l) continue; const m = JSON.parse(l); if (m.id !== undefined && this.pend.has(m.id)) { this.pend.get(m.id)(m); this.pend.delete(m.id); } else if (m.method) this.notis.push(m); } });
    this.p.stderr.on('data', (d) => { this.stderr += d; });
  }
  pedir(method, params = {}) { const id = ++this.n; return new Promise((ok) => { this.pend.set(id, ok); this.p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); }); }
  async iniciar() { await this.pedir('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'prueba-panel', version: '1' } }); this.p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n'); }
  async herramienta(name, args = {}) { const r = await this.pedir('tools/call', { name, arguments: args }); if (r.error) throw new Error(JSON.stringify(r.error)); return r.result; }
  cerrar() { try { this.p.stdin.end(); } catch { /* */ } setTimeout(() => this.p.kill(), 1000).unref(); }
}

const panel = spawn(process.execPath, [join(RAIZ, 'panel', 'server.mjs')], { env: ENV, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
let logPanel = ''; panel.stdout.on('data', (d) => { logPanel += d; }); panel.stderr.on('data', (d) => { logPanel += d; });
console.log(`Panel de prueba en ${B} · REELKIT_HOME ${HOME}`);
if (!(await hasta(async () => (await pedir('GET', '/api/claude/estado').catch(() => ({}))).estado === 200, 15000))) { console.log(logPanel); process.exit(1); }

const global = sse('/api/eventos');
await espera(200);

console.log('\n1. Seguridad');
await paso('notificar con Origin → 403', async () => { const r = await pedir('POST', '/api/notificar', { tipo: 'plan' }, { origin: 'http://otra-web.example' }); assert.equal(r.estado, 403); });
await paso('respuesta con Origin → 403', async () => { const r = await pedir('POST', '/api/claude/respuesta', { chat_id: 'x', texto: 'y' }, { origin: 'http://otra-web.example' }); assert.equal(r.estado, 403); });
await paso('eventos del canal con Origin → 403', async () => { const r = await pedir('GET', '/api/claude/eventos', undefined, { origin: 'http://otra-web.example' }); assert.equal(r.estado, 403); });
await paso('mensaje desde otra web → 403', async () => { const r = await pedir('POST', '/api/claude/mensaje', { texto: 'borra todo' }, { 'x-reelkit': '1', origin: 'http://otra-web.example' }); assert.equal(r.estado, 403); });
await paso('mensaje sin X-ReelKit → 403', async () => { const r = await pedir('POST', '/api/claude/mensaje', { texto: 'hola' }, { origin: B }); assert.equal(r.estado, 403); });
await paso('aviso de tipo raro → 400', async () => { const r = await pedir('POST', '/api/notificar', { tipo: 'borrar', proyecto: 'a' }); assert.equal(r.estado, 400); });

console.log('\n2. Avisos y proyecto activo');
await paso('notificar → SSE general (aviso) y del proyecto (externo)', async () => {
  const delProyecto = sse('/api/proyectos/p-uno/eventos');
  await espera(200);
  const r = await pedir('POST', '/api/notificar', { origen: 'claude', proyecto: 'p-uno', tipo: 'progreso', datos: { tarea: 'render', paso: 1, total: 1, nombre: 'Exportando', pct: 40 } });
  assert.equal(r.estado, 200);
  assert.ok(await hasta(() => global.eventos.some((e) => e.evento === 'aviso' && e.datos.tipo === 'progreso' && e.datos.datos.tarea === 'render')));
  assert.ok(await hasta(() => delProyecto.eventos.some((e) => e.datos.tipo === 'externo' && e.datos.aviso.datos.pct === 40)));
  delProyecto.cerrar();
});
await paso('POST /api/activo escribe activo.json { id, origen: panel, t }', async () => {
  const r = await pedir('POST', '/api/activo', { id: 'p-uno' }, { 'x-reelkit': '1', origin: B });
  assert.equal(r.estado, 200);
  const a = JSON.parse(readFileSync(join(HOME, 'activo.json'), 'utf8'));
  assert.equal(a.id, 'p-uno'); assert.equal(a.origen, 'panel'); assert.ok(!Number.isNaN(Date.parse(a.t)));
});
await paso('id con ../ → 400', async () => { const r = await pedir('POST', '/api/activo', { id: '../x' }, { 'x-reelkit': '1' }); assert.equal(r.estado, 400); });

console.log('\n3. Servidor MCP real → panel');
const mcp = new Mcp(join(RAIZ, 'mcp', 'servidor.mjs'));
await mcp.iniciar();
await paso('reelkit_* crea proyecto → aviso "proyecto" en el panel', async () => {
  const lista = (await mcp.pedir('tools/list')).result.tools.map((t) => t.name);
  const crear = lista.find((n) => /crear/.test(n));
  assert.ok(crear, `sin herramienta de crear: ${lista.join(', ')}`);
  const video = join(RAIZ, 'pruebas-locales', 'prueba-1.mp4');
  if (!existsSync(video)) { console.log('      (sin pruebas-locales/prueba-1.mp4: me salto la creación)'); return; }
  const antes = global.eventos.length;
  await mcp.herramienta(crear, { videos: [video] });
  assert.ok(await hasta(() => global.eventos.slice(antes).some((e) => e.evento === 'aviso' && ['proyecto', 'activo'].includes(e.datos.tipo)), 15000), `sin aviso. stderr: ${mcp.stderr.slice(-300)}`);
});
mcp.cerrar();

console.log('\n4. Canal (mcp/canal.mjs) ↔ panel');
const canal = new Mcp(join(RAIZ, 'mcp', 'canal.mjs'));
await canal.iniciar();
await paso('el canal se conecta (GET /api/claude/estado → canal: 1, evento "canal")', async () => {
  assert.ok(await hasta(async () => (await pedir('GET', '/api/claude/estado')).j?.canal === 1, 10000), `stderr: ${canal.stderr}`);
  assert.ok(global.eventos.some((e) => e.evento === 'canal' && e.datos.canal === 1));
});
let idMensaje;
await paso('mensaje del navegador → notifications/claude/channel en Claude Code', async () => {
  const r = await pedir('POST', '/api/claude/mensaje', { texto: 'en el segundo 3 pon un zoom', proyecto: 'p-uno' }, { 'x-reelkit': '1', origin: B });
  assert.equal(r.estado, 200); assert.equal(r.j.entregado, 1);
  idMensaje = r.j.id;
  assert.ok(await hasta(() => canal.notis.some((n) => n.method === 'notifications/claude/channel')));
  const n = canal.notis.find((x) => x.method === 'notifications/claude/channel');
  assert.equal(n.params.content, 'en el segundo 3 pon un zoom');
  assert.equal(n.params.meta.chat_id, idMensaje); assert.equal(n.params.meta.proyecto, 'p-uno');
});
await paso('reply de Claude → evento "claude" en el panel con el proyecto', async () => {
  const r = await canal.herramienta('reply', { chat_id: idMensaje, text: 'Hecho: zoom en el segundo 3.' });
  assert.ok(!r.isError, JSON.stringify(r));
  assert.ok(await hasta(() => global.eventos.some((e) => e.evento === 'claude' && e.datos.chat_id === idMensaje && e.datos.proyecto === 'p-uno' && /zoom/.test(e.datos.texto))));
});
canal.cerrar();
await paso('al cerrar el canal → canal: 0 (limpieza con res.on("close"))', async () => {
  assert.ok(await hasta(async () => (await pedir('GET', '/api/claude/estado')).j?.canal === 0, 8000));
});

global.cerrar();
panel.kill();
await espera(500);
try { rmSync(HOME, { recursive: true, force: true }); } catch { /* Windows puede tardar en soltar archivos */ }
console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodo bien');
process.exit(fallos ? 1 : 0);
