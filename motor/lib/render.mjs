/**
 * RENDER — composición HTML → MP4, fotograma a fotograma con puppeteer-core (Chrome o Edge del sistema).
 *  1. Se sacan los fotogramas del vídeo final (tramos del base.mp4) a JPG con ffmpeg, al tamaño y fps de salida.
 *  2. Varias pestañas renderizan trozos seguidos en paralelo: en cada fotograma se pone la imagen del vídeo,
 *     se busca la línea de tiempo (window.__rk.fotograma) y se hace captura. Cada pestaña alimenta su ffmpeg.
 *  3. Se unen los trozos y se mete el audio mezclado.
 */
import { mkdirSync, rmSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { cpus } from 'node:os';
import { ffmpegAsync, binFfmpeg, urlArchivo, log, r3 } from './util.mjs';
import { buscarNavegador, ARGS_CHROME, ARGS_CHROME_MEDIR } from './navegador.mjs';

/** Fotogramas del vídeo final (los tramos del base) a JPG. Devuelve { dir, n }. */
export async function extraerFotogramas(base, tramos, dir, { ancho, alto, fps, calidad = 3 }) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const N = tramos.length;
  const g = [`[0:v]split=${N}${tramos.map((_, i) => `[s${i}]`).join('')}`];
  tramos.forEach((t, i) => g.push(`[s${i}]trim=start=${t.desde.toFixed(4)}:end=${t.hasta.toFixed(4)},setpts=PTS-STARTPTS[v${i}]`));
  g.push(`${tramos.map((_, i) => `[v${i}]`).join('')}concat=n=${N}:v=1:a=0,fps=${fps},scale=${ancho}:${alto}:flags=bicubic[v]`);
  await ffmpegAsync(['-i', base, '-filter_complex', g.join(';'), '-map', '[v]', '-q:v', String(calidad), join(dir, '%05d.jpg')]);
  const n = readdirSync(dir).filter((f) => f.endsWith('.jpg')).length;
  return { dir, n };
}

/**
 * Fotogramas de los b-roll (vídeos sin audio dentro del reel) a JPG. Devuelve extrasEn(t) → { k: url } con el
 * fotograma de cada b-roll activo en el instante t (si el vídeo es más corto que su hueco, se queda en el último).
 */
export async function fotogramasBroll(brolls = [], dir, { fps, escala = 1 }) {
  if (!brolls.length) return () => null;
  const listas = [];
  for (const b of brolls) {
    const d = join(dir, `broll-${b.k}`);
    rmSync(d, { recursive: true, force: true });
    mkdirSync(d, { recursive: true });
    const ancho = Math.round(1080 * escala / 2) * 2;
    await ffmpegAsync(['-ss', String(b.desde || 0), '-i', b.archivo, '-t', String(r3(b.dur + 0.2)), '-an', '-vf', `fps=${fps},scale=${ancho}:-2:flags=bicubic`, '-q:v', '3', join(d, '%05d.jpg')]);
    listas.push({ ...b, dir: d, n: readdirSync(d).filter((f) => f.endsWith('.jpg')).length });
  }
  return (t) => {
    const out = {};
    let hay = false;
    for (const b of listas) {
      if (t < b.t - 0.001 || t >= b.t + b.dur || !b.n) continue;
      const i = Math.min(b.n, Math.floor((t - b.t) * fps + 1e-6) + 1);
      out[b.k] = urlArchivo(join(b.dir, `${String(i).padStart(5, '0')}.jpg`));
      hay = true;
    }
    return hay ? out : null;
  };
}

