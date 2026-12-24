#!/usr/bin/env node
/**
 * GALERÍA: genera docs/GALERIA.md con todo lo que se puede usar en un reel y quién lo hizo.
 *
 *   node scripts/galeria.mjs            escribe docs/GALERIA.md
 *   node scripts/galeria.mjs --comprobar sale con código 1 si GALERIA.md no está al día (para la CI)
 *
 * Lee, sin ejecutar nada, los archivos de:
 *   estilos/*.json              estilos de reel
 *   estilos/subtitulos/*.json   estilos de subtítulos
 *   efectos/*.js|mjs            efectos
 *   escenas/escenas/*.js        escenas animadas
 *   escenas/estilos/*.js        estilos de dibujo de las escenas
 *   sonido/**                   efectos de sonido y géneros de música
 * De cada uno saca id, nombre, descripcion y autor. Los que empiezan por "_" (plantillas) no salen.
 * Si falta `autor`, pone "ReelKit".
 */
import { readdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, resolve, basename, extname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(fileURLToPath(import.meta.url), '..', '..');
const AUTOR_POR_DEFECTO = 'ReelKit';

export const SECCIONES = [
  { id: 'estilos', titulo: 'Estilos de reel', dir: 'estilos', ext: ['.json'], como: 'Elige uno en el panel o pide "hazlo en estilo <id>".' },
  { id: 'subtitulos', titulo: 'Estilos de subtítulos', dir: 'estilos/subtitulos', ext: ['.json'], como: '`{ "tipo": "subtitulos", "params": { "estilo": "<id>" } }`' },
  { id: 'efectos', titulo: 'Efectos', dir: 'efectos', ext: ['.js', '.mjs'], como: '`{ "tipo": "efecto", "t": 8, "nombre": "<id>" }`' },
  { id: 'escenas', titulo: 'Escenas animadas', dir: 'escenas/escenas', ext: ['.js', '.mjs'], como: '`{ "tipo": "escena", "t": 20, "dur": 4, "params": { "escena": "<id>" } }`' },
  { id: 'estilos-escena', titulo: 'Estilos de dibujo de las escenas', dir: 'escenas/estilos', ext: ['.js', '.mjs'], como: '`"params": { "estilo": "<id>" }` dentro de una escena' },
  { id: 'sonido', titulo: 'Sonido (sfx y música sintetizados)', dir: 'sonido', ext: ['.js', '.mjs', '.json'], recursivo: true, como: '`{ "tipo": "sfx", "t": 8, "sonido": "<id>" }` o `{ "tipo": "musica", "params": { "genero": "<id>" } }`' },
];

const NO_SON_PIEZAS = new Set(['index.mjs', 'index.js', 'registro.mjs', 'galeria.mjs', 'navegador.mjs', 'nucleo.js', 'util.mjs', 'package.json']);

/** Lee un campo de texto (`campo: '…'`, `"campo": "…"` o `campo: \`…\``) del código sin ejecutarlo. */
export function campoTexto(codigo, campo) {
  const re = new RegExp(`(?:^|[\\s,{])["']?${campo}["']?\\s*:\\s*(['"\`])((?:\\\\.|(?!\\1)[^\\\\])*)\\1`, 'm');
  const m = codigo.match(re);
  return m ? m[2].replace(/\\(['"`\\])/g, '$1').replace(/\\n/g, ' ') : undefined;
}

/** Primera línea útil del comentario inicial: "Estilo PAPEL: collage…" → "collage…" */
function comentarioInicial(codigo) {
  const m = codigo.match(/^\s*(?:#![^\n]*\n)?\s*\/\*+\s*([\s\S]*?)\*\//);
  if (!m) return undefined;
  const linea = m[1].split('\n').map((l) => l.replace(/^\s*\*\s?/, '').trim()).find(Boolean);
  return linea?.replace(/^[^:]{1,40}:\s*/, '');
}

function listar(dir, exts, recursivo) {
  const abs = join(RAIZ, dir);
  if (!existsSync(abs)) return [];
  const out = [];
  for (const e of readdirSync(abs, { withFileTypes: true })) {
    const ruta = join(abs, e.name);
    if (e.isDirectory()) {
      if (recursivo && !e.name.startsWith('_') && !['muestras', 'node_modules'].includes(e.name)) out.push(...listar(join(dir, e.name), exts, true));
      continue;
    }
    if (e.name.startsWith('_') || e.name.startsWith('.') || NO_SON_PIEZAS.has(e.name) || /\.test\.m?js$/.test(e.name)) continue;
    if (exts.includes(extname(e.name))) out.push(ruta);
  }
  return out.sort();
}

export function leerPieza(ruta) {
  const id = basename(ruta, extname(ruta));
  const rel = relative(RAIZ, ruta).split(sep).join('/');
  const codigo = readFileSync(ruta, 'utf8');
  let datos = {};
  if (ruta.endsWith('.json')) {
    try { datos = JSON.parse(codigo); } catch { datos = {}; }
  } else {
    // El id de un .js es el nombre del archivo (dentro hay muchos `id:` de otras cosas).
    datos = { nombre: campoTexto(codigo, 'nombre'), descripcion: campoTexto(codigo, 'descripcion'), autor: campoTexto(codigo, 'autor') };
    if (!datos.descripcion) datos.descripcion = comentarioInicial(codigo);
  }
  return {
    id: typeof datos.id === 'string' ? datos.id : id,
    nombre: datos.nombre || id.charAt(0).toUpperCase() + id.slice(1),
    descripcion: (datos.descripcion || '').replace(/\s+/g, ' ').trim(),
    autor: (typeof datos.autor === 'string' && datos.autor.trim()) || AUTOR_POR_DEFECTO,
    archivo: rel,
  };
}

/** Si sonido/index.mjs exporta listarSfx()/listarGeneros() con objetos { id, nombre, descripcion, autor }, se usan. */
async function piezasDeSonido() {
  const idx = join(RAIZ, 'sonido', 'index.mjs');
  const piezas = [];
  if (existsSync(idx)) {
    try {
      const mod = await import(new URL(`file:///${idx.split(sep).join('/')}`).href);
      for (const [fn, tipo] of [['listarSfx', 'sfx'], ['listarGeneros', 'música']]) {
        if (typeof mod[fn] !== 'function') continue;
        for (const x of await mod[fn]()) {
          const o = typeof x === 'string' ? { id: x } : x;
          piezas.push({ id: o.id, nombre: o.nombre || o.id, descripcion: `${tipo}${o.descripcion ? ': ' + o.descripcion : ''}`, autor: o.autor || AUTOR_POR_DEFECTO, archivo: 'sonido/' });
        }
      }
    } catch { /* si falla, se leen los archivos */ }
  }
  return piezas;
}

const celda = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

export async function generar() {
  const partes = [];
  const autores = new Map();
  let total = 0;
  for (const s of SECCIONES) {
    let piezas = s.id === 'sonido' ? await piezasDeSonido() : [];
    if (!piezas.length) piezas = listar(s.dir, s.ext, s.recursivo).map(leerPieza);
    total += piezas.length;
    partes.push(`## ${s.titulo} (${piezas.length})\n`);
    partes.push(`Cómo se usa: ${s.como}\n`);
    if (!piezas.length) { partes.push('_Todavía no hay ninguno. ¡Puede ser el tuyo! Mira [CONTRIBUTING.md](../CONTRIBUTING.md)._\n'); continue; }
    partes.push('| id | Nombre | Qué hace | Autor |', '|---|---|---|---|');
    for (const p of piezas) {
      const autor = p.autor === AUTOR_POR_DEFECTO ? p.autor : (/^[A-Za-z0-9-]+$/.test(p.autor) ? `[@${p.autor}](https://github.com/${p.autor})` : p.autor);
      partes.push(`| \`${celda(p.id)}\` | ${celda(p.nombre)} | ${celda(p.descripcion)} | ${celda(autor)} |`);
      if (p.autor !== AUTOR_POR_DEFECTO) autores.set(p.autor, (autores.get(p.autor) || 0) + 1);
    }
    partes.push('');
  }
  const cab = [
    '# Galería de ReelKit Studio',
    '',
    '<!-- Este archivo lo genera `npm run galeria` (scripts/galeria.mjs). No lo edites a mano: cambia el campo `autor`, `nombre` o `descripcion` de cada archivo. -->',
    '',
    `Todo lo que se puede usar en un reel: ${total} piezas. Cada una es un archivo que puedes copiar para hacer la tuya.`,
    'Si aportas una, sales aquí con tu nombre. Cómo hacerlo, en [CONTRIBUTING.md](../CONTRIBUTING.md).',
    '',
  ];
  if (autores.size) {
    cab.push('## Gracias a', '');
    for (const [a, n] of [...autores].sort((x, y) => y[1] - x[1])) cab.push(`- ${/^[A-Za-z0-9-]+$/.test(a) ? `[@${a}](https://github.com/${a})` : a} (${n})`);
    cab.push('');
  }
  return [...cab, ...partes].join('\n').trimEnd() + '\n';
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const destino = join(RAIZ, 'docs', 'GALERIA.md');
  const md = await generar();
  if (process.argv.includes('--comprobar')) {
    const actual = existsSync(destino) ? readFileSync(destino, 'utf8') : '';
    if (actual.replace(/\r\n/g, '\n') !== md) { console.error('docs/GALERIA.md no está al día: ejecuta npm run galeria'); process.exit(1); }
    console.log('✓ docs/GALERIA.md al día');
  } else {
    writeFileSync(destino, md);
    console.log(`✓ ${relative(RAIZ, destino)} (${md.split('\n').filter((l) => l.startsWith('| `')).length} piezas)`);
  }
}
