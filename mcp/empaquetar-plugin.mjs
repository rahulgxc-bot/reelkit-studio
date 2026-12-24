#!/usr/bin/env node
/**
 * Copia en plugin/ los archivos que el plugin necesita llevar dentro (Claude Code solo copia la
 * carpeta del plugin a su caché): jsonrpc.mjs, canal.mjs y la skill.
 *
 *   node mcp/empaquetar-plugin.mjs              copia
 *   node mcp/empaquetar-plugin.mjs --comprobar  solo comprueba que las copias están al día (sale con 1 si no)
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const COPIAS = [
  ['mcp/jsonrpc.mjs', 'plugin/servidor/jsonrpc.mjs'],
  ['mcp/jsonrpc.mjs', 'plugin/canal/jsonrpc.mjs'],
  ['mcp/canal.mjs', 'plugin/canal/canal.mjs'],
  ['skill/reelkit/SKILL.md', 'plugin/skills/reelkit/SKILL.md'],
];

export function comprobarCopias() {
  const malas = [];
  for (const [de, a] of COPIAS) {
    const origen = readFileSync(join(RAIZ, de), 'utf8');
    const destino = existsSync(join(RAIZ, a)) ? readFileSync(join(RAIZ, a), 'utf8') : null;
    if (origen !== destino) malas.push(`${a} (de ${de})`);
  }
  return malas;
}

export function copiar() {
  for (const [de, a] of COPIAS) {
    mkdirSync(dirname(join(RAIZ, a)), { recursive: true });
    writeFileSync(join(RAIZ, a), readFileSync(join(RAIZ, de), 'utf8'));
  }
  return COPIAS.map(([, a]) => a);
}

if (process.argv[1] && relative(process.argv[1], fileURLToPath(import.meta.url)) === '') {
  if (process.argv.includes('--comprobar')) {
    const malas = comprobarCopias();
    if (malas.length) { console.error(`Copias desactualizadas, ejecuta "node mcp/empaquetar-plugin.mjs":\n  ${malas.join('\n  ')}`); process.exit(1); }
    console.log('Copias del plugin al día.');
  } else {
    console.log(`Copiado:\n  ${copiar().join('\n  ')}`);
  }
}
