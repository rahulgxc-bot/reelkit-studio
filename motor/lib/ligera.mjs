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
import { mkdirSync, writeFileSync, existsSync, rmSync, readdirSync, renameSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { ffmpegAsync, R, r3, hash, log } from './util.mjs';
import { gruposSubtitulos, confSubtitulos } from './componer.mjs';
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
// Letra de los subtítulos en ASS: el Montserrat Black estático (la composición usa el variable a 900, y libass no
// elige pesos de una fuente variable). Se le pasa a libass una carpeta con solo este archivo, para que ni el variable
// ni un Montserrat instalado en el sistema se cuelen.
export const FUENTE_ASS = { archivo: 'Montserrat-Black.ttf', nombre: 'Montserrat Black' };
// libass toma Fontsize como el alto usWinAscent + usWinDescent de la fuente (1109 + 453 por 1000 de em en
// Montserrat), no como el em del CSS: Fontsize = 1,562 × font-size para que la letra salga del mismo tamaño.
export const ALTO_ASS = 1.562;
// Avance de cada carácter de Montserrat Black (ASCII 32-126) en milésimas de em; los acentos miden como su letra.
const AVANCES = [300, 314, 489, 740, 657, 917, 777, 254, 381, 381, 473, 620, 304, 390, 304, 440, 692, 418, 608, 614, 712, 619, 661, 645, 678, 661,
  304, 304, 620, 620, 620, 606, 1037, 806, 773, 737, 826, 673, 644, 769, 804, 350, 574, 765, 617, 954, 804, 848, 743, 848, 745, 657, 654, 784, 786,
  1206, 762, 710, 687, 410, 440, 410, 620, 500, 600, 639, 700, 615, 705, 653, 426, 711, 702, 326, 334, 701, 326, 1040, 702, 678, 700, 700, 456, 565,
  460, 698, 644, 977, 645, 644, 570, 438, 320, 438, 620];
const avance = (c) => {
  const b = c === '¿' ? '?' : c === '¡' ? '!' : c.normalize('NFD')[0];
  return AVANCES[b.charCodeAt(0) - 32] ?? 650;
};
/** Ancho (en px, sin el trazo) con el que la composición pinta `txt` en Montserrat 900 a `fs` px y letter-spacing `ls` em. */
export const anchoTexto = (txt, fs, ls = 0) => [...txt].reduce((s, c) => s + avance(c) * fs / 1000 + ls * fs, 0);

/** Prepara en `dir` la carpeta de fuentes para libass (solo el Montserrat Black) y devuelve su ruta. */
export function dirFuentesAss(dir) {
  const d = join(dir, 'fuentes-ass');
  mkdirSync(d, { recursive: true });
  if (!existsSync(join(d, FUENTE_ASS.archivo))) copyFileSync(R('estilos', 'fuentes', FUENTE_ASS.archivo), join(d, FUENTE_ASS.archivo));
  return d;
}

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

/**
 * Subtítulos del plan → .ass (mismo agrupado, tamaño y visibilidad que la composición: confSubtitulos).
 * Como la composición, una palabra que no cabe a lo ancho se achica y el grupo no se sale por arriba ni por abajo.
 */
export function assSubtitulos(plan, palabras) {
  const { sub, visibles } = confSubtitulos(plan);
  const acento = plan.acento || '#FFD84D';
  const col = (c) => (!c || c === 'acento' ? acento : c);
  const bloque = (sub.css || '').match(/\.rk-pal\s*\{[^}]*\}/)?.[0] || '';
  const fs = Number(bloque.match(/font-size:\s*([\d.]+)px/)?.[1] || 90);
  const trazo = Number(bloque.match(/-webkit-text-stroke:\s*([\d.]+)px/)?.[1] || 12);
  const ls = Number(bloque.match(/letter-spacing:\s*(-?[\d.]+)em/)?.[1] || 0);
  // 800 (minimal-minusculas) es un 2 % más estrecho que el Black: se estrecha la letra lo mismo
  const scaleX = Number(bloque.match(/font-weight:\s*(\d+)/)?.[1] || 900) < 900 ? 98 : 100;
  const claves = new Set((plan.subtitulos?.claves || []).map((c) => String(c).toLowerCase()));
  const finales = palabrasFinales(palabras, plan.tramos).map((w) => ({ ...w, _n: w.texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ]/g, '') }));
  const grupos = visibles ? gruposSubtitulos(finales, sub) : [];
  const fsAss = Math.round(fs * ALTO_ASS);
  const espacio = r3(ls * fs); // letter-spacing → Spacing del ASS (px)
  const medioAlto = fs * 0.72; // media línea, para no salirse por arriba ni por abajo
  const y = Math.round(Math.min(H - medioAlto - 48, Math.max(medioAlto + 48, (plan.subtitulos?.posicionY ?? 0.7) * H)));
  const anim = sub.animacion || 'pop';
  const cClave = assColor(col(sub.colorClave)), cAct = assColor(col(sub.colorActiva || sub.colorClave)), blanco = '&H00FFFFFF';
  const may = sub.mayusculas !== false;
  const borde = r3(trazo / 2 + 1);
  const L = [];
  // Como rkEncajar() de la composición: una palabra más ancha que su franja (1000 px menos el trazo) se achica hasta
  // caber. El ancho sale de los avances reales de la fuente (el mismo número que offsetWidth en Chrome, sin kerning).
  const franja = W - 80 - trazo;
  const anchoPal = (txt) => anchoTexto(may ? txt.toUpperCase() : txt, fs, ls) * scaleX / 100;
  let fsLinea = '';
  const linea = (a, b, txt) => { if (b - a > 0.01) L.push(`Dialogue: 0,${assT(a)},${assT(b)},S,,0,0,0,,{\\pos(540,${y})${fsLinea}}${txt}`); };
  for (const g of grupos) {
    const ancho = Math.max(...g.palabras.map((w) => anchoPal(w.texto)));
    const k = ancho > franja ? franja / ancho : 1;
    // el Spacing del estilo no lo aplica libass (medido): el letter-spacing va en cada línea con \\fsp
    fsLinea = (k < 1 ? `\\fs${Math.floor(fsAss * k)}` : '') + (espacio ? `\\fsp${r3(espacio * k)}` : '');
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
Style: S,${FUENTE_ASS.nombre},${fsAss},&H00FFFFFF,&H00FFFFFF,&H00000000,&H90000000,0,0,0,0,${scaleX},100,${espacio},0,1,${anim === 'caja' ? borde + 2 : borde},3,5,40,40,0,1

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
  dirFuentesAss(tmp); // tmp/fuentes-ass: solo el Montserrat Black (el ffmpeg de abajo corre en tmp)

  const cx = cara.x ?? 0.5, cy = cara.y ?? 0.4;
  const z = exprZoom(plan.eventos || [], D);
  const zoom = z === '1' ? '' : `zoompan=z='${z}':x='max(0,min(iw-iw/zoom,${r3(cx)}*iw-iw/zoom/2))':y='max(0,min(ih-ih/zoom,${r3(cy)}*ih-ih/zoom/2))':d=1:s=${ancho}x${alto}:fps=${fps},`;
  const ent = ['-i', proxy.mp4];
  const g = [`[0:v]${zoom}ass=subs.ass:fontsdir=fuentes-ass[v0]`];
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
