#!/usr/bin/env node
/**
 * ARRANCAR REELKIT: lo que ejecuta el acceso directo.
 *
 *   node instalar/arrancar.mjs [--no-abrir] [--puerto 4777] [--espera 60] [--home carpeta-de-datos]
 *
 * 1. Si el panel ya responde en 127.0.0.1:<puerto>, solo abre el navegador.
 * 2. Si no, lanza `node panel/server.mjs`, espera a que responda y abre el navegador.
 * 3. Se queda en marcha mientras el panel esté abierto. Para cerrarlo: cierra esta ventana o pulsa Ctrl+C.
 *
 * El puerto sale de --puerto, REELKIT_PUERTO o PORT (por defecto 4777).
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import { homedir } from 'node:os';

const RAIZ = resolve(fileURLToPath(import.meta.url), '..', '..');
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
// El acceso directo pasa --home si los datos no están en la carpeta por defecto (~/ReelKit).
if (opt('home')) process.env.REELKIT_HOME = resolve(opt('home'));
// El instalador crea un Python propio con faster-whisper en REELKIT_HOME/python: se le pasa al motor.
const pythonPropio = join(process.env.REELKIT_HOME || join(homedir(), 'ReelKit'), 'python',
  process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
if (!process.env.REELKIT_PYTHON && existsSync(pythonPropio)) process.env.REELKIT_PYTHON = pythonPropio;

export const puerto = Number(opt('puerto') || process.env.REELKIT_PUERTO || process.env.PORT || 4777);
const ESPERA_S = Number(opt('espera') || 60);
const URL_PANEL = `http://127.0.0.1:${puerto}/`;

/** true si algo responde por HTTP en esa URL (cualquier código de estado). */
export function responde(url, ms = 1500) {
  return new Promise((ok) => {
    const req = http.get(url, (res) => { res.resume(); ok(true); });
    req.setTimeout(ms, () => { req.destroy(); ok(false); });
    req.on('error', () => ok(false));
  });
}

export function abrirNavegador(url) {
  const [cmd, cmdArgs] = process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
    : process.platform === 'darwin' ? ['open', [url]]
    : ['xdg-open', [url]];
  try {
    const p = spawn(cmd, cmdArgs, { stdio: 'ignore', detached: true, windowsHide: true });
    p.on('error', () => console.log(`Abre esta dirección en tu navegador: ${url}`));
    p.unref();
  } catch {
    console.log(`Abre esta dirección en tu navegador: ${url}`);
  }
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/** Si falla y hay una ventana (acceso directo), espera a que se lea el error antes de cerrar. */
function salirConError(code) {
  if (!process.stdin.isTTY || args.includes('--sin-pausa')) process.exit(code);
  console.error('\nPulsa Enter para cerrar esta ventana.');
  process.stdin.resume();
  process.stdin.once('data', () => process.exit(code));
}

async function main() {
  const abrir = !args.includes('--no-abrir');
  console.log('ReelKit Studio');
  console.log('--------------');
  if (process.env.REELKIT_PYTHON) console.log(`Python para Whisper: ${process.env.REELKIT_PYTHON}`);

  if (await responde(URL_PANEL)) {
    console.log(`✓ El panel ya estaba abierto en ${URL_PANEL}`);
    if (abrir) abrirNavegador(URL_PANEL);
    return;
  }

  const servidor = join(RAIZ, 'panel', 'server.mjs');
  if (!existsSync(servidor)) {
    console.error(`✗ No encuentro ${servidor}. Vuelve a ejecutar el instalador.`);
    return salirConError(1);
  }

  console.log(`Arrancando el panel en ${URL_PANEL} …`);
  const hijo = spawn(process.execPath, [servidor], {
    cwd: RAIZ,
    stdio: 'inherit',
    env: { ...process.env, REELKIT_PUERTO: String(puerto) },
  });
  let terminado = false;
  hijo.on('exit', (code, senal) => {
    terminado = true;
    if (senal || code === 130 || code === 143) { console.log('ReelKit Studio cerrado.'); process.exit(0); }
    if (code) {
      console.error(`✗ El panel se ha cerrado con un error (código ${code}). Mira los mensajes de arriba.`);
      return salirConError(code);
    }
    process.exit(0);
  });
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { hijo.kill(s); });

  const limite = Date.now() + ESPERA_S * 1000;
  while (Date.now() < limite && !terminado) {
    if (await responde(URL_PANEL, 1000)) {
      console.log(`✓ Panel listo: ${URL_PANEL}`);
      console.log('  Deja esta ventana abierta mientras lo uses. Para cerrar ReelKit Studio, ciérrala o pulsa Ctrl+C.');
      if (abrir) abrirNavegador(URL_PANEL);
      return;
    }
    await dormir(400);
  }
  if (!terminado) console.error(`✗ El panel no responde tras ${ESPERA_S} s. Prueba a abrir ${URL_PANEL} a mano o ejecuta: npm run doctor`);
  // El proceso sigue vivo con el panel: si acaba respondiendo, se podrá abrir a mano.
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) main();
