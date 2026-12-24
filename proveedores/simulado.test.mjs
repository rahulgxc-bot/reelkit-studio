// Pruebas del propio simulador: archivos válidos y que nunca sale a la red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.REELKIT_SIMULADO = '1';
const DIR = mkdtempSync(join(tmpdir(), 'reelkit-sim-'));
process.env.REELKIT_HOME = DIR;

const sim = await import('./simulado.mjs');
const { pedir, esSimulado, clave } = await import('./comun.mjs');
const hayFfprobe = !spawnSync('ffprobe', ['-version'], { windowsHide: true }).error;

test('en modo simulado no se sale a la red ni se usa ninguna clave real', async () => {
  assert.equal(esSimulado(), true);
  writeFileSync(join(DIR, 'config.json'), JSON.stringify({ claves: { apimart: 'clave-real-que-no-debe-usarse' } }));
  assert.equal(clave('apimart'), 'simulada-apimart');
  await assert.rejects(pedir('https://example.com/'), (e) => e.codigo === 'red');
  writeFileSync(join(DIR, 'config.json'), '{}');
});

test('PNG simulado válido', () => {
  const b = sim.pngLiso(16, 9, [1, 2, 3]);
  assert.deepEqual([...b.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(b.readUInt32BE(16), 16); assert.equal(b.readUInt32BE(20), 9);
});

test('MP3 de silencio: dura lo pedido', { skip: !hayFfprobe && 'sin ffprobe' }, () => {
  const ruta = join(DIR, 's.mp3');
  writeFileSync(ruta, sim.mp3Silencio(2));
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', ruta], { encoding: 'utf8', windowsHide: true });
  assert.ok(Math.abs(parseFloat(r.stdout) - 2) < 0.1, r.stdout + r.stderr);
});

test('MP4 simulado reproducible (si hay FFmpeg)', { skip: !hayFfprobe && 'sin ffprobe' }, () => {
  const ruta = join(DIR, 'v.mp4');
  writeFileSync(ruta, sim.mp4Simulado());
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', ruta], { encoding: 'utf8', windowsHide: true });
  assert.match(r.stdout, /video/);
});

test('forzarRespuesta se gasta y reiniciar lo limpia todo', async () => {
  sim.reiniciarSimulado();
  sim.forzarRespuesta('/v1/user/balance', { status: 429, veces: 1 });
  assert.equal((await sim.fetchSimulado('https://api.apimart.ai/v1/user/balance')).status, 429);
  assert.equal((await sim.fetchSimulado('https://api.apimart.ai/v1/user/balance')).status, 200);
  assert.equal(sim.llamadasSimuladas().length, 2);
  sim.reiniciarSimulado();
  assert.equal(sim.llamadasSimuladas().length, 0);
});

test('imita la validación de ElevenLabs (422)', async () => {
  const r = await sim.fetchSimulado('https://api.elevenlabs.io/v1/sound-generation', { method: 'POST', body: JSON.stringify({ text: 'x', duration_seconds: 40 }) });
  assert.equal(r.status, 422);
  assert.equal((await r.json()).detail[0].loc[1], 'duration_seconds');
});
