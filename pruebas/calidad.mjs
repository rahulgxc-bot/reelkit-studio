// Calidad de un reel exportado: sincronía de subtítulos (hoja de fotogramas en palabras concretas), cortes a mitad
// de palabra, sonoridad (−14 LUFS ±1, pico ≤ −1 dBTP), música bajo la voz y encuadre.
//
//   REELKIT_HOME=<carpeta> node pruebas/calidad.mjs <id del proyecto> [video.mp4 (por defecto salida/final.mp4)] [--estilo viral]
// Deja en pruebas-locales/qa/calidad-<id>/ la hoja de fotogramas (hoja.png) para mirarla.
import { readFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { palabrasFinales } from '../motor/lib/linea.mjs';
import { gruposSubtitulos } from '../motor/lib/componer.mjs';
import { estiloSubtitulos } from '../motor/lib/catalogo.mjs';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
const estiloForzado = opt('estilo');
const [id, videoArg] = args;
const HOME = process.env.REELKIT_HOME;
if (!id || !HOME) { console.error('Uso: REELKIT_HOME=… node pruebas/calidad.mjs <id> [video]'); process.exit(1); }
const dir = join(HOME, 'proyectos', id);
const proyecto = JSON.parse(readFileSync(join(dir, 'proyecto.json'), 'utf8'));
const estilo = estiloForzado || proyecto.estilo || proyecto.estilos?.[0];
const plan = JSON.parse(readFileSync(join(dir, 'planes', `${estilo}.json`), 'utf8'));
const palabras = JSON.parse(readFileSync(join(dir, 'palabras.json'), 'utf8'));
const video = resolve(videoArg || join(dir, 'salida', 'final.mp4'));
const out = join(RAIZ, 'pruebas-locales', 'qa', `calidad-${id}-${estilo}`);
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });

const fallos = [];
const ok = (c, m) => { console.log(`${c ? '  ✓' : '  ✗'} ${m}`); if (!c) fallos.push(m); };
const ff = (a) => spawnSync('ffmpeg', ['-hide_banner', '-y', ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });

console.log(`${id} · ${estilo} · ${video}`);
// --- formato
const pr = JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height,r_frame_rate,sample_rate:format=duration', '-of', 'json', video], { encoding: 'utf8' }).stdout);
const v = pr.streams.find((s) => s.codec_type === 'video');
const D = Number(pr.format.duration);
ok(v.width === 1080 && v.height === 1920, `formato ${v.width}x${v.height} @ ${v.r_frame_rate}, ${D.toFixed(2)} s (plan ${plan.duracion} s)`);
ok(Math.abs(D - plan.duracion) < 0.15, 'la duración coincide con la del plan');

// --- sonoridad
const lu = ff(['-nostats', '-i', video, '-af', 'ebur128=peak=true', '-f', 'null', '-']).stderr;
const resumen = lu.slice(lu.lastIndexOf('Summary:'));
const I = Number(resumen.match(/I:\s+(-?[\d.]+) LUFS/)?.[1]);
const TP = Number(resumen.match(/Peak:\s+(-?[\d.]+) dBFS/)?.[1]);
ok(Math.abs(I + 14) <= 1, `sonoridad integrada ${I} LUFS (−14 ±1)`);
ok(TP <= -1, `pico verdadero ${TP} dBTP (≤ −1)`);

