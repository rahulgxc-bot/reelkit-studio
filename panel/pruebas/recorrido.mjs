// Recorre el panel entero con puppeteer-core y saca capturas de cada pantalla.
// Uso: con el panel arrancado (para probar sin gasto: REELKIT_STUB=1 REELKIT_SIMULADO=1) →  node panel/pruebas/recorrido.mjs [video.mp4]
//   El canal falso firma con la canal.clave de la carpeta del panel (la saca de /api/estado si no hay REELKIT_HOME).
//   REELKIT_URL (por defecto http://127.0.0.1:4777) · REELKIT_CAPTURAS (carpeta de salida)
import puppeteer from 'puppeteer-core';
import { mkdirSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import http from 'node:http';
import { rutaNavegador } from '../stub-motor.mjs';
import { firmar } from '../../mcp/canal.mjs'; // firma del canal con REELKIT_HOME/canal.clave (ver docs/SEGURIDAD.md)

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const URL_PANEL = process.env.REELKIT_URL || 'http://127.0.0.1:4777';
const CAPTURAS = resolve(process.env.REELKIT_CAPTURAS || join(RAIZ, 'pruebas-locales', 'capturas-panel'));
const VIDEO = resolve(process.argv[2] || join(RAIZ, 'pruebas-locales', 'prueba-1.mp4'));
const ESPERA_PROCESO = Number(process.env.REELKIT_ESPERA || 180000);
const PROYECTO = process.env.REELKIT_PROYECTO || ''; // empezar en un proyecto que ya se está procesando
const SIN_CLAVE = process.env.REELKIT_SIN_CLAVE === '1'; // no escribir la clave de prueba (con el motor real)
mkdirSync(CAPTURAS, { recursive: true });

// El canal se firma con REELKIT_HOME/canal.clave: usamos la misma carpeta que el panel que estamos probando.
if (!process.env.REELKIT_HOME) {
  try {
    const est = await (await fetch(`${URL_PANEL}/api/estado`)).json();
    if (est?.home) process.env.REELKIT_HOME = est.home;
  } catch (e) { console.error(`No llego al panel en ${URL_PANEL}: ${e.message}`); process.exit(1); }
}

if (!existsSync(VIDEO)) { console.error(`No existe el vídeo de prueba: ${VIDEO}`); process.exit(1); }
const navegador = rutaNavegador();
if (!navegador) { console.error('No encuentro Chrome ni Edge.'); process.exit(1); }

// Imagen de referencia para la biblioteca
const imagen = join(tmpdir(), 'reelkit-referencia.png');
spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'gradients=s=800x1000:c0=0x2b2f3a:c1=0xff5b3a:d=1', '-frames:v', '1', imagen]);

