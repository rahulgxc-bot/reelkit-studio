// Auditoría del panel en INGLÉS: recorre todas las pantallas y busca textos en español.
// Uso (sin gasto ni motor real):
//   REELKIT_STUB=1 REELKIT_SIMULADO=1 REELKIT_HOME=<carpeta con config.json {"idioma":"en"}> REELKIT_PUERTO=4801 node panel/server.mjs
//   REELKIT_URL=http://127.0.0.1:4801 node panel/pruebas/auditoria-idioma.mjs [video.mp4]
// Sale con código 1 si encuentra algo que parezca español (con la pantalla y el texto).
// Lo que escribe el usuario (sus órdenes, sus notas, los subtítulos de su vídeo) no cuenta: se escribe en inglés y se excluye.
import puppeteer from 'puppeteer-core';
import { existsSync, readFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import http from 'node:http';
import { rutaNavegador } from '../stub-motor.mjs';
import { firmar } from '../../mcp/canal.mjs';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const URL_PANEL = process.env.REELKIT_URL || 'http://127.0.0.1:4801';
const EN = JSON.parse(readFileSync(join(RAIZ, 'i18n', 'en.json'), 'utf8'));
const T = (clave) => clave.split('.').reduce((o, k) => o?.[k], EN);
const ORIGEN = resolve(process.argv[2] || join(RAIZ, 'pruebas-locales', 'prueba-1.mp4'));

// Palabras y rasgos que delatan español. Se buscan como palabras sueltas (sin distinguir mayúsculas).
const PALABRAS = [
  'el', 'la', 'los', 'las', 'del', 'al', 'para', 'con', 'por', 'una', 'uno', 'que', 'sin', 'más', 'mas', 'muy', 'pero', 'como', 'cuando',
  'esto', 'este', 'esta', 'eso', 'aquí', 'ahora', 'hoy', 'ya', 'si', 'sí', 'tu', 'tus', 'su', 'sus', 'lo', 'le', 'se', 'es', 'son', 'hay', 'está',
  'vídeo', 'vídeos', 'segundo', 'segundos', 'música', 'subtítulos', 'subtitulos', 'efecto', 'efectos', 'sonido', 'sonidos', 'escena', 'escenas',
  'imagen', 'imágenes', 'guardar', 'borrar', 'elegir', 'cerrar', 'cancelar', 'generar', 'falta', 'faltan', 'estilo', 'estilos', 'clave', 'claves',
  'proyecto', 'proyectos', 'tarea', 'tareas', 'coste', 'duración', 'formato', 'modelo', 'cámara', 'luz', 'tono', 'textura', 'ropa', 'quién',
  'qué', 'dónde', 'cómo', 'cuántas', 'semilla', 'principio', 'nudo', 'final', 'personajes', 'planos', 'borrador', 'vertical', 'cuadrado',
  'apagado', 'encendido', 'ninguno', 'ninguna', 'ruido', 'golpe', 'dinero', 'gráfico', 'flecha', 'pantalla', 'reloj', 'cohete', 'corazón',
  'error', 'falló', 'fallida', 'mensaje', 'aviso', 'licencia', 'gratis', 'carpeta', 'archivo', 'referencia', 'referencias', 'paso', 'pasos',
  'calidad', 'rápida', 'máxima', 'equilibrada', 'compacta', 'desechable', 'fluorescente', 'ventana', 'farola', 'mediodía', 'bombilla',
  'neutro', 'cálido', 'frío', 'verdoso', 'lavado', 'plastilina', 'papel', 'real', 'móvil', 'ambiente', 'acústica', 'electrónica',
];
const RE_PALABRAS = new RegExp(`(?<![\\p{L}\\p{N}_-])(${PALABRAS.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}\\p{N}_-])`, 'giu');
const RE_RASGOS = /[ñÑ¿¡]|[áéíóúÁÉÍÓÚ]/u;
// Palabras que son iguales en inglés (o nombres propios) y no cuentan.
const PERMITIDAS = new Set(['real', 'final', 'error', 'vertical', 'tono']);
// Textos permitidos tal cual: nombres de idioma en su idioma, marcas, comandos de instalación.
const PERMITIDOS = [/^Español$/, /^English$/, /winget|brew|apt|pip|npm|npx|reelkit instalar-navegador/i, /^[A-Z]:\\|^\/(Users|home)\//];

function sospechoso(texto) {
  const s = String(texto || '').trim();
  if (!s || PERMITIDOS.some((re) => re.test(s))) return null;
  const pal = [...s.matchAll(RE_PALABRAS)].map((m) => m[1].toLowerCase()).filter((p) => !PERMITIDAS.has(p));
  // Formato español aunque las palabras sean inglesas: comillas «» y coma decimal en tiempos ("8,0 s").
  const rasgo = RE_RASGOS.test(s.replace(/[“”·—–…×−]/g, '')) || /[«»]/.test(s) || /\d,\d+\s?(s|MB|GB)\b/.test(s);
  // Una palabra corta suelta ("la", "se") puede ser casualidad: hace falta un rasgo o dos palabras, o una larga.
  const larga = pal.some((p) => p.length >= 5);
  if (rasgo || pal.length >= 2 || larga) return { texto: s.slice(0, 220), palabras: [...new Set(pal)], rasgo };
  return null;
}

// Contenido del usuario o de su vídeo: no es texto del panel.
const EXCLUIR = [
  '.msg.yo', '.msg.claude', '.pista-claude code', '.lt-lienzo > :nth-child(3)', 'video', 'audio', 'code.usuario', '#guion', 'textarea', 'input',
  '.referencia .nota', '.prompt', // el prompt va siempre en inglés para el modelo
];

const hallazgos = [];
async function recoger(page, pantalla) {
  await new Promise((r) => setTimeout(r, 400));
  const textos = await page.evaluate((excluir) => {
    const fuera = (el) => excluir.some((s) => el.closest?.(s));
    const salida = [];
    const visible = (el) => { const r = el.getClientRects(); return r.length && getComputedStyle(el).visibility !== 'hidden'; };
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      const el = n.parentElement;
      if (!el || !n.textContent.trim() || ['SCRIPT', 'STYLE', 'OPTION'].includes(el.tagName) || fuera(el) || !visible(el)) continue;
      // El texto del elemento entero (frases partidas en varios nodos se leen juntas).
      salida.push({ donde: el.className || el.tagName, texto: (el.innerText || n.textContent).trim() });
    }
    for (const el of document.querySelectorAll('[title],[placeholder],[aria-label],[alt]')) {
      if (fuera(el) && !['INPUT', 'TEXTAREA'].includes(el.tagName)) continue;
      for (const a of ['title', 'placeholder', 'aria-label', 'alt']) if (el.getAttribute(a)) salida.push({ donde: `${el.tagName.toLowerCase()}[${a}]`, texto: el.getAttribute(a) });
    }
    for (const o of document.querySelectorAll('option')) salida.push({ donde: 'option', texto: o.textContent });
    salida.push({ donde: 'title', texto: document.title });
    return salida;
  }, EXCLUIR);
  const vistos = new Set();
  let nuevos = 0;
  for (const x of textos) {
    const s = sospechoso(x.texto);
    if (!s) continue;
    const clave = `${x.donde}|${s.texto}`;
    if (vistos.has(clave) || hallazgos.some((h) => h.clave === clave)) continue;
    vistos.add(clave);
    hallazgos.push({ clave, pantalla, donde: x.donde, ...s });
    nuevos++;
  }
  console.log(`${nuevos ? '✗' : '✓'} ${pantalla}${nuevos ? ` (${nuevos})` : ''}`);
}

// Errores de la API: el mensaje tiene que llegar en inglés.
function local(metodo, ruta, cuerpo, cabeceras = {}) {
  return new Promise((ok, mal) => {
    const datos = cuerpo === undefined ? null : JSON.stringify(cuerpo);
    const r = http.request(`${URL_PANEL}${ruta}`, { method: metodo, headers: { ...(datos ? { 'content-type': 'application/json', 'x-reelkit': '1' } : {}), ...firmar().cabeceras, ...cabeceras } }, (res) => {
      let t = ''; res.on('data', (d) => { t += d; }); res.on('end', () => { try { ok(JSON.parse(t)); } catch { ok(t); } });
    });
    r.on('error', mal); r.end(datos);
  });
}
function revisarRespuesta(pantalla, r) {
  const textos = [];
  const recorrer = (v, k = '') => {
    if (typeof v === 'string') { if (!/^(error|id|url|archivo|ruta|home|prompt|modelo|receta|etiqueta|tipo|estado|k|codigo|detalle|def)$/.test(k)) textos.push(v); return; }
    // Opciones de un select: [valor, etiqueta]; el valor es un id (no se ve), solo cuenta la etiqueta.
    if (k === 'ops' && Array.isArray(v)) { v.forEach((o) => { if (Array.isArray(o)) recorrer(o[1], 'etiqueta-op'); }); return; }
    if (Array.isArray(v)) v.forEach((x) => recorrer(x, k));
    else if (v && typeof v === 'object') for (const [kk, vv] of Object.entries(v)) recorrer(vv, kk);
  };
  recorrer(r);
  for (const t of textos) {
    const s = sospechoso(t);
    if (s && !hallazgos.some((h) => h.pantalla === pantalla && h.texto === s.texto)) hallazgos.push({ clave: `${pantalla}|${s.texto}`, pantalla, donde: 'api', ...s });
  }
  console.log(`· ${pantalla}`);
}

if (!existsSync(ORIGEN)) { console.error(`No existe el vídeo de prueba: ${ORIGEN}`); process.exit(1); }
// Con nombre en inglés: el nombre del proyecto sale del archivo.
const carpeta = join(tmpdir(), 'reelkit-auditoria');
mkdirSync(carpeta, { recursive: true });
const VIDEO = join(carpeta, 'panel-en-clip.mp4');
copyFileSync(ORIGEN, VIDEO);
const IMAGEN = join(carpeta, 'reference.png');
spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'gradients=s=800x1000:c0=0x2b2f3a:c1=0xff5b3a:d=1', '-frames:v', '1', IMAGEN]);

