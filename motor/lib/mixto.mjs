/**
 * RENDER FINAL MIXTO — el mismo resultado que capturar todo con el navegador, en mucho menos tiempo.
 *
 * Capturar 1080x1920 fotograma a fotograma cuesta 2-6 fotogramas por segundo, pero en casi todo el reel lo único
 * que hay encima del vídeo son los subtítulos. Así que:
 *  - los tramos "de diseño" (gancho, palabra gigante, escenas, b-roll, flash, whip, sacudida, cara en círculo…)
 *    se capturan enteros con el navegador, como siempre;
 *  - fuera de ellos, ffmpeg pone el vídeo (con los zooms, calculados con las mismas curvas que GSAP y sin redondear
 *    a píxeles enteros: filtro perspective) y encima la capa de subtítulos, que el navegador captura con fondo
 *    transparente y SOLO en los fotogramas en los que cambia (cuando no se mueve nada, se repite la anterior).
 * Los subtítulos siguen saliendo del CSS de verdad (no de una imitación en ASS), así que se ven igual.
 * Si algo no cuadra (ffmpeg viejo, un efecto de cámara raro), render.mjs vuelve al método de siempre.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { binFfmpeg, ffmpegAsync, urlArchivo, log, r3 } from './util.mjs';
import { extraerFotogramas, capturarRangos, abrirNavegador } from './render.mjs';
import { rangosDeDiseno } from './ligera.mjs';
import { cargarEfectos, paramsDe } from './catalogo.mjs';

const W = 1080, H = 1920;
const num = (x) => Number(x).toFixed(5).replace(/\.?0+$/, '') || '0';

/**
 * Escala de la cámara en el fotograma n (expresión de ffmpeg) con los zooms del plan, igual que efectos/zoom.js
 * + GSAP: power3 = quart, power2 = cubic. Varias capas de zoom se multiplican (mismo origen: la cara).
 * Devuelve { expr, ventanas: [[a,b]] } o null si hay algún zoom que no se sabe imitar.
 */
export function zoomFfmpeg(eventos, efectoZoom, fps, T = `(in/${fps})`) {
  const factores = [], ventanas = [];
  for (const e of eventos) {
    if (e.tipo !== 'zoom') continue;
    const p = paramsDe(efectoZoom, e.params);
    const S = Number(p.escala);
    if (!(S > 1.0001)) continue;
    const t = r3(e.t), d = Math.max(0.1, e.dur || 0.6), b = r3(t + d);
    ventanas.push([t, b]);
    if (p.modo === 'corte') { factores.push(`(1+${num(S - 1)}*gte(${T},${t})*lt(${T},${b}))`); continue; }
    if (p.modo !== 'golpe' && p.modo !== 'suave') return null;
    const ent = r3(p.modo === 'suave' ? Math.min(0.9, d * 0.4) : Math.min(0.14, d / 3));
    const sal = r3(p.modo === 'suave' ? Math.min(0.9, d * 0.4) : Math.min(0.35, d / 2));
    const p1 = `clip((${T}-${t})/${ent},0,1)`;
    const p2 = `clip((${T}-${r3(b - sal)})/${sal},0,1)`;
    const entrada = p.modo === 'suave' ? `(0.5-0.5*cos(PI*${p1}))` : `(1-pow(1-${p1},4))`;
    const salida = `if(lt(${p2},0.5),4*pow(${p2},3),1-pow(2-2*${p2},3)/2)`;
    factores.push(`(1+${num(S - 1)}*gte(${T},${t})*lt(${T},${b})*${entrada}*(1-${salida}))`);
  }
  return { expr: factores.length ? factores.join('*') : '1', ventanas };
}

/**
 * Filtros perspective que hacen el zoom alrededor de la cara (subpíxel). Uno por grupo de zooms que se solapan, activo
 * solo en su ventana. OJO: el contador `in` de perspective empieza en 1 (medido): el tiempo del fotograma n es (in-1)/fps.
 */
