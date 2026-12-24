#!/usr/bin/env node
/**
 * Lanzador del servidor MCP de ReelKit Studio dentro del plugin de Claude Code.
 * El plugin solo lleva este archivo: el motor (con sus dependencias) está en la instalación de
 * ReelKit Studio. Aquí se busca esa instalación y se arranca su mcp/servidor.mjs.
 *
 * Plugin launcher: finds the local ReelKit Studio install and starts its mcp/servidor.mjs.
 *
 * Orden de búsqueda:
 *   1. variable REELKIT_DIR
 *   2. la carpeta que contiene el plugin (si usas el plugin desde el repo: --plugin-dir ./plugin)
 *   3. REELKIT_HOME/app (donde lo deja el instalador; REELKIT_HOME = ~/ReelKit por defecto)
 *   4. la carpeta actual (si abres Claude Code dentro del repo)
 * Si no la encuentra, arranca un servidor mínimo que explica cómo instalar ReelKit Studio.
 */
import { existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { crearServidor, texto } from './jsonrpc.mjs';

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ_PLUGIN = process.env.CLAUDE_PLUGIN_ROOT || resolve(AQUI, '..');
const home = () => resolve(process.env.REELKIT_HOME || join(homedir(), 'ReelKit'));

const candidatos = [
  process.env.REELKIT_DIR,
  resolve(RAIZ_PLUGIN, '..'),
  join(home(), 'app'),
  process.cwd(),
].filter((d) => d && !d.includes('${'));

const valido = (d) => existsSync(join(d, 'mcp', 'servidor.mjs')) && existsSync(join(d, 'motor'));
const dir = candidatos.find(valido);

if (dir) {
  process.env.REELKIT_DIR = dir;
  const m = await import(pathToFileURL(join(dir, 'mcp', 'servidor.mjs')).href);
  m.iniciar();
} else {
  const ayuda = [
    'ReelKit Studio no está instalado en este ordenador (o no encuentro dónde).',
    'Para instalarlo, mira el README del proyecto: hay un comando de una línea para Windows, Mac y Linux.',
    'Si ya lo tienes, dime la carpeta y arranca Claude Code con la variable REELKIT_DIR apuntando a ella.',
    `Buscado en: ${candidatos.join(' · ')}`,
    'ReelKit Studio is not installed (or not found). Install it (see README) or set REELKIT_DIR to its folder.',
  ].join('\n');
  const srv = crearServidor({
    nombre: 'reelkit',
    version: '0.0.0',
    instrucciones: 'ReelKit Studio no está instalado: si el usuario pide editar un reel, llama a reelkit_estado para ver cómo instalarlo.',
    herramientas: [{
      name: 'reelkit_estado',
      description: 'Explica cómo instalar ReelKit Studio (no está instalado en este ordenador). / Explains how to install ReelKit Studio.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: true },
      annotations: { readOnlyHint: true },
      ejecutar: async () => texto(ayuda),
    }],
  });
  srv.iniciar();
}
