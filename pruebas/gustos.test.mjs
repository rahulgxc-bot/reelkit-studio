// Gustos de la bienvenida (ritmo, música, tamaño de subtítulos) → plan, y órdenes de subtítulos con escala y visibles.
// La primera parte no necesita nada; la última abre la composición en Chrome (si no hay, se salta).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crearPlan } from '../motor/lib/plan.mjs';
import { normalizarGustos, cortesConRitmo, estiloConRitmo, generoMusica, resumenGustos, GENERO_ESTILO, ESCALA_MIN, ESCALA_MAX } from '../motor/lib/gustos.mjs';
import { aplicar } from '../motor/lib/ordenes.mjs';
import { componer, confSubtitulos } from '../motor/lib/componer.mjs';
import { assSubtitulos, ALTO_ASS } from '../motor/lib/ligera.mjs';
import { estilo } from '../motor/lib/catalogo.mjs';
import { AJUSTES, urlArchivo } from '../motor/lib/util.mjs';

// ~40 s de habla con frases, comas, números y palabras largas (para que salgan gancho, golpes, zooms y escenas)
const TEXTO = ('Hoy te cuento cómo conseguí 300 clientes, sin anuncios. Primero, escribí cada mañana durante seis meses. ' +
  'Después preparé una comunidad pequeña, con gente interesada de verdad. El crecimiento llegó despacio, pero llegó. ' +
  'Lo importante es mantener la constancia, incluso cuando nadie responde. Al final, 300 personas confiaron en nosotros. ' +
  'Si quieres empezar, prueba durante treinta días y mide los resultados. Te sorprenderá muchísimo.').split(' ');
function palabras() {
  const out = [];
  let t = 0.2;
  TEXTO.forEach((w, i) => {
    const d = 0.2 + (w.length % 4) * 0.05;
    out.push({ texto: w, inicio: +t.toFixed(3), fin: +(t + d).toFixed(3) });
    t += d + (/[.,]$/.test(w) ? 0.45 : 0.05) + (i % 7 === 6 ? 0.1 : 0);
  });
  return out;
}
const ESCENAS = ['idea', 'crecimiento', 'comunidad', 'mensajes', 'dinero', 'tiempo', 'nota'].map((id) => ({ id, nombre: id, descripcion: id, modos: ['tarjeta', 'completa', 'fondo'], estilos: ['papel', 'plano'] }));
const planDe = (e, gustos) => {
  const ps = palabras();
  return crearPlan({ estilo: e, palabras: ps, duracion: ps.at(-1).fin + 0.8, cara: { y: 0.4 }, semilla: 1, escenas: ESCENAS, gustos });
};
const contar = (plan, tipos) => plan.eventos.filter((x) => tipos.includes(x.tipo)).length;

test('ritmo "medio", música del estilo y subtítulos "mediano" dejan el plan exactamente igual que sin gustos', () => {
  for (const e of ['limpio', 'viral', 'animado']) {
    const sin = planDe(e);
    assert.deepEqual(planDe(e, { ritmo: 'medio', subtitulos: { tamano: 'mediano' } }), sin, e);
    assert.deepEqual(planDe(e, {}), sin, e);
    assert.equal(sin.subtitulos.escala, undefined);
    assert.equal(sin.audio.musica.activa, undefined);
    assert.equal(sin.ritmo, undefined);
  }
  const v = estilo('viral');
  assert.equal(estiloConRitmo(v, 'medio'), v);
});

test('ritmo: los cortes de silencio (medio = los de siempre; tranquilo deja más pausa y aire; rápido menos)', () => {
  const c = AJUSTES.cortes;
  assert.equal(cortesConRitmo(c, 'medio'), c);
  const tr = cortesConRitmo(c, 'tranquilo'), ra = cortesConRitmo(c, 'rapido');
  assert.equal(c.hueco_max, 0.28); assert.equal(c.corte_antes, 0.06); assert.equal(c.corte_despues, 0.1);
  assert.ok(tr.hueco_max > 0.4 && tr.corte_antes > 0.06 && tr.corte_despues > 0.1 && tr.silencio_min_seg > 0.28, JSON.stringify(tr));
  assert.ok(ra.hueco_max < 0.25 && ra.hueco_max >= 0.2 && ra.corte_antes < 0.06 && ra.corte_antes >= 0.04 && ra.corte_despues < 0.1, JSON.stringify(ra));
  assert.equal(tr.metodo, c.metodo);
  assert.equal(tr.retomas, c.retomas);
});

