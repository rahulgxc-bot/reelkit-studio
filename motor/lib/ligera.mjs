/**
 * VISTA PREVIA LIGERA — para ver los estilos en segundos, no en minutos.
 *
 * Capturar fotograma a fotograma con el navegador cuesta 5-15 fotogramas por segundo: un reel de 35 s en
 * baja calidad tardaba 1,5-5 min por estilo. Aquí casi todo lo hace ffmpeg de una pasada:
 *  - una copia pequeña del vídeo cortado (540x960), compartida por los tres estilos;
 *  - zooms con zoompan (misma escala, mismo centro en la cara);
 *  - subtítulos en ASS (libass) con las mismas fuentes, tamaños, colores y animación aproximada;
 *  - solo los tramos con efectos "de diseño" (gancho, palabra gigante, escenas, cara en círculo, flash, whip…)
 *    se capturan con el navegador, con la composición de verdad, y se pegan encima en su sitio;
 *  - audio rápido (una pasada de loudness, sin carve).
 * El render final no usa nada de esto: sale todo del navegador, fotograma a fotograma.
 */
import { mkdirSync, writeFileSync, existsSync, rmSync, readdirSync, renameSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ffmpegAsync, R, r3, hash, log } from './util.mjs';
import { estiloSubtitulos } from './catalogo.mjs';
import { gruposSubtitulos } from './componer.mjs';
import { palabrasFinales } from './linea.mjs';
import { capturarRangos } from './render.mjs';

const W = 1080, H = 1920;
// lo que ffmpeg sabe hacer solo; lo demás va por el navegador
const SOLO_FFMPEG = new Set(['zoom', 'sfx', 'musica', 'volumen']);

const assColor = (hex, alfa = 0) => {
  const m = String(hex || '#ffffff').replace('#', '').padEnd(6, 'f');
  return `&H${alfa.toString(16).padStart(2, '0').toUpperCase()}${m.slice(4, 6)}${m.slice(2, 4)}${m.slice(0, 2)}`.toUpperCase();
};
// en centésimas enteras: con toFixed(2) sobre los segundos, 59,996 salía "0:00:60.00"
export const assT = (s) => {
  const c = Math.round(Math.max(0, s) * 100);
  const h = Math.floor(c / 360000), m = Math.floor((c % 360000) / 6000), x = c % 6000;
  return `${h}:${String(m).padStart(2, '0')}:${String(Math.floor(x / 100)).padStart(2, '0')}.${String(x % 100).padStart(2, '0')}`;
};
// sin llaves ni barras (etiquetas de ASS) ni saltos de línea (una línea nueva sería otro "Dialogue:")
const assTexto = (s) => String(s).replace(/[{}\\\r\n\u0000-\u001f]/g, ' ');

/**
 * Copia pequeña del vídeo final sin efectos (los tramos del base), cacheada por tramos y tamaño. En la misma
 * pasada saca sus fotogramas a JPG (a fpsFotos) para los tramos de diseño de todos los estilos.
 * Devuelve { mp4, fotos, fpsFotos, n }.
 */
