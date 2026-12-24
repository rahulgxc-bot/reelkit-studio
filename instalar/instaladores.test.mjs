// Comprobaciones baratas de los instaladores, para que un cambio pequeño no los rompa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));

test('install.ps1: UTF-8 sin BOM y sin bytes que Windows PowerShell 5.1 lea como comillas', () => {
  const d = readFileSync(join(AQUI, 'install.ps1'));
  assert.notDeepEqual([...d.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'con BOM, "irm | iex" falla');
  // En ANSI (Windows-1252), los bytes 0x84 y 0x91-0x94 detrás de otro byte alto se leen como „ ‘ ’ “ ”,
  // que PowerShell trata como comillas: Ó, Ñ, ✓, — o “ escritos tal cual rompen el script.
  const malos = [];
  for (let i = 1; i < d.length; i++) if ([0x84, 0x91, 0x92, 0x93, 0x94].includes(d[i]) && d[i - 1] >= 0x80) malos.push(i);
  assert.deepEqual(malos, [], 'usa [char]0x2713 en vez de ✓, y evita Ó, Ñ, — y comillas tipográficas');
});

test('install.sh: POSIX sh, sin construcciones de bash', () => {
  const s = readFileSync(join(AQUI, 'install.sh'), 'utf8');
  assert.match(s.split('\n')[0], /^#!\/bin\/sh$/);
  const sinComentarios = s.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  for (const [nombre, re] of [['[[ ]]', /\[\[/], ['function x', /^\s*function\s/m], ['arrays', /\w+=\(/], ['$(<', /\$\(</], ['echo -e', /echo -e/]]) {
    assert.doesNotMatch(sinComentarios, re, `install.sh usa ${nombre}, que no existe en sh/dash`);
  }
  const sh = spawnSync('sh', ['-n', join(AQUI, 'install.sh')], { encoding: 'utf8' });
  if (!sh.error) assert.equal(sh.status, 0, sh.stderr);
});

test('lanzador de Pinokio: carga como CommonJS y el menú responde en cada estado', async () => {
  const req = createRequire(join(AQUI, 'pinokio', 'pinokio.js'));
  const lanzador = req('./pinokio.js');
  const estado = (instalado, corriendo, url) => ({
    exists: () => instalado, running: (s) => s === corriendo, local: () => (url ? { url } : null),
  });
  assert.equal((await lanzador.menu(null, estado(false, null)))[0].href, 'install.js');
  assert.equal((await lanzador.menu(null, estado(true, null)))[0].href, 'start.js');
  assert.equal((await lanzador.menu(null, estado(true, 'start.js', 'http://127.0.0.1:42000')))[0].href, 'http://127.0.0.1:42000');
  const inicio = req('./start.js');
  const re = new RegExp(inicio.run[0].params.on[0].event.slice(1, -1));
  assert.equal('✓ Panel listo: http://127.0.0.1:42000/'.match(re)?.[1], 'http://127.0.0.1:42000', 'start.js tiene que reconocer la línea que escribe arrancar.mjs');
  const arrancar = readFileSync(join(AQUI, 'arrancar.mjs'), 'utf8');
  assert.ok(arrancar.includes('Panel listo: ${URL_PANEL}'), 'si cambia el mensaje de arrancar.mjs, cambia también start.js de Pinokio');
});
