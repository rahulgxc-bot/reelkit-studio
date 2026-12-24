// Recorrido por MCP con el MOTOR REAL, como lo haría Claude Code: mcp/servidor.mjs por stdio, y el panel REAL
// abierto escuchando (/api/eventos), para comprobar que se entera en directo de cada cambio (/api/notificar).
//
//   1. Arranca el panel:  REELKIT_HOME=<carpeta> REELKIT_PUERTO=4790 node panel/server.mjs
//   2. REELKIT_HOME=<la misma> REELKIT_PUERTO=4790 node pruebas/e2e-mcp.mjs [video.mp4 ...]
import { spawn } from 'node:child_process';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import http from 'node:http';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PUERTO = process.env.REELKIT_PUERTO || '4790';
const URL_PANEL = `http://127.0.0.1:${PUERTO}`;
const VIDEOS = (process.argv.slice(2).length ? process.argv.slice(2) : [join(RAIZ, 'pruebas-locales', 'prueba-1.mp4')]).map((v) => resolve(v));
if (!process.env.REELKIT_HOME) { console.error('Pon REELKIT_HOME (el mismo que el del panel).'); process.exit(1); }
for (const v of VIDEOS) if (!existsSync(v)) { console.error(`No existe ${v}`); process.exit(1); }

const fallos = [];
const ok = (c, m) => { console.log(`${c ? '  ✓' : '  ✗'} ${m}`); if (!c) fallos.push(m); };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const seg = (ms) => `${(ms / 1000).toFixed(1)} s`;

// ---- avisos que recibe el panel (SSE general) ----
const avisos = [];
const sse = http.get(`${URL_PANEL}/api/eventos`, { headers: { accept: 'text/event-stream' } }, (res) => {
  let buf = ''; res.setEncoding('utf8');
  res.on('data', (d) => {
    buf += d; let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const b = buf.slice(0, i); buf = buf.slice(i + 2);
      const ev = b.match(/^event: (.+)$/m)?.[1];
      const l = b.split('\n').find((x) => x.startsWith('data:'));
      if (ev && l) { try { avisos.push({ ev, d: JSON.parse(l.slice(5)), t: Date.now() }); } catch { /* */ } }
    }
  });
});
sse.on('error', (e) => { console.error(`No llego al panel en ${URL_PANEL}: ${e.message}`); process.exit(1); });
const avisoDe = async (tipo, desde, ms = 8000) => {
  const fin = Date.now() + ms;
  while (Date.now() < fin) {
    const a = avisos.find((x) => x.t >= desde && JSON.stringify(x.d).includes(`"tipo":"${tipo}"`));
    if (a) return a;
    await esperar(100);
  }
  return null;
};

