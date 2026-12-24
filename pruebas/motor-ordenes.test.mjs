// Órdenes del motor sobre un plan de mentira (sin ffmpeg ni Chrome): que cada orden cambie lo que tiene que
// cambiar y que lo que llega de fuera (panel, Claude por MCP) no pueda meter HTML, JS ni filtros de ffmpeg.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aplicar } from '../motor/lib/ordenes.mjs';
import { paramsDe, cargarEfectos, estilo, estiloSubtitulos } from '../motor/lib/catalogo.mjs';
import { rangosDeDiseno, assSubtitulos } from '../motor/lib/ligera.mjs';

const plan = () => ({
  version: 1, estilo: 'viral', duracion: 30, semilla: 1,
  tramos: [{ desde: 0, hasta: 12 }, { desde: 14, hasta: 32 }],
  subtitulos: { estilo: 'dos-palabras-blanco', posicionY: 0.7, claves: ['gratis'] },
  eventos: [{ id: 'e1', t: 2, dur: 0.6, tipo: 'zoom', params: { escala: 1.15, modo: 'golpe' } }],
  audio: { musica: { genero: 'lofi', volumenDb: -17.5 }, voz: { ganancia: 0 }, sfx: { ganancia: 0 }, ajustes: [] },
});

test('cada orden del contrato cambia el plan', async () => {
  const casos = [
    [{ tipo: 'zoom', t: 5 }, (p) => p.eventos.filter((e) => e.tipo === 'zoom').length === 2],
    [{ tipo: 'cortar', desde: 8, hasta: 10 }, (p) => Math.abs(p.duracion - 28) < 0.01],
    [{ tipo: 'volumen', pista: 'musica', db: 3 }, (p) => p.audio.musica.volumenDb === -14.5],
    [{ tipo: 'volumen', pista: 'voz', db: -2, desde: 4, hasta: 9 }, (p) => p.audio.ajustes.length === 1],
    [{ tipo: 'efecto', t: 6, nombre: 'palabra-gigante', params: { texto: 'GRATIS' } }, (p) => p.eventos.some((e) => e.tipo === 'palabra-gigante')],
    [{ tipo: 'sfx', t: 8, sonido: 'whoosh' }, (p) => p.eventos.some((e) => e.tipo === 'sfx' && e.params.sonido === 'whoosh')],
    [{ tipo: 'subtitulos', params: { posicionY: 0.55 } }, (p) => p.subtitulos.posicionY === 0.55 && p.subtitulos.estilo === 'dos-palabras-blanco'],
    [{ tipo: 'escena', t: 12, dur: 4, params: { escena: 'crecimiento', estilo: 'papel', modo: 'tarjeta' } }, (p) => p.eventos.some((e) => e.tipo === 'escena' && e.params.escena === 'crecimiento')],
    [{ tipo: 'quitar', id: 'ultimo' }, (p) => p.eventos.length === 0],
    [{ tipo: 'musica', params: { genero: 'house-suave', volumenDb: -20 } }, (p) => p.audio.musica.genero === 'house-suave' && p.audio.musica.volumenDb === -20],
  ];
  for (const [orden, ok] of casos) {
    const { plan: p, cambio } = await aplicar(plan(), orden);
    assert.ok(ok(p), `${orden.tipo}: ${JSON.stringify(cambio)}`);
    assert.ok(cambio.descripcion, `${orden.tipo} sin descripción`);
  }
});

test('el plan original no se toca (deshacer depende de eso)', async () => {
  const p = plan();
  const copia = JSON.stringify(p);
  await aplicar(p, { tipo: 'cortar', desde: 1, hasta: 3 });
  await aplicar(p, { tipo: 'subtitulos', params: { posicionY: 0.3 } });
  assert.equal(JSON.stringify(p), copia);
});