export async function proxyDe(base, tramos, dirCache, { ancho, alto, fps, fpsFotos = 15 }) {
  mkdirSync(dirCache, { recursive: true });
  const clave = hash(JSON.stringify({ tramos, ancho, alto, fps, fpsFotos })).toString(36);
  const mp4 = join(dirCache, `proxy-${clave}.mp4`), fotos = join(dirCache, `fotos-${clave}`);
  const listo = join(dirCache, `proxy-${clave}.json`);
  if (existsSync(listo) && existsSync(mp4)) return { mp4, fotos, fpsFotos, n: readdirSync(fotos).length };
  // si hay otra petición igual en marcha (los tres estilos a la vez), se espera a esa
  if (enCurso.has(clave)) return enCurso.get(clave);
  const trabajo = (async () => {
    rmSync(fotos, { recursive: true, force: true });
    mkdirSync(fotos, { recursive: true });
    const N = tramos.length;
    const g = [`[0:v]split=${N}${tramos.map((_, i) => `[s${i}]`).join('')}`];
    tramos.forEach((t, i) => g.push(`[s${i}]trim=start=${t.desde.toFixed(4)}:end=${t.hasta.toFixed(4)},setpts=PTS-STARTPTS[v${i}]`));
    g.push(`${tramos.map((_, i) => `[v${i}]`).join('')}concat=n=${N}:v=1:a=0,scale=${ancho}:${alto}:flags=fast_bilinear,format=yuv420p,split[a][b]`);
    g.push(`[a]fps=${fps}[v]`, `[b]fps=${fpsFotos}[f]`);
    const tmp = mp4.replace(/\.mp4$/, '.tmp.mp4');
    await ffmpegAsync(['-i', base, '-filter_complex', g.join(';'), '-map', '[v]', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '20', '-g', '15', tmp,
      '-map', '[f]', '-q:v', '3', join(fotos, '%05d.jpg')]);
    renameSync(tmp, mp4);
    writeFileSync(listo, JSON.stringify({ tramos, ancho, alto, fps, fpsFotos }));
    return { mp4, fotos, fpsFotos, n: readdirSync(fotos).length };
  })();
  enCurso.set(clave, trabajo);
  try { return await trabajo; } finally { enCurso.delete(clave); }
}
const enCurso = new Map();

/** Tamaño y fps de la copia pequeña (los mismos para procesar() y para cada vista previa: así se reutiliza). */
export function dimPrevia(cfg) {
  const P = cfg.previa;
  return { ancho: Math.round(W * P.escala / 2) * 2, alto: Math.round(H * P.escala / 2) * 2, fps: P.fpsLigera || 30, fpsFotos: P.fps || 15 };
}

/** Expresión de zoompan (en función de in_time) con los zooms del plan, igual que efectos/zoom.js. */
function exprZoom(eventos, D) {
  const partes = [];
  for (const e of eventos) {
    if (e.tipo !== 'zoom' || e.t >= D) continue;
    const s = Number(e.params?.escala ?? 1.15) - 1;
    if (!(s > 0)) continue;
    const a = r3(e.t), d = Math.max(0.1, e.dur || 0.6), b = r3(e.t + d), modo = e.params?.modo || 'golpe';
    if (modo === 'corte') { partes.push(`${r3(s)}*between(in_time,${a},${b})`); continue; }
    const ent = modo === 'suave' ? Math.min(0.9, d * 0.4) : Math.min(0.14, d / 3);
    const sal = modo === 'suave' ? Math.min(0.9, d * 0.4) : Math.min(0.35, d / 2);
    const sube = modo === 'suave' ? `(0.5-0.5*cos(PI*clip((in_time-${a})/${r3(ent)},0,1)))` : `(1-pow(1-clip((in_time-${a})/${r3(ent)},0,1),3))`;
    const baja = `(0.5+0.5*cos(PI*clip((in_time-${r3(b - sal)})/${r3(sal)},0,1)))`;
    partes.push(`${r3(s)}*between(in_time,${a},${b})*${sube}*${baja}`);
  }
  return partes.length ? `1+${partes.join('+')}` : '1';
}

