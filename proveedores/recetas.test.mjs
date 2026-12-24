// Pruebas de las recetas de prompts (no llaman a nadie).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listarRecetas, construirReceta } from './recetas/index.mjs';
import { tieneProhibidas } from './recetas/_util.mjs';
import { construirCuerpo } from './catalogo.mjs';

/** Los parámetros de cada receta tienen que ser válidos para el catálogo (si no, la cola los rechazaría). */
const valeEnCatalogo = (r) => assert.doesNotThrow(() => construirCuerpo(r.modeloRecomendado, { prompt: r.prompt, valores: r.parametros }));

test('el índice carga las 5 recetas con el formato común', async () => {
  const lista = await listarRecetas();
  assert.deepEqual(lista.map((r) => r.id).sort(), ['broll-animado', 'casting-caras', 'foto-realista', 'hoja-personaje', 'video-historia']);
  for (const r of lista) {
    assert.ok(r.nombre && r.descripcion && r.autor && Array.isArray(r.campos), r.id);
    assert.equal(r.construir, undefined, 'la lista pública no lleva funciones');
  }
  await assert.rejects(construirReceta('no-existe', {}), /No existe/);
});

test('foto-realista: orden CTLT, sin palabras prohibidas y con el cierre', async () => {
  const r = await construirReceta('foto-realista', {
    sujeto: 'a stunning beautiful woman fixing a bike, cinematic 8K photorealistic',
    lugar: 'in a garage', textura: 'grease on fingers, frayed cuff, dust, scratched floor, extra one',
  });
  const lineas = r.prompt.split('\n');
  assert.match(lineas[1], /^Camera: /); assert.match(lineas[2], /^Tone: /); assert.match(lineas[3], /^Light: /); assert.match(lineas[4], /^Texture: /);
  assert.equal(lineas.at(-1), 'No retouching, no beauty lighting, no camera interface, no on-screen text, no watermark.');
  assert.equal(tieneProhibidas(r.prompt), false);
  assert.doesNotMatch(r.prompt, /smartphone photo/i);
  assert.equal(lineas[4].split(';').length, 4, 'como mucho 4 detalles de textura');
  assert.ok(r.avisos.some((a) => /aspecto de IA/.test(a)));
  assert.equal(r.modeloRecomendado, 'nano-banana-pro');
  assert.equal(typeof r.costeAprox, 'number');
  valeEnCatalogo(r);
});

test('foto-realista: rellena hasta 2 detalles de textura y exige el sujeto', async () => {
  const r = await construirReceta('foto-realista', { sujeto: 'an old man reading', textura: 'coffee stain' });
  assert.equal(r.prompt.split('\n')[4].split(';').length, 2);
  await assert.rejects(construirReceta('foto-realista', {}), (e) => e.campo === 'sujeto');
  await assert.rejects(construirReceta('foto-realista', { sujeto: 'x', camara: 'inventada' }), (e) => e.campo === 'camara');
});

test('casting-caras: 6-8 variantes, mismo bloque de cámara, 8/10 e imperfecciones', async () => {
  const r = await construirReceta('casting-caras', { quien: 'a Spanish woman around 35', cuantas: 8, semilla: 7 });
  assert.equal(r.variantes.length, 8);
  const camaras = new Set(r.variantes.map((p) => p.split('\n').slice(1).join('\n')));
  assert.equal(camaras.size, 1, 'todas comparten exactamente el mismo prompt de cámara/tono/luz');
  assert.equal(new Set(r.variantes).size, 8, 'las personas cambian');
  for (const p of r.variantes) {
    assert.match(p, /8\/10 for their age/);
    assert.match(p, /Real imperfections: /);
    assert.equal(tieneProhibidas(p), false);
  }
  const otra = await construirReceta('casting-caras', { quien: 'a Spanish woman around 35', cuantas: 8, semilla: 7 });
  assert.deepEqual(otra.variantes, r.variantes, 'misma semilla → mismo casting');
  await assert.rejects(construirReceta('casting-caras', { quien: 'x', cuantas: 12 }), (e) => e.campo === 'cuantas');
  valeEnCatalogo(r);
});

test('hoja-personaje: tira de contactos con las 4 vistas y la frase de identidad', async () => {
  const r = await construirReceta('hoja-personaje', { quien: 'man around 50, grey beard', unaSolaFoto: true });
  assert.match(r.prompt, /@Image 1 supplies only identity\. Copy nothing else/);
  for (const vista of ['front', 'three-quarter', 'profile', 'full body']) assert.match(r.prompt, new RegExp(vista));
  assert.match(r.prompt, /one single uninterrupted photograph/);
  assert.match(r.prompt, /contact sheet/);
  const sin = await construirReceta('hoja-personaje', { quien: 'x', conReferencia: false });
  assert.doesNotMatch(sin.prompt, /@Image 1/);
  assert.doesNotMatch(sin.prompt, /uninterrupted/);
  valeEnCatalogo(r);
});

