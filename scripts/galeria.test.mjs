import { test } from 'node:test';
import assert from 'node:assert/strict';
import { campoTexto, generar } from './galeria.mjs';

test('campoTexto lee comillas simples, dobles y escapadas', () => {
  assert.equal(campoTexto("x = { nombre: 'Flash', autor: \"ana-dev\" }", 'nombre'), 'Flash');
  assert.equal(campoTexto("x = { nombre: 'Flash', autor: \"ana-dev\" }", 'autor'), 'ana-dev');
  assert.equal(campoTexto("{ descripcion: 'Es \\'rápido\\'' }", 'descripcion'), "Es 'rápido'");
  assert.equal(campoTexto('{ "autor": "ReelKit" }', 'autor'), 'ReelKit');
  assert.equal(campoTexto('{ otro: 1 }', 'autor'), undefined);
});

test('la galería sale en markdown con sus secciones', async () => {
  const md = await generar();
  assert.match(md, /^# Galería de ReelKit Studio$/m);
  for (const s of ['Efectos', 'Escenas animadas', 'Estilos de subtítulos']) assert.ok(md.includes(`## ${s}`));
});
