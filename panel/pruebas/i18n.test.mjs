// Textos del panel: es.json y en.json con las mismas claves, todas las claves que pide el JS existen,
// y ningún texto visible está escrito a mano en el JS (todo pasa por t()).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const IDIOMAS = readdirSync(join(RAIZ, 'i18n'))
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => [f.slice(0, -5), JSON.parse(readFileSync(join(RAIZ, 'i18n', f), 'utf8'))]);
const ES = Object.fromEntries(IDIOMAS).es;
const OTROS = IDIOMAS.filter(([nombre]) => nombre !== 'es');

const tipo = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);
const buscar = (obj, clave) => clave.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
const huecos = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

/** Todas las rutas hoja ("editor.leyenda.zoom") con su valor. */
function hojas(obj, pre = '') {
  return Object.entries(obj).flatMap(([k, v]) => (tipo(v) === 'object' ? hojas(v, `${pre}${k}.`) : [[`${pre}${k}`, v]]));
}

// JS del panel, sin comentarios (los comentarios pueden llevar texto en español).
function archivosJs(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? archivosJs(p) : p.endsWith('.js') ? [p] : [];
  });
}
const sinComentarios = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
  .replace(/(^|[^:'"`\\/])\/\/[^\n]*/g, (m, a) => a + ' '.repeat(m.length - a.length));
const JS = archivosJs(join(RAIZ, 'panel', 'public', 'js')).map((f) => ({ f: relative(RAIZ, f), src: sinComentarios(readFileSync(f, 'utf8')) }));

test('todos los i18n/*.json tienen exactamente las mismas claves, tipos y huecos {x} que es.json', () => {
  const es = new Map(hojas(ES));
  const malas = [];
  for (const [k, v] of es) {
    if (typeof v === 'string' && !v.trim() && k !== 'idioma') malas.push(`${k}: vacío en es`);
  }
  for (const [nombre, datos] of OTROS) {
    const otro = new Map(hojas(datos));
    const faltan = [...es.keys()].filter((k) => !otro.has(k));
    const sobran = [...otro.keys()].filter((k) => !es.has(k));
    if (faltan.length) malas.push(`${nombre}.json: faltan claves: ${faltan.join(', ')}`);
    if (sobran.length) malas.push(`${nombre}.json: sobran claves: ${sobran.join(', ')}`);
    for (const [k, v] of es) {
      if (!otro.has(k)) continue;
      const w = otro.get(k);
      if (tipo(v) !== tipo(w)) malas.push(`${nombre}.json ${k}: ${tipo(v)} en es, ${tipo(w)} en ${nombre}`);
      else if (Array.isArray(v) && v.length !== w.length) malas.push(`${nombre}.json ${k}: ${v.length} elementos en es, ${w.length} en ${nombre}`);
      else if (typeof v === 'string' && huecos(v) !== huecos(w)) malas.push(`${nombre}.json ${k}: huecos {${huecos(v)}} en es, {${huecos(w)}} en ${nombre}`);
    }
  }
  assert.deepEqual(malas, []);
});

test('cada idioma es i18n/<código de 2 letras>.json con "idioma" igual al código, y el panel lo ofrece', async () => {
  const { IDIOMAS: DEL_PANEL } = await import('../config.mjs');
  const malas = [];
  for (const f of readdirSync(join(RAIZ, 'i18n')).filter((x) => x.endsWith('.json'))) {
    const codigo = f.slice(0, -5);
    if (!/^[a-z]{2}$/.test(codigo)) { malas.push(`${f}: el nombre tiene que ser un código de 2 letras en minúsculas (de.json, pt.json…)`); continue; }
    const datos = JSON.parse(readFileSync(join(RAIZ, 'i18n', f), 'utf8'));
    if (datos.idioma !== codigo) malas.push(`${f}: "idioma" es "${datos.idioma}", tiene que ser "${codigo}"`);
    if (!DEL_PANEL.includes(codigo)) malas.push(`${f}: no sale en IDIOMAS de panel/config.mjs`);
  }
  assert.deepEqual(malas, []);
});

test('todas las claves fijas que pide el JS existen en es.json', () => {
  const faltan = [];
  for (const { f, src } of JS) {
    for (const m of src.matchAll(/(?<![\w.$])t\(\s*(['"])([^'"]+)\1/g)) {
      if (buscar(ES, m[2]) === undefined) faltan.push(`${f}: ${m[2]}`);
    }
  }
  assert.deepEqual(faltan, []);
});

test('las claves con partes variables (t(`a.b.${x}`)) tienen su grupo y los valores que usa el panel', () => {
  const sinGrupo = [];
  for (const { f, src } of JS) {
    for (const m of src.matchAll(/(?<![\w.$])t\(\s*`([a-zA-Z0-9_.]+)\.\$\{/g)) {
      if (tipo(buscar(ES, m[1])) !== 'object') sinGrupo.push(`${f}: ${m[1]}.*`);
    }
  }
  assert.deepEqual(sinGrupo, []);
  // Los valores concretos de cada grupo (los que el JS mete en la parte variable).
  const esperados = {
    'editor.leyenda': ['zoom', 'efecto', 'sfx', 'escena'],
    'editor.pistas': ['video', 'subtitulos', 'efectos', 'audio'],
    'estilos.nombres': ['limpio', 'viral', 'animado'],
    'estilos.descripciones': ['limpio', 'viral', 'animado'],
    'estilos.incluye': ['limpio', 'viral', 'animado'],
    'avisos': ['titulo', 'sin_voz', 'sin_whisper'],
    'bienvenida.gustos.whisperCalidades': ['rapida', 'equilibrada', 'maxima'],
    'bienvenida.gustos.whisperAyuda': ['rapida', 'equilibrada', 'maxima'],
    'bienvenida.gustos.ritmos': ['tranquilo', 'medio', 'rapido'],
    'bienvenida.gustos.tamanos': ['pequeno', 'mediano', 'grande'],
    'claude.destino': ['reelkit', 'claude'],
    'app.nav': ['nuevo', 'biblioteca', 'ia', 'ajustes'],
  };
  const faltan = [];
  for (const [grupo, ks] of Object.entries(esperados)) {
    for (const k of ks) for (const [n, j] of IDIOMAS) if (buscar(j, `${grupo}.${k}`) === undefined) faltan.push(`${n}: ${grupo}.${k}`);
  }
  assert.deepEqual(faltan, []);
});

test('los códigos de error del servidor tienen texto en servidor.errores', () => {
  const codigos = new Set();
  for (const f of readdirSync(join(RAIZ, 'panel')).filter((x) => x.endsWith('.mjs'))) {
    const src = readFileSync(join(RAIZ, 'panel', f), 'utf8');
    for (const m of src.matchAll(/ErrorHttp\(\d+,\s*'([a-z_]+)'/g)) codigos.add(m[1]);
    for (const m of src.matchAll(/new Error\('([a-z_]+)'\),\s*\{\s*estado/g)) codigos.add(m[1]);
  }
  assert.ok(codigos.size > 10, 'no he encontrado los códigos de error del servidor');
  const faltan = [...codigos].filter((c) => typeof ES.servidor?.errores?.[c] !== 'string');
  assert.deepEqual(faltan, [], 'añade estos códigos a servidor.errores de es.json y en.json');
});

// Textos que se pueden quedar tal cual: nombres propios, idiomas en su propio idioma, símbolos y teclas.
const PERMITIDOS = new Set(['Claude Code', 'ReelKit', 'APIMart', 'OpenAI', 'ElevenLabs', 'Español', 'English',
  'Enter', 'Escape', 'Delete', 'Backspace', 'ArrowLeft', 'ArrowRight', 'Files']);

test('no hay textos visibles escritos a mano en el JS del panel (todo pasa por i18n)', () => {
  const sospechosos = [];
  for (const { f, src } of JS) {
    const lineas = src.split('\n');
    lineas.forEach((linea, i) => {
      if (/^\s*import\s/.test(linea)) return;
      for (const m of linea.matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*?)\1/g)) {
        const s = m[2].replace(/\$\{[^}]*\}/g, ' ').trim();
        if (!s || PERMITIDOS.has(s)) continue;
        if (/^(https?:|\/|#|\.|data:|image\/|video\/|audio\/|application\/|reelkit:)/.test(s)) continue;
        // Texto humano: lleva tildes/ñ/¿¡, o empieza por mayúscula seguida de minúsculas, o es una frase con puntuación final.
        const humano = /[áéíóúñÁÉÍÓÚÑ¿¡]/.test(s) || /^[A-ZÁÉÍÓÚ][a-záéíóúñ]+(\s|$)/.test(s) || /[a-z]\s[a-z]+.*[.:!?]$/i.test(s)
          || /\(Ctrl\+/.test(s);
        if (humano) sospechosos.push(`${f}:${i + 1}: ${s.slice(0, 80)}`);
      }
      // Atributos visibles con texto fijo
      for (const m of linea.matchAll(/(?:title|placeholder|'aria-label'|alt|textContent)\s*[:=]\s*(['"])([^'"]*[a-zA-Z]{2}[^'"]*)\1/g)) {
        if (!PERMITIDOS.has(m[2]) && !/^https?:/.test(m[2])) sospechosos.push(`${f}:${i + 1}: ${m[2]}`);
      }
    });
  }
  assert.deepEqual(sospechosos, [], 'usa t(\'...\') y añade el texto a i18n/es.json y en.json');
});
