// Recorrido de principio a fin por el panel con el MOTOR REAL (sin stub), con tiempos y comprobaciones.
// No es un test de `node --test` (tarda minutos y necesita Whisper, ffmpeg y Chrome): se lanza a mano.
//
//   1. Arranca el panel:  REELKIT_HOME=<carpeta> REELKIT_PUERTO=4790 node panel/server.mjs
//   2. node pruebas/e2e-panel.mjs [video.mp4]      (REELKIT_URL, REELKIT_CAPTURAS, REELKIT_ESTILO)
//
// Comprueba: bienvenida, subida, procesar (tiempo de cada paso), elegir estilo, 8 órdenes de texto (cada una
// tiene que cambiar el plan Y la vista previa), deshacer/rehacer, exportar y descargar (1080x1920, −14 LUFS).
import puppeteer from 'puppeteer-core';
import { mkdirSync, existsSync, createWriteStream, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import { buscarNavegador } from '../motor/lib/navegador.mjs';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const URL_PANEL = process.env.REELKIT_URL || 'http://127.0.0.1:4790';
const CAPTURAS = resolve(process.env.REELKIT_CAPTURAS || join(RAIZ, 'pruebas-locales', 'qa', 'capturas'));
const VIDEO = resolve(process.argv[2] || join(RAIZ, 'pruebas-locales', 'prueba-1.mp4'));
const ESTILO = process.env.REELKIT_ESTILO || 'viral';
mkdirSync(CAPTURAS, { recursive: true });
if (!existsSync(VIDEO)) { console.error(`No existe el vídeo: ${VIDEO}`); process.exit(1); }

const fallos = [];
const tiempos = {};
const ok = (cond, msg) => { console.log(`${cond ? '  ✓' : '  ✗'} ${msg}`); if (!cond) fallos.push(msg); };
const seg = (ms) => `${(ms / 1000).toFixed(1)} s`;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function api(metodo, ruta, cuerpo) {
  return new Promise((res, rej) => {
    const datos = cuerpo === undefined ? null : JSON.stringify(cuerpo);
    const r = http.request(`${URL_PANEL}${ruta}`, { method: metodo, headers: { 'x-reelkit': '1', ...(datos ? { 'content-type': 'application/json' } : {}) } }, (x) => {
      let t = ''; x.on('data', (d) => { t += d; }); x.on('end', () => { try { res(JSON.parse(t)); } catch { res(t); } });
    });
    r.on('error', rej); r.end(datos);
  });
}
function descargar(ruta, destino) {
  return new Promise((res, rej) => http.get(`${URL_PANEL}${ruta}`, (x) => {
    if (x.statusCode !== 200) { rej(new Error(`HTTP ${x.statusCode}`)); x.resume(); return; }
    const f = createWriteStream(destino); x.pipe(f); f.on('finish', () => res({ cabeceras: x.headers }));
  }).on('error', rej));
}
// Eventos SSE del proyecto, con la hora: así se mide cada paso de procesar.
function escucharSse(id, alEvento) {
  const req = http.get(`${URL_PANEL}/api/proyectos/${id}/eventos`, { headers: { accept: 'text/event-stream' } }, (res) => {
    let buf = ''; res.setEncoding('utf8');
    res.on('data', (d) => {
      buf += d; let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const b = buf.slice(0, i); buf = buf.slice(i + 2);
        const l = b.split('\n').find((x) => x.startsWith('data:'));
        if (l) { try { alEvento(JSON.parse(l.slice(5))); } catch { /* */ } }
      }
    });
  });
  req.on('error', () => {});
  return () => req.destroy();
}