test('video-historia: historia + planos con tiempos, mínimo 2 s, bloques y ≤ 2.600 caracteres', async () => {
  const r = await construirReceta('video-historia', {
    principio: 'A courier sprints up the stairs with a cake', nudo: 'He trips and the cake flies', final: 'He catches it with one hand and grins',
    personajes: 'Courier: thin man, 30, red cap', referencias: ['hoja de personaje del repartidor', 'la escalera'],
    planos: [
      { accion: 'he bursts through the door already running', lente: '24mm', movimiento: 'handheld follow', dur: 3 },
      'his foot catches the step and he falls | 50mm | whip pan | 1',
      { accion: 'the cake spins through the air', lente: '85mm', movimiento: 'slow motion tilt', dur: 2 },
      { accion: 'he catches it and grins at the camera', dur: 2.4 },
    ],
  });
  for (const b of ['Generation Goal:', 'Reference Asset Roles:', 'Subjects:', 'Event Script:', 'Camera and Sound:', 'Visual Style:', 'Maintain Consistency:']) assert.ok(r.prompt.includes(b), b);
  assert.match(r.prompt, /\[00:00-00:03\] Shot 1: he bursts through the door already running\. 24mm, handheld follow\./);
  assert.match(r.prompt, /\[00:03-00:05\] Shot 2: /, 'el plano de 1 s sube a 2 s');
  assert.match(r.prompt, /\[00:07-00:09\] Shot 4: /);
  assert.match(r.prompt, /@图片1 = hoja de personaje del repartidor; @图片2 = la escalera/);
  assert.match(r.prompt, /Shot 1 starts in the middle of the action/);
  assert.ok(r.prompt.length <= 2600);
  assert.equal(r.duracion, 9);
  assert.ok(r.avisos.some((a) => /Plano 2: lo subo a 2 s/.test(a)));
  assert.deepEqual(r.parametros, { duration: 9, resolution: '480p', size: '9:16', generate_audio: true, draft: true });
  valeEnCatalogo(r);
});

test('video-historia: MAGI-2, estilo móvil, recorte de prompts largos y límite de 30 s', async () => {
  const largo = 'word '.repeat(400);
  const r = await construirReceta('video-historia', { principio: largo, nudo: largo, final: largo, personajes: largo, estilo: largo, estiloMovil: true, modelo: 'magi-2', referencias: 'a\nb' });
  assert.ok(r.prompt.length <= 2600, `largo: ${r.prompt.length}`);
  assert.match(r.prompt, /Consumer phone footage with auto everything/);
  assert.match(r.prompt, /Image 1 = a; Image 2 = b/);
  assert.equal(r.modeloRecomendado, 'magi-2');
  assert.equal(r.costeAprox, Math.round(0.08 * r.duracion * 10000) / 10000);
  valeEnCatalogo(r);
  const planos = Array.from({ length: 4 }, () => ({ accion: 'she runs fast down the hill', dur: 8 }));
  await assert.rejects(construirReceta('video-historia', { principio: 'a', nudo: 'b', final: 'c', planos }), (e) => e.campo === 'planos');
  await assert.rejects(construirReceta('video-historia', { principio: 'a', nudo: 'b' }), (e) => e.campo === 'final');
});

test('broll-animado: imagen 2K y luego vídeo desde el primer fotograma con "Make a NEW shot"', async () => {
  const r = await construirReceta('broll-animado', { escena: 'a tiny van on a desk full of invoices', accion: 'the van jumps over a stapler', estilo: 'papel' });
  assert.equal(r.pasos.length, 2);
  assert.equal(r.pasos[0].tipo, 'imagen');
  assert.equal(r.pasos[0].parametros.resolution, '2K');
  assert.equal(r.pasos[1].tipo, 'video');
  assert.match(r.pasos[1].prompt, /^Make a NEW shot/);
  assert.ok(r.pasos[1].referencias.primerFotograma);
  assert.equal(r.costeAprox, Math.round((r.pasos[0].costeAprox + r.pasos[1].costeAprox) * 10000) / 10000);
  valeEnCatalogo(r);
  assert.doesNotThrow(() => construirCuerpo('seedance-2.5', { prompt: r.pasos[1].prompt, valores: r.pasos[1].parametros, refs: { primerFotograma: 'https://x/f.png' } }));
});