test('ritmo: densidad de efectos (tranquilo menos, rápido más) en los tres estilos', () => {
  const fuertes = ['zoom', 'palabra-gigante', 'whip', 'escena', 'sfx'];
  for (const e of ['limpio', 'viral', 'animado']) {
    const tr = contar(planDe(e, { ritmo: 'tranquilo' }), fuertes), me = contar(planDe(e), fuertes), ra = contar(planDe(e, { ritmo: 'rapido' }), fuertes);
    assert.ok(tr <= me && me < ra, `${e}: tranquilo ${tr}, medio ${me}, rápido ${ra}`);
  }
  const v = (r) => planDe('viral', { ritmo: r });
  assert.ok(contar(v('tranquilo'), ['zoom', 'palabra-gigante', 'whip']) < contar(v('medio'), ['zoom', 'palabra-gigante', 'whip']));
  assert.equal(contar(v('tranquilo'), ['whip']), 0);
  assert.equal(v('rapido').ritmo, 'rapido');
});

test('música de los gustos: sin música o el género elegido en lugar del del estilo', () => {
  const sin = planDe('viral', { musica: { activa: false, genero: 'lofi' } });
  assert.equal(sin.audio.musica.activa, false);
  assert.equal(planDe('viral', { musica: { activa: true, genero: 'lofi' } }).audio.musica.genero, 'lofi');
  assert.equal(planDe('limpio', { musica: { activa: true, genero: 'electronica' } }).audio.musica.genero, 'house-suave');
  assert.equal(planDe('animado', { musica: { activa: true, genero: 'acustica' } }).audio.musica.genero, 'acustico');
  assert.equal(planDe('animado', { musica: { activa: true, genero: '<script>' } }).audio.musica.genero, 'ambient', 'lo raro se ignora');
  assert.equal(generoMusica('ambiente'), 'ambient');
  assert.equal(generoMusica('ninguna'), 'ninguna');
});

test('música "según el estilo" (el valor por defecto): cada estilo con su propia música, igual que sin gustos', () => {
  assert.equal(GENERO_ESTILO, 'estilo');
  for (const genero of ['estilo', null, undefined]) {
    assert.equal(normalizarGustos({ musica: { activa: true, genero } }).musica.genero, null);
    for (const e of ['limpio', 'viral', 'animado']) {
      const p = planDe(e, { ritmo: 'medio', musica: { activa: true, genero }, subtitulos: { tamano: 'mediano' } });
      assert.deepEqual(p, planDe(e), `${e} con ${genero}`);
      assert.equal(p.audio.musica.genero, estilo(e).musica.genero);
    }
  }
  // los tres estilos no comparten música (el Viral conserva la suya)
  assert.equal(new Set(['limpio', 'viral', 'animado'].map((e) => planDe(e, { musica: { genero: 'estilo' } }).audio.musica.genero)).size, 3);
  assert.equal(planDe('viral', { musica: { genero: 'estilo' } }).audio.musica.genero, 'house-suave');
  // con la música apagada, "según el estilo" no la enciende
  assert.equal(planDe('viral', { musica: { activa: false, genero: 'estilo' } }).audio.musica.activa, false);
  assert.match(resumenGustos({ musica: { genero: 'estilo' } }), /música del estilo/);
  // un género elegido sigue mandando en los tres
  assert.deepEqual(['limpio', 'viral', 'animado'].map((e) => planDe(e, { musica: { genero: 'lofi' } }).audio.musica.genero), ['lofi', 'lofi', 'lofi']);
});

test('música: con la música apagada en los gustos, pedir un género la vuelve a encender', async () => {
  const p = planDe('limpio', { musica: { activa: false } });
  const { plan, cambio } = await aplicar(p, { tipo: 'musica', params: { genero: 'lofi' } });
  assert.notEqual(plan.audio.musica.activa, false);
  assert.match(cambio.descripcion, /Música: lofi/);
  const sin = await aplicar(p, { tipo: 'musica', params: { genero: 'ninguna' } });
  assert.equal(sin.cambio.descripcion, 'Sin música');
});

test('tamaño de subtítulos de los gustos → plan.subtitulos.escala', () => {
  assert.equal(planDe('limpio', { subtitulos: { tamano: 'pequeno' } }).subtitulos.escala, 0.85);
  assert.equal(planDe('limpio', { subtitulos: { tamano: 'grande' } }).subtitulos.escala, 1.18);
  assert.equal(normalizarGustos({ subtitulos: { tamano: 'enorme' } }).subtitulos.escala, 1);
});

