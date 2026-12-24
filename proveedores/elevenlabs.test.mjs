// Pruebas de ElevenLabs. TODO en modo simulado: sin red y sin gasto.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.REELKIT_SIMULADO = '1';
process.env.REELKIT_HOME = mkdtempSync(join(tmpdir(), 'reelkit-el-'));

const el = await import('./elevenlabs.mjs');
const sim = await import('./simulado.mjs');

before(() => sim.reiniciarSimulado());

test('genera un mp3 válido y lo guarda en la caché de REELKIT_HOME', async () => {
  sim.reiniciarSimulado();
  const ruta = await el.generarSfxIA({ descripcion: 'whoosh rápido de aire', duracion: 1.2 });
  assert.ok(ruta.startsWith(join(process.env.REELKIT_HOME, 'cache', 'elevenlabs')));
  assert.ok(ruta.endsWith('.mp3'));
  const b = readFileSync(ruta);
  assert.equal(b[0], 0xff); assert.equal(b[1], 0xfb);
  const [llamada] = sim.llamadasSimuladas();
  assert.equal(llamada.ruta, '/v1/sound-generation');
  assert.match(llamada.consulta, /output_format=mp3_44100_128/);
  assert.deepEqual(llamada.cuerpo, { text: 'whoosh rápido de aire', duration_seconds: 1.2, prompt_influence: 0.3, loop: false, model_id: 'eleven_text_to_sound_v2' });
});

test('caché: lo mismo dos veces solo se pide (y se paga) una vez', async () => {
  sim.reiniciarSimulado();
  const a = await el.generarSfxIADetalle({ descripcion: 'golpe seco de puerta', duracion: 2 });
  const b = await el.generarSfxIADetalle({ descripcion: 'golpe seco de puerta', duracion: 2 });
  assert.equal(a.ruta, b.ruta);
  assert.equal(a.deCache, false); assert.equal(b.deCache, true);
  assert.equal(b.coste.creditos, 0);
  assert.equal(sim.llamadasSimuladas().length, 1);
  const c = await el.generarSfxIADetalle({ descripcion: 'golpe seco de puerta', duracion: 2, loop: true });
  assert.notEqual(c.ruta, a.ruta, 'otros parámetros → otra entrada de caché');
  assert.equal(sim.llamadasSimuladas().length, 2);
});

test('coste real: se lee la cabecera character-cost (como la API real)', async () => {
  sim.reiniciarSimulado();
  const a = await el.generarSfxIADetalle({ descripcion: 'whoosh suave de transición', duracion: 2 });
  assert.equal(a.deCache, false);
  assert.equal(a.coste.creditosReales, 20, 'el simulador devuelve character-cost: 20 para 2 s, igual que la API real');
  assert.equal(a.coste.creditos, 20);
  assert.equal(a.coste.aprox, false);
  // Sin la cabecera, se queda la estimación.
  sim.forzarRespuesta('sound-generation', { status: 200, cuerpo: Buffer.from([0xff, 0xfb, 0x90, 0xc4, 0, 0, 0, 0]), cabeceras: { 'content-type': 'audio/mpeg' } });
  const b = await el.generarSfxIADetalle({ descripcion: 'otro sonido sin cabecera', duracion: 3 });
  assert.equal(b.coste.creditosReales, undefined);
  assert.equal(b.coste.creditos, 30);
  assert.equal(b.coste.aprox, true);
});

test('dos peticiones iguales a la vez comparten una sola llamada', async () => {
  sim.reiniciarSimulado();
  const [a, b] = await Promise.all([el.generarSfxIA({ descripcion: 'campana lejana', duracion: 3 }), el.generarSfxIA({ descripcion: 'campana lejana', duracion: 3 })]);
  assert.equal(a, b);
  assert.equal(sim.llamadasSimuladas().length, 1);
});

test('duración automática: no se envía duration_seconds', async () => {
  sim.reiniciarSimulado();
  await el.generarSfxIA({ descripcion: 'pájaros por la mañana' });
  const [ll] = sim.llamadasSimuladas();
  assert.equal('duration_seconds' in ll.cuerpo, false);
});