const est = await (await fetch(`${URL_PANEL}/api/estado`)).json().catch(() => null);
if (!est) { console.error(`No llego al panel en ${URL_PANEL}`); process.exit(1); }
if (!process.env.REELKIT_HOME && est.home) process.env.REELKIT_HOME = est.home;
await local('POST', '/api/config', { idioma: 'en' });

const browser = await puppeteer.launch({
  executablePath: rutaNavegador(), headless: true,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--lang=en-US'],
  defaultViewport: { width: 1440, height: 900 },
});
const page = await browser.newPage();
await page.setExtraHTTPHeaders({ 'Accept-Language': 'en-US,en;q=0.9' });
const errores = [];
page.on('pageerror', (e) => errores.push(e.message));
const clicTexto = async (selector, texto) => {
  const ok = await page.evaluate((sel, txt) => {
    const el = [...document.querySelectorAll(sel)].find((e) => e.textContent.trim().includes(txt) && !e.disabled);
    if (el) el.click();
    return !!el;
  }, selector, texto);
  if (!ok) throw new Error(`No encuentro ${selector} con «${texto}»`);
};
const esperarTexto = (texto, timeout = 15000) => page.waitForFunction((t) => document.body.innerText.includes(t), { timeout }, texto);
const sinVelo = () => page.waitForFunction(() => !document.querySelector('.velo.si'), { timeout: 60000 }).catch(() => {});

