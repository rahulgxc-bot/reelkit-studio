#!/usr/bin/env node
/**
 * COLABORADORES: rehace la sección "Contributors" de README.md y "Colaboradores" de README.es.md
 * a partir de los PRs fusionados de autores externos (no cuenta al dueño del repo ni a los bots).
 *
 *   node scripts/colaboradores.mjs              reescribe las dos secciones (necesita `gh` con sesión iniciada)
 *   node scripts/colaboradores.mjs --comprobar  sale con código 1 si no están al día
 *
 * La sección va entre <!-- colaboradores:inicio --> y <!-- colaboradores:fin -->: lo de fuera no se toca.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(fileURLToPath(import.meta.url), '..', '..');
export const INICIO = '<!-- colaboradores:inicio -->';
export const FIN = '<!-- colaboradores:fin -->';

const TEXTOS = {
  en: { cabecera: '| | Contributor | Contribution |', vacio: 'Nobody yet: your first merged PR puts you here.' },
  es: { cabecera: '| | Colaborador | Aportación |', vacio: 'Todavía nadie: tu primer PR fusionado te pone aquí.' },
};

/** "fix: check translation keys (#8)" → "Check translation keys". */
export function limpiarTitulo(titulo) {
  const s = String(titulo || '')
    .replace(/^\s*[a-z]+(\([^)]*\))?!?:\s*/i, '') // prefijo tipo "feat:" o "fix(i18n):"
    .replace(/\s*\(#\d+\)\s*$/, '')
    .replace(/[|<>]/g, ' ')
    .trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** PRs de `gh pr list --json number,title,author,url,mergedAt` → filas por persona (primera contribución primero). */
export function agrupar(prs, dueno) {
  const porAutor = new Map();
  const ordenados = [...prs].sort((a, b) => String(a.mergedAt).localeCompare(String(b.mergedAt)) || a.number - b.number);
  for (const pr of ordenados) {
    const login = pr.author?.login;
    if (!login || pr.author.is_bot || /\[bot\]$|^app\//.test(login) || login.toLowerCase() === String(dueno).toLowerCase()) continue;
    if (!porAutor.has(login)) porAutor.set(login, []);
    porAutor.get(login).push(pr);
  }
  return [...porAutor].map(([login, lista]) => ({ login, prs: lista }));
}

/** Tabla en markdown con avatar, usuario enlazado y lo que aportó. */
export function seccion(personas, idioma = 'en') {
  const T = TEXTOS[idioma] || TEXTOS.en;
  if (!personas.length) return `${INICIO}\n${T.vacio}\n${FIN}`;
  const filas = personas.map(({ login, prs }) => {
    const avatar = `<img src="https://github.com/${login}.png?size=80" width="40" height="40" alt="">`;
    const que = prs.map((pr) => `${limpiarTitulo(pr.title)} ([#${pr.number}](${pr.url}))`).join('<br>');
    return `| ${avatar} | [${login}](https://github.com/${login}) | ${que} |`;
  });
  return [INICIO, T.cabecera, '|---|---|---|', ...filas, FIN].join('\n');
}

/** Cambia lo que hay entre las marcas. */
export function reemplazar(texto, nueva) {
  const a = texto.indexOf(INICIO), b = texto.indexOf(FIN);
  if (a < 0 || b < a) throw new Error(`faltan las marcas ${INICIO} … ${FIN}`);
  return texto.slice(0, a) + nueva + texto.slice(b + FIN.length);
}

function gh(args) {
  return execFileSync('gh', args, { cwd: RAIZ, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
}

async function main() {
  const comprobar = process.argv.includes('--comprobar');
  const dueno = gh(['repo', 'view', '--json', 'owner', '--jq', '.owner.login']).trim();
  const prs = JSON.parse(gh(['pr', 'list', '--state', 'merged', '--limit', '1000', '--json', 'number,title,author,url,mergedAt']));
  const personas = agrupar(prs, dueno);
  let viejos = 0;
  for (const [archivo, idioma] of [['README.md', 'en'], ['README.es.md', 'es']]) {
    const ruta = join(RAIZ, archivo);
    const antes = readFileSync(ruta, 'utf8');
    const despues = reemplazar(antes, seccion(personas, idioma));
    if (antes === despues) continue;
    viejos++;
    if (comprobar) console.error(`${archivo}: la sección de colaboradores no está al día (node scripts/colaboradores.mjs)`);
    else writeFileSync(ruta, despues);
  }
  console.log(`${personas.length} colaborador(es) externo(s)${comprobar ? '' : `; ${viejos} archivo(s) actualizados`}.`);
  if (comprobar && viejos) process.exit(1);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
