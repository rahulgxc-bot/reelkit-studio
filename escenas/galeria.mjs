#!/usr/bin/env node
/**
 * GALERÍA DE ESCENAS: hojas de fotogramas para revisar escenas sin renderizar vídeo.
 *
 *   node escenas/galeria.mjs [escena ...] [--estilos oleo,plano] [--tiempos 0.3,1.2,2.5,4.5]
 *        [--modo tarjeta|fondo|completa] [--params '{"texto":"hola"}'] [--salida carpeta] [--por estilo|escena]
 *
 * Sin escenas -> todas. Sin --estilos -> todos. Por defecto sale una hoja por escena (filas = estilos, columnas = instantes)
 * en pruebas-locales/escenas/. Con --por estilo, una hoja por estilo (filas = escenas).
 * Además comprueba que dibujar dos veces el mismo t da el mismo resultado (determinismo).
 */
import puppeteer from 'puppeteer-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DIR, MODOS, listarEscenas, listarEstilos, scriptsDe, cssDeFuentes } from './registro.mjs';
import { buscarNavegador } from './navegador.mjs';

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
const conValor = new Set(['--estilos', '--tiempos', '--modo', '--params', '--salida', '--por']);
const sueltos = args.filter((a, i) => !a.startsWith('--') && !conValor.has(args[i - 1]));

const todas = listarEscenas().map((e) => e.id);
const escenas = sueltos.length ? sueltos : todas;
const estilos = opt('estilos') ? opt('estilos').split(',') : listarEstilos();
const tiempos = (opt('tiempos') || '0.3,1.2,2.5,4.5').split(',').map(Number);
const modo = opt('modo') || 'tarjeta';
const params = opt('params') ? JSON.parse(opt('params')) : {};
const por = opt('por') || 'escena';
const salida = resolve(opt('salida') || join(DIR, '..', 'pruebas-locales', 'escenas'));
const M = MODOS[modo];
if (!M) { console.error(`Modo desconocido: ${modo}`); process.exit(1); }
const escala = modo === 'tarjeta' ? 0.26 : 0.16;

const ejecutable = buscarNavegador();
if (!ejecutable) {
  console.error('No encuentro Chrome, Chromium ni Edge. Instala uno o indica la ruta en REELKIT_CHROME.');
  process.exit(1);
}

function pagina(filas, titulo) {
  // filas: [{ etiqueta, escena, estilo }]
  const scripts = [...new Set(filas.flatMap((f) => scriptsDe(f.escena, f.estilo)))];
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${cssDeFuentes()}
body{margin:0;background:#1b1b1d;font:600 18px "RK Grotesk",sans-serif;color:#eee;padding:10px}
h1{font-size:22px;margin:4px 6px 10px}
table{border-collapse:collapse}td{padding:5px;vertical-align:middle}
canvas{width:${M.w * escala}px;height:${M.h * escala}px;display:block;border-radius:8px}
</style>${scripts.map((s) => `<script src="${pathToFileURL(s).href}"></script>`).join('\n')}</head><body>
<h1>${titulo} · modo ${modo}</h1>
<table><tr><td></td>${tiempos.map((t) => `<td>t=${t}s</td>`).join('')}</tr>
${filas.map((f, i) => `<tr><td>${f.etiqueta}</td>${tiempos.map((t) => `<td><canvas data-f="${i}" data-t="${t}" width="${M.w}" height="${M.h}"></canvas></td>`).join('')}</tr>`).join('\n')}
</table><script>
const FILAS = ${JSON.stringify(filas)};
window.resultado = (async () => {
  await document.fonts.load('700 40px "RK Grotesk"'); await document.fonts.load('500 40px "RK Grotesk"');
  const errores = [], deterministas = [];
  for (const cv of document.querySelectorAll('canvas')) {
    const f = FILAS[+cv.dataset.f];
    try {
      const esc = Escenas.crear(cv, { escena: f.escena, estilo: f.estilo, zona: ${JSON.stringify(M.zona)}, params: ${JSON.stringify(params)}, semilla: 7, dur: ${Math.max(...tiempos) + 0.5} });
      const t = +cv.dataset.t;
      esc.dibujar(t + 0.7); esc.dibujar(t); const a = cv.toDataURL();
      esc.dibujar(0); esc.dibujar(t); const b = cv.toDataURL();
      deterministas.push(a === b);
    } catch (e) { errores.push(f.etiqueta + ': ' + e.message); }
  }
  return { errores, deterministas: deterministas.every(Boolean) };
})();
</script></body></html>`;
}

mkdirSync(salida, { recursive: true });
const hojas = por === 'estilo'
  ? estilos.map((est) => ({ nombre: `estilo-${est}`, titulo: `Estilo ${est}`, filas: escenas.map((e) => ({ etiqueta: e, escena: e, estilo: est })) }))
  : escenas.map((e) => ({ nombre: e, titulo: `Escena ${e}`, filas: estilos.map((est) => ({ etiqueta: est, escena: e, estilo: est })) }));

const browser = await puppeteer.launch({ executablePath: ejecutable, headless: true, args: ['--no-sandbox', '--font-render-hinting=none', '--allow-file-access-from-files'] });
let fallos = 0;
try {
  for (const hoja of hojas) {
    const f = join(salida, `_${hoja.nombre}.html`);
    writeFileSync(f, pagina(hoja.filas, hoja.titulo));
    const page = await browser.newPage();
    page.on('pageerror', (e) => { fallos++; console.log('  error de página:', e.message); });
    await page.setViewport({ width: 1200, height: 800, deviceScaleFactor: 1 });
    await page.goto(pathToFileURL(f).href, { waitUntil: 'load' });
    const r = await page.evaluate(() => window.resultado);
    const png = join(salida, `${hoja.nombre}${modo === 'tarjeta' ? '' : '-' + modo}.png`);
    await page.screenshot({ path: png, fullPage: true });
    await page.close();
    if (r.errores.length || !r.deterministas) fallos++;
    console.log(`${hoja.nombre}: ${r.errores.length ? 'ERRORES ' + r.errores.join(' | ') : 'ok'} · determinista: ${r.deterministas ? 'sí' : 'NO'} -> ${png}`);
  }
} finally {
  await browser.close();
}
process.exit(fallos ? 1 : 0);
