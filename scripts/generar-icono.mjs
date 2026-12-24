#!/usr/bin/env node
/**
 * Genera los iconos del acceso directo a partir de panel/public/icono.svg:
 *   instalar/reelkit.png  (256x256, para Linux, Mac y Pinokio)
 *   instalar/reelkit.ico  (16 a 256 px, para Windows; ICO con PNG dentro)
 *
 *   node scripts/generar-icono.mjs
 *
 * Usa el Chrome o Chromium que ya busca el motor. Solo hace falta repetirlo si cambia el icono.
 */
import puppeteer from 'puppeteer-core';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buscarNavegador } from '../motor/lib/navegador.mjs';

const RAIZ = resolve(fileURLToPath(import.meta.url), '..', '..');
const svg = readFileSync(join(RAIZ, 'panel', 'public', 'icono.svg'), 'utf8');
const TAMANOS = [16, 24, 32, 48, 64, 128, 256];

const encontrado = buscarNavegador();
if (!encontrado) { console.error('✗ No encuentro Chrome, Chromium ni Edge. Ejecuta: npm run doctor'); process.exit(1); }
const nav = await puppeteer.launch({ executablePath: encontrado.ruta, headless: true });
const pngs = [];
try {
  const pagina = await nav.newPage();
  for (const t of TAMANOS) {
    await pagina.setViewport({ width: t, height: t });
    await pagina.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${t}" height="${t}" `)}</body></html>`);
    pngs.push(Buffer.from(await pagina.screenshot({ type: 'png', omitBackground: true })));
  }
} finally {
  await nav.close();
}

writeFileSync(join(RAIZ, 'instalar', 'reelkit.png'), pngs[pngs.length - 1]);

// ICO: cabecera (6 bytes) + una entrada de 16 bytes por imagen + los PNG seguidos.
const cab = Buffer.alloc(6);
cab.writeUInt16LE(0, 0); cab.writeUInt16LE(1, 2); cab.writeUInt16LE(pngs.length, 4);
const entradas = [];
let desplazamiento = 6 + 16 * pngs.length;
pngs.forEach((png, i) => {
  const e = Buffer.alloc(16);
  const t = TAMANOS[i];
  e.writeUInt8(t >= 256 ? 0 : t, 0); e.writeUInt8(t >= 256 ? 0 : t, 1);
  e.writeUInt8(0, 2); e.writeUInt8(0, 3);
  e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
  e.writeUInt32LE(png.length, 8); e.writeUInt32LE(desplazamiento, 12);
  desplazamiento += png.length;
  entradas.push(e);
});
writeFileSync(join(RAIZ, 'instalar', 'reelkit.ico'), Buffer.concat([cab, ...entradas, ...pngs]));
console.log(`✓ instalar/reelkit.png y instalar/reelkit.ico (${TAMANOS.join(', ')} px)`);
