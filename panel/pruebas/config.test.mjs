// config.json del panel: valores por defecto de los gustos y validación del género de música.
// Usa un REELKIT_HOME temporal (no toca el del usuario).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const HOME = mkdtempSync(join(tmpdir(), 'reelkit-config-'));
process.env.REELKIT_HOME = HOME;
const { leerConfig, actualizarConfig, configPublica } = await import('../config.mjs');
after(() => rmSync(HOME, { recursive: true, force: true }));

const ruta = join(HOME, 'config.json');
const genero = () => JSON.parse(readFileSync(ruta, 'utf8')).gustos.musica.genero;

test('por defecto la música va "según el estilo", también al guardar cualquier otro ajuste', () => {
  rmSync(ruta, { force: true });
  assert.deepEqual(leerConfig().gustos.musica, { activa: true, genero: 'estilo' });
  assert.equal(configPublica().gustos.musica.genero, 'estilo');
  actualizarConfig({ gustos: { ritmo: 'rapido' } });
  assert.equal(genero(), 'estilo', 'guardar el ritmo no fija ningún género');
  actualizarConfig({ bienvenidaHecha: true, idioma: 'en' });
  assert.equal(genero(), 'estilo');
});

test('se puede elegir un género y volver a "según el estilo" (con "estilo" o null); lo raro se ignora', () => {
  rmSync(ruta, { force: true });
  assert.equal(actualizarConfig({ gustos: { musica: { genero: 'lofi' } } }).gustos.musica.genero, 'lofi');
  assert.equal(actualizarConfig({ gustos: { musica: { genero: 'estilo' } } }).gustos.musica.genero, 'estilo');
  actualizarConfig({ gustos: { musica: { genero: 'piano' } } });
  assert.equal(actualizarConfig({ gustos: { musica: { genero: null } } }).gustos.musica.genero, 'estilo');
  for (const malo of ['<script>', 'a b', 42, '']) {
    assert.equal(actualizarConfig({ gustos: { musica: { genero: malo } } }).gustos.musica.genero, 'estilo', String(malo));
  }
  assert.equal(actualizarConfig({ gustos: { musica: { activa: false } } }).gustos.musica.genero, 'estilo');
});

test('una config antigua con "lofi" guardado lo conserva; una sin género recibe "según el estilo"', () => {
  writeFileSync(ruta, JSON.stringify({ bienvenidaHecha: true, gustos: { ritmo: 'medio', musica: { activa: true, genero: 'lofi' } } }));
  assert.equal(leerConfig().gustos.musica.genero, 'lofi');
  writeFileSync(ruta, JSON.stringify({ bienvenidaHecha: true, gustos: { ritmo: 'tranquilo', musica: { activa: false } } }));
  assert.deepEqual(leerConfig().gustos.musica, { activa: false, genero: 'estilo' });
});
