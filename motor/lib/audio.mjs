/**
 * AUDIO — mezcla final con ffmpeg:
 *  - voz: los tramos del base.mp4 con microfundidos, más su ganancia y los ajustes por tramos;
 *  - música: con "carve" (le quita las bandas de la voz) y un ducking suave que sigue a la voz, a 17-18 dB por
 *    debajo de la voz (medido en LUFS), y se baja poco a poco al final;
 *  - sfx: cada uno normalizado a pico y al 30 % (o lo que diga el evento);
 *  - máster a -14 LUFS y pico real por debajo de -1,5 dBTP.
 */
import { join } from 'node:path';
import { mkdirSync, existsSync, renameSync, readFileSync, writeFileSync } from 'node:fs';
import { ffmpegAsync, shAsync, binFfmpeg, r3, log, hash } from './util.mjs';
import { generarMusica, generarSfx, listarSfx, sfxIA } from './puentes.mjs';

/** { I, TP, LRA } con ebur128 (true peak). */
// asíncrono a propósito: con spawnSync se para todo el proceso (el panel, las otras vistas previas, el navegador)
const ffmpegSalida = (args) => shAsync(binFfmpeg(), args).catch((e) => ({ stderr: String(e.message || '') }));

export async function medir(ruta, filtroPrevio = '') {
  const r = await ffmpegSalida(['-hide_banner', '-nostats', '-i', ruta, '-af', `${filtroPrevio ? filtroPrevio + ',' : ''}ebur128=peak=true`, '-f', 'null', '-']);
  const txt = r.stderr || '';
  const resumen = txt.slice(txt.lastIndexOf('Summary:'));
  const num = (re) => { const m = resumen.match(re); return m ? Number(m[1]) : null; };
  return { I: num(/I:\s+(-?[\d.]+) LUFS/), LRA: num(/LRA:\s+(-?[\d.]+) LU/), TP: num(/True peak:\s+Peak:\s+(-?[\d.]+) dBFS/) };
}

const picos = new Map();
const enCursoVoz = new Map();
function vozEnCurso(ruta, fn) {
  if (!enCursoVoz.has(ruta)) enCursoVoz.set(ruta, fn().finally(() => enCursoVoz.delete(ruta)));
  return enCursoVoz.get(ruta);
}
const lufsMusica = new Map();
async function picoDb(ruta) {
  if (picos.has(ruta)) return picos.get(ruta);
  const r = await ffmpegSalida(['-hide_banner', '-nostats', '-i', ruta, '-af', 'volumedetect', '-f', 'null', '-']);
  const m = (r.stderr || '').match(/max_volume:\s+(-?[\d.]+) dB/);
  const v = m ? Number(m[1]) : 0;
  picos.set(ruta, v);
  return v;
}

/** Filtros volume=…:enable='between(t,a,b)' para los ajustes de una pista. */
function ajustesDe(plan, pista) {
  return (plan.audio?.ajustes || []).filter((a) => a.pista === pista && Number.isFinite(a.db)).map((a) => {
    const d = a.desde ?? 0, h = a.hasta ?? plan.duracion;
    return `volume=${a.db}dB:enable='between(t,${r3(d)},${r3(h)})'`;
  });
}

/** Voz del vídeo final (tramos del base con microfundidos) → wav. */
export async function vozFinal(base, tramos, salida, { fundido = 0.015 } = {}) {
  const g = [];
  tramos.forEach((t, i) => {
    const d = t.hasta - t.desde;
    g.push(`[0:a]atrim=start=${t.desde.toFixed(4)}:end=${t.hasta.toFixed(4)},asetpts=PTS-STARTPTS,afade=t=in:d=${fundido},afade=t=out:st=${Math.max(0, d - fundido).toFixed(4)}:d=${fundido}[a${i}]`);
  });
  g.push(`${tramos.map((_, i) => `[a${i}]`).join('')}concat=n=${tramos.length}:v=0:a=1,aresample=48000,aformat=channel_layouts=stereo[a]`);
  await ffmpegAsync(['-i', base, '-filter_complex', g.join(';'), '-map', '[a]', '-c:a', 'pcm_s16le', salida]);
  return salida;
}

/**
 * @param {object} o
 * @param {object} o.plan
 * @param {string} o.base       base.mp4
 * @param {Array} o.sonidos     [{ t, sonido, volumen }] (de componer)
 * @param {string} o.dir        carpeta de trabajo
 * @param {object} o.cfg        config()
 * @param {boolean} [o.rapido]  vista previa: una sola pasada de loudness
 * @returns {Promise<{ wav, medida, vozLufs, musicaLufs }>}
 */