test('429: reintenta y acaba bien', async () => {
  sim.reiniciarSimulado();
  sim.forzarRespuesta('sound-generation', { status: 429, veces: 2 });
  const ruta = await el.generarSfxIA({ descripcion: 'clic de ratón', duracion: 0.5, esperaBaseMs: 1 });
  assert.ok(existsSync(ruta));
  assert.equal(sim.llamadasSimuladas().length, 3);
});

test('429 sin fin: error con código "limite"', async () => {
  sim.reiniciarSimulado();
  sim.forzarRespuesta('sound-generation', { status: 429, veces: 10 });
  await assert.rejects(el.generarSfxIA({ descripcion: 'zumbido', duracion: 1, esperaBaseMs: 1, reintentos: 2 }), (e) => e.codigo === 'limite');
  assert.equal(sim.llamadasSimuladas().length, 3);
});

test('401: código clave_invalida y la clave nunca aparece en el error', async () => {
  sim.reiniciarSimulado();
  const secreta = ['sk', 'prueba', 'NO', 'REAL', '123456789'].join('_'); // falsa, montada por partes
  writeFileSync(join(process.env.REELKIT_HOME, 'config.json'), JSON.stringify({ claves: { elevenlabs: secreta } }));
  sim.forzarRespuesta('sound-generation', { status: 401, json: { detail: { message: `invalid api key ${secreta}` } } });
  await assert.rejects(el.generarSfxIA({ descripcion: 'trueno', duracion: 1 }), (e) => {
    assert.equal(e.codigo, 'clave_invalida');
    assert.ok(!e.message.includes(secreta), 'la clave no debe salir en el mensaje');
    assert.ok(!JSON.stringify(e).includes(secreta));
    return true;
  });
  writeFileSync(join(process.env.REELKIT_HOME, 'config.json'), '{}');
});

test('parámetros malos: falla antes de llamar a nadie', async () => {
  sim.reiniciarSimulado();
  await assert.rejects(el.generarSfxIA({ descripcion: '   ' }), (e) => e.codigo === 'parametros');
  await assert.rejects(el.generarSfxIA({ descripcion: 'x', influencia: 2 }), (e) => e.codigo === 'parametros');
  await assert.rejects(el.generarSfxIA({ descripcion: 'x', modelo: 'otro' }), (e) => e.codigo === 'parametros');
  assert.equal(sim.llamadasSimuladas().length, 0);
  // La duración fuera de rango se ajusta a 0,5-30 s.
  assert.equal(el.cuerpoSfx({ descripcion: 'x', duracion: 99 }).duration_seconds, 30);
  assert.equal(el.cuerpoSfx({ descripcion: 'x', duracion: 0.1 }).duration_seconds, 0.5);
});

test('sin clave y fuera del modo simulado: error claro, sin tocar la red', async () => {
  process.env.REELKIT_SIMULADO = '0';
  try {
    await assert.rejects(el.generarSfxIA({ descripcion: 'algo nuevo sin caché', duracion: 1 }), (e) => e.codigo === 'sin_clave');
  } finally { process.env.REELKIT_SIMULADO = '1'; }
});

test('estimarCoste y aviso de licencia', () => {
  // Medido con la API real el 22/12/2026: 2 s → 20 créditos; automática → 50.
  assert.deepEqual(el.estimarCoste({ duracion: 2 }).creditos, 20);
  assert.equal(el.estimarCoste({ duracion: 30 }).dolares, 0.06);
  assert.equal(el.estimarCoste().creditos, 50, 'duración automática: 50 créditos por sonido');
  assert.equal(el.estimarCoste().dolares, 0.01);
  assert.match(el.AVISO_LICENCIA, /elevenlabs\.io" o "11\.ai" en el TÍTULO/);
  assert.match(el.ATRIBUCION, /elevenlabs\.io/);
  assert.match(el.AVISO_LICENCIA, /comercial/);
  assert.match(el.AVISO_LICENCIA, /atribuir/);
});
