// Tests del intérprete con órdenes en inglés (y mezcladas): node --test ordenes/interpretar-en.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { interpretar, detectarIdioma } from './interpretar.mjs';

const plan = {
  duracion: 41.2,
  subtitulos: { estilo: 'dos-palabras-blanco', posicionY: 0.7 },
  eventos: [
    { id: 'e1', t: 0, dur: 1.2, tipo: 'gancho', params: { texto: 'ESTO NO LO SABÍAS' } },
    { id: 'e2', t: 5, dur: 0.5, tipo: 'sfx', params: { sonido: 'whoosh', volumen: 0.3 } },
    { id: 'e3', t: 12, dur: 0.6, tipo: 'zoom', params: { escala: 1.15 } },
    { id: 'e4', t: 20, dur: 4, tipo: 'escena', params: { escena: 'crecimiento', estilo: 'papel', modo: 'tarjeta' } },
    { id: 'e5', t: 26.5, dur: 0.3, tipo: 'efecto', params: { nombre: 'flash' } },
    { id: 'e6', t: 30, dur: 0.6, tipo: 'zoom', params: { escala: 1.3 } },
  ],
};
const ctx = { duracion: 41.2, plan };
const una = (texto, extra = {}) => {
  const r = interpretar(texto, { ...ctx, ...extra });
  assert.equal(r.dudas, undefined, `"${texto}" should not ask: ${r.dudas}`);
  assert.equal(r.ordenes.length, 1, `"${texto}" should give 1 command: ${JSON.stringify(r.ordenes)}`);
  return r.ordenes[0];
};
const varias = (texto, extra = {}) => {
  const r = interpretar(texto, { ...ctx, ...extra });
  assert.equal(r.dudas, undefined, `"${texto}" should not ask: ${r.dudas}`);
  return r.ordenes;
};
const duda = (texto, extra = {}) => {
  const r = interpretar(texto, { ...ctx, ...extra });
  assert.ok(r.dudas, `"${texto}" should ask and gave ${JSON.stringify(r.ordenes)}`);
  assert.equal(r.ordenes.length, 0);
  return r.dudas;
};
const ZOOM = (t, extra = {}) => ({ tipo: 'zoom', t, dur: 0.6, params: { escala: 1.15 }, ...extra });

// ── Tiempos ──
test('en: add a zoom at second 12', () => assert.deepEqual(una('add a zoom at second 12'), ZOOM(12)));
test('en: at 0:12 add a zoom', () => assert.deepEqual(una('at 0:12 add a zoom'), ZOOM(12)));
test('en: zoom in at 12', () => assert.deepEqual(una('zoom in at 12'), ZOOM(12)));
test('en: decimal 12.5', () => assert.equal(una('zoom in at 12.5').t, 12.5));
test('en: at 12s / at 12 seconds / at 12 sec', () => {
  assert.equal(una('zoom at 12s').t, 12);
  assert.equal(una('add a flash at 7 seconds').t, 7);
  assert.equal(una('flash at 9 sec').t, 9);
});
test('en: 1:05 in a long video', () => assert.equal(una('flash at 1:05', { duracion: 90 }).t, 65));
test('en: number words', () => {
  assert.equal(una('zoom at twelve').t, 12);
  assert.equal(una('flash at thirty-five').t, 35);
  assert.equal(una('zoom at twenty five').t, 25);
});
test('en: «and a half»', () => assert.equal(una('zoom at 12 and a half').t, 12.5));
test('en: at the start / at the end', () => {
  assert.equal(una('whip pan at the start').t, 0);
  const o = una('flash at the end');
  assert.ok(o.t > 39 && o.t < 41.2);
});
test('en: here uses the player time', () => assert.equal(una('zoom in here', { actual: 8.4 }).t, 8.4));
test('en: «at the 12 second mark»', () => assert.equal(una('zoom at the 12 second mark').t, 12));

