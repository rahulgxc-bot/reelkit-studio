// Panel en inglés: nada de lo que el servidor manda al panel puede salir en español.
// Recetas de "Generate with AI" (nombre, descripción, campos, opciones, avisos y errores), piezas (efectos, escenas,
// estilos, sonidos, subtítulos: todas con name y description en inglés), avisos de ElevenLabs y el doctor de prueba.
// El recorrido completo con el navegador está en panel/pruebas/auditoria-idioma.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// Rasgos de español: tildes, ñ, ¿ ¡ o palabras muy frecuentes que en inglés no aparecen.
const ESPANOL = /[áéíóúñ¿¡]|(?<![\p{L}-])(el|la|los|las|del|para|con|por|una|que|sin|vídeo|vídeos|imagen|sonido|segundos?)(?![\p{L}-])/iu;
const enIngles = (texto, donde) => assert.ok(!ESPANOL.test(String(texto)), `${donde} parece español: «${texto}»`);

test('cada receta tiene nombre, descripción, etiquetas, ayudas y opciones en inglés', async () => {
  const { listarRecetas } = await import('../../proveedores/recetas/index.mjs');
  const es = await listarRecetas('es');
  const en = await listarRecetas('en');
  assert.equal(en.length, es.length);
  for (const [i, r] of en.entries()) {
    const o = es[i];
    assert.notEqual(r.nombre, o.nombre, `${r.id}: falta el nombre en inglés`);
    assert.notEqual(r.descripcion, o.descripcion, `${r.id}: falta la descripción en inglés`);
    enIngles(r.nombre, `${r.id}.nombre`);
    enIngles(r.descripcion, `${r.id}.descripcion`);
    for (const [j, c] of r.campos.entries()) {
      const oc = o.campos[j];
      enIngles(c.etiqueta, `${r.id}.${c.k}.etiqueta`);
      if (oc.ayuda) enIngles(c.ayuda, `${r.id}.${c.k}.ayuda`);
      assert.notEqual(c.etiqueta, oc.etiqueta, `${r.id}.${c.k}: falta la etiqueta en inglés`);
    }
    for (const c of r.campos.filter((x) => x.tipo === 'select')) {
      for (const op of c.ops) {
        const etiqueta = Array.isArray(op) ? op[1] : op;
        // Valores que son palabras sueltas (compacta, ventana…) tienen que llevar etiqueta; ids de modelo y formatos, no.
        if (!Array.isArray(op) && /^[a-z]+$/.test(op)) assert.fail(`${r.id}.${c.k}: la opción "${op}" no tiene etiqueta en inglés (OPCIONES de _en.mjs)`);
        enIngles(etiqueta, `${r.id}.${c.k}.ops`);
      }
    }
  }
});

