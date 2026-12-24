// Tests del intérprete de órdenes: node --test ordenes/interpretar.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interpretar, normalizar } from './interpretar.mjs';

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
  assert.equal(r.dudas, undefined, `«${texto}» no debería dudar: ${r.dudas}`);
  assert.equal(r.ordenes.length, 1, `«${texto}» debería dar 1 orden: ${JSON.stringify(r.ordenes)}`);
  return r.ordenes[0];
};
const duda = (texto, extra = {}) => {
  const r = interpretar(texto, { ...ctx, ...extra });
  assert.ok(r.dudas, `«${texto}» debería dudar y dio ${JSON.stringify(r.ordenes)}`);
  assert.equal(r.ordenes.length, 0);
  return r.dudas;
};

// ── Tiempos ──
test('zoom con «en el segundo 12»', () => {
  assert.deepEqual(una('en el segundo 12 pon un zoom'), { tipo: 'zoom', t: 12, dur: 0.6, params: { escala: 1.15 } });
});
test('falta: «ponme un zum en el 12»', () => assert.equal(una('ponme un zum en el 12').t, 12));
test('decimal con coma', () => assert.equal(una('pon un zoom en el 12,5').t, 12.5));
test('decimal con punto', () => assert.equal(una('zoom en 12.5').t, 12.5));
test('formato 0:12', () => assert.equal(una('flash en el 0:12').t, 12));
test('formato 1:05 (dentro de un vídeo largo)', () => assert.equal(una('flash en el 1:05', { duracion: 90 }).t, 65));
test('«a los 7 segundos»', () => assert.equal(una('mete un flash a los 7 segundos').t, 7));
test('«12s» pegado', () => assert.equal(una('zoom 12s').t, 12));
test('número en palabras', () => assert.equal(una('pon un zoom en el segundo doce').t, 12));
test('«treinta y cinco» en palabras', () => assert.equal(una('flash en el treinta y cinco').t, 35));
test('«doce y medio»', () => assert.equal(una('un zoom en el doce y medio').t, 12.5));
test('al principio', () => assert.equal(una('pon un barrido al principio').t, 0));
test('al final', () => {
  const o = una('pon un flash al final');
  assert.equal(o.nombre, 'flash');
  assert.ok(o.t > 39 && o.t < 41.2);
});
test('aquí usa el tiempo del reproductor', () => assert.equal(una('pon un zoom aquí', { actual: 8.4 }).t, 8.4));
test('aquí sin reproductor pregunta', () => duda('pon un zoom aquí'));
test('tiempo fuera del vídeo pregunta', () => assert.match(duda('zoom en el 50'), /41,2/));

// ── Cortes y rangos ──
test('corta del 30 al 35', () => assert.deepEqual(una('corta del 30 al 35'), { tipo: 'cortar', desde: 30, hasta: 35 }));
test('falta: «corta dl 30 al 35»', () => assert.deepEqual(una('corta dl 30 al 35'), { tipo: 'cortar', desde: 30, hasta: 35 }));
test('entre el 30 y el 35', () => assert.deepEqual(una('quita lo que hay entre el 30 y el 35'), { tipo: 'cortar', desde: 30, hasta: 35 }));
test('desde el segundo X hasta el Y', () => assert.deepEqual(una('elimina desde el segundo 3 hasta el 4,5'), { tipo: 'cortar', desde: 3, hasta: 4.5 }));
test('rango con 0:30 y 0:35', () => assert.deepEqual(una('córtame del 0:30 al 0:35'), { tipo: 'cortar', desde: 30, hasta: 35 }));
test('rango al revés se ordena', () => assert.deepEqual(una('corta del 35 al 30'), { tipo: 'cortar', desde: 30, hasta: 35 }));
test('los primeros 3 segundos', () => assert.deepEqual(una('corta los primeros 3 segundos'), { tipo: 'cortar', desde: 0, hasta: 3 }));
test('los últimos 5 segundos', () => {
  const o = una('elimina los últimos 5 segundos');
  assert.equal(o.tipo, 'cortar');
  assert.ok(Math.abs(o.desde - 36.2) < 0.01 && o.hasta === 41.2);
});
test('corta desde el 40 hasta el final', () => assert.deepEqual(una('corta a partir del 40'), { tipo: 'cortar', desde: 40, hasta: 41.2 }));
test('dos cortes en una frase', () => {
  const r = interpretar('corta del 3 al 5 y del 8 al 9', ctx);
  assert.deepEqual(r.ordenes, [{ tipo: 'cortar', desde: 3, hasta: 5 }, { tipo: 'cortar', desde: 8, hasta: 9 }]);
});
test('cortar sin rango pregunta', () => assert.match(duda('corta en el 12'), /del 12,0/));

