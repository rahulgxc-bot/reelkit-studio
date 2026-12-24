/**
 * Busca un Chrome para puppeteer-core.
 * Orden: config.chrome / REELKIT_CHROME / PUPPETEER_EXECUTABLE_PATH → chrome-headless-shell (REELKIT_HOME/navegador o
 * caché de puppeteer: es el más rápido haciendo capturas) → Chrome, Chromium o Edge del sistema → Chrome de la caché.
 * instalarNavegador() descarga chrome-headless-shell en REELKIT_HOME/navegador (unos 100 MB) con @puppeteer/browsers.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join, delimiter } from 'node:path';
import { homedir, platform } from 'node:os';
import { config, H } from './util.mjs';

function sistema() {
  const so = platform();
  if (so === 'win32') {
    const bases = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean);
    const rel = [['Google', 'Chrome', 'Application', 'chrome.exe'], ['Chromium', 'Application', 'chrome.exe'], ['Microsoft', 'Edge', 'Application', 'msedge.exe']];
    return bases.flatMap((b) => rel.map((r) => join(b, ...r)));
  }
  if (so === 'darwin') {
    return ['Google Chrome', 'Chromium', 'Microsoft Edge'].flatMap((n) => [
      `/Applications/${n}.app/Contents/MacOS/${n}`, join(homedir(), 'Applications', `${n}.app`, 'Contents', 'MacOS', n)]);
  }
  const nombres = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'microsoft-edge-stable'];
  return (process.env.PATH || '').split(delimiter).filter(Boolean).flatMap((d) => nombres.map((n) => join(d, n)));
}

const EXES = {
  chrome: ['chrome.exe', 'chrome', join('Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing')],
  'chrome-headless-shell': ['chrome-headless-shell.exe', 'chrome-headless-shell'],
};

function enCache(raiz, tipo) {
  const dir = join(raiz, tipo);
  if (!existsSync(dir)) return [];
  const out = [];
  for (const v of readdirSync(dir).sort().reverse()) {
    let subs = [];
    try { subs = readdirSync(join(dir, v)); } catch { continue; }
    for (const s of subs) for (const e of EXES[tipo]) out.push(join(dir, v, s, e));
  }
  return out;
}

const cachePuppeteer = () => process.env.PUPPETEER_CACHE_DIR || join(homedir(), '.cache', 'puppeteer');

/** { ruta, origen, rapido } o null si no hay ningún navegador. rapido = chrome-headless-shell. */
export function buscarNavegador() {
  const cfg = config();
  for (const [r, o] of [[cfg.chrome, 'config.json'], [process.env.REELKIT_CHROME, 'REELKIT_CHROME'], [process.env.PUPPETEER_EXECUTABLE_PATH, 'PUPPETEER_EXECUTABLE_PATH']]) {
    if (r && existsSync(r)) return { ruta: r, origen: o, rapido: /headless[-_]shell/i.test(r) };
  }
  for (const r of [...enCache(H('navegador'), 'chrome-headless-shell'), ...enCache(cachePuppeteer(), 'chrome-headless-shell')]) {
    if (existsSync(r)) return { ruta: r, origen: 'chrome-headless-shell', rapido: true };
  }
  for (const r of sistema()) if (existsSync(r)) return { ruta: r, origen: 'sistema', rapido: false };
  for (const r of enCache(cachePuppeteer(), 'chrome')) if (existsSync(r)) return { ruta: r, origen: 'caché de puppeteer', rapido: false };
  return null;
}

/** Descarga chrome-headless-shell (estable) en REELKIT_HOME/navegador. Devuelve la ruta del ejecutable. */
export async function instalarNavegador({ onProgreso } = {}) {
  const b = await import('@puppeteer/browsers');
  const plataforma = b.detectBrowserPlatform();
  const browser = b.Browser.CHROMEHEADLESSSHELL;
  const buildId = await b.resolveBuildId(browser, plataforma, 'stable');
  const r = await b.install({ browser, buildId, cacheDir: H('navegador'), platform: plataforma,
    downloadProgressCallback: (hecho, total) => onProgreso?.(Math.round((hecho / Math.max(1, total)) * 100)) });
  return r.executablePath;
}

/** Argumentos de Chrome para capturas rápidas y deterministas. */
export const ARGS_CHROME = ['--disable-gpu', '--run-all-compositor-stages-before-draw', '--disable-frame-rate-limit', '--disable-gpu-vsync',
  '--allow-file-access-from-files', '--hide-scrollbars', '--mute-audio', '--no-first-run', '--no-default-browser-check',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  '--force-color-profile=srgb', '--font-render-hinting=none', '--disable-extensions',
  // sin red: la composición es local (file:// y data:). Si algo inyectado intentara mandar datos fuera, no llega.
  '--proxy-server=127.0.0.1:9', '--proxy-bypass-list=<-loopback>', '--disable-component-update', '--disable-domain-reliability', '--no-pings'];

/**
 * Para abrir composiciones solo para medirlas (las pruebas): sin --run-all-compositor-stages-before-draw ni
 * --disable-frame-rate-limit. Juntas hacen que Chrome dibuje sin parar aunque no haya nada que dibujar (varios núcleos
 * al 100 %, también sin pestañas); en un equipo de 4 núcleos con dos Chrome abiertos, las páginas dejan de cargar.
 */
export const ARGS_CHROME_MEDIR = ARGS_CHROME.filter((a) => a !== '--run-all-compositor-stages-before-draw' && a !== '--disable-frame-rate-limit');