try {
  // Bienvenida
  await page.goto(`${URL_PANEL}/#/bienvenida`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.pasos-asistente');
  await recoger(page, 'bienvenida (comprobando)');
  await page.waitForSelector('.check', { timeout: 30000 });
  await recoger(page, 'bienvenida (equipo)');
  await page.evaluate(() => [...document.querySelectorAll('.pie-clave .btn.grande')].pop()?.click());
  await page.waitForSelector('.clave-tarjeta');
  await recoger(page, 'clave OpenAI');
  await clicTexto('button', T('bienvenida.ahoraNo'));
  await esperarTexto('ElevenLabs');
  await recoger(page, 'clave ElevenLabs');
  await clicTexto('button', T('bienvenida.ahoraNo'));
  await esperarTexto('APIMart');
  await recoger(page, 'clave APIMart');
  await clicTexto('button', T('bienvenida.ahoraNo'));
  await page.waitForSelector('.gustos');
  await recoger(page, 'gustos');
  await clicTexto('button', T('bienvenida.gustos.terminar'));

  // Nuevo
  await page.waitForSelector('.zona');
  await recoger(page, 'nuevo (vacío)');
  await (await page.$('input[type=file]')).uploadFile(VIDEO);
  await page.waitForFunction(() => document.querySelector('.clip .info small.ok'), { timeout: 120000 });
  await page.type('#guion', 'Today I show you how to edit a reel in two minutes for free.');
  await recoger(page, 'nuevo (con clip)');
  await clicTexto('button', T('nuevo.empezar'));

  // Procesando y estilos
  await page.waitForSelector('.lista-pasos li', { timeout: 15000 });
  await new Promise((r) => setTimeout(r, 1500));
  await recoger(page, 'procesando');
  await page.waitForSelector('.estilos-grid', { timeout: 180000 });
  await recoger(page, 'estilos');
  await page.hover('.estilo:nth-child(2) .video-estilo');
  await clicTexto('.estilo:nth-child(2) button', T('estilos.variarPoco'));
  await new Promise((r) => setTimeout(r, 300));
  await recoger(page, 'estilos (variando)');
  await page.waitForFunction(() => !document.querySelector('.video-estilo .cargando'), { timeout: 60000 });
  await clicTexto('.estilo:nth-child(2) button', T('estilos.elegir'));

  // Editor
  await page.waitForSelector('.editor .linea-tiempo .bloque', { timeout: 60000 });
  await sinVelo();
  await recoger(page, 'editor');
  const orden = async (texto) => {
    const antes = await page.$$eval('.mensajes > *', (els) => els.length);
    await page.click('.caja-texto textarea');
    await page.type('.caja-texto textarea', texto);
    await page.keyboard.press('Enter');
    await page.waitForFunction((a) => document.querySelectorAll('.mensajes > *').length > a + 1 && !document.querySelector('.accion.pendiente'), { timeout: 60000 }, antes).catch(() => {});
    await new Promise((r) => setTimeout(r, 400));
    await sinVelo();
  };
  // En inglés y también en español (lo que escribe el usuario no cuenta; las respuestas, sí).
  for (const o of ['zoom in at second 3', 'cut from 8 to 10', 'turn the music down a bit', 'add a whoosh at 5', 'put a money scene at 2',
    'add a flash at 6', 'move the captions up', 'blah blah', 'zoom', 'remove the last effect',
    'pon una escena de dinero en el 4', 'pon "free" en gigante en el 6', 'pon música electrónica']) await orden(o);
  await recoger(page, 'editor (órdenes)');
  for (const sel of ['.ev-zoom', '.ev-efecto', '.ev-sfx', '.ev-escena']) {
    const b = await page.$(`.lt-pista .bloque${sel}`);
    if (!b) continue;
    await b.click();
    await page.waitForSelector('.pop-evento', { timeout: 5000 }).catch(() => {});
    await recoger(page, `editor (selección ${sel})`);
    await page.keyboard.press('Escape');
  }
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.down('Control'); await page.keyboard.press('KeyZ'); await page.keyboard.up('Control');
  await page.waitForSelector('.accion.deshecha', { timeout: 15000 }).catch(() => {});
  await sinVelo();
  await recoger(page, 'editor (deshacer)');
  // Voz
  await page.click('.btn.micro');
  await page.waitForSelector('.btn.micro.grabando', { timeout: 5000 });
  await new Promise((r) => setTimeout(r, 1200));
  await recoger(page, 'editor (grabando)');
  await page.click('.btn.micro');
  await page.waitForFunction(() => !document.querySelector('.estado-voz')?.textContent, { timeout: 60000 }).catch(() => {});
  await sinVelo();
  await recoger(page, 'editor (voz)');
  // Claude Code sin canal
  await clicTexto('.destino-chat .seg', 'Claude Code');
  await page.type('.caja-texto textarea', 'make the hook stronger');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.msg.pista-claude', { timeout: 10000 });
  await recoger(page, 'editor (Claude sin canal)');
  await clicTexto('.destino-chat .seg', 'ReelKit');
  // Exportar
  await clicTexto('button', T('editor.exportar'));
  await page.waitForSelector('.progreso-exp', { timeout: 10000 }).catch(() => {});
  await recoger(page, 'editor (exportando)');
  await page.waitForSelector('.dialogo', { timeout: 360000 });
  await recoger(page, 'editor (exportado)');
  await page.keyboard.press('Escape');
  const idProyecto = await page.evaluate(() => location.hash.split('/')[2]);

  // Biblioteca
  await page.goto(`${URL_PANEL}/#/biblioteca`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.proyecto, .vacio');
  await recoger(page, 'biblioteca');
  await (await page.$('input[type=file]')).uploadFile(IMAGEN);
  await page.waitForSelector('.referencia', { timeout: 20000 });
  await page.type('.referencia textarea', 'I like the warm colour.');
  await recoger(page, 'biblioteca (referencia)');

  // Ajustes (la bienvenida otra vez)
  await page.goto(`${URL_PANEL}/#/bienvenida`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.check', { timeout: 30000 });
  await recoger(page, 'ajustes');

  // Generar con IA: cada receta y el sonido
  await page.goto(`${URL_PANEL}/#/ia`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.receta', { timeout: 15000 });
  await new Promise((r) => setTimeout(r, 800));
  await recoger(page, 'IA');
  const nRecetas = await page.$$eval('.receta', (els) => els.length);
  for (let i = 0; i < nRecetas; i++) {
    await page.evaluate((j) => document.querySelectorAll('.receta')[j].click(), i);
    await page.waitForSelector('.form-ia', { timeout: 10000 });
    await new Promise((r) => setTimeout(r, 900)); // preparar sin rellenar → aviso de campo que falta
    const nombre = await page.$eval('.form-ia h2', (e) => e.textContent);
    await recoger(page, `IA · ${nombre} (vacía)`);
    const campos = await page.$$('.form-ia input[type=text]');
    // El simulado falla con [fallar] (la tarea acaba en error) y rechaza el contenido con [moderar] (aviso al generar).
    const texto = i === 2 ? 'a man fixing a bike [fallar]' : i === 3 ? 'a man fixing a bike [moderar]' : 'a man fixing a bike';
    for (const c of campos) await c.type(texto);
    const listas = await page.$$('.form-ia .cuerpo-form textarea');
    for (const c of listas) await c.type('the bike');
    if (campos.length || listas.length) {
      await new Promise((r) => setTimeout(r, 900));
      await page.evaluate(() => document.querySelector('.ver-prompt')?.setAttribute('open', ''));
      await recoger(page, `IA · ${nombre} (rellena)`);
    }
    if (nombre === T('ia.sfx.nombre')) {
      await page.type('.form-ia textarea', 'a fast whoosh');
      await clicTexto('.form-ia .btn.primario', T('ia.sfx.generar'));
      await page.waitForSelector('.resultado-sfx audio, .resultado-sfx .falta', { timeout: 30000 }).catch(() => {});
      await recoger(page, 'IA · sonido (generado)');
    } else if (campos.length) {
      await page.waitForFunction(() => !document.querySelector('.form-ia .btn.primario')?.disabled, { timeout: 15000 }).catch(() => {});
      await page.click('.form-ia .btn.primario');
      await new Promise((r) => setTimeout(r, 900));
      await recoger(page, `IA · ${nombre} (generar)`);
    }
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  }
  await page.waitForFunction(() => !document.querySelector('.tarea .barrita'), { timeout: 90000 }).catch(() => {});
  await recoger(page, 'IA (tareas)');

  // Respuestas de error de la API (se ven tal cual en avisos y formularios)
  const cab = { 'accept-language': 'en-US' };
  revisarRespuesta('api: crear sin vídeos', await local('POST', '/api/proyectos', { subidas: [] }, cab));
  revisarRespuesta('api: estilo no válido', await local('POST', `/api/proyectos/${idProyecto}/estilo`, { estilo: 'x' }, cab));
  revisarRespuesta('api: orden no válida', await local('POST', `/api/proyectos/${idProyecto}/orden`, { orden: { tipo: 'nada' } }, cab));
  revisarRespuesta('api: interpretar', await local('POST', `/api/proyectos/${idProyecto}/interpretar`, { texto: 'zzz' }, cab));
  revisarRespuesta('api: no existe', await local('GET', '/api/proyectos/no-existe', undefined, cab));
  revisarRespuesta('api: ia preparar vacía', await local('POST', '/api/ia/preparar', { receta: 'foto-realista', valores: {} }, cab));
  revisarRespuesta('api: ia preparar select malo', await local('POST', '/api/ia/preparar', { receta: 'foto-realista', valores: { sujeto: 'x', camara: 'nada' } }, cab));
  revisarRespuesta('api: ia preparar número malo', await local('POST', '/api/ia/preparar', { receta: 'broll-animado', valores: { escena: 'x', accion: 'y', duracion: 99 } }, cab));
  revisarRespuesta('api: ia receta no existe', await local('POST', '/api/ia/preparar', { receta: 'nada', valores: {} }, cab));
  revisarRespuesta('api: ia sfx vacío', await local('POST', '/api/ia/sfx', { descripcion: '' }, cab));
  revisarRespuesta('api: ia', await local('GET', '/api/ia', undefined, cab));
  for (const r of ['foto-realista', 'broll-animado', 'casting-caras', 'hoja-personaje', 'video-historia']) {
    revisarRespuesta(`api: preparar ${r}`, await local('POST', '/api/ia/preparar', { receta: r, valores: { sujeto: 'x', escena: 'x', accion: 'y', quien: 'x', principio: 'a', nudo: 'b', final: 'c' } }, cab));
  }
  revisarRespuesta('api: doctor', await local('GET', '/api/doctor', undefined, cab));
} catch (e) {
  console.error('❌', e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}

if (errores.length) console.log('\nErrores de la página:\n' + errores.map((e) => `  · ${e}`).join('\n'));
if (hallazgos.length) {
  console.log(`\n${hallazgos.length} textos que parecen español:`);
  for (const h of hallazgos) console.log(`  [${h.pantalla}] ${h.donde}: «${h.texto}»${h.palabras.length ? ` (${h.palabras.join(', ')})` : ''}`);
  process.exitCode = 1;
} else console.log('\nNi un texto en español con el panel en inglés.');
