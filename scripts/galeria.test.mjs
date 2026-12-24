import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { campoTexto, generar, leerPieza, piezasPorSeccion } from './galeria.mjs';

const RAIZ = resolve(fileURLToPath(import.meta.url), '..', '..');

test('campoTexto lee comillas simples, dobles y escapadas', () => {
  assert.equal(campoTexto("x = { nombre: 'Flash', autor: \"ana-dev\" }", 'nombre'), 'Flash');
  assert.equal(campoTexto("x = { nombre: 'Flash', autor: \"ana-dev\" }", 'autor'), 'ana-dev');
  assert.equal(campoTexto("{ descripcion: 'Es \\'rápido\\'' }", 'descripcion'), "Es 'rápido'");
  assert.equal(campoTexto('{ "autor": "ReelKit" }', 'autor'), 'ReelKit');
  assert.equal(campoTexto('{ otro: 1 }', 'autor'), undefined);
});

test('la galería sale en markdown con sus secciones', async () => {
  const md = await generar();
  assert.match(md, /^# ReelKit Studio gallery$/m);
  for (const s of ['Effects', 'Animated scenes', 'Caption styles']) assert.ok(md.includes(`## ${s}`));
});

test('todas las piezas de la galería tienen `description` en inglés', async () => {
  const faltan = [];
  for (const { seccion, piezas } of await piezasPorSeccion()) {
    for (const p of piezas) if (!p.enIngles) faltan.push(`${seccion.id}/${p.id} (${p.archivo})`);
  }
  assert.deepEqual(faltan, [], `Add an English "description" field to: ${faltan.join(', ')}`);
  assert.doesNotMatch(await generar(), /only have a Spanish description/);
});

test('las plantillas también traen `description`, para que se copie', () => {
  for (const rel of ['efectos/_plantilla.js', 'escenas/escenas/_plantilla.js']) {
    assert.ok(leerPieza(join(RAIZ, rel)).enIngles, `${rel} sin description`);
  }
});