function codificador(salida, { fps, crf, preset }) {
  const p = spawn(binFfmpeg(), ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-preset', preset, '-crf', String(crf), '-pix_fmt', 'yuv420p', '-r', String(fps), salida], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
  let err = '';
  p.stderr.on('data', (d) => { err += d; });
  const fin = new Promise((ok, mal) => p.on('close', (c) => (c === 0 ? ok() : mal(new Error(`ffmpeg (trozo) falló: ${err.slice(-800)}`)))));
  const escribir = (buf) => new Promise((ok) => { if (p.stdin.write(buf)) ok(); else p.stdin.once('drain', ok); });
  return { escribir, cerrar: () => { p.stdin.end(); return fin; } };
}

/**
 * @param {object} o
 * @param {string} o.html         index.html de la composición
 * @param {string} o.base         base.mp4
 * @param {Array} o.tramos
 * @param {number} o.duracion
 * @param {string} o.audio        wav mezclado
 * @param {string} o.salida       mp4
 * @param {string} o.tmp          carpeta de trabajo
 * @param {number} o.escala       1 = 1080x1920, 0.5 = 540x960
 * @param {number} o.fps
 * @param {object} o.calidad      { jpeg, crf, preset }
 * @param {number} [o.workers]
 * @param {Function} [o.onPct]
 */
export async function renderizar({ html, base, tramos, duracion, audio, salida, tmp, escala = 1, fps = 30, calidad = {}, workers = 0, brolls = [], onPct = () => {} }) {
  const nav = buscarNavegador();
  if (!nav) throw new Error('No encuentro Chrome, Chromium ni Edge. Instala Google Chrome o pon su ruta en config.json ("chrome").');
  const { default: puppeteer } = await import('puppeteer-core');
  const ancho = Math.round(1080 * escala / 2) * 2, alto = Math.round(1920 * escala / 2) * 2;
  const t0 = Date.now();
  mkdirSync(tmp, { recursive: true });
  const fot = await extraerFotogramas(base, tramos, join(tmp, 'fotogramas'), { ancho, alto, fps, calidad: escala < 1 ? 4 : 2 });
  const N = Math.max(1, Math.min(fot.n, Math.round(duracion * fps)));
  const extrasEn = await fotogramasBroll(brolls, join(tmp, 'broll'), { fps, escala });
  const tExtraer = Date.now() - t0;

  // Las pestañas comparten el compositor de Chrome: más de 2-3 no aceleran (y con Chrome normal, en vez de
  // chrome-headless-shell, las de fondo se frenan: una sola pestaña).
  const nW = workers > 0 ? workers : nav.rapido ? Math.max(1, Math.min(3, Math.floor(cpus().length / 4), Math.ceil(N / 90))) : 1;
  const navegador = await puppeteer.launch({ executablePath: nav.ruta, headless: nav.rapido ? 'shell' : true, args: ARGS_CHROME, protocolTimeout: 600000 });
  const segs = [];
  let hechos = 0;
  try {
    const porW = Math.ceil(N / nW);
    await Promise.all(Array.from({ length: nW }, async (_, w) => {
      const desde = w * porW, hasta = Math.min(N, desde + porW);
      if (desde >= hasta) return;
      const seg = join(tmp, `trozo_${String(w).padStart(2, '0')}.mp4`);
      segs[w] = seg;
      const page = await navegador.newPage();
      await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: escala });
      page.on('pageerror', (e) => log(`  [navegador] ${e.message.split('\n')[0]}`));
      await page.goto(urlArchivo(html), { waitUntil: 'load', timeout: 120000 });
      await page.evaluate(() => window.__rk.listo());
      const enc = codificador(seg, { fps, crf: calidad.crf ?? 18, preset: calidad.preset ?? 'medium' });
      for (let i = desde; i < hasta; i++) {
        const t = i / fps;
        const src = urlArchivo(join(fot.dir, `${String(Math.min(fot.n, i + 1)).padStart(5, '0')}.jpg`));
        await page.evaluate((tt, s, x) => window.__rk.fotograma(tt, s, x), t, src, extrasEn(t));
        const buf = await page.screenshot({ type: 'jpeg', quality: calidad.jpeg ?? 92, optimizeForSpeed: true, captureBeyondViewport: false });
        await enc.escribir(buf);
        hechos++;
        if (hechos % 15 === 0) onPct(Math.round((hechos / N) * 100));
      }
      await enc.cerrar();
      await page.close();
    }));
  } finally {
    await navegador.close().catch(() => {});
  }
  const tCaptura = Date.now() - t0 - tExtraer;
  const lista = join(tmp, 'trozos.txt');
  writeFileSync(lista, segs.filter(Boolean).map((s) => `file '${s.replace(/\\/g, '/')}'`).join('\n'));
  mkdirSync(join(salida, '..'), { recursive: true });
  await ffmpegAsync(['-f', 'concat', '-safe', '0', '-i', lista, '-i', audio, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', escala < 1 ? '128k' : '256k',
    '-t', String(r3(N / fps)), '-movflags', '+faststart', salida]);
  rmSync(tmp, { recursive: true, force: true });
  onPct(100);
  const total = Date.now() - t0;
  log(`  render ${ancho}x${alto}@${fps}: ${N} fotogramas, ${nW} pestañas (${nav.origen}), extraer ${(tExtraer / 1000).toFixed(1)} s, capturar ${(tCaptura / 1000).toFixed(1)} s (${(N / (tCaptura / 1000)).toFixed(1)} fps), total ${(total / 1000).toFixed(1)} s`);
  return { salida, fotogramas: N, ms: total, navegador: nav.origen };
}

