// Pruebas del revisor. Los valores "secretos" se montan en tiempo de ejecución para que este archivo
// no los contenga escritos (si no, el propio revisor lo marcaría).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { revisar, huella, HUELLAS_PROHIBIDAS } from './revisar-publicacion.mjs';

function carpeta(archivos) {
  const dir = mkdtempSync(join(tmpdir(), 'reelkit-revisar-'));
  for (const [ruta, contenido] of Object.entries(archivos)) {
    const abs = join(dir, ruta);
    mkdirSync(join(abs, '..'), { recursive: true });
    writeFileSync(abs, contenido);
  }
  return dir;
}

const tipos = (r) => r.hallazgos.map((h) => h.tipo);

test('una carpeta limpia no da hallazgos', () => {
  const dir = carpeta({
    'README.md': '# Hola\nInstala con `npm i`. Tu carpeta: C:\\Users\\<tu-usuario>\\ReelKit o $HOME/ReelKit.\n',
    'motor/a.mjs': 'const clave = process.env.OPENAI_API_KEY;\nfetch(u, { headers: { Authorization: `Bearer ${clave}` } });\n',
  });
  try { assert.deepEqual(revisar({ raiz: dir }).hallazgos, []); } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('encuentra claves escritas', () => {
  const sk = 'sk-' + 'proj-' + 'Ab3'.repeat(10);
  const bearer = 'Bearer ' + 'x9Y'.repeat(10);
  const dir = carpeta({ 'a.js': `const k = "${sk}";\nh = "${bearer}";\n` });
  try {
    const r = revisar({ raiz: dir });
    assert.equal(tipos(r).filter((t) => t === 'posible clave').length, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('encuentra .env, rutas personales, vídeos fuera de sitio y archivos grandes', () => {
  const dir = carpeta({
    '.env': 'X=1',
    '.env.example': 'X=',
    'b.md': 'Mira en C:' + '\\Users\\pepito\\Desktop',
    'clip.mp4': 'no es un vídeo de verdad',
    'docs/media/demo.mp4': 'permitido',
    'grande.bin': Buffer.alloc(5 * 1024 * 1024 + 10, 1),
  });
  try {
    const t = tipos(revisar({ raiz: dir }));
    assert.ok(t.includes('archivo secreto'));
    assert.ok(t.includes('ruta personal'));
    assert.ok(t.includes('audio o vídeo fuera de sitio'));
    assert.ok(t.includes('archivo grande'));
    assert.equal(t.filter((x) => x === 'archivo secreto').length, 1, '.env.example se permite');
    assert.equal(t.filter((x) => x === 'audio o vídeo fuera de sitio').length, 1, 'docs/media se permite');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('nombres prohibidos por huella, con tildes y en parejas, y la marca de permitir', () => {
  const dir = carpeta({
    'c.md': 'Hecho por Zorbatrón Quíntuplo.\nOtra línea con zorbatron quintuplo. revisar-publicacion: permitir\n',
    'zorbatron/d.txt': 'nada',
  });
  try {
    const r = revisar({ raiz: dir, extra: ['Zorbatron Quintuplo', 'zorbatron'] });
    const nombres = r.hallazgos.filter((h) => h.tipo === 'nombre prohibido');
    assert.ok(nombres.some((h) => h.linea === 1 && h.detalle.includes('zorbatron quintuplo')));
    assert.ok(nombres.some((h) => h.archivo === 'zorbatron/d.txt'), 'también en rutas');
    assert.ok(!nombres.some((h) => h.linea === 2), 'la línea marcada se salta');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('las huellas son estables', () => {
  assert.equal(huella('ÁbC  dé'), huella('abc de'));
  assert.equal(HUELLAS_PROHIBIDAS.size >= 15, true);
});

// ---------- datos personales, EXIF y pruebas-locales (QA-SEGURIDAD) ----------
import { correosDe, telefonosDe, ipsDe, metadatosImagen, revisarPruebasLocales } from './revisar-publicacion.mjs';

test('correos: marca los de verdad y deja pasar los de ejemplo', () => {
  const real = ['ana.perez', 'gmail.com'].join('@');
  assert.deepEqual(correosDe(`escribe a ${real} ya`), [real]);
  assert.deepEqual(correosDe('contacto@example.com, noreply@anthropic.com, git@github.com, 1234+bot@users.noreply.github.com, @hyperframes/core, logo@2x.png'), []);
});

test('teléfonos españoles: con prefijo, con espacios y móviles de 9 cifras; no números de código', () => {
  const movil = ['6', '54', '321', '987'].join('');
  assert.equal(telefonosDe(`llámame al +34 ${movil}`).length, 1);
  assert.equal(telefonosDe(`tel. ${movil.slice(0, 3)} ${movil.slice(3, 6)} ${movil.slice(6)}`).length, 1);
  assert.equal(telefonosDe(`fijo 9${'63'} 12 34 5${'8'}`).length, 1);
  assert.equal(telefonosDe(`móvil ${movil}`).length, 1);
  assert.deepEqual(telefonosDe('protocolTimeout: 600000, max: 900000000, 1797891372858, id 7a654321987b, sha 6543219870a, 612345678'), []);
});

test('IP públicas sí; privadas, loopback, documentación y versiones no', () => {
  const pub = [83, 47, 12, 9].join('.');
  assert.deepEqual(ipsDe(`servidor en ${pub}:22`), [pub]);
  assert.deepEqual(ipsDe('127.0.0.1 10.0.0.5 192.168.1.20 172.20.0.1 169.254.1.1 100.64.0.1 192.0.2.10 203.0.113.5 0.0.0.0 8.8.8.8 v1.2.3.4 10.0.0.0/8 1.2.3'), []);
});

test('EXIF y GPS en imágenes', () => {
  // JPEG mínimo con APP1 Exif y una entrada 0x8825 (GPS) en el IFD0, en little-endian.
  const tiff = Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0, 0, 0, 0x01, 0x00, 0x25, 0x88, 0x04, 0x00, 1, 0, 0, 0, 0x1a, 0, 0, 0, 0, 0, 0, 0]);
  const conGps = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 40]), Buffer.from('Exif\0\0', 'latin1'), tiff]);
  assert.deepEqual(metadatosImagen(conGps), { exif: true, gps: true });
  const sinGps = Buffer.from(conGps); sinGps.writeUInt16LE(0x010f, 6 + 6 + 10); // tag 0x010f (Make)
  assert.deepEqual(metadatosImagen(sinGps), { exif: true, gps: false });
  assert.deepEqual(metadatosImagen(Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')), { exif: false, gps: false });
  const dir = carpeta({ 'docs/media/foto.jpg': conGps, 'docs/media/limpia.png': Buffer.from('89504e470d0a1a0a', 'hex'), '.gitignore': 'pruebas-locales/\n' });
  try {
    const t = tipos(revisar({ raiz: dir }));
    assert.ok(t.includes('GPS en imagen'));
    assert.equal(t.filter((x) => x === 'GPS en imagen' || x === 'metadatos EXIF').length, 1, 'la PNG limpia pasa');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('vídeos de prueba y pruebas-locales/', () => {
  const dir = carpeta({
    'README.md': 'Prueba con IMG_4821.MOV y con mi-boda-2026.mp4\n',
    'pruebas-locales/mi-boda-2026.mp4': 'x',
    'pruebas-locales/prueba-1.mp4': 'x',
    '.gitignore': 'node_modules/\n',
  });
  try {
    const r = revisar({ raiz: dir });
    const videos = r.hallazgos.filter((h) => h.tipo === 'vídeo de prueba').map((h) => h.detalle).join(' | ');
    assert.match(videos, /IMG_4821\.MOV/);
    assert.match(videos, /mi-boda-2026\.mp4/);
    assert.ok(!/prueba-1/.test(videos), 'los nombres genéricos no cuentan');
    assert.ok(r.hallazgos.some((h) => h.tipo === 'pruebas-locales' && h.archivo === '.gitignore'), 'falta pruebas-locales/ en .gitignore');
  } finally { rmSync(dir, { recursive: true, force: true }); }
  const ok = carpeta({ '.gitignore': 'pruebas-locales/\n', '.npmignore': 'pruebas-locales\n' });
  try { assert.deepEqual(revisarPruebasLocales(ok), []); } finally { rmSync(ok, { recursive: true, force: true }); }
});

test('el repo entero se revisa en segundos', () => {
  const t0 = Date.now();
  revisar({ raiz: join(import.meta.dirname, '..') });
  assert.ok(Date.now() - t0 < 30000, `tardó ${Date.now() - t0} ms`);
});