function filtroZoom(eventos, efectoZoom, cara, fps) {
  const zooms = eventos.filter((e) => e.tipo === 'zoom').map((e) => ({ e, a: e.t, b: e.t + Math.max(0.1, e.dur || 0.6) })).sort((x, y) => x.a - y.a);
  const grupos = [];
  for (const z of zooms) {
    const u = grupos.at(-1);
    if (u && z.a <= u.b + 0.1) { u.b = Math.max(u.b, z.b); u.ev.push(z.e); } else grupos.push({ a: z.a, b: z.b, ev: [z.e] });
  }
  const ox = Math.round((cara.x ?? 0.5) * W), oy = Math.round((cara.y ?? 0.4) * H);
  let out = '';
  for (const g of grupos) {
    const n0 = Math.max(0, Math.floor(g.a * fps) - 1), n1 = Math.ceil(g.b * fps) + 1;
    const z = zoomFfmpeg(g.ev, efectoZoom, fps, `((in-1)/${fps})`);
    if (!z || z.expr === '1') continue;
    const Z = `(${z.expr})`;
    const x0 = `${ox}-${ox}/${Z}`, y0 = `${oy}-${oy}/${Z}`;
    const x1 = `${ox}+${W - ox}/${Z}`, y1 = `${oy}+${H - oy}/${Z}`;
    out += `perspective=x0='${x0}':y0='${y0}':x1='${x1}':y1='${y0}':x2='${x0}':y2='${y1}':x3='${x1}':y3='${y1}':interpolation=cubic:eval=frame:enable='between(n,${n0},${n1})',`;
  }
  return out;
}

/** En la página: oculta todo menos los subtítulos, fondo transparente. */
const CSS_SOLO_SUBS = `html, body, #root { background: transparent !important; }
#root > *:not(#rk-subs) { display: none !important; }`;

/**
 * Fotogramas en los que cambia la capa de subtítulos (y la franja que ocupan). Se calcula en la propia página con
 * la línea de tiempo de GSAP: el estado de un fotograma = qué grupos se ven + el progreso de cada tween de los
 * subtítulos. Si es igual al del fotograma anterior, la imagen también lo es.
 */
async function planSubtitulos(page, N, fps, saltar) {
  return page.evaluate((N, fps, saltar) => {
    const subs = document.getElementById('rk-subs');
    const clips = [...subs.querySelectorAll('[data-start][data-duration]')].map((el) => [+el.getAttribute('data-start'), +el.getAttribute('data-duration')]);
    const tl = window.__timelines.main;
    const tweens = tl.getChildren(true, true, false).filter((tw) => (tw.targets() || []).some((el) => el && el.closest && el.closest('#rk-subs')))
      .map((tw) => { let s = tw.startTime(), p = tw.parent; while (p && p !== tl) { s += p.startTime(); p = p.parent; } return [s, tw.duration()]; });
    const firma = (t) => {
      let f = '';
      for (let i = 0; i < clips.length; i++) if (t >= clips[i][0] && t < clips[i][0] + clips[i][1]) f += i + ',';
      f += '|';
      for (const [s, d] of tweens) f += (t < s ? 0 : d <= 0 || t >= s + d ? 1 : ((t - s) / d).toFixed(4)) + ',';
      return f;
    };
    const cambios = [];
    let ant = null;
    for (let i = 0; i < N; i++) {
      if (saltar[i]) { ant = null; continue; }
      const f = firma(i / fps);
      if (f !== ant) cambios.push(i);
      ant = f;
    }
    // franja: unión de las cajas de cada grupo en su centro (+ margen para el golpe de escala, el trazo y la sombra)
    let y0 = Infinity, y1 = -Infinity;
    for (const [s, d] of clips) {
      window.__rk.seek(s + Math.min(d / 2, 0.3));
      for (const el of subs.querySelectorAll('.rk-pal')) {
        const r = el.getBoundingClientRect();
        if (r.height && getComputedStyle(el).visibility !== 'hidden') { y0 = Math.min(y0, r.top); y1 = Math.max(y1, r.bottom); }
      }
    }
    if (!Number.isFinite(y0)) { y0 = 0; y1 = 0; }
    return { cambios, y0: Math.max(0, Math.floor(y0 - 90)), y1: Math.min(1920, Math.ceil(y1 + 90)), tweens: tweens.length };
  }, N, fps, saltar);
}

/** Captura la capa de subtítulos en los fotogramas `lista` (varias pestañas). Devuelve Map(i → png). */
async function capturarSubtitulos({ navegador, html, lista, fps, clip, pestanas }) {
  const pngs = new Map();
  const trozos = Array.from({ length: pestanas }, (_, k) => lista.filter((_, j) => j % pestanas === k)).filter((x) => x.length);
  await Promise.all(trozos.map(async (mios) => {
    const page = await navegador.newPage();
    try {
      await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
      await page.goto(urlArchivo(html), { waitUntil: 'load', timeout: 120000 });
      await page.addStyleTag({ content: CSS_SOLO_SUBS });
      await page.evaluate(() => window.__rk.listo());
      for (const i of mios) {
        await page.evaluate((t) => window.__rk.seek(t), i / fps);
        pngs.set(i, await page.screenshot({ type: 'png', omitBackground: true, clip, captureBeyondViewport: false, optimizeForSpeed: true }));
      }
    } finally { await page.close().catch(() => {}); }
  }));
  return pngs;
}