// ── Cortes ──
test('en: cut from 30 to 35', () => assert.deepEqual(una('cut from 30 to 35'), { tipo: 'cortar', desde: 30, hasta: 35 }));
test('en: from 0:30 to 0:35', () => assert.deepEqual(una('remove from 0:30 to 0:35'), { tipo: 'cortar', desde: 30, hasta: 35 }));
test('en: delete seconds 30 to 35', () => assert.deepEqual(una('delete seconds 30 to 35'), { tipo: 'cortar', desde: 30, hasta: 35 }));
test('en: remove seconds 30-35', () => assert.deepEqual(una('remove seconds 30-35'), { tipo: 'cortar', desde: 30, hasta: 35 }));
test('en: cut between 30 and 35', () => assert.deepEqual(una('cut between 30 and 35'), { tipo: 'cortar', desde: 30, hasta: 35 }));
test('en: from second 3 to 4.5', () => assert.deepEqual(una('delete from second 3 to 4.5'), { tipo: 'cortar', desde: 3, hasta: 4.5 }));
test('en: trim the first 3 seconds', () => assert.deepEqual(una('trim the first 3 seconds'), { tipo: 'cortar', desde: 0, hasta: 3 }));
test('en: cut the last 5 seconds', () => {
  const o = una('cut the last 5 seconds');
  assert.ok(Math.abs(o.desde - 36.2) < 0.01 && o.hasta === 41.2);
});
test('en: cut from 40 to the end', () => assert.deepEqual(una('cut from 40 to the end'), { tipo: 'cortar', desde: 40, hasta: 41.2 }));
test('en: cut everything after 40', () => assert.deepEqual(una('cut everything after 40'), { tipo: 'cortar', desde: 40, hasta: 41.2 }));
test('en: two cuts', () => assert.deepEqual(varias('cut 3-5 and 8 to 9'), [{ tipo: 'cortar', desde: 3, hasta: 5 }, { tipo: 'cortar', desde: 8, hasta: 9 }]));
test('en: cut without a range asks in English', () => assert.match(duda('cut at 12'), /Which part.*from 12\.0/));

// ── Zoom ──
test('en: strong / softer zoom', () => {
  assert.equal(una('strong zoom at 3').params.escala, 1.3);
  assert.equal(una('make a stronger zoom at 3').params.escala, 1.3);
  assert.equal(una('softer zoom at 3').params.escala, 1.08);
  assert.equal(una('zoom in a little at 5').params.escala, 1.08);
});
test('en: zoom to 120 %', () => assert.equal(una('zoom to 120% at 9').params.escala, 1.2));
test('en: zoom duration', () => {
  assert.equal(una('zoom at 4 for 2 seconds').dur, 2);
  assert.equal(una('a 2 second zoom at 4').dur, 2);
  assert.deepEqual(una('zoom from 10 to 14'), { tipo: 'zoom', t: 10, dur: 4, params: { escala: 1.15 } });
});
test('en: zoom out is not possible and says so in English', () => assert.match(duda('zoom out at 5'), /only zoom in/));

// ── Efectos y palabra gigante ──
test('en: flash, whip pan, transition', () => {
  assert.deepEqual(una('add a flash at 8'), { tipo: 'efecto', t: 8, nombre: 'flash', params: {} });
  assert.equal(una('whip pan at 15').nombre, 'whip');
  assert.equal(una('transition at 15').nombre, 'whip');
});
test('en: shake (también en español)', () => {
  assert.deepEqual(una('add a camera shake at 9'), { tipo: 'efecto', t: 9, nombre: 'sacudida', params: {} });
  assert.equal(una('pon una sacudida en el 9').nombre, 'sacudida');
});
test('en: giant word FREE at 8', () => {
  const o = una('giant word FREE at 8');
  assert.equal(o.nombre, 'palabra-gigante');
  assert.equal(o.t, 8);
  assert.equal(o.params.texto, 'FREE');
});
test('en: giant word with several words and no word', () => {
  assert.equal(una('big word MORE SALES at 3').params.texto, 'MORE SALES');
  assert.equal(una('add the word sale in big letters at 5').params.texto, 'SALE');
  assert.equal(una('giant text "Sale" at 8').params.texto, 'SALE');
  assert.equal(una('giant word at 5').params.texto, undefined);
});
test('en: «money» in a giant word is not a scene', () => assert.equal(una('add the giant word money at 14').params.texto, 'MONEY'));
test('en: two effects share the time', () => {
  const r = varias('add a zoom and a flash at 12');
  assert.equal(r.length, 2);
  assert.ok(r.every((o) => o.t === 12));
});
test('en: «then» splits with different times', () => {
  assert.deepEqual(varias('zoom at 3, then a whoosh at 9').map((o) => [o.tipo, o.t]), [['zoom', 3], ['sfx', 9]]);
});
test('en: an effect without a time asks in English', () => assert.match(duda('add a zoom'), /At what second/));

// ── Sonidos ──
test('en: whoosh / pop / hit / ding / click', () => {
  assert.deepEqual(una('add a whoosh sound at 5'), { tipo: 'sfx', t: 5, sonido: 'whoosh' });
  assert.equal(una('pop at 3.2').sonido, 'pop');
  assert.equal(una('hit sound at 2').sonido, 'golpe');
  assert.equal(una('ding at 7').sonido, 'ding');
  assert.equal(una('click at 4').sonido, 'click');
  assert.equal(una('swoosh at 2').sonido, 'whoosh');
});
test('en: sound without a type asks in English', () => assert.match(duda('add a sound at 5'), /Which sound/));
test('zoom with a whoosh: zoom + sound (en y es)', () => {
  assert.deepEqual(varias('zoom with a whoosh at 5').map((o) => o.tipo), ['zoom', 'sfx']);
  assert.deepEqual(varias('pon un zoom con whoosh en el 5').map((o) => o.tipo), ['zoom', 'sfx']);
});