const planSubs = (extra = {}) => ({
  version: 1, estilo: 'viral', duracion: 20, semilla: 1, acento: '#FFE234', tramos: [{ desde: 0, hasta: 20 }],
  subtitulos: { estilo: 'pop-viral', posicionY: 0.7, claves: [], ...extra }, eventos: [], audio: { musica: { genero: 'lofi' } },
});

test('orden de subtítulos: escala (absoluta o factor) con límites y descripción', async () => {
  let r = await aplicar(planSubs(), { tipo: 'subtitulos', params: { escala: 1.15 } });
  assert.equal(r.plan.subtitulos.escala, 1.15);
  assert.equal(r.cambio.descripcion, 'Subtítulos: más grandes (×1,15)');
  r = await aplicar(planSubs({ escala: 1.15 }), { tipo: 'subtitulos', params: { escala: 1 } });
  assert.equal(r.cambio.descripcion, 'Subtítulos: más pequeños (×1)');
  r = await aplicar(planSubs({ escala: 1.2 }), { tipo: 'subtitulos', params: { factor: 1.25 } });
  assert.equal(r.plan.subtitulos.escala, 1.5);
  r = await aplicar(planSubs({ escala: 1.5 }), { tipo: 'subtitulos', params: { escala: 9 } });
  assert.equal(r.plan.subtitulos.escala, ESCALA_MAX);
  r = await aplicar(planSubs({ escala: ESCALA_MAX }), { tipo: 'subtitulos', params: { escala: 1.84 } });
  assert.match(r.cambio.descripcion, /ya están al tamaño máximo/);
  r = await aplicar(planSubs(), { tipo: 'subtitulos', params: { escala: 0.1 } });
  assert.equal(r.plan.subtitulos.escala, ESCALA_MIN);
  for (const mala of ['grande', -1, 0, null]) await assert.rejects(aplicar(planSubs(), { tipo: 'subtitulos', params: { escala: mala } }));
  // el estilo, la altura y las claves no se tocan
  assert.equal(r.plan.subtitulos.estilo, 'pop-viral');
  assert.equal(r.plan.subtitulos.posicionY, 0.7);
});

test('orden de subtítulos: ocultar y volver a mostrar', async () => {
  const p = planSubs({ escala: 1.18 });
  const fuera = await aplicar(p, { tipo: 'subtitulos', params: { visibles: false } });
  assert.equal(fuera.plan.subtitulos.visibles, false);
  assert.equal(fuera.cambio.descripcion, 'Subtítulos: ocultos');
  assert.equal(fuera.plan.subtitulos.escala, 1.18);
  const dentro = await aplicar(fuera.plan, { tipo: 'subtitulos', params: { visibles: true } });
  assert.equal(dentro.plan.subtitulos.visibles, true);
  assert.equal(dentro.cambio.descripcion, 'Subtítulos: visibles');
  assert.equal(p.subtitulos.visibles, undefined, 'el plan original no se toca');
});

const PAL = [{ texto: 'hola', inicio: 0.2, fin: 0.5 }, { texto: 'imprescindiblemente', inicio: 0.6, fin: 1.4 }, { texto: 'gracias', inicio: 1.6, fin: 2 }];

