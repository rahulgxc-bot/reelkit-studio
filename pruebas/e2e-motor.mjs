// Casos difíciles con el motor REAL (sin panel): varios clips horizontales con un silencio largo en medio, y un
// vídeo sin voz. Uso:  REELKIT_HOME=<carpeta> node pruebas/e2e-motor.mjs <caso> <vídeos…>
//   caso = clips  → 2+ clips: unión, paso a 9:16 y corte del silencio largo
//   caso = sinvoz → vídeo solo con música o ruido: no se rompe y explica qué pasa
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import * as motor from '../motor/index.mjs';

const [caso, ...videos] = process.argv.slice(2);
if (!process.env.REELKIT_HOME || !caso || !videos.length) { console.error('Uso: REELKIT_HOME=… node pruebas/e2e-motor.mjs clips|sinvoz vídeos…'); process.exit(1); }
const fallos = [];
const ok = (c, m) => { console.log(`${c ? '  ✓' : '  ✗'} ${m}`); if (!c) fallos.push(m); };
const dur = (f) => Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout);
const dims = (f) => spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout.trim();

try {
  const t0 = Date.now();
  const { id, dir } = await motor.crearProyecto({ videos: videos.map((v) => resolve(v)), nombre: `qa-${caso}` });
  console.log(`Proyecto ${id}`);
  const pasos = [];
  let p;
  try {
    p = await motor.procesar(id, { onProgreso: (x) => { if (!pasos.includes(x.paso)) { pasos.push(x.paso); console.log(`    paso ${x.paso}/${x.total} ${x.nombre} (${((Date.now() - t0) / 1000).toFixed(1)} s)`); } } });
  } catch (e) {
    ok(false, `procesar lanzó: ${e.message.split('\n')[0]}`);
    throw e;
  }
  const base = join(dir, 'base.mp4');
  const D = dur(base);
  const entrada = videos.reduce((s, v) => s + dur(v), 0);
  console.log(`  · entrada ${entrada.toFixed(2)} s → base ${D.toFixed(2)} s (${((Date.now() - t0) / 1000).toFixed(1)} s en total); tiempos ${JSON.stringify(p.tiempos)}`);
  ok(dims(base) === '1080,1920', `base.mp4 en vertical: ${dims(base)}`);
  const palabras = JSON.parse(readFileSync(join(dir, 'palabras.json'), 'utf8'));
  const cortes = JSON.parse(readFileSync(join(dir, 'cortes.json'), 'utf8'));
  if (caso === 'clips') {
    ok(new Set(cortes.map((c) => c.clip)).size === videos.length, `usa los ${videos.length} clips (${[...new Set(cortes.map((c) => c.clip))].join(', ')})`);
    ok(entrada - D >= 3, `quita el silencio largo: ${(entrada - D).toFixed(2)} s menos`);
    // ningún hueco sin voz de más de 0,6 s en el vídeo final (el silencio de 3 s tiene que haber desaparecido)
    let maxHueco = 0;
    for (let i = 1; i < palabras.length; i++) maxHueco = Math.max(maxHueco, palabras[i].inicio - palabras[i - 1].fin);
    ok(maxHueco < 0.7, `hueco más largo entre palabras en base.mp4: ${maxHueco.toFixed(2)} s`);
    // la unión: el último trozo del clip 1 y el primero del clip 2, seguidos
    const i = cortes.findIndex((c, k) => k > 0 && c.clip !== cortes[k - 1].clip);
    if (i > 0) console.log(`  · unión en ${cortes[i].inicio} s: ${cortes[i - 1].clip} [${cortes[i - 1].clip_inicio}-${cortes[i - 1].clip_fin}] + ${cortes[i].clip} [${cortes[i].clip_inicio}-${cortes[i].clip_fin}]`);
  } else {
    console.log(`  · palabras: ${palabras.length}; estado ${p.estado}; aviso: ${p.aviso || '(ninguno)'}`);
    ok(D > 1, `no se queda vacío: base de ${D.toFixed(2)} s`);
    ok(!!p.aviso, 'explica que no ha encontrado voz');
  }
  for (const e of p.estilos) ok(existsSync(join(dir, 'previas', `${e}.mp4`)), `vista previa ${e}`);
  const t1 = Date.now();
  await motor.elegirEstilo(id, 'limpio');
  const final = await motor.render(id);
  ok(dims(final) === '1080,1920' && Math.abs(dur(final) - (await motor.leerProyecto(id)).plan.duracion) < 0.2, `render final en ${((Date.now() - t1) / 1000).toFixed(1)} s → ${final}`);
  console.log(`  · id=${id}`);
} catch (e) {
  console.error('❌', e.stack || e.message);
  if (!fallos.length) fallos.push(e.message);
}
console.log(fallos.length ? `\n${fallos.length} FALLO(S)` : '\nTODO BIEN');
process.exit(fallos.length ? 1 : 0);