// ── Escenas ──
test('en: scene with style and mode', () => {
  assert.deepEqual(una('growth scene in neon style in the background at 20'),
    { tipo: 'escena', t: 20, dur: 4, params: { escena: 'crecimiento', modo: 'fondo', estilo: 'neon' } });
  assert.equal(una('money scene in watercolor at 10').params.estilo, 'acuarela');
  assert.equal(una('chalk style growth scene at 20').params.estilo, 'tiza');
});
test('en: scene with a range, full screen', () => {
  const o = una('funnel scene from 10 to 16 full screen');
  assert.equal(o.params.escena, 'embudo');
  assert.equal(o.dur, 6);
  assert.equal(o.params.modo, 'completa');
});
test('en: scene names', () => {
  assert.equal(una('scene about money at 10').params.escena, 'dinero');
  assert.equal(una('before and after scene at 5').params.escena, 'antes-despues');
  assert.equal(una('add a landscape scene in the background from 0 to 10').params.escena, 'paisaje');
});
test('en: unknown scene asks with English names', () => assert.match(duda('add a scene at 10'), /Which scene.*community, growth/));

// ── Volumen y música ──
test('en: lower the music', () => assert.deepEqual(una('lower the music'), { tipo: 'volumen', pista: 'musica', db: -3 }));
test('en: turn the music down a bit', () => assert.deepEqual(una('turn the music down a bit'), { tipo: 'volumen', pista: 'musica', db: -2 }));
test('en: louder / quieter / raise', () => {
  assert.equal(una('make the music louder').db, 3);
  assert.equal(una('raise the music').db, 3);
  assert.deepEqual(una('turn up the voice'), { tipo: 'volumen', pista: 'voz', db: 3 });
  assert.equal(una('music much quieter').db, -6);
  assert.equal(una('the music is too loud').db, -3);
});
test('en: explicit dB and sound effects track', () => {
  assert.equal(una('turn the voice up 4 db').db, 4);
  assert.deepEqual(una('more volume on the sound effects'), { tipo: 'volumen', pista: 'sfx', db: 3 });
});
test('en: volume in a range', () => assert.deepEqual(una('lower the music from 10 to 20'), { tipo: 'volumen', pista: 'musica', db: -3, desde: 10, hasta: 20 }));
test('en: two tracks', () => {
  assert.deepEqual(varias('raise the music and lower the voice').map((o) => [o.pista, o.db]), [['musica', 3], ['voz', -3]]);
});
test('en: volume without a track asks in English', () => assert.match(duda('turn up the volume'), /Volume of what/));
test('en: mute / no music', () => {
  assert.deepEqual(una('mute the music'), { tipo: 'musica', params: { genero: 'ninguna' } });
  assert.equal(una('no music').params.genero, 'ninguna');
  assert.equal(una('turn off the music').params.genero, 'ninguna');
});
test('en: music genres → internal ids', () => {
  const genero = (f) => una(f).params.genero;
  assert.equal(genero('change the music to lofi'), 'lofi');
  assert.equal(genero('electronic music'), 'electronica');
  assert.equal(genero('add hip-hop music'), 'hiphop');
  assert.equal(genero('hip hop music'), 'hiphop');
  assert.equal(genero('ambient music'), 'ambiente');
  assert.equal(genero('piano music'), 'piano');
  assert.equal(genero('acoustic music'), 'acustica');
  assert.equal(genero('funk music'), 'funk');
  assert.equal(genero('pop music'), 'pop');
  assert.equal(genero('calm music'), 'lofi');
  assert.equal(genero('upbeat music'), 'electronica');
});

// ── Subtítulos ──
test('en: bigger / smaller captions', () => {
  assert.deepEqual(una('bigger captions'), { tipo: 'subtitulos', params: { escala: 1.15 } });
  assert.ok(una('make the subtitles smaller').params.escala < 1);
});
test('en: caption position', () => {
  assert.equal(una('move the captions up').params.posicionY, 0.62);
  assert.equal(una('captions a bit lower').params.posicionY, 0.78);
  assert.equal(una('captions at the top').params.posicionY, 0.25);
  assert.equal(una('put the captions at the bottom').params.posicionY, 0.8);
  assert.equal(una('center the captions').params.posicionY, 0.5);
});
test('en: hide / show captions', () => {
  assert.equal(una('hide the captions').params.visibles, false);
  assert.equal(una('show the captions').params.visibles, true);
});
test('caption style (en y es)', () => {
  assert.deepEqual(una('caption style karaoke'), { tipo: 'subtitulos', params: { estilo: 'tres-palabras-karaoke' } });
  assert.equal(una('use the highlighter caption style').params.estilo, 'marcador');
  assert.equal(una('one word captions').params.estilo, 'una-palabra');
  assert.equal(una('lowercase captions').params.estilo, 'minimal-minusculas');
  assert.equal(una('pon los subtítulos en estilo karaoke').params.estilo, 'tres-palabras-karaoke');
  assert.equal(una('subtítulos de una palabra').params.estilo, 'una-palabra');
});