/**
 * @returns {Promise<{ salida, fotogramas, ms, detalle }>}
 */
export async function renderizarMixto({ html, base, plan, cara = {}, audio, salida, tmp, fps = 30, calidad = {}, brolls = [], onPct = () => {} }) {
  const t0 = Date.now();
  const D = plan.duracion;
  const N = Math.max(1, Math.round(D * fps));
  const efectos = await cargarEfectos();
  const z = zoomFfmpeg(plan.eventos || [], efectos.zoom, fps);
  if (!z) throw new Error('mixto: zoom con un modo desconocido');

  // tramos de diseño → fotogramas enteros
  const rangos = rangosDeDiseno(plan).map(([a, b]) => [Math.max(0, Math.floor(a * fps)), Math.min(N, Math.ceil(b * fps))]).filter(([a, b]) => b > a);
  const saltar = new Uint8Array(N);
  for (const [a, b] of rangos) for (let i = a; i < b; i++) saltar[i] = 1;
  const nDiseno = saltar.reduce((s, x) => s + x, 0);
  if (nDiseno > N * 0.75) throw new Error('mixto: casi todo es diseño, no compensa');

  mkdirSync(tmp, { recursive: true });
  const navegador = await abrirNavegador();
  let detalle;
  try {
    // 1. qué fotogramas de subtítulos hay que capturar (y en qué franja)
    const pPlan = await navegador.newPage();
    await pPlan.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
    await pPlan.goto(urlArchivo(html), { waitUntil: 'load', timeout: 120000 });
    await pPlan.evaluate(() => window.__rk.listo());
    const ps = await planSubtitulos(pPlan, N, fps, Array.from(saltar));
    await pPlan.close();
    const clip = ps.y1 > ps.y0 ? { x: 0, y: ps.y0, width: W, height: ps.y1 - ps.y0 } : null;
    onPct(3);

    // 2. a la vez: fotogramas del vídeo para los tramos de diseño, subtítulos y luego los tramos de diseño
    const tFot = Date.now();
    const fotos = rangos.length ? extraerFotogramas(base, plan.tramos, join(tmp, 'fotogramas'), { ancho: W, alto: H, fps, calidad: 2 }) : Promise.resolve(null);
    const pestanas = navegador.__rk?.rapido ? 3 : 1;
    let hechosSubs = 0;
    const tSubs = Date.now();
    const pngs = clip ? await capturarSubtitulos({ navegador, html, lista: ps.cambios, fps, clip, pestanas }) : new Map();
    hechosSubs = pngs.size;
    const msSubs = Date.now() - tSubs;
    onPct(rangos.length ? 30 : 60);
    const fot = await fotos;
    const msFot = Date.now() - tFot;

    const tDis = Date.now();
    let capas = [];
    if (rangos.length) {
      const enSeg = rangos.map(([a, b]) => [a / fps, b / fps]);
      // Reparto por fotogramas (el tramo más largo primero, a la pestaña con menos trabajo)
      const nGrupos = Math.min(pestanas, enSeg.length);
      const grupos = Array.from({ length: nGrupos }, () => []);
      const carga = new Array(nGrupos).fill(0);
      for (const j of enSeg.map((_, j) => j).sort((a, b) => (rangos[b][1] - rangos[b][0]) - (rangos[a][1] - rangos[a][0]))) {
        const k = carga.indexOf(Math.min(...carga));
        grupos[k].push([enSeg[j], j]); carga[k] += rangos[j][1] - rangos[j][0];
      }
      for (const gr of grupos) gr.sort((a, b) => a[1] - b[1]);
      const res = await Promise.all(grupos.map((g, k) => capturarRangos({
        html, fotos: { fotos: fot.dir, fpsFotos: fps, n: fot.n }, rangos: g.map(([r]) => r), escala: 1, tmp: join(tmp, `rangos-${k}`), navegador, brolls,
        calidad: { jpeg: calidad.jpeg ?? 92, crf: 12, preset: 'veryfast' },
      }).then((out) => out.map((o, j) => ({ ...o, i0: rangos[g[j][1]][0], i1: rangos[g[j][1]][1] })))));
      capas = res.flat().sort((a, b) => a.i0 - b.i0);
    }
    const msDis = Date.now() - tDis;
    onPct(65);

    // 3. ffmpeg: vídeo (tramos + zoom) → subtítulos → tramos de diseño → audio
    const ent = ['-i', base];
    const g = [];
    const T = plan.tramos;
    g.push(`[0:v]split=${T.length}${T.map((_, i) => `[s${i}]`).join('')}`);
    T.forEach((t, i) => g.push(`[s${i}]trim=start=${t.desde.toFixed(4)}:end=${t.hasta.toFixed(4)},setpts=PTS-STARTPTS[v${i}]`));
    g.push(`${T.map((_, i) => `[v${i}]`).join('')}concat=n=${T.length}:v=1:a=0,fps=${fps},scale=${W}:${H},setsar=1,${filtroZoom(plan.eventos || [], efectos.zoom, cara, fps)}format=yuv420p[cam]`);
    let ult = 'cam';
    let k = 1;
    if (clip && pngs.size) {
      ent.push('-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', 'pipe:0');
      g.push(`[${k}:v]format=rgba,setpts=N/(${fps}*TB)[subs]`, `[${ult}][subs]overlay=0:${clip.y}:eof_action=pass:format=auto[conSubs]`);
      ult = 'conSubs'; k++;
    }
    for (const [i, c] of capas.entries()) {
      ent.push('-i', c.mp4);
      g.push(`[${k}:v]setpts=PTS-STARTPTS+${num(c.i0 / fps)}/TB[d${i}]`, `[${ult}][d${i}]overlay=0:0:eof_action=pass:enable='between(n,${c.i0},${c.i1 - 1})'[o${i}]`);
      ult = `o${i}`; k++;
    }
    ent.push('-i', audio);
    mkdirSync(join(salida, '..'), { recursive: true });
    const args = ['-y', '-hide_banner', '-loglevel', 'error', ...ent, '-filter_complex', g.join(';'), '-map', `[${ult}]`, '-map', `${k}:a`,
      '-c:v', 'libx264', '-preset', calidad.preset ?? 'medium', '-crf', String(calidad.crf ?? 18), '-pix_fmt', 'yuv420p', '-r', String(fps),
      '-c:a', 'aac', '-b:a', '256k', '-frames:v', String(N), '-movflags', '+faststart', salida];
    if (process.env.REELKIT_DEBUG) writeFileSync(join(tmp, 'grafo.txt'), g.join(';\n'));
    const tF = Date.now();
    await componerConPipe(args, pngs, N, (i) => onPct(65 + Math.round((i / N) * 34)));
    const msF = Date.now() - tF;
    detalle = `${nDiseno} fotogramas de diseño en ${rangos.length} tramos (${(msDis / 1000).toFixed(1)} s), ${hechosSubs} de subtítulos (${(msSubs / 1000).toFixed(1)} s, franja ${clip ? clip.height : 0} px), fotogramas del vídeo ${(msFot / 1000).toFixed(1)} s, ffmpeg ${(msF / 1000).toFixed(1)} s`;
  } finally {
    await navegador.close().catch(() => {});
  }
  rmSync(tmp, { recursive: true, force: true });
  onPct(100);
  const ms = Date.now() - t0;
  log(`  render mixto ${W}x${H}@${fps}: ${N} fotogramas en ${(ms / 1000).toFixed(1)} s (${(N / (ms / 1000)).toFixed(1)} fps) · ${detalle}`);
  return { salida, fotogramas: N, ms, modo: 'mixto' };
}

