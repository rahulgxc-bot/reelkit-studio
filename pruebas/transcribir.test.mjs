// Privacidad de la transcripción: por defecto SIEMPRE local; la clave de OpenAI puesta no basta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decidirMotor } from '../motor/lib/transcribir.mjs';

const fw = { 'faster-whisper': true, 'openai-whisper': false };
const nada = { 'faster-whisper': false, 'openai-whisper': false };
const clave = 'k';

test('auto con Whisper local y clave de OpenAI → local', () => {
  assert.equal(decidirMotor({ pedido: 'auto', clave, deteccion: fw }), 'faster-whisper');
  assert.equal(decidirMotor({ pedido: 'auto', clave, deteccion: { 'openai-whisper': true } }), 'openai-whisper');
});
test('sin Whisper local, la clave sola no basta', () => {
  assert.equal(decidirMotor({ pedido: 'auto', clave, deteccion: nada }), null);
  assert.equal(decidirMotor({ pedido: 'auto', clave, deteccion: null }), null);
  assert.equal(decidirMotor({ pedido: 'auto', clave, deteccion: nada, openaiSiNoHayLocal: 'true' }), null, 'solo true de verdad');
});
test('sin Whisper local y con "usar OpenAI si no hay Whisper" → API', () => {
  assert.equal(decidirMotor({ pedido: 'auto', clave, deteccion: nada, openaiSiNoHayLocal: true }), 'api');
  assert.equal(decidirMotor({ pedido: 'auto', clave: null, deteccion: nada, openaiSiNoHayLocal: true }), null);
  assert.equal(decidirMotor({ pedido: 'auto', clave, deteccion: fw, openaiSiNoHayLocal: true }), 'faster-whisper', 'si hay local, local');
});
test('OpenAI elegido expresamente', () => {
  assert.equal(decidirMotor({ pedido: 'openai', clave, deteccion: fw }), 'api');
  assert.equal(decidirMotor({ pedido: 'api', clave, deteccion: fw }), 'api');
  assert.equal(decidirMotor({ pedido: 'openai', clave: null, deteccion: fw }), null);
});
test('motor local pedido por nombre', () => {
  assert.equal(decidirMotor({ pedido: 'faster-whisper', clave, deteccion: fw }), 'faster-whisper');
  assert.equal(decidirMotor({ pedido: 'openai-whisper', clave, deteccion: fw }), null);
});

// El guion NO va entero como prompt de Whisper (se saltaba la voz que lo repetía): solo un glosario.
import { promptDeGuion, repetirSinPrompt } from '../motor/lib/transcribir.mjs';
test('promptDeGuion: solo nombres propios, términos raros y *marcadas*', () => {
  const g = '¿Editar un reel te lleva horas? Esto es ReelKit Studio, un editor que va en tu ordenador. Lo usa *Marta* con iPhone 15 Pro y Final Cut.';
  assert.equal(promptDeGuion(g), 'Marta, ReelKit, Studio, iPhone, Pro, Final, Cut.');
  assert.equal(promptDeGuion('Hola. Esto es un vídeo normal. Sin nombres raros.'), '');
  assert.equal(promptDeGuion(''), '');
  assert.ok(promptDeGuion('Nombres: ' + Array.from({ length: 80 }, (_, i) => `Nombre${i}`).join(' ')).length <= 201);
});
test('repetirSinPrompt: solo con prompt y poquísimas palabras', () => {
  assert.equal(repetirSinPrompt({ prompt: 'ReelKit.', palabras: 5, duracion: 31.7 }), true);
  assert.equal(repetirSinPrompt({ prompt: 'ReelKit.', palabras: 70, duracion: 31.7 }), false);
  assert.equal(repetirSinPrompt({ prompt: '', palabras: 5, duracion: 31.7 }), false);
  assert.equal(repetirSinPrompt({ prompt: 'ReelKit.', palabras: 1, duracion: 3 }), false, 'clips muy cortos no');
});

import { corregirConGuion } from '../motor/lib/transcribir.mjs';
test('corregirConGuion: tildes y mayúsculas del guion, sin tocar tiempos ni palabras distintas', () => {
  const ws = ['¿Editar', 'un', 'Reel', 'te', 'lleva', 'horas?', 'Esto', 'es', 'reelkit', 'studio,', 'pones', 'subtitulos.', 'Pruebalo.']
    .map((texto, i) => ({ texto, inicio: i, fin: i + 0.5 }));
  const g = '¿Editar un reel te lleva horas? Esto es ReelKit Studio, pone subtítulos. Pruébalo.';
  const r = corregirConGuion(ws, g);
  assert.deepEqual(r.map((w) => w.texto), ['¿Editar', 'un', 'reel', 'te', 'lleva', 'horas?', 'Esto', 'es', 'ReelKit', 'Studio,', 'pones', 'subtítulos.', 'Pruébalo.']);
  assert.deepEqual(r.map((w) => w.inicio), ws.map((w) => w.inicio));
  assert.deepEqual(corregirConGuion(ws, ''), ws);
  // «Le das…» en el guion (principio de frase) no pone mayúscula a un «le» de mitad de frase
  const ws2 = ['Luego', 'le', 'pides', 'cambios.', 'Le', 'das', 'tu', 'video.'].map((texto, i) => ({ texto, inicio: i, fin: i + 0.5 }));
  assert.deepEqual(corregirConGuion(ws2, 'Le das tu vídeo. Luego le pides cambios.').map((w) => w.texto),
    ['Luego', 'le', 'pides', 'cambios.', 'Le', 'das', 'tu', 'vídeo.']);
  // marca vista solo a principio de frase: se corrigen tildes, no se fuerza su mayúscula interna
  assert.equal(corregirConGuion([{ texto: 'pruebalo', inicio: 0, fin: 1 }, { texto: 'ya', inicio: 1, fin: 2 }], 'Hola. Pruébalo ya.')[0].texto, 'Pruébalo');
});