const nav = buscarNavegador();
if (!nav) { console.error('No encuentro Chrome ni Edge.'); process.exit(1); }
const browser = await puppeteer.launch({
  executablePath: nav.ruta, headless: true,
  args: ['--autoplay-policy=no-user-gesture-required', '--window-size=1440,900'],
  defaultViewport: { width: 1440, height: 900 },
  protocolTimeout: 30 * 60 * 1000, // procesar y exportar con el motor real tardan minutos
});
const page = await browser.newPage();
page.setDefaultTimeout(60000);
const errores = [];
page.on('console', (m) => { if (m.type() === 'error') errores.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errores.push(`pageerror: ${e.message}`));
let n = 0;
const captura = async (nombre) => { await esperar(300); await page.screenshot({ path: join(CAPTURAS, `${String(++n).padStart(2, '0')}-${nombre}.png`) }); };
const clicTexto = async (selector, texto) => {
  const hecho = await page.evaluate((sel, txt) => {
    const el = [...document.querySelectorAll(sel)].find((e) => e.textContent.trim().includes(txt) && !e.disabled);
    if (el) el.click();
    return !!el;
  }, selector, texto);
  if (!hecho) throw new Error(`No encuentro ${selector} con «${texto}»`);
};
// Espera con sondeo desde Node (sin waitForFunction largo: no deja una llamada CDP colgada minutos).
async function hasta(fn, { timeout = 60000, cada = 500, que = 'condición' } = {}) {
  const t0 = Date.now();
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() - t0 > timeout) throw new Error(`Tiempo agotado esperando: ${que}`);
    await esperar(cada);
  }
}
const srcVideo = () => page.evaluate(() => document.querySelector('.reproductor video')?.getAttribute('src') || '');
const planDe = async () => (await api('GET', `/api/proyectos/${id}`)).plan;
const veloActivo = () => page.evaluate(() => !!document.querySelector('.velo.si'));

