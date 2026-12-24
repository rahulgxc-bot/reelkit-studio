// Pruebas de la revisión a ciegas. Simulado: sin red y sin gasto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.REELKIT_SIMULADO = '1';
process.env.REELKIT_HOME = mkdtempSync(join(tmpdir(), 'reelkit-rev-'));

const rev = await import('./revision.mjs');
const sim = await import('./simulado.mjs');

const RASGOS = { pelo: 'castaño corto', ojos: 'marrones', edad: '35', gafas: 'no', barba: 'sí' };

test('compararRasgo: texto, números, sí/no y "no se ve"', () => {
  assert.equal(rev.compararRasgo('castaño corto', 'Pelo corto de color castaño oscuro').ok, true);
  assert.equal(rev.compararRasgo('castaño corto', 'rubio y largo').ok, false);
  assert.equal(rev.compararRasgo('35', 'unos 40 años').ok, true);
  assert.equal(rev.compararRasgo('35', 'unos 60 años').ok, false);
  assert.equal(rev.compararRasgo('no', 'no lleva gafas').ok, true);
  assert.equal(rev.compararRasgo('no', 'gafas de pasta negras').ok, false);
  assert.equal(rev.compararRasgo('sí', 'barba corta').ok, true);
  assert.equal(rev.compararRasgo('sí', 'sin barba').ok, false);
  assert.equal(rev.compararRasgo('marrones', 'no se ve').ok, false);
  assert.equal(rev.compararRasgo('no', 'no se ve').ok, true, 'se espera que no esté y no se ve: vale');
  assert.equal(rev.compararRasgo('Marrón', 'MARRON claro').ok, true, 'sin tildes ni mayúsculas');
});

test('describir de verdad (simulado): el modelo NO recibe los valores esperados', async () => {
  sim.reiniciarSimulado();
  sim.configurarSimulado({ descripcionVision: '```json\n{"pelo":"corto, castaño","ojos":"marrones","edad":"36","gafas":"no","barba":"sí, corta"}\n```' });
  const img = join(process.env.REELKIT_HOME, 'cara.png');
  writeFileSync(img, sim.pngLiso(4, 4));
  const r = await rev.revisarACiegas({ imagen: img, rasgos: RASGOS });
  assert.equal(r.ok, true);
  assert.equal(r.puntuacion, 1);
  assert.equal(r.intentos, 1);
  // Como con la API real: primero se sube la imagen (más rápido que base64) y luego se pide la descripción con la URL.
  const [subida, ll] = sim.llamadasSimuladas();
  assert.equal(subida.ruta, '/v1/uploads/images');
  assert.equal(ll.ruta, '/v1/responses');
  assert.equal(ll.cuerpo.model, 'gpt-6-luna');
  assert.equal(ll.cuerpo.input[0].content[1].type, 'input_image');
  assert.match(ll.cuerpo.input[0].content[1].image_url, /^https:\/\/simulado\.reelkit\.invalid\/subido\//);
  const enviado = JSON.stringify(ll.cuerpo);
  for (const valor of ['castaño', 'marrones', '"35"']) assert.ok(!enviado.includes(valor), `no debe enviar "${valor}"`);
  assert.ok(enviado.includes('pelo'), 'sí envía QUÉ mirar');
});

test('revision.subir: false → la imagen va en base64 y no se sube; si la subida falla, también base64', async () => {
  sim.reiniciarSimulado();
  writeFileSync(join(process.env.REELKIT_HOME, 'config.json'), JSON.stringify({ proveedores: { revision: { subir: false } } }));
  sim.configurarSimulado({ descripcionVision: { pelo: 'castaño corto', ojos: 'marrones', edad: '35', gafas: 'no se ve', barba: 'sí' } });
  const img = join(process.env.REELKIT_HOME, 'cara-b64.png');
  writeFileSync(img, sim.pngLiso(5, 5));
  const r = await rev.revisarACiegas({ imagen: img, rasgos: RASGOS });
  assert.equal(r.ok, true);
  const llamadas = sim.llamadasSimuladas();
  assert.equal(llamadas.length, 1);
  assert.match(llamadas[0].cuerpo.input[0].content[1].image_url, /^data:image\/png;base64,/);
  writeFileSync(join(process.env.REELKIT_HOME, 'config.json'), '{}');
  sim.reiniciarSimulado();
  sim.configurarSimulado({ descripcionVision: { pelo: 'castaño' } });
  sim.forzarRespuesta('/uploads/images', { status: 500 });
  const img2 = join(process.env.REELKIT_HOME, 'cara-b64-2.png');
  writeFileSync(img2, sim.pngLiso(6, 6));
  await rev.describirACiegas(img2, ['pelo']);
  const [, ll] = sim.llamadasSimuladas();
  assert.match(ll.cuerpo.input[0].content[1].image_url, /^data:image\/png;base64,/);
});

test('formato Claude (/v1/messages): la imagen va como URL de la subida (probado con la API real)', async () => {
  sim.reiniciarSimulado();
  writeFileSync(join(process.env.REELKIT_HOME, 'config.json'), JSON.stringify({ proveedores: { revision: { formato: 'claude' } } }));
  sim.configurarSimulado({ descripcionVision: { pelo: 'castaño y corto', ojos: 'marrones', edad: '33', gafas: 'no', barba: 'sí' } });
  const img = join(process.env.REELKIT_HOME, 'cara2.png');
  writeFileSync(img, sim.pngLiso(4, 4));
  const r = await rev.revisarACiegas({ imagen: img, rasgos: RASGOS });
  assert.equal(r.ok, true);
  const ll = sim.llamadasSimuladas().find((x) => x.ruta === '/v1/messages');
  assert.equal(ll.cuerpo.model, 'claude-sonnet-4-6');
  assert.equal(ll.cuerpo.messages[0].content[1].source.type, 'url');
  // Con subir: false, en base64.
  sim.reiniciarSimulado();
  writeFileSync(join(process.env.REELKIT_HOME, 'config.json'), JSON.stringify({ proveedores: { revision: { formato: 'claude', subir: false } } }));
  sim.configurarSimulado({ descripcionVision: { pelo: 'castaño y corto', ojos: 'marrones', edad: '33', gafas: 'no', barba: 'sí' } });
  await rev.revisarACiegas({ imagen: img, rasgos: RASGOS });
  const [ll2] = sim.llamadasSimuladas();
  assert.deepEqual(Object.keys(ll2.cuerpo.messages[0].content[1].source), ['type', 'media_type', 'data']);
  writeFileSync(join(process.env.REELKIT_HOME, 'config.json'), '{}');
});

test('textoDeRespuesta: Responses (saltando reasoning) y Messages', () => {
  assert.equal(rev.textoDeRespuesta({ output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: 'a' }, { type: 'output_text', text: 'b' }] }] }), 'ab');
  assert.equal(rev.textoDeRespuesta({ content: [{ type: 'thinking' }, { type: 'text', text: 'c' }] }), 'c');
  assert.equal(rev.textoDeRespuesta({}), '');
});

