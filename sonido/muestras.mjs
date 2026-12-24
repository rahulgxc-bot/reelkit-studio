#!/usr/bin/env node
/**
 * MUESTRAS DE SONIDO: genera un WAV de cada efecto y de cada género, mide su loudness con ffmpeg
 * (ebur128) y, con --espectros, dibuja un espectrograma PNG de cada uno para revisarlos a ojo.
 *
 *   node sonido/muestras.mjs [--salida carpeta] [--duracion 30] [--semilla 1] [--espectros] [--solo lofi,whoosh]
 *
 * Por defecto escribe en pruebas-locales/sonido/ (fuera del repo).
 */
import { spawnSync } from 'node:child_process';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';
import { escribirWav } from './dsp.mjs';
import { listarSfx, sintetizarSfx, listarGeneros } from './index.mjs';
import { componer } from './musica.mjs';

const DIR = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
const salida = resolve(opt('salida') || join(DIR, '..', 'pruebas-locales', 'sonido'));
const duracion = Number(opt('duracion') || 30), semilla = Number(opt('semilla') || 1);
const solo = opt('solo') ? new Set(opt('solo').split(',')) : null;
const espectros = args.includes('--espectros');
mkdirSync(salida, { recursive: true });

function medir(f) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', f, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' });
  if (r.error) return 'sin ffmpeg';
  const txt = (r.stderr || '').split('Summary:').pop() || '';
  const I = /I:\s+(-?[\d.]+) LUFS/.exec(txt), P = /Peak:\s+(-?[\d.]+) dBFS/.exec(txt), LRA = /LRA:\s+(-?[\d.]+) LU/.exec(txt);
  return `${I ? I[1] : '?'} LUFS · pico ${P ? P[1] : '?'} dBTP · LRA ${LRA ? LRA[1] : '?'} LU`;
}
function espectro(f) {
  const png = f.replace(/\.wav$/, '.png');
  spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', f, '-lavfi', 'showspectrumpic=s=1000x360:legend=1:scale=log:fscale=log:color=intensity', png]);
  return png;
}

const informe = [];
for (const s of listarSfx()) {
  if (solo && !solo.has(s.id)) continue;
  const f = join(salida, `sfx-${s.id}.wav`);
  escribirWav(f, sintetizarSfx(s.id, { semilla }));
  const m = medir(f); informe.push(`sfx ${s.id}: ${m}`); console.log(`sfx ${s.id.padEnd(10)} ${m}`);
  if (espectros) espectro(f);
}
for (const g of listarGeneros()) {
  if (solo && !solo.has(g.id)) continue;
  const t0 = performance.now();
  const { L, R, golpes, meta } = componer({ genero: g.id, duracion, semilla });
  const ms = Math.round(performance.now() - t0);
  const f = join(salida, `musica-${g.id}.wav`);
  escribirWav(f, L, R);
  writeFileSync(f.replace(/\.wav$/, '.json'), JSON.stringify({ golpes, meta }, null, 1));
  const m = medir(f);
  const linea = `música ${g.id}: ${meta.bpm} bpm, ${meta.progresion.join(' ')}, ${golpes.length} golpes, ${ms} ms · ${m}`;
  informe.push(linea); console.log(linea);
  if (espectros) espectro(f);
}
writeFileSync(join(salida, 'informe.txt'), informe.join('\n') + '\n');