test('números raros no dejan NaN en el plan', async () => {
  for (const orden of [
    { tipo: 'zoom', t: 3, dur: 'mucho' },
    { tipo: 'efecto', t: 3, nombre: 'flash', dur: null },
    { tipo: 'escena', t: 3, dur: 'x', params: { escena: 'dinero' } },
    { tipo: 'volumen', pista: 'musica', db: 2, desde: 'a', hasta: 'b' },
    { tipo: 'sfx', t: 3, sonido: 'pop', volumen: 'alto' },
  ]) {
    const { plan: p } = await aplicar(plan(), orden);
    assert.ok(!JSON.stringify(p).includes('null') || orden.tipo === 'efecto', `${orden.tipo}: ${JSON.stringify(p.eventos)}`);
    for (const e of p.eventos) { assert.ok(Number.isFinite(e.t) && Number.isFinite(e.dur), `${orden.tipo}: t/dur no finitos`); }
    for (const a of p.audio.ajustes) assert.ok(Number.isFinite(a.desde) && Number.isFinite(a.hasta));
  }
});

test('seguridad: parámetros de efectos validados por tipo', async () => {
  const ef = await cargarEfectos();
  const f = paramsDe(ef.flash, { color: 'red;}</style><script>fetch(1)</script>', intensidad: '1);alert(1', extra: '<img onerror=x>' });
  assert.equal(f.color, ef.flash.params.color.defecto);
  assert.ok(Number.isFinite(f.intensidad));
  assert.ok(!('extra' in f));
  const g = paramsDe(ef['palabra-gigante'], { texto: "GRATIS</div><script>x`${1}`</script>", fondo: 'javascript:1' });
  assert.ok(!/[<>`\\]/.test(g.texto));
  assert.equal(g.fondo, 'acento');
  assert.equal(paramsDe(ef.zoom, { escala: 50 }).escala, 2);
  assert.equal(paramsDe(ef.flash, { color: '#ff0000' }).color, '#ff0000');
});

test('seguridad: las órdenes no meten filtros de ffmpeg, rutas ni HTML', async () => {
  const s = await aplicar(plan(), { tipo: 'sfx', t: 3, sonido: 'pop', volumen: "1,amovie=config.json" });
  assert.equal(s.plan.eventos.find((e) => e.tipo === 'sfx').params.volumen, 0.3);
  await assert.rejects(aplicar(plan(), { tipo: 'sfx', t: 3, sonido: '../../x' }));
  await assert.rejects(aplicar(plan(), { tipo: 'escena', t: 3, params: { escena: '../../../x' } }));
  await assert.rejects(aplicar(plan(), { tipo: 'escena', t: 3, params: { escena: 'dinero', modo: 'raro' } }));
  const e = await aplicar(plan(), { tipo: 'escena', t: 3, params: { escena: 'dinero', otra: 'x', params: { titulo: '</script><script>alert(1)</script>', n: 5 } } });
  const ev = e.plan.eventos.find((x) => x.tipo === 'escena');
  assert.ok(!('otra' in ev.params));
  assert.ok(!/[<>]/.test(ev.params.params.titulo));
  assert.equal(ev.params.params.n, 5);
  await assert.rejects(aplicar(plan(), { tipo: 'subtitulos', params: { estilo: '../../../config' } }));
  const sub = await aplicar(plan(), { tipo: 'subtitulos', params: { claves: ['hola<script>', 'x'], color: 'red' } });
  assert.ok(!('color' in sub.plan.subtitulos));
  assert.ok(!sub.plan.subtitulos.claves.some((c) => /[<>]/.test(c)));
  await assert.rejects(aplicar(plan(), { tipo: 'musica', params: { genero: 'lofi;amovie=x' } }));
  const m = await aplicar(plan(), { tipo: 'musica', params: { volumenDb: '-3dB,amovie=x' } });
  assert.ok(Number.isFinite(m.plan.audio.musica.volumenDb));
  await assert.rejects(aplicar(plan(), { tipo: 'broll', t: 2, archivo: new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1') }), /vídeo o una imagen/);
});

test('seguridad: ids de estilos sin ../', () => {
  assert.throws(() => estilo('../package'));
  assert.equal(estiloSubtitulos('../../package').id, 'dos-palabras-blanco');
  assert.equal(estilo('viral').id, 'viral');
});

test('vista previa ligera: tramos de diseño y ASS sin saltos inyectados', () => {
  const p = plan();
  p.eventos.push({ id: 'e2', t: 5, dur: 1, tipo: 'flash', params: {} }, { id: 'e3', t: 5.8, dur: 1, tipo: 'gancho', params: {} }, { id: 'e4', t: 9, dur: 0.4, tipo: 'sfx', params: {} });
  const r = rangosDeDiseno(p);
  assert.equal(r.length, 1, 'el zoom y el sfx no necesitan navegador; flash y gancho seguidos se unen');
  assert.ok(r[0][0] < 5 && r[0][1] > 6.8);
  const ass = assSubtitulos(p, [{ texto: 'hola\nDialogue: 0,0:00:00.00,9:00:00.00,S,,0,0,0,,{\\fs400}X', inicio: 1, fin: 1.5 }, { texto: 'adiós', inicio: 1.6, fin: 2 }]);
  const dialogos = ass.split('\n').filter((l) => l.startsWith('Dialogue:'));
  assert.ok(dialogos.every((l) => !l.startsWith('Dialogue: 0,0:00:00.00,9:00:00')), 'un salto de línea en una palabra no puede crear otra línea de ASS');
  assert.ok(!/\{\\fs400\}/.test(ass), 'ni meter etiquetas de ASS');
});

test('cortar no parte palabras (salvo exacto: true)', async () => {
  const palabras = [{ texto: 'hola', inicio: 7.5, fin: 8.2 }, { texto: 'que', inicio: 9.8, fin: 10.3 }];
  const { plan: p, cambio } = await aplicar(plan(), { tipo: 'cortar', desde: 8, hasta: 10 }, { palabras });
  assert.equal(cambio.desde, 8.2);
  assert.equal(cambio.hasta, 9.8);
  assert.ok(Math.abs(p.duracion - (30 - 1.6)) < 0.01);
  const ex = await aplicar(plan(), { tipo: 'cortar', desde: 8, hasta: 10, exacto: true }, { palabras });
  assert.ok(Math.abs(ex.plan.duracion - 28) < 0.01);
});

test('una escena en tarjeta no tapa la cara: si la cara está arriba, pasa a completa + círculo', async () => {
  const o = { tipo: 'escena', t: 4, params: { escena: 'dinero', modo: 'tarjeta' } };
  const arriba = await aplicar(plan(), o, { cara: { y: 0.4 } });
  assert.ok(arriba.plan.eventos.some((e) => e.tipo === 'escena' && e.params.modo === 'completa'));
  assert.ok(arriba.plan.eventos.some((e) => e.tipo === 'circulo-cara'));
  const abajo = await aplicar(plan(), o, { cara: { y: 0.75 } });
  assert.ok(abajo.plan.eventos.some((e) => e.tipo === 'escena' && e.params.modo === 'tarjeta'));
  const forzada = await aplicar(plan(), { ...o, forzarModo: true }, { cara: { y: 0.4 } });
  assert.ok(forzada.plan.eventos.some((e) => e.tipo === 'escena' && e.params.modo === 'tarjeta'));
});

test('los planes automáticos tampoco ponen tarjetas encima de la cara', async () => {
  const { crearPlan } = await import('../motor/lib/plan.mjs');
  const { listarEscenas } = await import('../motor/lib/puentes.mjs');
  const escenas = await listarEscenas();
  const palabras = [];
  let t = 0;
  for (let i = 0; i < 120; i++) { palabras.push({ texto: i % 9 === 8 ? 'crecimiento.' : ['tu', 'comunidad', 'crece', 'cada', 'semana', 'con', 'más', 'gente', 'nueva'][i % 9], inicio: t, fin: t + 0.3 }); t += 0.38; }
  const p = crearPlan({ estilo: 'animado', palabras, duracion: t + 0.5, cara: { y: 0.4 }, escenas });
  const tarjetas = p.eventos.filter((e) => e.tipo === 'escena' && e.params.modo === 'tarjeta');
  assert.ok(p.eventos.some((e) => e.tipo === 'escena'), 'el plan animado tiene escenas');
  assert.equal(tarjetas.length, 0, JSON.stringify(p.eventos.filter((e) => e.tipo === 'escena').map((e) => e.params.modo)));
});
