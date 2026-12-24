// Compara el render final de un proyecto con un MP4 de referencia (p. ej. el del modo "fotogramas"), fotograma a
// fotograma con SSIM. Sirve para comprobar que el render mixto se ve igual que el de siempre.
//   REELKIT_HOME=… node pruebas/comparar-render.mjs <id> <referencia.mp4> [--modo mixto|fotogramas] [--sin-render]
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import * as motor from '../motor/index.mjs';

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
const modo = opt('modo') || 'mixto';
const sinRender = args.includes('--sin-render') && args.splice(args.indexOf('--sin-render'), 1);
const [id, ref] = args;
const HOME = process.env.REELKIT_HOME;
const cfgRuta = join(HOME, 'config.json');
const cfg = existsSync(cfgRuta) ? JSON.parse(readFileSync(cfgRuta, 'utf8')) : {};
writeFileSync(cfgRuta, JSON.stringify({ ...cfg, render: { ...(cfg.render || {}), modo } }, null, 2));
let salida;
const t0 = Date.now();
try {
  salida = sinRender ? join(HOME, 'proyectos', id, 'salida', 'final.mp4') : await motor.render(id);
} finally {
  writeFileSync(cfgRuta, JSON.stringify(cfg, null, 2));
}
if (!sinRender) console.log(`render ${modo}: ${((Date.now() - t0) / 1000).toFixed(1)} s → ${salida}`);
const r = spawnSync('ffmpeg', ['-hide_banner', '-i', salida, '-i', ref, '-lavfi', '[0:v][1:v]ssim=stats_file=-', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 28 });
const filas = [...r.stdout.matchAll(/n:(\d+) .*?All:([\d.]+)/g)].map((m) => ({ n: Number(m[1]), s: Number(m[2]) }));
if (!filas.length) { console.error(r.stderr.slice(-1500)); process.exit(1); }
const media = filas.reduce((a, f) => a + f.s, 0) / filas.length;
const peores = [...filas].sort((a, b) => a.s - b.s).slice(0, 8);
console.log(`SSIM medio ${media.toFixed(4)} en ${filas.length} fotogramas; peores: ${peores.map((f) => `n${f.n - 1}=${f.s.toFixed(3)}`).join(', ')}`);
const malos = filas.filter((f) => f.s < 0.9).length;
console.log(`${malos} fotogramas con SSIM < 0,9`);
process.exitCode = media > 0.95 && malos <= filas.length * 0.01 ? 0 : 1;
