// Subtítulos y palabra gigante: que dos grupos nunca se vean a la vez, que la palabra que salta no pise a la de al
// lado, que nada se salga del encuadre y que la palabra gigante entre entera (nada de "GR A IS").
// La primera parte no necesita nada; la segunda abre la composición en Chrome (si no hay, se salta).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { componer, gruposSubtitulos } from '../motor/lib/componer.mjs';
import { assSubtitulos, assT } from '../motor/lib/ligera.mjs';
import { cargarEfectos, estiloSubtitulos } from '../motor/lib/catalogo.mjs';
import { R, urlArchivo } from '../motor/lib/util.mjs';

const ESTILOS_SUBS = readdirSync(R('estilos', 'subtitulos')).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, ''));

// palabras seguidas, sin silencios (el peor caso para los cambios de grupo), con una muy larga
const TEXTO = 'soy pequeña y hoy tus precios has contado redactar con escribe pulgar en nada gratis imprescindiblemente se enfría y la cosa va';
function palabras() {
  const out = [];
  let t = 0.1;
  for (const [i, w] of TEXTO.split(' ').entries()) {
    const d = 0.18 + (i % 3) * 0.07;
    out.push({ texto: w, inicio: +t.toFixed(3), fin: +(t + d).toFixed(3) });
    t += d + (i % 4 === 3 ? 0.02 : 0);
  }
  return out;
}
const plan = (estilo, eventos = []) => {
  const ps = palabras();
  const D = +(ps.at(-1).fin + 0.6).toFixed(3);
  return {
    version: 1, estilo: 'viral', duracion: D, semilla: 1, acento: '#FFE234',
    tramos: [{ desde: 0, hasta: D }],
    subtitulos: { estilo, posicionY: 0.7, claves: ['precios', 'gratis'] },
    eventos, audio: {},
  };
};

test('los grupos de subtítulos no se solapan en el tiempo (los 6 estilos)', () => {
  assert.ok(ESTILOS_SUBS.length >= 6);
  for (const id of ESTILOS_SUBS) {
    const g = gruposSubtitulos(palabras(), estiloSubtitulos(id));
    for (let i = 1; i < g.length; i++) assert.ok(g[i - 1].fin <= g[i].inicio, `${id}: el grupo ${i - 1} acaba después de que empiece el ${i}`);
  }
});

test('previa ligera (ASS): ninguna línea se pisa con la siguiente y los tiempos son válidos', () => {
  assert.equal(assT(59.996), '0:01:00.00');
  assert.equal(assT(3661.234), '1:01:01.23');
  for (const id of ESTILOS_SUBS) {
    const ass = assSubtitulos(plan(id), palabras());
    const seg = (x) => { const [h, m, s] = x.split(':'); return +h * 3600 + +m * 60 + +s; };
    const lineas = ass.split('\n').filter((l) => l.startsWith('Dialogue:')).map((l) => l.split(',')).map((c) => [seg(c[1]), seg(c[2])]);
    assert.ok(lineas.length > 5, id);
    for (let i = 1; i < lineas.length; i++) assert.ok(lineas[i - 1][1] <= lineas[i][0] + 1e-9, `${id}: la línea ${i - 1} acaba después de que empiece la ${i}`);
    for (const [a, b] of lineas) assert.ok(b > a && !Number.isNaN(a) && !Number.isNaN(b), id);
  }
});

test('palabra gigante: entra entera (sin letras escalonadas ni recortes) y encaja en el ancho', async () => {
  const ef = (await cargarEfectos())['palabra-gigante'];
  const ctx = { id: 'fx', sel: '#fx', acento: '#FFE234', r3: (x) => Math.round(x * 1000) / 1000, esc: (s) => s, ocultarSubtitulos: () => '' };
  for (const dur of [0.9, 0.5, 1.4]) {
    const r = ef.html({ t: 6, dur, params: { texto: 'GRATIS', fondo: 'acento', sub: '' } }, ctx);
    assert.ok(!/stagger/.test(r.js), 'nada de escalonado por letras');
    assert.ok(!/fx-c\b/.test(r.html), 'sin una caja por letra');
    assert.ok(!/overflow:\s*hidden/.test(r.css), 'sin overflow que corte las letras por abajo');
    assert.match(r.html, /data-encajar="[\d.]+"/);
  }
});