let id = process.env.REELKIT_PROYECTO || null;
let t = Date.now();
try {
  if (id) {
    await page.goto(`${URL_PANEL}/#/editor/${id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.editor .linea-tiempo .bloque', { timeout: 60000 });
    await hasta(async () => !(await veloActivo()) && (await srcVideo()), { timeout: 120000, que: 'previa en el editor' });
  } else {
  // 1. Bienvenida
  t = Date.now();
  await page.goto(`${URL_PANEL}/#/bienvenida`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.check', { timeout: 60000 });
  await hasta(() => page.evaluate(() => !document.querySelector('.check .girando, .check.comprobando')), { timeout: 60000, que: 'doctor' });
  tiempos.doctor = Date.now() - t;
  await captura('bienvenida');
  const checks = await page.$$eval('.check', (els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
  console.log('Bienvenida:', checks.length, 'comprobaciones');
  await clicTexto('button', 'Seguir');
  for (let k = 0; k < 3; k++) { await page.waitForSelector('.clave-tarjeta'); await clicTexto('button', 'Ahora no'); await esperar(300); }
  await page.waitForSelector('.gustos');
  await clicTexto('button', 'Empezar a editar');

  // 2. Subir
  await page.waitForSelector('.zona');
  t = Date.now();
  await (await page.$('input[type=file]')).uploadFile(VIDEO);
  await page.waitForFunction(() => document.querySelector('.clip .info small.ok'), { timeout: 300000 });
  tiempos.subir = Date.now() - t;
  ok(true, `subida en ${seg(tiempos.subir)} (${(statSync(VIDEO).size / 1048576).toFixed(1)} MB)`);
  await captura('subido');
  await clicTexto('button', 'Editar vídeo');

  // 3. Procesar
  t = Date.now();
  id = await hasta(() => page.evaluate(() => (location.hash.match(/#\/procesando\/([^/?]+)/) || [])[1]), { timeout: 30000, que: 'id del proyecto' });
  console.log('Proyecto:', id);
  const pasos = {};
  let previas = 0;
  const cortarSse = escucharSse(id, (ev) => {
    const d = ev.progreso || ev.datos || ev;
    if (d && d.paso && !pasos[d.paso]) { pasos[d.paso] = Date.now() - t; console.log(`    paso ${d.paso}/${d.total} «${d.nombre}» a los ${seg(pasos[d.paso])}`); }
    if (d && d.previa) { previas++; console.log(`    previa ${d.previa.estilo} lista a los ${seg(Date.now() - t)}`); }
  });
  await esperar(2500);
  await captura('procesando');
  await hasta(() => page.$('.estilos-grid'), { timeout: 30 * 60000, cada: 2000, que: 'cuadrícula de estilos' });
  tiempos.procesar = Date.now() - t;
  cortarSse();
  const pj = await api('GET', `/api/proyectos/${id}`);
  console.log('  tiempos del motor:', JSON.stringify(pj.proyecto?.tiempos || {}));
  tiempos.pasos = pasos;
  ok(true, `procesar en ${seg(tiempos.procesar)}`);
  await hasta(() => page.evaluate(() => [...document.querySelectorAll('.video-estilo video')].length >= 3 && [...document.querySelectorAll('.video-estilo video')].every((v) => v.readyState >= 2)), { timeout: 60000, que: 'las 3 previas cargadas' }).catch(() => ok(false, 'las 3 previas se cargan en la cuadrícula'));
  await captura('estilos');

  // 4. Elegir estilo
  const idx = { limpio: 1, viral: 2, animado: 3 }[ESTILO] || 2;
  await clicTexto(`.estilo:nth-child(${idx}) button`, 'Elegir');
  await page.waitForSelector('.editor .linea-tiempo .bloque', { timeout: 60000 });
  await hasta(async () => !(await veloActivo()) && (await srcVideo()), { timeout: 120000, que: 'previa en el editor' });
  const p0 = await api('GET', `/api/proyectos/${id}`);
  ok(p0.proyecto?.estilo === ESTILO, `estilo elegido: ${ESTILO}`);
  await captura('editor');

  // 5. Órdenes de texto
  const ordenes = [
    ['zoom', 'en el segundo 3 pon un zoom', (a, b) => b.eventos.filter((e) => e.tipo === 'zoom').length > a.eventos.filter((e) => e.tipo === 'zoom').length],
    ['corte', 'corta del 8 al 10', (a, b) => b.duracion < a.duracion - 1.5],
    ['sfx', 'pon un whoosh en el segundo 5', (a, b) => b.eventos.filter((e) => e.tipo === 'sfx').length > a.eventos.filter((e) => e.tipo === 'sfx').length],
    ['volumen', 'sube la música', (a, b) => JSON.stringify(a.audio) !== JSON.stringify(b.audio)],
    ['palabra gigante', 'pon "gratis" en gigante en el 6', (a, b) => b.eventos.some((e) => e.tipo === 'palabra-gigante' && /gratis/i.test(JSON.stringify(e.params))) && b.eventos.length > a.eventos.length],
    ['escena', 'pon una escena de crecimiento en el segundo 12', (a, b) => b.eventos.filter((e) => e.tipo === 'escena').length > a.eventos.filter((e) => e.tipo === 'escena').length],
    ['subtítulos arriba', 'sube los subtítulos', (a, b) => (b.subtitulos.posicionY ?? 0.7) < (a.subtitulos.posicionY ?? 0.7)],
    ['quitar último', 'quita el último efecto', (a, b) => b.eventos.length === a.eventos.length - 1],
  ];
  tiempos.ordenes = {};
  for (const [nombre, texto, cambia] of ordenes) {
    const antes = await planDe();
    const srcAntes = await srcVideo();
    const nMsg = await page.$$eval('.mensajes > *', (els) => els.length);
    const t1 = Date.now();
    await page.click('.caja-texto textarea');
    await page.type('.caja-texto textarea', texto);
    await page.keyboard.press('Enter');
    await hasta(() => page.evaluate((a) => document.querySelectorAll('.mensajes > *').length > a + 1 && !document.querySelector('.accion.pendiente'), nMsg), { timeout: 60000, que: `respuesta a «${texto}»` });
    const tPlan = Date.now() - t1;
    await esperar(600);
    await hasta(async () => !(await veloActivo()), { timeout: 300000, que: `previa tras «${texto}»` });
    const srcDespues = await srcVideo();
    const tTotal = Date.now() - t1;
    const despues = await planDe();
    const ultimo = await page.$eval('.mensajes > :last-child', (e) => e.innerText.replace(/\s+/g, ' ').trim()).catch(() => '');
    ok(cambia(antes, despues), `${nombre}: «${texto}» cambia el plan → «${ultimo.slice(0, 90)}»`);
    ok(srcDespues && srcDespues !== srcAntes, `${nombre}: la vista previa se renueva (${seg(tTotal)}; plan en ${seg(tPlan)})`);
    tiempos.ordenes[nombre] = tTotal;
  }
  await captura('editor-ordenes');
  }

  // 6. Deshacer y rehacer (Ctrl+Z / Ctrl+Mayús+Z)
  const version = async () => (await api('GET', `/api/proyectos/${id}`)).proyecto?.version;
  const vAntes = await version();
  const planAntes = JSON.stringify(await planDe());
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.down('Control'); await page.keyboard.press('KeyZ'); await page.keyboard.up('Control');
  await hasta(async () => (await version()) === vAntes - 1, { timeout: 20000, que: 'deshacer' });
  ok(JSON.stringify(await planDe()) !== planAntes, `deshacer: versión ${vAntes} → ${vAntes - 1} y el plan vuelve atrás`);
  await hasta(async () => !(await veloActivo()), { timeout: 300000, que: 'previa tras deshacer' });
  await page.keyboard.down('Control'); await page.keyboard.down('Shift'); await page.keyboard.press('KeyZ'); await page.keyboard.up('Shift'); await page.keyboard.up('Control');
  await hasta(async () => (await version()) === vAntes, { timeout: 20000, que: 'rehacer' });
  ok(JSON.stringify(await planDe()) === planAntes, 'rehacer: el plan vuelve a ser el de antes de deshacer');
  await hasta(async () => !(await veloActivo()), { timeout: 300000, que: 'previa tras rehacer' });
  await captura('editor-rehecho');

  // 7. Exportar y descargar
  t = Date.now();
  await clicTexto('button', 'Exportar');
  await hasta(() => page.$('.dialogo'), { timeout: 60 * 60000, cada: 3000, que: 'diálogo de exportado' });
  tiempos.exportar = Date.now() - t;
  ok(true, `exportado en ${seg(tiempos.exportar)}`);
  await captura('exportado');
  const href = await page.$eval('.dialogo a[download]', (a) => a.getAttribute('href'));
  const destino = join(RAIZ, 'pruebas-locales', 'qa', `panel-${ESTILO}.mp4`);
  await descargar(href, destino);
  const pr = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height,r_frame_rate:format=duration', '-of', 'json', destino], { encoding: 'utf8' });
  const info = JSON.parse(pr.stdout || '{}');
  const v = info.streams?.find((s) => s.codec_type === 'video');
  ok(v?.width === 1080 && v?.height === 1920, `descarga ${destino}: ${v?.width}x${v?.height}, ${Number(info.format?.duration).toFixed(2)} s, audio ${info.streams?.some((s) => s.codec_type === 'audio') ? 'sí' : 'NO'}`);
  const lu = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', destino, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const I = Number(lu.match(/I:\s+(-?[\d.]+) LUFS/g)?.at(-1)?.match(/-?[\d.]+/)[0]);
  const TP = Number(lu.match(/Peak:\s+(-?[\d.]+) dBFS/g)?.at(-1)?.match(/-?[\d.]+/)[0]);
  ok(Math.abs(I + 14) <= 1, `sonoridad ${I} LUFS (−14 ±1)`);
  ok(TP <= -1, `pico verdadero ${TP} dBTP (≤ −1)`);
} catch (e) {
  console.error('❌', e.stack || e.message);
  fallos.push(e.message);
  await captura('fallo').catch(() => {});
} finally {
  console.log('\nTiempos:', JSON.stringify(tiempos, null, 1));
  console.log(errores.length ? `\nErrores del navegador:\n${errores.map((e) => `  · ${e}`).join('\n')}` : '\nSin errores en la consola del navegador.');
  console.log(fallos.length ? `\n${fallos.length} FALLO(S):\n - ${fallos.join('\n - ')}` : '\nTODO BIEN');
  await browser.close();
  process.exitCode = fallos.length ? 1 : 0;
}
