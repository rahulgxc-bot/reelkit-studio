/**
 * PREPARAR — de uno o varios clips en bruto a un único base.mp4 vertical (1080x1920, 30 fps, SDR) con los
 * silencios, las tomas repetidas y los arranques en falso quitados, y la voz a -16 LUFS.
 *
 * Métodos de corte (config.cortes.metodo):
 *  - "palabras" (por defecto): con los tiempos por palabra de Whisper de cada clip (ver cortes.mjs).
 *  - "silencio": silencedetect de ffmpeg (si Whisper no está o falla).
 *  - "ninguno".
 * Varios clips se unen en orden. El HDR del móvil (PQ o HLG) se pasa a SDR bt709.
 */
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, basename } from 'node:path';
import { ffmpegAsync, shAsync, probe, binFfmpeg, log, r3 } from './util.mjs';
import { quitarRetomas, trozosPorPalabras } from './cortes.mjs';
import { encuadreCara } from './encuadre.mjs';

export async function detectarSilencios(file, db, minSeg) {
  const r = await shAsync(binFfmpeg(), ['-hide_banner', '-nostats', '-i', file, '-af', `silencedetect=noise=${db}dB:d=${minSeg}`, '-f', 'null', '-']).catch((e) => ({ stderr: String(e.message || '') }));
  const txt = r.stderr || '';
  const ini = [...txt.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Math.max(0, Number(m[1])));
  const fin = [...txt.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  return ini.map((s, i) => ({ inicio: s, fin: fin[i] ?? Infinity }));
}

/** (método "silencio") Lo que queda entre silencios, con margen y fusionando huecos mínimos. */
export function trozosConVoz(duracion, silencios, c, esUltimoClip) {
  const voz = [];
  let pos = 0;
  for (const s of silencios) { if (s.inicio > pos) voz.push([pos, s.inicio]); pos = Math.min(duracion, s.fin); }
  if (duracion > pos) voz.push([pos, duracion]);
  const conMargen = voz.map(([a, b]) => [Math.max(0, a - c.margen_antes), Math.min(duracion, b + c.margen_despues)]);
  const fusion = [];
  for (const t of conMargen) { const u = fusion.at(-1); if (u && t[0] - u[1] < 0.12) u[1] = Math.max(u[1], t[1]); else fusion.push([...t]); }
  const utiles = fusion.filter(([a, b]) => b - a >= 0.2);
  if (esUltimoClip && utiles.length) utiles.at(-1)[1] = Math.min(duracion, utiles.at(-1)[1] + c.cola_final);
  return utiles.length ? utiles : [[0, duracion]];
}

/**
 * Cadena de vídeo: HDR → SDR, 30 fps, 1080x1920. Vertical: recorte. Horizontal con `encuadre` (encuadre.mjs): ventana
 * 9:16 de todo el alto que sigue la cara. Horizontal sin cara: centrado sobre su propio fondo desenfocado.
 */
export function cadenaVideo(info, { ancho = 1080, alto = 1920, fps = 30, prefijo = '', encuadre = null } = {}) {
  const sdr = info.hdr
    ? 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p,'
    : '';
  const pre = `setpts=PTS-STARTPTS,fps=${fps},`;
  if (info.h >= info.w) return { grafo: (ent, sal) => `${ent}${pre}scale=${ancho}:${alto}:force_original_aspect_ratio=increase:flags=lanczos,crop=${ancho}:${alto},${sdr}setsar=1,format=yuv420p${sal}` };
  if (encuadre?.anchoVentana && /^[-+*0-9.,()a-z]+$/.test(encuadre.x || '')) {
    // la x es una expresión de t (tiempo del clip, por el setpts de arriba); solo números, t, clip y + - *
    const w = Math.round(encuadre.anchoVentana);
    return { grafo: (ent, sal) => `${ent}${pre}crop=${w}:${info.h}:x='${encuadre.x}':y=0,scale=${ancho}:${alto}:flags=lanczos,${sdr}setsar=1,format=yuv420p${sal}` };
  }
  return {
    grafo: (ent, sal) => `${ent}${pre}${sdr}split[${prefijo}hz_a][${prefijo}hz_b];[${prefijo}hz_a]scale=${ancho}:${alto}:force_original_aspect_ratio=increase,crop=${ancho}:${alto},boxblur=40:2,eq=brightness=-0.1[${prefijo}hz_bg];` +
      `[${prefijo}hz_b]scale=${ancho}:-2:flags=lanczos[${prefijo}hz_fg];[${prefijo}hz_bg][${prefijo}hz_fg]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p${sal}`,
  };
}

/**
 * Codifica los trozos de uno o varios clips en UNA sola pasada (trim + concat en el mismo grafo). Los bordes van a la
 * rejilla de fotogramas, así audio y vídeo miden lo mismo y no se desincronizan con muchos cortes. Microfundido de
 * audio en cada corte. (Antes, con varios clips, se unían archivos intermedios con el concat de copia, y los tiempos
 * del segundo clip volvían a empezar: el render se cortaba en la unión.)
 * @param {Array<{clip, info, partes}>} lista
 */
async function codificarTrozos(lista, salida, { fps, fundido, ancho, alto, encuadres = [] }) {
  const args = [];
  const g = [];
  const etiquetas = [];
  let nEnt = 0;
  for (const [ci, { clip, info, partes }] of lista.entries()) {
    const iv = nEnt++;
    args.push('-i', clip);
    let ia = `${iv}:a`;
    if (!info.tieneAudio) { args.push('-f', 'lavfi', '-t', String(Math.ceil(info.duracion + 1)), '-i', 'anullsrc=r=48000:cl=stereo'); ia = `${nEnt++}:a`; }
    const N = partes.length;
    const vid = cadenaVideo(info, { ancho, alto, fps, prefijo: `c${ci}`, encuadre: encuadres[ci] });
    g.push(vid.grafo(`[${iv}:v]`, `,split=${N}${partes.map((_, i) => `[c${ci}s${i}]`).join('')}`));
    g.push(`[${ia}]asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,asplit=${N}${partes.map((_, i) => `[c${ci}r${i}]`).join('')}`);
    partes.forEach((p, i) => {
      const d = p.b - p.a;
      g.push(`[c${ci}s${i}]trim=start=${p.a.toFixed(4)}:end=${p.b.toFixed(4)},setpts=PTS-STARTPTS[c${ci}v${i}]`);
      g.push(`[c${ci}r${i}]atrim=start=${p.a.toFixed(4)}:end=${p.b.toFixed(4)},asetpts=PTS-STARTPTS,afade=t=in:d=${fundido},afade=t=out:st=${Math.max(0, d - fundido).toFixed(4)}:d=${fundido}[c${ci}a${i}]`);
      etiquetas.push(`[c${ci}v${i}][c${ci}a${i}]`);
    });
  }
  g.push(`${etiquetas.join('')}concat=n=${etiquetas.length}:v=1:a=1[v][acat]`);
  g.push('[acat]loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[a]');
  await ffmpegAsync([...args, '-filter_complex', g.join(';'), '-map', '[v]', '-map', '[a]',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-g', String(fps), '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', salida]);
}

/**
 * @param {object} o
 * @param {string[]} o.clips           vídeos en orden
 * @param {string} o.dir               carpeta del proyecto
 * @param {object} o.cfg               config() completa
 * @param {Array|null} o.palabrasPorClip  palabras de Whisper de cada clip en bruto (o null → silencios)
 * @returns {Promise<{ base, duracion, cortes, palabras?, metodo, detalle }>}
 */
export async function preparar({ clips, dir, cfg, palabrasPorClip = null }) {
  const c = cfg.cortes;
  const { ancho, alto, fps } = cfg.video;
  const tmp = join(dir, '.tmp-preparar');
  mkdirSync(tmp, { recursive: true });
  let metodo = c.metodo || 'palabras';
  if (metodo === 'palabras' && !palabrasPorClip) metodo = 'silencio';
  const detalle = [];
  if (metodo === 'palabras' && c.retomas !== false) {
    const todas = palabrasPorClip.flatMap((ws, ci) => ws.map((w) => Object.assign(w, { ci })));
    detalle.push(...quitarRetomas(todas));
  }

  const infos = clips.map((cl) => probe(cl));
  const porClip = [];
  for (const [ci, clip] of clips.entries()) {
    const info = infos[ci];
    const ultimo = ci === clips.length - 1;
    let partes;
    if (metodo === 'palabras' && (palabrasPorClip[ci] || []).length < 2) {
      // un clip sin voz (b-roll, música): entero, sin cortar (antes desaparecía sin avisar)
      partes = [{ a: 0, b: info.duracion, palabras: palabrasPorClip[ci] || [] }];
      detalle.push(`${basename(clip)}: sin voz → entero`);
    } else if (metodo === 'palabras') {
      const r = trozosPorPalabras(clip, info, palabrasPorClip[ci], c, ultimo);
      partes = r.trozos.map((t) => ({ a: t.a, b: t.b, palabras: t.palabras }));
      detalle.push(`${basename(clip)}: voz ${r.voz} dB, ruido ${r.ruido} dB, ${r.pausas} pausas → ${partes.length} trozos`);
    } else if (metodo === 'silencio') {
      partes = trozosConVoz(info.duracion, await detectarSilencios(clip, c.silencio_db, c.silencio_min_seg), c, ultimo).map(([a, b]) => ({ a, b }));
    } else {
      partes = [{ a: 0, b: info.duracion }];
    }
    // a la rejilla de fotogramas (y nunca más allá del final)
    partes = partes.map((p) => ({ ...p, a: Math.round(p.a * fps) / fps, b: Math.min(Math.floor(info.duracion * fps) / fps, Math.round(p.b * fps) / fps) }))
      .filter((p) => p.b - p.a >= 1 / fps);
    const quitado = info.duracion - partes.reduce((s, p) => s + p.b - p.a, 0);
    log(`  ${basename(clip)}: ${info.duracion.toFixed(1)} s, ${info.w}x${info.h}${info.hdr ? ' HDR→SDR' : ''}, ${partes.length} trozo(s), quito ${quitado.toFixed(1)} s`);
    porClip.push(partes);
  }
  if (!porClip.some((p) => p.length)) throw new Error('No queda nada del vídeo después de quitar los silencios. ¿Tiene voz? Prueba con otro vídeo o desactiva el corte de silencios (cortes.metodo: "ninguno").');

  // tiempos del reel y palabras en tiempo del reel
  const cortes = [], palabras = [];
  let t = 0;
  porClip.forEach((partes, ci) => partes.forEach((p) => {
    const d = p.b - p.a;
    cortes.push({ inicio: r3(t), fin: r3(t + d), clip: basename(clips[ci]), clip_inicio: r3(p.a), clip_fin: r3(p.b) });
    for (const w of p.palabras || []) palabras.push({ texto: w.texto, inicio: r3(Math.max(t, t + w.inicio - p.a)), fin: r3(Math.min(t + d, t + w.fin - p.a)) });
    t += d;
  }));

  const base = join(dir, 'base.mp4');
  const conPartes = clips.map((clip, ci) => ({ clip, info: infos[ci], partes: porClip[ci] })).filter((x) => x.partes.length);
  // horizontales → 9:16 siguiendo la cara (config video.horizontal: 'cara' | 'desenfoque')
  const encuadres = await Promise.all(conPartes.map(async ({ clip, info }) => {
    if (info.w <= info.h || cfg.video.horizontal === 'desenfoque') return null;
    const e = await encuadreCara(clip, info).catch(() => null);
    log(`  ${basename(clip)}: horizontal → ${e ? `9:16 siguiendo la cara (${Math.round(e.conCara * 100)} % con cara, ${e.puntos.length} puntos)` : 'sin cara: fondo desenfocado'}`);
    if (e) detalle.push(`${basename(clip)}: encuadre siguiendo la cara`);
    return e;
  }));
  await codificarTrozos(conPartes, base, { fps, fundido: c.fundido_corte ?? 0.015, ancho, alto, encuadres });
  const duracion = probe(base).duracion;
  writeFileSync(join(dir, 'cortes.json'), JSON.stringify(cortes, null, 2));
  writeFileSync(join(dir, 'cortes-detalle.txt'), detalle.join('\n') + '\n');
  rmSync(tmp, { recursive: true, force: true });
  log(`  base.mp4: ${duracion.toFixed(2)} s, ${Math.max(0, cortes.length - 1)} corte(s) (${metodo})`);
  return { base, duracion, cortes, metodo, detalle, palabras: metodo === 'palabras' ? palabras : undefined };
}