/** Subtítulos del plan → .ass (mismo agrupado que la composición). */
export function assSubtitulos(plan, palabras) {
  const sub = estiloSubtitulos(plan.subtitulos?.estilo || 'dos-palabras-blanco');
  const acento = plan.acento || '#FFD84D';
  const col = (c) => (!c || c === 'acento' ? acento : c);
  const bloque = (sub.css || '').match(/\.rk-pal\s*\{[^}]*\}/)?.[0] || '';
  const fs = Number(bloque.match(/font-size:\s*(\d+)px/)?.[1] || 90);
  const trazo = Number(bloque.match(/-webkit-text-stroke:\s*(\d+)px/)?.[1] || 12);
  const claves = new Set((plan.subtitulos?.claves || []).map((c) => String(c).toLowerCase()));
  const finales = palabrasFinales(palabras, plan.tramos).map((w) => ({ ...w, _n: w.texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ]/g, '') }));
  const grupos = gruposSubtitulos(finales, sub);
  const y = Math.round((plan.subtitulos?.posicionY ?? 0.7) * H);
  const anim = sub.animacion || 'pop';
  const cClave = assColor(col(sub.colorClave)), cAct = assColor(col(sub.colorActiva || sub.colorClave)), blanco = '&H00FFFFFF';
  const may = sub.mayusculas !== false;
  const borde = r3(trazo / 2 + 1);
  const L = [];
  const linea = (a, b, txt) => { if (b - a > 0.01) L.push(`Dialogue: 0,${assT(a)},${assT(b)},S,,0,0,0,,{\\pos(540,${y})}${txt}`); };
  for (const g of grupos) {
    const pal = (w) => assTexto(may ? w.texto.toUpperCase() : w.texto);
    const colorDe = (w) => (claves.has(w._n) ? cClave : blanco);
    const entrada = anim === 'pop' || anim === 'pop-palabra' ? `{\\fscx${anim === 'pop' ? 86 : 80}\\fscy${anim === 'pop' ? 86 : 80}\\t(0,90,\\fscx104\\fscy104)\\t(90,140,\\fscx100\\fscy100)}` : '{\\alpha&HFF&\\t(0,100,\\alpha&H00&)}';
    // pop y las animaciones sin color por palabra (fundido…): una línea por grupo, como en la composición
    if (anim === 'pop' || !['pop-palabra', 'karaoke', 'caja'].includes(anim)) {
      linea(g.inicio, g.fin, entrada + g.palabras.map((w) => `{\\c${colorDe(w)}}${pal(w)}`).join(' '));
      continue;
    }
    // una línea por palabra que suena: la activa en color (y con golpe de escala en pop-palabra, con caja en "caja")
    g.palabras.forEach((w, wi) => {
      const a = wi === 0 ? g.inicio : w.inicio;
      const b = wi + 1 < g.palabras.length ? g.palabras[wi + 1].inicio : g.fin;
      const txt = g.palabras.map((x, xi) => {
        if (xi !== wi) return `{\\c${colorDe(x)}\\3c&H000000&\\fscx100\\fscy100${anim === 'caja' ? `\\bord${borde + 2}\\shad3` : ''}}${pal(x)}`;
        // libass recoloca la línea con la escala (no pisa a la vecina, pero la línea baila): golpe pequeño
        if (anim === 'pop-palabra') return `{\\c${cAct}\\fscx112\\fscy112\\t(0,120,\\fscx100\\fscy100)}${pal(x)}`;
        if (anim === 'caja') return `{\\c&H000000&\\3c${cAct}\\bord${borde + 6}\\shad0}${pal(x)}`;
        return `{\\c${cAct}}${pal(x)}`;
      }).join('{\\fscx100\\fscy100} ');
      linea(a, b, (wi === 0 ? entrada : '') + txt);
    });
  }
  return `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: S,Montserrat Black,${Math.round(fs * 1.2)},&H00FFFFFF,&H00FFFFFF,&H00000000,&H90000000,0,0,0,0,100,100,0,0,1,${anim === 'caja' ? borde + 2 : borde},3,5,40,40,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${L.join('\n')}
`;
}

/** Tramos (en tiempo final) que necesitan el navegador: los eventos que no son zoom ni sonido, unidos. */
export function rangosDeDiseno(plan) {
  const D = plan.duracion;
  const r = (plan.eventos || []).filter((e) => !SOLO_FFMPEG.has(e.tipo) && e.t < D)
    .map((e) => [Math.max(0, e.t - 0.04), Math.min(D, e.t + Math.max(0.05, e.dur || 0) + 0.06)])
    .sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const x of r) {
    const u = out.at(-1);
    if (u && x[0] <= u[1] + 0.35) u[1] = Math.max(u[1], x[1]);
    else out.push([...x]);
  }
  return out.map(([a, b]) => [r3(a), r3(b)]);
}

/**
 * @param {object} o
 * @param {object} o.plan
 * @param {Array} o.palabras
 * @param {object} o.cara
 * @param {string} o.base       base.mp4
 * @param {string} o.html       index.html de la composición (para los tramos de diseño)
 * @param {string|Promise<string>} o.audio  wav mezclado (o la promesa de él)
 * @param {string} o.salida
 * @param {string} o.tmp
 * @param {string} o.dirCache   carpeta del proyecto donde se guarda la copia pequeña
 * @param {object} o.cfg
 * @param {object} [o.navegador] navegador de puppeteer ya abierto (se comparte entre estilos)
 */
