// Horizontal → 9:16 siguiendo la cara (motor/lib/encuadre.mjs) y calidades de Whisper. Sin vídeos ni Python.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trayectoria, expresionX } from '../motor/lib/encuadre.mjs';
import { cadenaVideo } from '../motor/lib/preparar.mjs';
import { calidadWhisper, CALIDADES_WHISPER } from '../motor/lib/transcribir.mjs';
import { idiomaWhisper } from '../motor/lib/util.mjs';

// Evalúa la expresión de ffmpeg en JS (solo usa números, t, clip, + - *).
const evaluar = (expr, t) => Function('t', 'clip', `return ${expr};`)(t, (v, a, b) => Math.min(b, Math.max(a, v)));
const pista = (fx, { W = 1920, H = 1080, dur = 40, cada = 0.5, hueco = () => false } = {}) => ({
  ancho: W, alto: H,
  muestras: Array.from({ length: Math.round(dur / cada) + 1 }, (_, i) => {
    const t = i * cada;
    return hueco(t) ? [t, null, null] : [t, fx(t), 0.06];
  }),
});

test('cara quieta: ventana fija, centrada en la cara y dentro del vídeo', () => {
  const tr = trayectoria(pista(() => 0.3));
  assert.equal(tr.anchoVentana, 608);
  const xs = tr.puntos.map((p) => p.x);
  assert.ok(Math.max(...xs) - Math.min(...xs) < 1, 'no se mueve');
  assert.ok(Math.abs(xs[0] + 304 - 0.3 * 1920) < 2, 'la cara en el centro');
  const borde = trayectoria(pista(() => 0.02));
  assert.ok(borde.puntos.every((p) => p.x >= 0 && p.x + 608 <= 1920), 'no se sale por la izquierda');
});

test('la cara cruza el plano: la ventana la sigue sin saltos y sin pasar de la velocidad máxima', () => {
  // de 0,25 a 0,7 del ancho entre los segundos 14 y 20 (lejos de los bordes, donde la ventana no puede centrar)
  const fx = (t) => (t < 14 ? 0.25 : t > 20 ? 0.7 : 0.25 + ((t - 14) / 6) * 0.45);
  const tr = trayectoria(pista(fx));
  const expr = expresionX(tr.puntos);
  assert.match(expr, /^[-+*0-9.,()a-z]+$/);
  let antes = evaluar(expr, 0);
  let maxPaso = 0;
  for (let t = 1 / 30; t <= 40; t += 1 / 30) {
    const x = evaluar(expr, t);
    maxPaso = Math.max(maxPaso, Math.abs(x - antes));
    antes = x;
  }
  assert.ok(maxPaso <= 0.8 * 608 / 30 + 0.5, `salto de ${maxPaso.toFixed(1)} px en un fotograma`);
  for (const t of [5, 30]) {
    const centro = evaluar(expr, t) + 304;
    assert.ok(Math.abs(centro - fx(t) * 1920) <= 0.12 * 608 + 2, `en ${t} s la cara está dentro de la zona muerta`);
  }
});

test('detecciones sueltas en otro sitio no mueven la cámara', () => {
  const fx = (t) => (Math.abs(t - 10) < 0.3 ? 0.9 : 0.4);
  const tr = trayectoria(pista(fx));
  const xs = tr.puntos.map((p) => p.x);
  assert.ok(Math.max(...xs) - Math.min(...xs) < 2);
});

test('pocas caras o vídeo vertical: sin encuadre (fondo desenfocado)', () => {
  assert.equal(trayectoria(pista(() => 0.5, { hueco: (t) => t > 8 })), null);
  assert.equal(trayectoria({ ancho: 1080, alto: 1920, muestras: [[0, 0.5, 0.1], [1, 0.5, 0.1]] }), null);
  assert.equal(trayectoria(null), null);
});

test('cadenaVideo: con encuadre recorta 9:16 siguiendo la x; sin él, fondo desenfocado; expresiones raras fuera', () => {
  const info = { w: 1920, h: 1080, hdr: false };
  const con = cadenaVideo(info, { encuadre: { anchoVentana: 608, x: '100+5*clip(t-1,0,2)' } }).grafo('[0:v]', '[v]');
  assert.match(con, /crop=608:1080:x='100\+5\*clip\(t-1,0,2\)':y=0,scale=1080:1920/);
  assert.doesNotMatch(con, /boxblur/);
  const sin = cadenaVideo(info).grafo('[0:v]', '[v]');
  assert.match(sin, /boxblur/);
  const malo = cadenaVideo(info, { encuadre: { anchoVentana: 608, x: "0':y=0[x];amovie=/etc/passwd" } }).grafo('[0:v]', '[v]');
  assert.match(malo, /boxblur/, 'una x que no es solo aritmética no entra en el filtergraph');
});

test('calidad de Whisper: equilibrada por defecto; el idioma de Whisper no es el del panel', () => {
  assert.deepEqual(CALIDADES_WHISPER, ['rapida', 'equilibrada', 'maxima']);
  assert.equal(calidadWhisper(undefined), 'equilibrada');
  assert.equal(calidadWhisper('maxima'), 'maxima');
  assert.equal(calidadWhisper('../x'), 'equilibrada');
  assert.equal(idiomaWhisper({ idioma: 'en', whisper: {} }), 'auto', 'el idioma del panel (en) no fuerza a Whisper');
  assert.equal(idiomaWhisper({ whisper: { idioma: 'es' } }), 'es');
  assert.equal(idiomaWhisper({ whisper: { idioma: 'es; rm' } }), 'auto');
});