test('los dos renderizadores leen escala y visibles: CSS de la composición y ASS de la previa ligera', async () => {
  const fs = (css) => Number(css.match(/\.rk-pal\s*\{[^}]*font-size:\s*([\d.]+)px/)[1]);
  assert.equal(fs(confSubtitulos(planSubs({ escala: 1.18 })).sub.css), +(104 * 1.18).toFixed(2));
  assert.equal(fs(confSubtitulos(planSubs()).sub.css), 104);
  assert.equal(confSubtitulos(planSubs({ escala: 7 })).escala, ESCALA_MAX);
  const estiloAss = (ass) => Number(ass.match(/^Style: S,[^,]+,(\d+),/m)[1]);
  assert.equal(estiloAss(assSubtitulos(planSubs(), PAL)), Math.round(104 * ALTO_ASS));
  assert.equal(estiloAss(assSubtitulos(planSubs({ escala: 1.18 }), PAL)), Math.round(104 * 1.18 * ALTO_ASS));
  assert.equal(estiloAss(assSubtitulos(planSubs({ escala: 0.85 }), PAL)), Math.round(104 * 0.85 * ALTO_ASS));
  assert.equal(assSubtitulos(planSubs({ visibles: false }), PAL).split('\n').filter((l) => l.startsWith('Dialogue:')).length, 0);
  // la palabra larga, a escala grande, se achica en la línea del ASS (\fs) para no salirse
  const largo = assSubtitulos(planSubs({ escala: 1.6 }), PAL).split('\n').filter((l) => l.includes('IMPRESCINDIBLEMENTE'));
  assert.ok(largo.length && largo.every((l) => /\\fs\d+/.test(l)), largo[0]);
  const dir = mkdtempSync(join(tmpdir(), 'rk-gustos-'));
  try {
    const oculto = readFileSync((await componer({ plan: planSubs({ visibles: false }), palabras: PAL, dirComp: join(dir, 'a') })).html, 'utf-8');
    assert.ok(!/class="clip rk-sub"/.test(oculto));
    const grande = readFileSync((await componer({ plan: planSubs({ escala: 1.18 }), palabras: PAL, dirComp: join(dir, 'b') })).html, 'utf-8');
    assert.match(grande, /font-size: 122\.72px/);
    assert.match(grande, /class="clip rk-sub"/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---------- en el navegador: a escala mínima y máxima, arriba y abajo del todo, nada se sale del encuadre ----------
let navegador = null;
try { navegador = await (await import('../motor/lib/render.mjs')).abrirNavegador({ soloMedir: true }); } catch { navegador = null; }
after(() => navegador?.close().catch(() => {})); // también si un filtro (--test-name-pattern) salta la prueba

test('en el navegador: subtítulos a ×0,6, ×1,18 y ×1,6, a cualquier altura, dentro del encuadre (6 estilos)', { skip: !navegador && 'no hay Chrome', timeout: 300000 }, async (t) => {
  t.after(() => navegador?.close().catch(() => {}));
  const { readdirSync } = await import('node:fs');
  const { R } = await import('../motor/lib/util.mjs');
  const estilos = readdirSync(R('estilos', 'subtitulos')).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, ''));
  const ps = palabras().slice(0, 40);
  const fallos = [];
  for (const id of estilos) for (const escala of [ESCALA_MIN, 1.18, ESCALA_MAX]) for (const posicionY of [0.1, 0.7, 0.92]) {
    const p = { ...planSubs({ estilo: id, escala, posicionY, claves: ['comunidad'] }), duracion: +(ps.at(-1).fin + 0.5).toFixed(3) };
    p.tramos = [{ desde: 0, hasta: p.duracion }];
    const dir = mkdtempSync(join(tmpdir(), 'rk-gustos-nav-'));
    try {
      const { html } = await componer({ plan: p, palabras: [...ps, { texto: 'imprescindiblemente', inicio: ps.at(-1).fin + 0.05, fin: ps.at(-1).fin + 0.45 }], dirComp: dir });
      const page = await navegador.newPage();
      await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
      await page.goto(urlArchivo(html), { waitUntil: 'load', timeout: 120000 });
      await page.evaluate(() => window.__rk.listo());
      const mal = await page.evaluate((N) => {
        const out = [];
        const visto = (el) => { for (let e = el; e && e.id !== 'root'; e = e.parentElement) if (getComputedStyle(e).visibility === 'hidden') return false; return true; };
        for (let i = 0; i < N; i += 2) {
          window.__rk.seek(i / 30);
          for (const el of document.querySelectorAll('#rk-subs .rk-pal')) {
            if (!visto(el)) continue;
            const r = el.getBoundingClientRect(), tr = (parseFloat(getComputedStyle(el).webkitTextStrokeWidth) || 0) / 2;
            if (r.left - tr < -1 || r.right + tr > 1081 || r.top - tr < -1 || r.bottom + tr > 1921) out.push(`${(i / 30).toFixed(2)} "${el.textContent}" ${r.left.toFixed(0)},${r.top.toFixed(0)}..${r.right.toFixed(0)},${r.bottom.toFixed(0)}`);
          }
        }
        return out.slice(0, 3);
      }, Math.round(p.duracion * 30));
      await page.close();
      fallos.push(...mal.map((m) => `${id} ×${escala} y=${posicionY}: ${m}`));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  assert.deepEqual(fallos.slice(0, 20), [], `${fallos.length} fallos`);
});