// ── Quitar y deshacer ──
test('en: remove the last effect', () => assert.deepEqual(una('remove the last effect'), { tipo: 'quitar', id: 'e6' }));
test('en: delete the last one / last zoom', () => {
  assert.equal(una('delete the last one').id, 'e6');
  assert.equal(una('delete the last zoom').id, 'e6');
});
test('en: remove the zoom at 12', () => assert.deepEqual(una('remove the zoom at 12'), { tipo: 'quitar', id: 'e3' }));
test('en: remove the flash / the sound at 5', () => {
  assert.equal(una('remove the flash').id, 'e5');
  assert.equal(una('remove the sound at 5').id, 'e2');
});
test('en: remove all zooms', () => assert.deepEqual(varias('remove all the zooms'), [{ tipo: 'quitar', id: 'e3' }, { tipo: 'quitar', id: 'e6' }]));
test('en: removing something missing asks in English', () => assert.match(duda('remove the zoom at 2'), /can't find a zoom near 2\.0 s/));
test('en: undo / redo', () => {
  assert.deepEqual(una('undo'), { tipo: 'deshacer' });
  assert.deepEqual(una('undo that'), { tipo: 'deshacer' });
  assert.deepEqual(una('go back'), { tipo: 'deshacer' });
  assert.deepEqual(una('redo'), { tipo: 'rehacer' });
});

// ── Dudas en el idioma de la frase ──
test('en: nonsense asks in English, Spanish nonsense in Spanish', () => {
  assert.match(duda('make it prettier'), /didn't get that/);
  assert.match(duda('hazlo más bonito'), /No te he entendido/);
});
test('out of range: English uses a decimal point', () => assert.match(duda('zoom at 50'), /41\.2 s long/));
test('ambiguous phrase uses the panel language', () => {
  assert.match(duda('zoom 99', { idioma: 'en' }), /41\.2 s long/);
  assert.match(duda('zoom 99'), /41,2/);
  assert.match(duda('   ', { idioma: 'en' }), /Type or say/);
});
test('detectarIdioma', () => {
  assert.equal(detectarIdioma('lower the music'), 'en');
  assert.equal(detectarIdioma('baja la música'), 'es');
  assert.equal(detectarIdioma('zoom 12s'), 'es');
  assert.equal(detectarIdioma('zoom 12s', 'en'), 'en');
});

// ── Mezclar idiomas ──
test('mixed: Spanish verb + English time and the other way round', () => {
  assert.deepEqual(una('pon un zoom at 12'), ZOOM(12));
  assert.deepEqual(una('corta from 30 to 35'), { tipo: 'cortar', desde: 30, hasta: 35 });
  assert.equal(una('pon un flash at the end').nombre, 'flash');
  assert.deepEqual(varias('zoom in at 0:12 and cut from 0:30 to 0:35'), [ZOOM(12), { tipo: 'cortar', desde: 30, hasta: 35 }]);
});

// ── Las sugerencias del panel (i18n) se entienden sin dudas ──
const leer = (idioma) => JSON.parse(readFileSync(new URL(`../i18n/${idioma}.json`, import.meta.url), 'utf8'));
const citas = (texto) => [...String(texto).matchAll(/[«“]([^»”]+)[»”]/g)].map((m) => m[1]);
for (const idioma of ['es', 'en']) {
  test(`sugerencias de i18n/${idioma}.json`, () => {
    const t = leer(idioma);
    const frases = [
      ...t.editor.ejemplos,
      t.editor.placeholder.replace(/^(?:E\.g\.|Ej\.:)\s*/, ''),
      ...t.nuevo.como.flatMap(([, texto]) => citas(texto)),
      ...citas(t.ordenes.noEntiendo),
      ...citas(t.ordenes.zoomFuera),
    ];
    assert.ok(frases.length >= 7, `pocas sugerencias en ${idioma}: ${frases.join(' | ')}`);
    for (const frase of frases) {
      const r = interpretar(frase, { ...ctx, idioma });
      assert.equal(r.dudas, undefined, `«${frase}» (${idioma}) no debería dudar: ${r.dudas}`);
      assert.ok(r.ordenes.length >= 1, `«${frase}» (${idioma}) no da órdenes`);
    }
  });
}