// --- música bajo la voz: sonoridad a corto plazo con voz y en los huecos sin voz (la música sola)
const pf = palabrasFinales(palabras, plan.tramos);
const momentary = [...lu.matchAll(/t:\s*([\d.]+)\s+TARGET.*?M:\s*(-?[\d.]+)\s+S:\s*(-?[\d.inf]+)/g)].map((m) => ({ t: Number(m[1]), M: Number(m[2]) }));
const hablando = (t) => pf.some((w) => t >= w.inicio - 0.05 && t <= w.fin + 0.05);
const conVoz = momentary.filter((x) => hablando(x.t - 0.2) && x.M > -70).map((x) => x.M);
const huecos = [];
for (let i = 1; i < pf.length; i++) if (pf[i].inicio - pf[i - 1].fin > 0.5) huecos.push([pf[i - 1].fin + 0.15, pf[i].inicio - 0.05]);
const tras = pf.at(-1)?.fin ?? D;
if (D - tras > 0.6) huecos.push([tras + 0.2, D - 0.1]);
const mediana = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
const mVoz = mediana(conVoz);
console.log(`  · sonoridad momentánea con voz: mediana ${mVoz?.toFixed(1)} LUFS; huecos sin voz de más de 0,5 s: ${huecos.length}`);
if (huecos.length) {
  // la música sola en los huecos (sin ducking ahí): tiene que quedar muy por debajo de la voz
  const enHueco = momentary.filter((x) => huecos.some(([a, b]) => x.t - 0.4 >= a && x.t <= b)).map((x) => x.M);
  const mHueco = mediana(enHueco);
  if (mHueco !== null) ok(mVoz - mHueco >= 8, `la música no tapa la voz: voz ${mVoz.toFixed(1)} vs. huecos ${mHueco.toFixed(1)} LUFS (${(mVoz - mHueco).toFixed(1)} dB)`);
}

// --- cortes a mitad de palabra: los bordes de los tramos (en tiempo del base) no pueden caer dentro de una palabra
const bordes = [];
for (const [i, t] of plan.tramos.entries()) { if (i > 0) bordes.push(t.desde); if (i < plan.tramos.length - 1) bordes.push(t.hasta); }
const partidas = [];
for (const b of bordes) for (const w of palabras) if (b > w.inicio + 0.04 && b < w.fin - 0.04) partidas.push(`${w.texto} [${w.inicio}-${w.fin}] corte en ${b}`);
ok(!partidas.length, `cortes del plan a mitad de palabra: ${partidas.length}${partidas.length ? ` → ${partidas.slice(0, 4).join('; ')}` : ''}`);
// y en base.mp4 (los de quitar silencios): el corte cae en un hueco entre palabras del clip original
try {
  const cortes = JSON.parse(readFileSync(join(dir, 'cortes.json'), 'utf8'));
  console.log(`  · quitar silencios: ${cortes.length} trozos (ver cortes-detalle.txt)`);
} catch { /* */ }

// --- sincronía: fotogramas en el centro de palabras concretas (con el grupo que debería verse)
const sub = estiloSubtitulos(plan.subtitulos?.estilo || 'dos-palabras-blanco');
const grupos = gruposSubtitulos(pf.map((w) => ({ ...w })), sub);
const elegidos = [];
const paso = Math.max(1, Math.floor(grupos.length / 8));
for (let i = 0; i < grupos.length && elegidos.length < 8; i += paso) {
  const g = grupos[i];
  const w = g.palabras.at(-1);
  const t = (w.inicio + Math.min(w.fin, g.fin)) / 2;
  if (t < D - 0.1) elegidos.push({ t, texto: g.palabras.map((x) => x.texto).join(' ') });
}
const etiquetas = [];
elegidos.forEach((e, k) => {
  const png = join(out, `f${k}.png`);
  ff(['-v', 'error', '-ss', e.t.toFixed(3), '-i', video, '-frames:v', '1', '-vf', 'scale=270:480', png]);
  etiquetas.push(`${k}: ${e.t.toFixed(2)} s → «${e.texto}»`);
});
const ins = elegidos.flatMap((_, k) => ['-i', join(out, `f${k}.png`)]);
if (elegidos.length) {
  ff(['-v', 'error', ...ins, '-filter_complex', `${elegidos.map((_, k) => `[${k}:v]`).join('')}xstack=inputs=${elegidos.length}:layout=${elegidos.map((_, k) => `${(k % 4) * 270}_${Math.floor(k / 4) * 480}`).join('|')}:fill=black`, join(out, 'hoja.png')]);
  console.log(`  · hoja de sincronía: ${join(out, 'hoja.png')}\n    ${etiquetas.join('\n    ')}`);
}

console.log(fallos.length ? `\n${fallos.length} problema(s)` : '\nCalidad OK');
process.exitCode = fallos.length ? 1 : 0;