// ── Efectos ──
test('zoom fuerte', () => assert.equal(una('haz un zoom fuerte en el 3').params.escala, 1.3));
test('zoom suave', () => assert.equal(una('zoom suave en el 3').params.escala, 1.08));
test('zoom al 120 %', () => assert.equal(una('zoom al 120% en el 9').params.escala, 1.2));
test('zoom con rango usa la duración', () => assert.deepEqual(una('zoom del 10 al 14'), { tipo: 'zoom', t: 10, dur: 4, params: { escala: 1.15 } }));
test('flash', () => assert.deepEqual(una('mete un flash en el 8'), { tipo: 'efecto', t: 8, nombre: 'flash', params: {} }));
test('falta: «flas»', () => assert.equal(una('pon un flas en el 8').nombre, 'flash'));
test('barrido = whip', () => assert.equal(una('añade un barrido en el 15').nombre, 'whip'));
test('whip en inglés', () => assert.equal(una('whip en el 15').nombre, 'whip'));
test('palabra gigante con comillas', () => {
  const o = una('pon "gratis" en gigante en el 8');
  assert.equal(o.nombre, 'palabra-gigante');
  assert.equal(o.params.texto, 'GRATIS');
});
test('palabra gigante sin comillas', () => {
  const o = una('mete la palabra dinero en grande en el 14');
  assert.equal(o.nombre, 'palabra-gigante');
  assert.equal(o.params.texto, 'DINERO');
});
test('palabra gigante con la palabra detrás', () => {
  const o = una('palabra gigante GRATIS en el 8');
  assert.equal(o.nombre, 'palabra-gigante');
  assert.equal(o.t, 8);
  assert.equal(o.params.texto, 'GRATIS');
  assert.equal(una('texto enorme más ventas en el 3').params.texto, 'MÁS VENTAS');
  assert.equal(una('palabra gigante en el 5').params.texto, undefined);
});
test('sonido whoosh', () => assert.deepEqual(una('pon un sonido de whoosh en el 5'), { tipo: 'sfx', t: 5, sonido: 'whoosh' }));
test('falta: «wosh»', () => assert.equal(una('un wosh en el 6').sonido, 'whoosh'));
test('sfx de golpe', () => assert.equal(una('añade un sfx de golpe en el 2').sonido, 'golpe'));
test('pop', () => assert.equal(una('pon un pop en el 3,2').sonido, 'pop'));
test('sonido sin tipo pregunta', () => assert.match(duda('pon un sonido en el 5'), /whoosh/));
test('escena con estilo y modo', () => {
  assert.deepEqual(una('pon una escena de crecimiento en estilo neón de fondo en el 20'),
    { tipo: 'escena', t: 20, dur: 4, params: { escena: 'crecimiento', modo: 'fondo', estilo: 'neon' } });
});
test('escena con rango', () => {
  const o = una('escena de embudo del 10 al 16 a pantalla completa');
  assert.equal(o.dur, 6);
  assert.equal(o.params.modo, 'completa');
});
test('efecto sin decir cuál pregunta', () => duda('pon un efecto en el 10'));
test('efecto sin tiempo pregunta', () => assert.match(duda('pon un zoom'), /segundo/));
test('dos efectos en una frase comparten tiempo', () => {
  const r = interpretar('pon un zoom y un flash en el 12', ctx);
  assert.equal(r.ordenes.length, 2);
  assert.ok(r.ordenes.every((o) => o.t === 12));
});
test('dos efectos con tiempos distintos', () => {
  const r = interpretar('zoom en el 3, luego un whoosh en el 9', ctx);
  assert.deepEqual(r.ordenes.map((o) => [o.tipo, o.t]), [['zoom', 3], ['sfx', 9]]);
});
test('durante N segundos', () => assert.equal(una('zoom en el 4 durante 2 segundos').dur, 2));

