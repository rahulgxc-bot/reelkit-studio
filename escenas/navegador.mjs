/**
 * Busca un Chrome, Chromium o Edge en el sistema para usarlo con puppeteer-core.
 * Orden: variables REELKIT_CHROME / PUPPETEER_EXECUTABLE_PATH → instalaciones del sistema → caché de puppeteer.
 * Nada de rutas de usuario escritas a mano: todo sale de variables de entorno, del PATH o de la carpeta personal.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join, delimiter } from 'node:path';
import { homedir, platform } from 'node:os';

function candidatosSistema() {
  const so = platform();
  if (so === 'win32') {
    const bases = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean);
    const rel = [
      ['Google', 'Chrome', 'Application', 'chrome.exe'],
      ['Chromium', 'Application', 'chrome.exe'],
      ['Microsoft', 'Edge', 'Application', 'msedge.exe'],
    ];
    return bases.flatMap((b) => rel.map((r) => join(b, ...r)));
  }
  if (so === 'darwin') {
    return [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      join(homedir(), 'Applications', 'Google Chrome.app', 'Contents', 'MacOS', 'Google Chrome'),
    ];
  }
  // Linux y demás: lo que haya en el PATH
  const nombres = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'microsoft-edge-stable'];
  const dirs = (process.env.PATH || '').split(delimiter).filter(Boolean);
  return dirs.flatMap((d) => nombres.map((n) => join(d, n)));
}

function candidatosPuppeteer() {
  const raiz = process.env.PUPPETEER_CACHE_DIR || join(homedir(), '.cache', 'puppeteer');
  const out = [];
  for (const tipo of ['chrome', 'chrome-headless-shell']) {
    const dir = join(raiz, tipo);
    if (!existsSync(dir)) continue;
    // versiones más nuevas primero
    const versiones = readdirSync(dir).sort().reverse();
    for (const v of versiones) {
      const base = join(dir, v);
      let subs = [];
      try { subs = readdirSync(base); } catch { continue; }
      for (const s of subs) {
        const ejecutables = {
          chrome: ['chrome.exe', 'chrome', join('Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing')],
          'chrome-headless-shell': ['chrome-headless-shell.exe', 'chrome-headless-shell'],
        }[tipo];
        for (const e of ejecutables) out.push(join(base, s, e));
      }
    }
  }
  return out;
}

/** Ruta del navegador o null si no hay ninguno. */
export function buscarNavegador() {
  const env = [process.env.REELKIT_CHROME, process.env.PUPPETEER_EXECUTABLE_PATH].filter(Boolean);
  for (const c of [...env, ...candidatosSistema(), ...candidatosPuppeteer()]) {
    if (c && existsSync(c)) return c;
  }
  return null;
}