export async function mezclar({ plan, base, sonidos = [], dir, cfg, rapido = false, dirCache }) {
  mkdirSync(dir, { recursive: true });
  const D = plan.duracion;
  const A = cfg.audio;
  const gVoz = plan.audio?.voz?.ganancia || 0;
  const filtrosVoz = [`volume=${gVoz}dB`, ...ajustesDe(plan, 'voz')].join(',');
  // la voz (y su loudness) es la misma para todos los estilos con los mismos tramos: se guarda en la caché del proyecto
  let voz, vozLufs;
  if (dirCache) {
    mkdirSync(dirCache, { recursive: true });
    const clave = hash(JSON.stringify(plan.tramos)).toString(36);
    voz = join(dirCache, `voz-${clave}.wav`);
    const fLufs = join(dirCache, `voz-${clave}-${hash(filtrosVoz).toString(36)}.json`);
    if (!existsSync(voz)) await vozEnCurso(voz, () => vozFinal(base, plan.tramos, voz + '.tmp.wav').then(() => renameSync(voz + '.tmp.wav', voz)));
    if (existsSync(fLufs)) vozLufs = JSON.parse(readFileSync(fLufs, 'utf8')).I;
    else { vozLufs = (await medir(voz, filtrosVoz)).I ?? -16; writeFileSync(fLufs, JSON.stringify({ I: vozLufs })); }
  } else {
    voz = await vozFinal(base, plan.tramos, join(dir, 'voz.wav'));
    vozLufs = (await medir(voz, filtrosVoz)).I ?? -16;
  }

  // --- música
  const m = plan.audio?.musica || {};
  let musicaWav = null, musicaLufs = null;
  const conMusica = m.genero && m.genero !== 'ninguna' && m.volumenDb !== null && m.activa !== false;
  if (conMusica) {
    const tM = Date.now();
    const g = await generarMusica({ genero: m.genero, bpm: m.bpm, duracion: D + 1, semilla: m.semilla ?? plan.semilla ?? 1 });
    if (process.env.REELKIT_DEBUG) log(`  [audio] música ${m.genero}: ${Date.now() - tM} ms`);
    // carve (bandas de la voz) + ducking suave con la voz como llave; luego se mide y se pone a su sitio
    const proc = join(dir, 'musica-proc.wav');
    const carve = 'equalizer=f=320:t=q:w=1.0:g=-2,equalizer=f=1700:t=q:w=1.1:g=-4,equalizer=f=3400:t=q:w=1.2:g=-4.5';
    if (rapido) {
      // vista previa: sin carve ni ducking (la diferencia no se oye en el móvil y ahorra dos pasadas)
      await ffmpegAsync(['-i', g.wav, '-af', `atrim=0:${r3(D)},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo`, '-c:a', 'pcm_s16le', proc]);
    } else {
      await ffmpegAsync(['-i', g.wav, '-i', voz, '-filter_complex',
        `[0:a]atrim=0:${r3(D)},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,${carve}[m];[1:a]${filtrosVoz}[k];` +
        `[m][k]sidechaincompress=threshold=0.04:ratio=3:attack=20:release=350:makeup=1[d]`,
        '-map', '[d]', '-c:a', 'pcm_s16le', proc]);
    }
    // en la vista previa la música va sin procesar: su loudness solo depende del archivo y la duración
    const claveM = `${g.wav}|${r3(D)}`;
    if (rapido && lufsMusica.has(claveM)) musicaLufs = lufsMusica.get(claveM);
    else { musicaLufs = (await medir(proc)).I; if (rapido) lufsMusica.set(claveM, musicaLufs); }
    const objetivo = vozLufs + (m.volumenDb ?? -A.musicaBajoVozDb);
    const gan = musicaLufs === null || !Number.isFinite(musicaLufs) ? -20 : r3(objetivo - musicaLufs);
    const ff = Math.min(m.fundidoFinal ?? A.fundidoFinal, D / 3);
    musicaWav = { ruta: proc, filtro: [`volume=${gan}dB`, ...ajustesDe(plan, 'musica'), `afade=t=in:d=0.25`, `afade=t=out:st=${r3(D - ff)}:d=${r3(ff)}:curve=qsin`].join(','), ganancia: gan, objetivo, genero: g.genero };
  }

  // --- sfx
  const gSfx = plan.audio?.sfx?.ganancia || 0;
  const efectos = [];
  const catalogo = Object.fromEntries((await listarSfx()).map((x) => [x.id, x]));
  for (const s of sonidos) {
    if (s.t >= D) continue;
    // params.ia = descripción para generarlo con IA (ElevenLabs, si hay clave); si no se puede, el sintetizado
    const rutaIA = s.ia ? await sfxIA(s.ia, s.dur) : null;
    const ruta = rutaIA || await generarSfx(s.sonido, { semilla: 1 + (Math.round(s.t * 10) % 7) });
    const pico = await picoDb(ruta);
    const vol = (s.volumen ?? A.sfxVolumen);
    // el "ancla" del sonido cae en el instante del evento (un whoosh empieza antes y su centro coincide con el corte)
    const c = rutaIA ? {} : catalogo[s.sonido] || {};
    const ini = Math.max(0, s.t - (c.ancla || 0) * (c.dur || 0));
    const ms = Math.round(ini * 1000);
    efectos.push({ ruta, filtro: `volume=${r3(-1 - pico)}dB,volume=${vol},volume=${gSfx}dB,adelay=${ms}|${ms}` });
  }

  // --- mezcla
  const ent = ['-i', voz];
  const g = [`[0:a]${filtrosVoz}[v]`];
  const etiquetas = ['[v]'];
  let k = 1;
  if (musicaWav) { ent.push('-i', musicaWav.ruta); g.push(`[${k}:a]${musicaWav.filtro}[mu]`); etiquetas.push('[mu]'); k++; }
  for (const [i, e] of efectos.entries()) { ent.push('-i', e.ruta); g.push(`[${k}:a]aresample=48000,aformat=channel_layouts=stereo,${e.filtro}[s${i}]`); etiquetas.push(`[s${i}]`); k++; }
  g.push(`${etiquetas.join('')}amix=inputs=${etiquetas.length}:normalize=0:duration=first,atrim=0:${r3(D)}[mx]`);
  const salida = join(dir, 'audio-final.wav');
  if (rapido) {
    // vista previa: mezcla y máster en una pasada; la ganancia sale de la voz (la música va 17 dB por debajo)
    const gan = r3(A.lufs - vozLufs);
    const lim = Math.pow(10, (A.picoDbtp - 0.6) / 20).toFixed(4);
    await ffmpegAsync([...ent, '-filter_complex', g.join(';').replace(/\[mx\]$/, `,volume=${gan}dB,alimiter=limit=${lim}:attack=4:release=60:level=false,aresample=48000[mx]`), '-map', '[mx]', '-c:a', 'pcm_s16le', salida]);
    if (process.env.REELKIT_DEBUG) log(`  audio (vista previa): voz ${vozLufs?.toFixed(1)} LUFS, ${musicaWav ? `música ${musicaWav.genero}` : 'sin música'}, ${efectos.length} sfx, ganancia ${gan} dB`);
    return { wav: salida, medida: { I: A.lufs, TP: null, estimada: true }, vozLufs, musicaLufs: musicaWav ? r3(musicaLufs + musicaWav.ganancia) : null };
  }
  const mezcla = join(dir, 'mezcla.wav');
  await ffmpegAsync([...ent, '-filter_complex', g.join(';'), '-map', '[mx]', '-c:a', 'pcm_f32le', '-ar', '48000', mezcla]);

  // --- máster: ganancia a -14 LUFS + limitador; se mide y se corrige (hasta 3 pasadas)
  let gan = r3(A.lufs - ((await medir(mezcla)).I ?? A.lufs));
  let techo = A.picoDbtp - 0.6, medida = null;
  for (let pasada = 0; pasada < (rapido ? 1 : 3); pasada++) {
    const lim = Math.pow(10, techo / 20).toFixed(4);
    await ffmpegAsync(['-i', mezcla, '-af', `volume=${gan}dB,alimiter=limit=${lim}:attack=4:release=60:level=false,aresample=48000`, '-c:a', 'pcm_s16le', salida]);
    medida = await medir(salida);
    if (rapido || medida.I === null) break;
    const err = A.lufs - medida.I;
    const picoMal = medida.TP !== null && medida.TP > A.picoDbtp;
    if (Math.abs(err) <= 0.3 && !picoMal) break;
    gan = r3(gan + err);
    if (picoMal) techo -= (medida.TP - A.picoDbtp) + 0.2;
  }
  log(`  audio: voz ${vozLufs?.toFixed(1)} LUFS${musicaWav ? `, música ${(musicaLufs + musicaWav.ganancia).toFixed(1)} LUFS (${musicaWav.genero}, ${(vozLufs - musicaLufs - musicaWav.ganancia).toFixed(1)} dB bajo la voz)` : ', sin música'}, ${efectos.length} sfx → ${medida?.I} LUFS, ${medida?.TP} dBTP`);
  return { wav: salida, medida, vozLufs, musicaLufs: musicaWav ? r3(musicaLufs + musicaWav.ganancia) : null };
}