test('si falla, regenera UNA sola vez', async () => {
  let regeneraciones = 0;
  const descripciones = [
    { pelo: 'rubio largo', ojos: 'azules', edad: '20', gafas: 'sí', barba: 'no' },
    { pelo: 'castaño corto', ojos: 'marrones', edad: '34', gafas: 'no', barba: 'sí' },
  ];
  const r = await rev.revisarACiegas({
    imagen: 'https://x/1.png', rasgos: RASGOS,
    describir: async () => descripciones.shift(),
    regenerar: async (fallos) => { regeneraciones++; assert.ok(fallos.length >= 4); return 'https://x/2.png'; },
  });
  assert.equal(regeneraciones, 1);
  assert.equal(r.ok, true);
  assert.equal(r.intentos, 2);
  assert.equal(r.imagen, 'https://x/2.png');
});

test('si el reintento también falla, no hay un tercero', async () => {
  let regeneraciones = 0;
  const mal = { pelo: 'rubio', ojos: 'azules', edad: '70', gafas: 'sí', barba: 'no' };
  const r = await rev.revisarACiegas({ imagen: 'a', rasgos: RASGOS, describir: async () => mal, regenerar: async () => { regeneraciones++; return 'b'; } });
  assert.equal(r.ok, false);
  assert.equal(regeneraciones, 1);
  assert.equal(r.intentos, 2);
  assert.ok(r.detalle.every((d) => 'esperado' in d && 'visto' in d));
});

test('errores: sin rasgos y respuesta sin JSON', async () => {
  await assert.rejects(rev.revisarACiegas({ imagen: 'a', rasgos: {} }), (e) => e.codigo === 'parametros');
  sim.reiniciarSimulado();
  sim.configurarSimulado({ descripcionVision: 'no sé' });
  await assert.rejects(rev.revisarACiegas({ imagen: 'https://x/a.png', rasgos: RASGOS }), (e) => e.codigo === 'servidor');
  assert.equal(rev.extraerJSON('hola {"a":1} adiós').a, 1);
});