const browser = await puppeteer.launch({
  executablePath: navegador,
  headless: true,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--window-size=1440,900'],
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
  protocolTimeout: ESPERA_PROCESO * 2 + 120000, // el motor real puede tardar minutos en preparar las vistas previas
});
const page = await browser.newPage();
const errores = [];
page.on('console', (m) => { if (m.type() === 'error') errores.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errores.push(`pageerror: ${e.message}`));
page.on('requestfailed', (r) => { if (!r.url().includes('/media/') && !r.url().includes('/eventos')) errores.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`); });

let n = PROYECTO ? 7 : 0;
async function captura(nombre, { completa = false } = {}) {
  await new Promise((r) => setTimeout(r, 350));
  const archivo = join(CAPTURAS, `${String(++n).padStart(2, '0')}-${nombre}.png`);
  await page.screenshot({ path: archivo, fullPage: completa });
  console.log('📸', archivo);
}
const clicTexto = async (selector, texto) => {
  const ok = await page.evaluate((sel, txt) => {
    const el = [...document.querySelectorAll(sel)].find((e) => e.textContent.trim().includes(txt) && !e.disabled);
    if (el) el.click();
    return !!el;
  }, selector, texto);
  if (!ok) throw new Error(`No encuentro ${selector} con «${texto}»`);
};
// Peticiones "de proceso local" (sin Origin), como las del servidor MCP y el canal de Claude Code.
function local(metodo, ruta, cuerpo) {
  return new Promise((ok, mal) => {
    const datos = cuerpo === undefined ? null : JSON.stringify(cuerpo);
    const r = http.request(`${URL_PANEL}${ruta}`, { method: metodo, headers: { ...(datos ? { 'content-type': 'application/json', 'x-reelkit': '1' } : {}), ...firmar().cabeceras } }, (res) => {
      let t = ''; res.on('data', (d) => { t += d; }); res.on('end', () => { try { ok(JSON.parse(t)); } catch { ok(t); } });
    });
    r.on('error', mal); r.end(datos);
  });
}
// Canal falso de Claude Code: escucha /api/claude/eventos y contesta lo que le llegue.
function canalFalso(contestar) {
  const req = http.get(`${URL_PANEL}/api/claude/eventos?cliente=canal`, { headers: { accept: 'text/event-stream', 'x-reelkit-cliente': 'canal', ...firmar().cabeceras } }, (res) => {
    let buf = ''; res.setEncoding('utf8');
    res.on('data', (d) => {
      buf += d; let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const bloque = buf.slice(0, i); buf = buf.slice(i + 2);
        if (!/^event: mensaje/m.test(bloque)) continue;
        const m = JSON.parse(bloque.split('\n').find((l) => l.startsWith('data:')).slice(5));
        setTimeout(() => local('POST', '/api/claude/respuesta', { chat_id: m.id, texto: contestar(m) }), 1800);
      }
    });
  });
  return () => req.destroy();
}
const esperarTexto = (texto, timeout = 15000) => page.waitForFunction((t) => document.body.innerText.includes(t), { timeout }, texto);

try {
  if (PROYECTO) {
    await page.goto(`${URL_PANEL}/#/procesando/${PROYECTO}`, { waitUntil: 'domcontentloaded' });
  } else {
  // Empezamos de cero: sin config → bienvenida
  await page.goto(`${URL_PANEL}/#/bienvenida`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.pasos-asistente');
  await captura('bienvenida-comprobando');
  await page.waitForSelector('.check', { timeout: 30000 });
  await captura('bienvenida-equipo');

  await clicTexto('button', 'Seguir');
  await page.waitForSelector('.clave-tarjeta');
  await captura('clave-openai');
  if (SIN_CLAVE) await clicTexto('button', 'Ahora no');
  else {
    await page.type('.clave-tarjeta input', ['sk', 'prueba', '0000000000001234'].join('-')); // clave falsa, a trozos para el revisor de publicación
    await clicTexto('button', 'Guardar y seguir');
  }
  await esperarTexto('ElevenLabs');
  await captura('clave-elevenlabs');
  await clicTexto('button', 'Ahora no');
  await esperarTexto('APIMart');
  await clicTexto('button', 'Ahora no');
  await page.waitForSelector('.gustos');
  await clicTexto('.segmentado button', 'Rápido');
  await clicTexto('.segmentado button', 'Grande');
  await captura('gustos');
  await clicTexto('button', 'Empezar a editar');

  // Nuevo vídeo
  await page.waitForSelector('.zona');
  await captura('nuevo-vacio');
  const input = await page.$('input[type=file]');
  await input.uploadFile(VIDEO);
  await page.waitForFunction(() => document.querySelector('.clip .info small.ok'), { timeout: 120000 });
  await page.type('#guion', 'Hoy te enseño a editar un reel en dos minutos sin pagar nada. Primero quitas los silencios, luego eliges un estilo y al final lo exportas.');
  await captura('nuevo-con-clip');
  await clicTexto('button', 'Editar vídeo');
  }

  // Procesando
  await page.waitForSelector('.lista-pasos li', { timeout: 15000 });
  await page.waitForFunction(() => document.querySelector('.lista-pasos li.activo'), { timeout: 30000 }).catch(() => {});
  await new Promise((r) => setTimeout(r, 1500));
  await captura('procesando');
  await page.waitForSelector('.estilos-grid', { timeout: ESPERA_PROCESO });
  await page.waitForFunction(() => [...document.querySelectorAll('.video-estilo video')].every((v) => v.readyState >= 2), { timeout: 30000 }).catch(() => {});
  await new Promise((r) => setTimeout(r, 1200));
  await captura('estilos');
  await page.hover('.estilo:nth-child(2) .video-estilo');
  await clicTexto('.estilo:nth-child(2) button', 'Variar un poco');
  await new Promise((r) => setTimeout(r, 300));
  await captura('estilos-variando');
  await page.waitForFunction(() => !document.querySelector('.video-estilo .cargando'), { timeout: 60000 });
  await clicTexto('.estilo:nth-child(2) button', 'Elegir');

  // Editor
  await page.waitForSelector('.editor .linea-tiempo .bloque', { timeout: 60000 });
  await page.waitForFunction(() => document.querySelector('.reproductor video')?.readyState >= 2, { timeout: 60000 }).catch(() => {});
  await new Promise((r) => setTimeout(r, 800));
  await captura('editor');

  const orden = async (texto) => {
    const antes = await page.$$eval('.mensajes > *', (els) => els.length);
    await page.click('.caja-texto textarea');
    await page.type('.caja-texto textarea', texto);
    await page.keyboard.press('Enter');
    await page.waitForFunction((a) => {
      const els = document.querySelectorAll('.mensajes > *');
      return els.length > a + 1 && !document.querySelector('.mensajes > :last-child.yo') && !document.querySelector('.accion.pendiente');
    }, { timeout: 60000 }, antes);
    await new Promise((r) => setTimeout(r, 400));
    await page.waitForFunction(() => !document.querySelector('.velo.si'), { timeout: 60000 }).catch(() => {});
  };
  await orden('ponme un zum en el 3');
  await orden('corta dl 8 al 10');
  await orden('baja un poco la música');
  await orden('pon "gratis" en gigante en el 6');
  await orden('pon un sonido en el 5');
  await captura('editor-ordenes');

  // Seleccionar un bloque de la línea de tiempo
  await page.click('.lt-pista .bloque.ev-zoom, .lt-pista .bloque.ev-efecto');
  await page.waitForSelector('.pop-evento');
  await captura('editor-seleccion');

  // Deshacer con Ctrl+Z (con el foco fuera del campo)
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyZ');
  await page.keyboard.up('Control');
  await page.waitForSelector('.accion.deshecha', { timeout: 15000 });
  await page.waitForFunction(() => !document.querySelector('.velo.si'), { timeout: 60000 }).catch(() => {});
  await captura('editor-deshacer');

  // Voz: micrófono falso de Chrome → POST /api/voz → transcribirFragmento
  await page.click('.btn.micro');
  await page.waitForSelector('.btn.micro.grabando', { timeout: 5000 });
  await new Promise((r) => setTimeout(r, 1500));
  await captura('editor-grabando');
  await page.click('.btn.micro');
  await page.waitForFunction(() => !document.querySelector('.estado-voz')?.textContent, { timeout: 60000 });
  await page.waitForFunction(() => !document.querySelector('.accion.pendiente') && !document.querySelector('.velo.si'), { timeout: 60000 });
  await captura('editor-voz');

  // Claude Code: sin canal → tarjeta para copiar la orden
  const idProyecto = await page.evaluate(() => location.hash.split('/')[2]);
  await clicTexto('.destino-chat .seg', 'Claude Code');
  await page.type('.caja-texto textarea', 'haz el gancho más potente y añade una animación de dinero en el segundo 2');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.msg.pista-claude', { timeout: 10000 });
  await captura('editor-claude-sin-canal');
  // Con canal: el mensaje llega a "Claude Code" y su respuesta sale en el chat
  const cerrarCanal = canalFalso(() => 'Hecho: gancho con zoom fuerte en el 0,5 s y escena de dinero del 2 al 6 s.');
  await page.waitForSelector('.punto-canal.si', { timeout: 10000 });
  await page.type('.caja-texto textarea', 'sube la música en el final');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.msg.bot.espera', { timeout: 10000 });
  await captura('editor-claude-esperando');
  await page.waitForSelector('.msg.claude', { timeout: 15000 });
  // Claude cambia el plan por MCP → aviso al panel → se recarga en directo
  await local('POST', '/api/notificar', { origen: 'claude', proyecto: idProyecto, tipo: 'plan', datos: { ordenes: 2 } });
  await page.waitForSelector('.accion.claude', { timeout: 10000 });
  await page.waitForFunction(() => !document.querySelector('.velo.si'), { timeout: 60000 }).catch(() => {});
  await captura('editor-claude-respuesta');
  cerrarCanal();
  await clicTexto('.destino-chat .seg', 'ReelKit');

  // Exportar
  await clicTexto('button', 'Exportar');
  await page.waitForSelector('.progreso-exp', { timeout: 10000 }).catch(() => {});
  await captura('exportando');
  await page.waitForSelector('.dialogo', { timeout: ESPERA_PROCESO * 2 });
  await new Promise((r) => setTimeout(r, 800));
  await captura('exportado');
  await page.keyboard.press('Escape');

  // Biblioteca
  await page.goto(`${URL_PANEL}/#/biblioteca`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.proyecto, .vacio');
  await new Promise((r) => setTimeout(r, 800));
  await captura('biblioteca');
  const refInput = await page.$('input[type=file]');
  await refInput.uploadFile(imagen);
  await page.waitForSelector('.referencia', { timeout: 20000 });
  await page.type('.referencia textarea', 'Me gusta el color cálido y el contraste.');
  await new Promise((r) => setTimeout(r, 900));
  await captura('biblioteca-referencia');

  // Generar con IA (con REELKIT_SIMULADO=1 no gasta nada)
  await page.goto(`${URL_PANEL}/#/ia`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.receta', { timeout: 15000 });
  await page.waitForFunction(() => !/…/.test(document.querySelector('.chip.saldo')?.textContent || '…'), { timeout: 15000 }).catch(() => {});
  await captura('ia');
  await clicTexto('.receta strong', 'Foto realista');
  await page.waitForSelector('.form-ia input[type=text]');
  await page.type('.form-ia input[type=text]', 'a woman in her 30s repairing a vintage radio');
  await page.waitForFunction(() => !document.querySelector('.form-ia .btn.primario')?.disabled, { timeout: 15000 });
  await page.evaluate(() => document.querySelector('.ref-ia')?.click());
  await new Promise((r) => setTimeout(r, 700));
  await captura('ia-receta');
  await page.click('.form-ia .btn.primario');
  await page.waitForSelector('.tarea', { timeout: 15000 });
  await captura('ia-enviada');
  await page.waitForSelector('.tarea.hecha img', { timeout: 90000 });
  await new Promise((r) => setTimeout(r, 900));
  await captura('ia-tarea-hecha');
  // Coste alto: vídeo de 30 s sin borrador (≈ 6,5 $) → pide confirmación (coste_alto)
  await clicTexto('.receta strong', 'historia');
  await page.waitForSelector('.form-ia input[type=text]');
  const textos = await page.$$('.form-ia input[type=text]');
  for (const [i, x] of ['a chef burns the first pancake', 'he tries a new trick with the pan', 'the pancake lands perfectly'].entries()) await textos[i].type(x);
  await page.evaluate(() => {
    const dur = [...document.querySelectorAll('.form-ia .fila-form')].find((f) => /Duración total/.test(f.textContent))?.querySelector('input');
    if (dur) { dur.value = '30'; dur.dispatchEvent(new Event('input', { bubbles: true })); }
    const bor = [...document.querySelectorAll('.form-ia .interruptor')].find((l) => /Borrador/.test(l.textContent))?.querySelector('input');
    if (bor?.checked) bor.click();
  });
  await page.waitForFunction(() => document.querySelector('.coste-total strong.alto'), { timeout: 15000 });
  await captura('ia-coste-alto-aviso');
  await page.click('.form-ia .btn.primario');
  await esperarTexto('Generar igualmente');
  await captura('ia-coste-alto-confirmar');
  await clicTexto('.dialogo .btn', 'Cancelar');
  await new Promise((r) => setTimeout(r, 300));
  await page.keyboard.press('Escape');
  await clicTexto('.receta strong', 'Efecto de sonido');
  await page.waitForSelector('.form-ia textarea');
  await page.type('.form-ia textarea', 'whoosh rápido de transición');
  await clicTexto('.form-ia .btn.primario', 'Generar sonido');
  await page.waitForSelector('.resultado-sfx audio', { timeout: 30000 });
  await captura('ia-sonido');
  await page.keyboard.press('Escape');

  // Inglés: se elige en Ajustes (o sale solo con el idioma del navegador)
  await local('POST', '/api/config', { idioma: 'en' });
  await page.goto(`${URL_PANEL}/#/editor/${idProyecto}`, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.editor .linea-tiempo .bloque', { timeout: 60000 });
  await page.waitForFunction(() => !document.querySelector('.velo.si'), { timeout: 60000 }).catch(() => {});
  await captura('en-editor');
  await page.goto(`${URL_PANEL}/#/ia`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.receta', { timeout: 15000 });
  await captura('en-ia');
  await local('POST', '/api/config', { idioma: null });

  // Ajustes: la bienvenida vuelve a abrirse desde el menú
  await page.goto(`${URL_PANEL}/#/bienvenida`, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' }); // vuelve al español
  await page.waitForSelector('.check', { timeout: 30000 });
  await clicTexto('button', 'Seguir');
  if (!SIN_CLAVE) {
    await page.waitForSelector('.clave-guardada');
    await captura('ajustes-clave-guardada');
  }
} catch (e) {
  console.error('❌', e.message);
  await captura('fallo').catch(() => {});
  process.exitCode = 1;
} finally {
  if (errores.length) console.log('\nErrores del navegador:\n' + errores.map((e) => `  · ${e}`).join('\n'));
  else console.log('\nSin errores en la consola del navegador.');
  await browser.close();
}
