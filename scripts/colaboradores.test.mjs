// Sección de colaboradores del README: sin red (los PRs van escritos aquí).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agrupar, seccion, reemplazar, limpiarTitulo, INICIO, FIN } from './colaboradores.mjs';

const PRS = [
  { number: 30, title: 'feat: German translation', author: { login: 'ana', is_bot: false }, url: 'https://x/pull/30', mergedAt: '2027-01-03T00:00:00Z' },
  { number: 19, title: 'fix: check translation keys across all i18n language files (#8)', author: { login: 'ana', is_bot: false }, url: 'https://x/pull/19', mergedAt: '2026-12-24T00:00:00Z' },
  { number: 21, title: 'Docs', author: { login: 'dueno', is_bot: false }, url: 'https://x/pull/21', mergedAt: '2026-12-25T00:00:00Z' },
  { number: 22, title: 'Bump deps', author: { login: 'dependabot', is_bot: true }, url: 'https://x/pull/22', mergedAt: '2026-12-26T00:00:00Z' },
  { number: 25, title: 'Effect: glitch', author: { login: 'bo', is_bot: false }, url: 'https://x/pull/25', mergedAt: '2026-12-28T00:00:00Z' },
];

test('limpiarTitulo quita el prefijo y el número de issue', () => {
  assert.equal(limpiarTitulo('fix: check translation keys across all i18n language files (#8)'), 'Check translation keys across all i18n language files');
  assert.equal(limpiarTitulo('feat(i18n): add German | Deutsch'), 'Add German   Deutsch');
});

test('agrupar: por persona, en orden de primera contribución, sin el dueño ni bots', () => {
  const p = agrupar(PRS, 'Dueno');
  assert.deepEqual(p.map((x) => x.login), ['ana', 'bo']);
  assert.deepEqual(p[0].prs.map((x) => x.number), [19, 30]);
});

test('seccion: tabla con avatar, enlace y aportación, entre las marcas', () => {
  const s = seccion(agrupar(PRS, 'dueno'), 'en');
  assert.ok(s.startsWith(INICIO) && s.endsWith(FIN));
  assert.match(s, /github\.com\/ana\.png\?size=80/);
  assert.match(s, /\[ana\]\(https:\/\/github\.com\/ana\)/);
  assert.match(s, /Check translation keys across all i18n language files \(\[#19\]\(https:\/\/x\/pull\/19\)\)<br>German translation/);
  assert.match(seccion([], 'es'), /Todavía nadie/);
});

test('reemplazar solo toca lo que hay entre las marcas', () => {
  const r = reemplazar(`antes\n${INICIO}\nviejo\n${FIN}\ndespués`, `${INICIO}\nnuevo\n${FIN}`);
  assert.equal(r, `antes\n${INICIO}\nnuevo\n${FIN}\ndespués`);
  assert.throws(() => reemplazar('sin marcas', 'x'));
});