// ── Volumen y música ──
test('sube la música', () => assert.deepEqual(una('sube la música'), { tipo: 'volumen', pista: 'musica', db: 3 }));
test('baja un poco la voz', () => assert.deepEqual(una('baja un poco la voz'), { tipo: 'volumen', pista: 'voz', db: -2 }));
test('menos música', () => assert.equal(una('menos música').db, -3));
test('más volumen a los efectos de sonido', () => assert.deepEqual(una('más volumen a los efectos de sonido'), { tipo: 'volumen', pista: 'sfx', db: 3 }));
test('música mucho más baja', () => assert.equal(una('la música mucho más baja').db, -6));
test('dB explícitos', () => assert.equal(una('sube la voz 4 db').db, 4));
test('volumen en un rango', () => assert.deepEqual(una('baja la música del 10 al 20'), { tipo: 'volumen', pista: 'musica', db: -3, desde: 10, hasta: 20 }));
test('súbele a la música (enclítico)', () => assert.equal(una('súbele a la música').db, 3));
test('falta: «baja la musca»', () => assert.equal(una('baja la musca').pista, 'musica'));
test('volumen sin pista pregunta', () => assert.match(duda('sube el volumen'), /música/));
test('baja la música y la voz', () => {
  const r = interpretar('baja la música y la voz', ctx);
  assert.deepEqual(r.ordenes.map((o) => [o.pista, o.db]), [['musica', -3], ['voz', -3]]);
});
test('sube la música y baja la voz', () => {
  const r = interpretar('sube la música y baja la voz', ctx);
  assert.deepEqual(r.ordenes.map((o) => [o.pista, o.db]), [['musica', 3], ['voz', -3]]);
});
test('quita la música', () => assert.deepEqual(una('quita la música'), { tipo: 'musica', params: { genero: 'ninguna' } }));
test('sin música', () => assert.equal(una('mejor sin música').params.genero, 'ninguna'));
test('cambia la música a lofi', () => assert.deepEqual(una('pon música lo-fi'), { tipo: 'musica', params: { genero: 'lofi' } }));
test('música pop no es el sonido pop', () => assert.deepEqual(una('pon música pop'), { tipo: 'musica', params: { genero: 'pop' } }));

// ── Quitar eventos ──
test('quita el último efecto', () => assert.deepEqual(una('quita el último efecto'), { tipo: 'quitar', id: 'e6' }));
test('borra lo último', () => assert.equal(una('borra lo último').id, 'e6'));
test('el último es el añadido más tarde, no el más tardío en el vídeo', () => {
  const p2 = { ...plan, eventos: [...plan.eventos, { id: 'e7', t: 1, dur: 0.6, tipo: 'zoom', params: {} }].sort((a, b) => a.t - b.t) };
  assert.equal(interpretar('quita el último efecto', { duracion: 41.2, plan: p2 }).ordenes[0].id, 'e7');
});
test('quita el zoom del 12', () => assert.deepEqual(una('quita el zoom del 12'), { tipo: 'quitar', id: 'e3' }));
test('quita el último zoom', () => assert.equal(una('elimina el último zoom').id, 'e6'));
test('quita el flash', () => assert.equal(una('quita el flash').id, 'e5'));
test('quita el sonido del 5', () => assert.equal(una('quita el sonido del 5').id, 'e2'));
test('quita todos los zooms', () => {
  const r = interpretar('quita todos los zooms', ctx);
  assert.deepEqual(r.ordenes, [{ tipo: 'quitar', id: 'e3' }, { tipo: 'quitar', id: 'e6' }]);
});
test('quitar algo que no existe pregunta', () => assert.match(duda('quita el zoom del 2'), /zoom/));
test('quitar sin efectos pregunta', () => duda('quita el último efecto', { plan: { eventos: [] } }));
test('un zoom sin sonido no quita nada', () => assert.equal(una('pon un zoom en el 6 sin sonido').tipo, 'zoom'));

// ── Subtítulos ──
test('subtítulos más arriba', () => assert.deepEqual(una('pon los subtítulos más arriba'), { tipo: 'subtitulos', params: { posicionY: 0.62 } }));
test('sube los subtítulos', () => assert.equal(una('sube los subtítulos').params.posicionY, 0.62));
test('subtítulos más abajo', () => assert.equal(una('los subtítulos un poco más abajo').params.posicionY, 0.78));
test('subtítulos más grandes', () => assert.deepEqual(una('subtítulos más grandes'), { tipo: 'subtitulos', params: { escala: 1.15 } }));
test('falta: «subtitlos mas pequeños»', () => assert.ok(una('subtitlos mas pequeños').params.escala < 1));
test('subtítulos en el centro', () => assert.equal(una('pon los subtítulos en el centro').params.posicionY, 0.5));

// ── Deshacer y cosas raras ──
test('deshaz', () => assert.deepEqual(una('deshaz eso'), { tipo: 'deshacer' }));
test('rehacer', () => assert.deepEqual(una('rehaz'), { tipo: 'rehacer' }));
test('frase vacía pregunta', () => duda('   '));
test('frase sin sentido pregunta', () => assert.match(duda('hazlo más bonito'), /segundo 12/));

// ── Normalización ──
test('normalizar quita tildes y arregla faltas', () => {
  assert.equal(normalizar('Ponme un ZUM en el segundo 12,5'), 'ponme un zoom en el segundo 12.5');
  assert.equal(normalizar('córtalo dl 30 al 35'), 'corta del 30 al 35');
});