test('pop viral: la palabra que salta usa la escala que cabe (data-pop), no un 1,25 fijo', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rk-subs-'));
  try {
    const { html } = await componer({ plan: plan('pop-viral'), palabras: palabras(), dirComp: dir });
    const { readFileSync } = await import('node:fs');
    const h = readFileSync(html, 'utf-8');
    assert.match(h, /class="rk-pal[^"]*" data-pop="1\.25"/);
    assert.match(h, /scale: window\.__rkPop/);
    assert.ok(!/scale: 1\.25 \}/.test(h));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---------- en el navegador: fotograma a fotograma a 30 fps ----------
let navegador = null;
try { navegador = await (await import('../motor/lib/render.mjs')).abrirNavegador(); } catch { navegador = null; }

test('en el navegador, a 30 fps: un solo grupo a la vez, sin palabras pisadas ni fuera del encuadre (6 estilos + gigante + gancho)', { skip: !navegador && 'no hay Chrome', timeout: 300000 }, async (t) => {
  t.after(() => navegador?.close().catch(() => {}));
  const todos = [];
  for (const id of ESTILOS_SUBS) {
    const ps = palabras();
    const eventos = [
      { id: 'g1', t: 0, dur: 1.2, tipo: 'gancho', params: { texto: 'SOY PEQUEÑA Y HOY', escalaInicial: 1.35 } },
      { id: 'pg', t: 3.2, dur: 0.9, tipo: 'palabra-gigante', params: { texto: 'GRATIS', fondo: 'acento' } },
      { id: 'pg2', t: 4.6, dur: 0.6, tipo: 'palabra-gigante', params: { texto: 'MMMMMMMMWW', fondo: 'negro' } },
    ];
    const p = plan(id, eventos);
    const dir = mkdtempSync(join(tmpdir(), 'rk-subs-nav-'));
    try {
      const { html } = await componer({ plan: p, palabras: ps, dirComp: dir });
      const page = await navegador.newPage();
      await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
      await page.goto(urlArchivo(html), { waitUntil: 'load' });
      await page.evaluate(() => window.__rk.listo());
      const N = Math.round(p.duracion * 30);
      const fallos = await page.evaluate((N) => {
        const W = 1080, mal = [];
        const op = (el) => { let o = 1; for (let e = el; e && e.id !== 'root'; e = e.parentElement) o *= +getComputedStyle(e).opacity; return o; };
        const visto = (el) => { for (let e = el; e && e.id !== 'root'; e = e.parentElement) if (getComputedStyle(e).visibility === 'hidden') return false; return op(el) > 0.02; };
        // cajas de palabras de una misma fila: sin pisarse (contando el trazo) y dentro del vídeo
        const revisarFila = (els, t, que) => {
          const rs = els.filter(visto).map((el) => ({ r: el.getBoundingClientRect(), tr: (parseFloat(getComputedStyle(el).webkitTextStrokeWidth) || 0) / 2, el }));
          for (const a of rs) {
            if (a.r.left - a.tr < -1 || a.r.right + a.tr > W + 1) mal.push(`${t.toFixed(3)} ${que}: "${a.el.textContent}" se sale del encuadre (${a.r.left.toFixed(0)}..${a.r.right.toFixed(0)})`);
            for (const b of rs) {
              if (a === b || b.r.left < a.r.left) continue;
              const mismaFila = Math.abs((a.r.top + a.r.bottom) / 2 - (b.r.top + b.r.bottom) / 2) < Math.min(a.r.height, b.r.height) / 2;
              if (mismaFila && a.r.right + a.tr > b.r.left - b.tr + 1) mal.push(`${t.toFixed(3)} ${que}: "${a.el.textContent}" pisa a "${b.el.textContent}" (${(a.r.right + a.tr - b.r.left + b.tr).toFixed(1)} px)`);
            }
          }
        };
        for (let i = 0; i < N; i++) {
          const t = i / 30;
          window.__rk.seek(t);
          const grupos = [...document.querySelectorAll('#rk-subs .rk-sub')].filter(visto);
          if (grupos.length > 1) mal.push(`${t.toFixed(3)}: ${grupos.length} grupos a la vez (${grupos.map((g) => g.textContent).join(' / ')})`);
          for (const g of grupos) revisarFila([...g.querySelectorAll('.rk-pal')], t, 'subtítulos');
          // el gancho y los subtítulos nunca a la vez
          const gancho = [...document.querySelectorAll('.rk-fx [class*="-in"] > span')].filter(visto);
          if (gancho.length && grupos.length) mal.push(`${t.toFixed(3)}: gancho y subtítulos a la vez`);
          // primer fotograma: del gancho solo se ve la primera palabra (las demás entran con la voz)
          if (i === 0 && gancho.length !== 1) mal.push(`0.000 gancho: ${gancho.length} palabras en el primer fotograma (${gancho.map((g) => g.textContent).join(' ')})`);
          const filas = new Map();
          for (const el of document.querySelectorAll('.rk-fx [class*="-in"] > span')) { const k = el.parentElement; if (!filas.has(k)) filas.set(k, []); filas.get(k).push(el); }
          for (const els of filas.values()) revisarFila(els, t, 'gancho');
          // palabra gigante (cualquier panel con barrido): sus textos dentro del encuadre, sin letras a distinta
          // altura (palabra rota) y, si se ven, con el fondo tapándolos enteros (el barrido no los corta)
          for (const p of document.querySelectorAll('.rk-fx > div')) {
            const cp = getComputedStyle(p).clipPath;
            if (!cp.startsWith('polygon') || !visto(p)) continue;
            const ys = (cp.match(/-?[\d.]+(?=%)/g) || []).map(Number).filter((_, k) => k % 2 === 1).map((y) => (y / 100) * 1920);
            const arriba = ys.length === 4 ? Math.max(ys[0], ys[1]) : 0, abajo = ys.length === 4 ? Math.min(ys[2], ys[3]) : 1920;
            const textos = [...p.querySelectorAll('*')].filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && visto(el));
            for (const el of textos) {
              const r = el.getBoundingClientRect();
              if (r.left < -1 || r.right > W + 1) mal.push(`${t.toFixed(3)} gigante "${el.textContent}" se sale (${r.left.toFixed(0)}..${r.right.toFixed(0)})`);
              if (r.top < arriba - 1 || r.bottom > abajo + 1) mal.push(`${t.toFixed(3)} gigante "${el.textContent}" cortada por el barrido (texto ${r.top.toFixed(0)}..${r.bottom.toFixed(0)}, fondo ${arriba.toFixed(0)}..${abajo.toFixed(0)})`);
            }
            const porPadre = new Map();
            for (const el of textos) { if (!porPadre.has(el.parentElement)) porPadre.set(el.parentElement, []); porPadre.get(el.parentElement).push(el.getBoundingClientRect().top); }
            for (const [padre, tops] of porPadre) if (tops.length > 1 && Math.max(...tops) - Math.min(...tops) > 3) mal.push(`${t.toFixed(3)} gigante rota: "${padre.textContent}" con letras a distinta altura`);
          }
        }
        return mal;
      }, N);
      await page.close();
      todos.push(...fallos.map((f) => `${id} ${f}`));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  assert.deepEqual(todos.slice(0, 20), [], `${todos.length} fallos`);
});