/**
 * Abre el navegador de render (chrome-headless-shell si lo hay). Se puede compartir entre varias capturas.
 * soloMedir: para abrir composiciones y medirlas, sin capturar vídeo (las pruebas): ver ARGS_CHROME_MEDIR.
 */
export async function abrirNavegador({ soloMedir = false } = {}) {
  const nav = buscarNavegador();
  if (!nav) throw new Error('No encuentro Chrome, Chromium ni Edge. Instala Google Chrome o pon su ruta en config.json ("chrome").');
  const { default: puppeteer } = await import('puppeteer-core');
  const b = await puppeteer.launch({ executablePath: nav.ruta, headless: nav.rapido ? 'shell' : true, args: soloMedir ? ARGS_CHROME_MEDIR : ARGS_CHROME, protocolTimeout: 600000 });
  b.__rk = nav;
  return b;
}

/**
 * Captura solo unos tramos de la composición (vista previa ligera). `fotos` = { fotos: carpeta, fpsFotos, n }:
 * los fotogramas del vídeo ya sacados (los comparten todos los estilos). Devuelve [{ a, b, mp4 }] a fpsFotos.
 */
export async function capturarRangos({ html, fotos, rangos, escala, tmp, navegador, calidad = {}, brolls = [], onPct = () => {} }) {
  mkdirSync(tmp, { recursive: true });
  const fps = fotos.fpsFotos;
  const extrasEn = await fotogramasBroll(brolls, join(tmp, 'broll'), { fps, escala });
  const propio = !navegador;
  const b = navegador || await abrirNavegador();
  const total = rangos.reduce((s, [x, y]) => s + Math.max(1, Math.round((y - x) * fps)), 0);
  let hechos = 0;
  const out = [];
  const t0 = Date.now();
  const page = await b.newPage();
  try {
    await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: escala });
    page.on('pageerror', (e) => log(`  [navegador] ${e.message.split('\n')[0]}`));
    await page.goto(urlArchivo(html), { waitUntil: 'load', timeout: 120000 });
    await page.evaluate(() => window.__rk.listo());
    const tCarga = Date.now() - t0;
    for (const [k, [a, bb]] of rangos.entries()) {
      // el tramo empieza en un fotograma exacto de las fotos
      const i0 = Math.round(a * fps), N = Math.max(1, Math.round((bb - a) * fps));
      const mp4 = join(tmp, `r${k}.mp4`);
      const enc = codificador(mp4, { fps, crf: calidad.crf ?? 20, preset: calidad.preset ?? 'ultrafast' });
      for (let i = 0; i < N; i++) {
        const n = Math.min(fotos.n, i0 + i + 1);
        await page.evaluate((tt, s, x) => window.__rk.fotograma(tt, s, x), (i0 + i) / fps, fotos.n ? urlArchivo(join(fotos.fotos, `${String(n).padStart(5, '0')}.jpg`)) : null, extrasEn((i0 + i) / fps));
        await enc.escribir(await page.screenshot({ type: 'jpeg', quality: calidad.jpeg ?? 80, optimizeForSpeed: true, captureBeyondViewport: false }));
        if (++hechos % 5 === 0) onPct(Math.round((hechos / total) * 100));
      }
      await enc.cerrar();
      out.push({ a: r3(i0 / fps), b: r3((i0 + N) / fps), mp4 });
    }
    if (process.env.REELKIT_DEBUG) log(`  [rangos] cargar ${tCarga} ms, capturar ${Date.now() - t0 - tCarga} ms (${hechos} fotogramas)`);
  } finally {
    await page.close().catch(() => {});
    if (propio) await b.close().catch(() => {});
  }
  return out;
}

export const hayNavegador = () => !!buscarNavegador();
export { existsSync };