export async function previaLigera({ plan, palabras, cara = {}, base, html, brolls = [], audio, salida, tmp, dirCache, cfg, navegador, onPct = () => {} }) {
  const t0 = Date.now();
  const P = cfg.previa;
  const dim = dimPrevia(cfg);
  const { ancho, alto, fps } = dim;
  const D = plan.duracion;
  mkdirSync(tmp, { recursive: true });
  const tP = Date.now();
  const proxy = await proxyDe(base, plan.tramos, dirCache, dim);
  const msProxy = Date.now() - tP;
  onPct(10);

  // tramos de diseño con el navegador (en paralelo con nada más: el navegador ya va cargado)
  const rangos = rangosDeDiseno(plan);
  let capas = [];
  const tNav = Date.now();
  if (rangos.length && html) {
    capas = await capturarRangos({ html, fotos: proxy, rangos, brolls, fps: P.fps, escala: P.escala, tmp: join(tmp, 'rangos'), navegador, calidad: { jpeg: P.calidadJpeg, crf: 20 }, onPct: (p) => onPct(10 + Math.round(p * 0.6)) });
  }
  const msNav = Date.now() - tNav;

  // subtítulos
  const ass = join(tmp, 'subs.ass');
  writeFileSync(ass, assSubtitulos(plan, palabras));
  const fuentes = relative(tmp, R('estilos', 'fuentes')).replace(/\\/g, '/');

  const cx = cara.x ?? 0.5, cy = cara.y ?? 0.4;
  const z = exprZoom(plan.eventos || [], D);
  const zoom = z === '1' ? '' : `zoompan=z='${z}':x='max(0,min(iw-iw/zoom,${r3(cx)}*iw-iw/zoom/2))':y='max(0,min(ih-ih/zoom,${r3(cy)}*ih-ih/zoom/2))':d=1:s=${ancho}x${alto}:fps=${fps},`;
  const ent = ['-i', proxy.mp4];
  const g = [`[0:v]${zoom}ass=subs.ass:fontsdir='${fuentes}'[v0]`];
  let ult = 'v0';
  capas.forEach((c, i) => {
    ent.push('-i', c.mp4);
    g.push(`[${i + 1}:v]fps=${fps},setpts=PTS-STARTPTS+${c.a}/TB[c${i}]`);
    g.push(`[${ult}][c${i}]overlay=0:0:eof_action=pass:enable='between(t,${c.a},${r3(c.b - 0.001)})'[v${i + 1}]`);
    ult = `v${i + 1}`;
  });
  const tA = Date.now();
  ent.push('-i', await audio);
  const msEsperaAudio = Date.now() - tA, tF = Date.now(); // puede llegar como promesa: la mezcla va en paralelo con el vídeo
  mkdirSync(join(salida, '..'), { recursive: true });
  await ffmpegAsync([...ent, '-filter_complex', g.join(';'), '-map', `[${ult}]`, '-map', `${capas.length + 1}:a`,
    '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', String(P.crf ?? 26), '-pix_fmt', 'yuv420p', '-r', String(fps),
    '-c:a', 'aac', '-b:a', '128k', '-t', String(r3(D)), '-movflags', '+faststart', salida], { cwd: tmp });
  const msFinal = Date.now() - tF;
  rmSync(tmp, { recursive: true, force: true });
  onPct(100);
  const ms = Date.now() - t0;
  if (process.env.REELKIT_DEBUG) log(`  [ligera ${plan.estilo}] copia ${msProxy} ms, espera audio ${msEsperaAudio} ms, ffmpeg final ${msFinal} ms`);
  log(`  previa ligera ${plan.estilo} ${ancho}x${alto}@${fps}: ${rangos.length} tramos de diseño (${r3(rangos.reduce((s, [a, b]) => s + b - a, 0))} s, navegador ${(msNav / 1000).toFixed(1)} s), total ${(ms / 1000).toFixed(1)} s`);
  return { salida, ms, rangos };
}