// ---- cliente MCP ----
const p = spawn(process.execPath, [join(RAIZ, 'mcp', 'servidor.mjs')], { env: { ...process.env, REELKIT_PUERTO: PUERTO }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
let nId = 0; const pend = new Map(); let basura = 0; let stderr = '';
let buf = ''; p.stdout.setEncoding('utf8');
p.stdout.on('data', (d) => {
  buf += d; let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!l) continue;
    let m; try { m = JSON.parse(l); } catch { basura++; continue; }
    if (m.id !== undefined && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  }
});
p.stderr.on('data', (d) => { stderr += d; });
const pedir = (method, params = {}, ms = 30 * 60000) => new Promise((res, rej) => {
  const id = ++nId;
  const t = setTimeout(() => rej(new Error(`sin respuesta a ${method}`)), ms);
  pend.set(id, (m) => { clearTimeout(t); res(m); });
  p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
});
const texto = (r) => (r.result?.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
async function herr(name, args = {}) {
  const r = await pedir('tools/call', { name, arguments: args });
  if (r.error) throw new Error(JSON.stringify(r.error));
  return r.result;
}
// Las herramientas largas devuelven el control a los ~50 s: se espera con reelkit_estado.
async function hastaQueAcabe(r) {
  const tx = (r.content || []).map((c) => c.text || '').join('\n');
  if (!/sigue en segundo plano/.test(tx)) return r;
  for (;;) {
    await esperar(4000);
    const e = (await herr('reelkit_estado')).content.map((c) => c.text || '').join('\n');
    if (!/Trabajo en curso/.test(e)) return { content: [{ type: 'text', text: e }], isError: /falló/.test(e) };
  }
}

try {
  await pedir('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e-mcp', version: '1' } });
  p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

  let t = Date.now();
  let r = await herr('reelkit_crear_proyecto', { videos: VIDEOS });
  const id = texto({ result: r }).match(/[a-z0-9-]+-\d{6}-[0-9a-f]{4}/)?.[0];
  ok(!!id && !r.isError, `crear proyecto (${VIDEOS.length} vídeo/s) → ${id}`);
  ok(!!(await avisoDe('activo', t)) || !!(await avisoDe('proyecto', t, 100)), 'el panel se entera del proyecto nuevo');

  t = Date.now();
  r = await hastaQueAcabe(await herr('reelkit_procesar', { proyecto: id }));
  ok(!r.isError, `procesar en ${seg(Date.now() - t)}`);
  if (r.isError) throw new Error(texto({ result: r }));
  ok(!!(await avisoDe('progreso', t, 100)), 'el panel recibe el progreso de procesar');

  t = Date.now();
  r = await herr('reelkit_elegir_estilo', { proyecto: id, estilo: 'animado' });
  ok(!r.isError && !!(await avisoDe('estilo', t)), 'elegir estilo animado → aviso al panel');

  const est0 = texto({ result: await herr('reelkit_estado', { proyecto: id }) });
  const ordenes = [
    { tipo: 'zoom', t: 2, dur: 0.6, params: { escala: 1.2 } },
    { tipo: 'sfx', t: 4, sonido: 'whoosh' },
    { tipo: 'efecto', t: 6, nombre: 'palabra-gigante', params: { texto: 'GRATIS' } },
    { tipo: 'subtitulos', params: { posicionY: 0.6 } },
    { tipo: 'volumen', pista: 'musica', db: -3 },
  ];
  for (const o of ordenes) {
    t = Date.now();
    r = await herr('reelkit_aplicar_orden', { proyecto: id, orden: o });
    const a = await avisoDe('plan', t);
    ok(!r.isError && !!a, `orden ${o.tipo}: ${texto({ result: r }).split('\n')[0].slice(0, 90)} · aviso al panel en ${a ? a.t - t : '—'} ms`);
  }
  const est1 = texto({ result: await herr('reelkit_estado', { proyecto: id }) });
  ok(est1 !== est0, 'el estado cambia tras las órdenes');
  t = Date.now();
  r = await herr('reelkit_deshacer', { proyecto: id });
  ok(!r.isError && !!(await avisoDe('plan', t)), 'deshacer → aviso');
  r = await herr('reelkit_rehacer', { proyecto: id });
  ok(!r.isError, 'rehacer');

  t = Date.now();
  r = await herr('reelkit_fotograma', { proyecto: id, segundo: 6.2 });
  const img = (r.content || []).find((c) => c.type === 'image');
  ok(!r.isError && !!img, `fotograma del segundo 6,2 (previa) en ${seg(Date.now() - t)}: ${img ? `${Math.round(img.data.length * 0.75 / 1024)} KB` : texto({ result: r }).slice(0, 200)}`);

  t = Date.now();
  r = await hastaQueAcabe(await herr('reelkit_render', { proyecto: id }));
  const rutaFinal = texto({ result: r }).match(/[A-Z]:[^\s]+final\.mp4|\/[^\s]+final\.mp4/)?.[0];
  ok(!r.isError, `render final en ${seg(Date.now() - t)} → ${rutaFinal || texto({ result: r }).slice(0, 200)}`);
  ok(!!(await avisoDe('render', t, 3000)), 'el panel se entera del render');
  r = await herr('reelkit_fotograma', { proyecto: id, segundo: 6.2, fuente: 'final' });
  ok(!r.isError && (r.content || []).some((c) => c.type === 'image'), 'fotograma del final');
  ok(basura === 0, `stdout del servidor MCP limpio (${basura} líneas que no son JSON)`);
} catch (e) {
  console.error('❌', e.stack || e.message);
  fallos.push(e.message);
  console.error(stderr.slice(-2000));
} finally {
  console.log(`\nAvisos recibidos por el panel: ${avisos.length} (${[...new Set(avisos.map((a) => a.d?.aviso?.tipo || a.d?.tipo || a.ev))].join(', ')})`);
  console.log(fallos.length ? `\n${fallos.length} FALLO(S):\n - ${fallos.join('\n - ')}` : '\nTODO BIEN');
  sse.destroy(); p.stdin.end(); setTimeout(() => p.kill(), 1500);
  process.exitCode = fallos.length ? 1 : 0;
}