/** Lanza ffmpeg y le va pasando por stdin el PNG de subtítulos de cada fotograma (el último que cambió). */
function componerConPipe(args, pngs, N, onPct) {
  return new Promise((ok, mal) => {
    const p = spawn(binFfmpeg(), args, { stdio: [pngs.size ? 'pipe' : 'ignore', 'ignore', 'pipe'], windowsHide: true });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', mal);
    p.on('close', (c) => (c === 0 ? ok() : mal(new Error(`ffmpeg (render mixto) falló: ${err.slice(-1500)}`))));
    if (!pngs.size) return;
    p.stdin.on('error', () => {}); // si ffmpeg falla, el error sale por 'close'
    const orden = [...pngs.keys()].sort((a, b) => a - b);
    // antes del primer cambio: una capa vacía (el primer PNG que hay, pero sin nada visible no existe: se usa el primero)
    let actual = pngs.get(orden[0]);
    let j = 0;
    (async () => {
      for (let i = 0; i < N; i++) {
        while (j < orden.length && orden[j] <= i) actual = pngs.get(orden[j++]);
        if (!p.stdin.write(actual)) await new Promise((r) => p.stdin.once('drain', r));
        if (i % 30 === 0) onPct(i);
      }
      p.stdin.end();
    })().catch(() => {});
  });
}

export { ffmpegAsync };