test('los avisos y los errores de las recetas salen en inglés', async () => {
  const { listarRecetas, construirReceta } = await import('../../proveedores/recetas/index.mjs');
  const valores = { sujeto: 'a man', escena: 'a van', accion: 'it jumps', quien: 'a woman', principio: 'she runs', nudo: 'she falls', final: 'she laughs' };
  for (const r of await listarRecetas('en')) {
    const hecha = await construirReceta(r.id, valores, 'en');
    for (const a of hecha.avisos) enIngles(a, `${r.id}: aviso`);
    // Falta un campo obligatorio, opción que no existe y número fuera de rango.
    const obligatorio = r.campos.find((c) => c.obligatorio);
    if (obligatorio) {
      await assert.rejects(construirReceta(r.id, { ...valores, [obligatorio.k]: '' }, 'en'), (e) => {
        enIngles(e.message, `${r.id}: error de campo`);
        assert.equal(e.idioma, 'en');
        assert.match(e.message, /^Missing "/);
        return true;
      });
    }
    const select = r.campos.find((c) => c.tipo === 'select');
    if (select) await assert.rejects(construirReceta(r.id, { ...valores, [select.k]: 'zz' }, 'en'), (e) => { enIngles(e.message, `${r.id}: error de opción`); return true; });
    const num = r.campos.find((c) => c.tipo === 'num' && c.max != null);
    if (num) await assert.rejects(construirReceta(r.id, { ...valores, [num.k]: num.max + 1 }, 'en'), (e) => { enIngles(e.message, `${r.id}: error de rango`); return true; });
  }
  await assert.rejects(construirReceta('no-existe', {}, 'en'), /There is no recipe/);
  // En español todo sigue igual.
  await assert.rejects(construirReceta('foto-realista', {}), /^Error: Falta "/);
  const es = await construirReceta('broll-animado', valores);
  assert.match(es.avisos[0], /Aprueba la imagen/);
});

// Piezas: archivos .js / .json con un objeto que lleva nombre (español) y name/description (inglés).
async function piezas() {
  const out = [];
  const js = async (carpeta) => {
    for (const f of readdirSync(join(RAIZ, carpeta)).filter((x) => x.endsWith('.js') && !x.startsWith('_'))) {
      const src = readFileSync(join(RAIZ, carpeta, f), 'utf8');
      out.push({ donde: `${carpeta}/${f}`, name: src.match(/\b(?:name|nameEn): '([^']*)'/)?.[1], description: src.match(/\bdescription: '((?:[^'\\]|\\.)*)'/)?.[1] });
    }
  };
  for (const f of readdirSync(join(RAIZ, 'efectos')).filter((x) => x.endsWith('.js') && !x.startsWith('_'))) {
    const e = (await import(pathToFileURL(join(RAIZ, 'efectos', f)).href)).default;
    out.push({ donde: `efectos/${f}`, name: e.name, description: e.description });
  }
  await js('escenas/escenas');
  await js('escenas/estilos');
  for (const carpeta of ['estilos', 'estilos/subtitulos']) {
    for (const f of readdirSync(join(RAIZ, carpeta)).filter((x) => x.endsWith('.json'))) {
      const j = JSON.parse(readFileSync(join(RAIZ, carpeta, f), 'utf8'));
      out.push({ donde: `${carpeta}/${f}`, name: j.name, description: j.description });
    }
  }
  const { SFX } = await import('../../sonido/sfx.mjs');
  for (const [id, s] of Object.entries(SFX)) out.push({ donde: `sonido/sfx.mjs#${id}`, name: s.name, description: s.description });
  return out;
}

test('cada pieza (efecto, escena, estilo, sonido, subtítulos) tiene name y description en inglés', async () => {
  const lista = await piezas();
  assert.ok(lista.length > 40, `solo ${lista.length} piezas`);
  for (const p of lista) {
    assert.ok(p.name, `${p.donde}: falta name (nombre en inglés)`);
    assert.ok(p.description, `${p.donde}: falta description (descripción en inglés)`);
    enIngles(p.name, `${p.donde}: name`);
    enIngles(p.description, `${p.donde}: description`);
  }
});

test('las listas que ve el panel llevan name y description', async () => {
  const { listarEscenas, listarEstilosConNombre } = await import('../../escenas/registro.mjs');
  for (const e of [...listarEscenas(), ...listarEstilosConNombre()]) {
    assert.ok(e.name && e.description, `${e.id}: sin name/description`);
    enIngles(e.name, `${e.id}: name`);
  }
  const { listarSfx } = await import('../../sonido/index.mjs');
  for (const s of listarSfx()) { assert.ok(s.name, `${s.id}: sin name`); enIngles(s.name, `${s.id}: name`); }
  const { cargarNombresPiezas } = await import('../motor.mjs');
  const n = await cargarNombresPiezas();
  assert.equal(n.escenas.dinero, 'Money');
  assert.equal(n.sonidos.golpe, 'Thump');
  assert.ok(Object.keys(n.subtitulos).length > 0);
});

test('ElevenLabs, subidas y doctor de prueba tienen sus textos en inglés', async () => {
  const el = await import('../../proveedores/elevenlabs.mjs');
  const { aviso, atribucion } = el.textosLicencia('en');
  enIngles(aviso, 'aviso de licencia');
  assert.match(aviso, /"elevenlabs\.io" or "11\.ai" in the TITLE/);
  assert.equal(atribucion, 'Sound: elevenlabs.io');
  assert.equal(el.textosLicencia().atribucion, el.ATRIBUCION);
  enIngles(el.estimarCoste({ duracion: 3, idioma: 'en' }).nota, 'nota de coste');
  enIngles(el.estimarCoste({ idioma: 'en' }).nota, 'nota de coste (automática)');
  const { estadoSubidas } = await import('../../proveedores/subidas.mjs');
  enIngles(estadoSubidas('en').explicacion, 'subidas');
  const stub = await import('../stub-motor.mjs');
  for (const c of (await stub.doctor({ idioma: 'en' })).checks) { enIngles(c.nombre, `doctor ${c.id}`); if (c.detalle) enIngles(c.detalle, `doctor ${c.id}`); }
});
