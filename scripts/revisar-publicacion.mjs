#!/usr/bin/env node
/**
 * REVISAR ANTES DE PUBLICAR: busca en todo el repo lo que no debe salir a internet.
 *
 *   node scripts/revisar-publicacion.mjs [carpeta] [--extra nombres.txt] [--json]
 *
 * Revisa:
 *   1. Claves y tokens (sk-…, Bearer …, cabeceras xi-api-key con valor, claves de AWS, GitHub, Google,
 *      Slack, JWT, claves privadas, asignaciones tipo apiKey = "…" con un valor largo).
 *   2. Archivos que no se suben nunca: .env, *.key, *.pem, id_rsa…
 *   3. Nombres de personas, clientes y servidores privados. La lista va como huellas SHA-256 para
 *      que este archivo, que es público, no los enseñe. Con --extra se añaden nombres en claro
 *      desde un archivo de texto (uno por línea) que NO está en el repo.
 *   4. Rutas personales escritas a mano (C:\Users\alguien, /Users/alguien, /home/alguien).
 *   5. Archivos de más de 5 MB y audio o vídeo fuera de las carpetas permitidas.
 *   6. Correos electrónicos (salvo dominios de ejemplo y noreply).
 *   7. Teléfonos españoles (+34, 0034 o 9 cifras con forma de móvil o fijo).
 *   8. IP públicas (las privadas, de loopback y de documentación no cuentan).
 *   9. Metadatos EXIF en imágenes, y sobre todo coordenadas GPS.
 *  10. Nombres de vídeos de prueba: los de móvil o cámara (IMG_1234, VID_…, PXL_…, WhatsApp Video…) y los
 *      que haya de verdad en pruebas-locales/.
 *  11. pruebas-locales/: que esté en .gitignore (y en .npmignore o en "files" si los hay) y que git no
 *      tenga nada suyo.
 *
 * Se salta node_modules, pruebas-locales y .git. Sale con código 1 si encuentra algo.
 * Tarda unos segundos: las huellas se calculan una vez por palabra y los archivos binarios no se leen enteros.
 * Si una línea da un falso positivo, añade en ella el comentario: revisar-publicacion: permitir
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, existsSync, openSync, readSync, closeSync } from 'node:fs';
import { join, relative, resolve, sep, basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

export const CARPETAS_IGNORADAS = new Set(['node_modules', 'pruebas-locales', '.git']);
/** Carpetas donde sí puede haber audio o vídeo (muestras propias y demos del README). */
export const MEDIA_PERMITIDA = ['sonido/muestras/', 'docs/media/'];
export const EXT_MEDIA = new Set(['.mp4', '.mov', '.mkv', '.webm', '.avi', '.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac', '.opus']);
export const MAX_BYTES = 5 * 1024 * 1024;
const PERMITIR = 'revisar-publicacion: permitir';

/**
 * Huellas (sha256, 16 primeros hex) de nombres prohibidos, normalizados: minúsculas y sin tildes.
 * Palabras sueltas y parejas de palabras seguidas ("nombre apellido").
 * Para añadir uno: node scripts/revisar-publicacion.mjs --huella "nombre"
 */
export const HUELLAS_PROHIBIDAS = new Set([
  '5209e1d8171b13e9', 'ccedd614a7f6bd1d', '2c493a6c50d6e72e', '57f2811b6356b52a', '15cf2f169ec9d76e',
  '669fdc9341d145de', 'c06c9dad09fa3284', '672b00d7f697d70e', '1ace688e900f7c52', 'f43dd6d3dce57a82',
  '4bc9c8338d43c8e1', '31b920ba39507d8c', '05e916bd1a32a786', 'd6f1c9366db1e523', '1256946a38701fe6',
  '8a74b43934f0109f', '5dc9d3a70117bb66', '888b90a08f6cea93', '090e403b69c7d6f7',
]);

export const normalizar = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const huella = (s) => createHash('sha256').update(normalizar(s).trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 16);
// Las mismas palabras salen miles de veces: la huella se calcula una sola vez por palabra.
const cacheHuellas = new Map();
function huellaRapida(s) {
  let h = cacheHuellas.get(s);
  if (h === undefined) {
    h = createHash('sha256').update(s).digest('hex').slice(0, 16); // s ya viene normalizado
    if (cacheHuellas.size > 200000) cacheHuellas.clear();
    cacheHuellas.set(s, h);
  }
  return h;
}

// ---------- datos personales ----------

/** Correos que sí pueden salir: ejemplos, noreply y la firma de los commits. */
const CORREOS_PERMITIDOS = /@(example\.(com|org|net)|[\w-]+\.example|[\w.-]+\.(test|invalid|localhost|local)|users\.noreply\.github\.com)$|^(noreply|no-reply|git)@|^(usuario|tu-correo|tucorreo|nombre|correo|email|you|user|someone)@/i;
const RE_CORREO = /(?<![\w.+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}(?![\w-])/g;
export function correosDe(linea) {
  return [...linea.matchAll(RE_CORREO)].map((m) => m[0]).filter((c) => !CORREOS_PERMITIDOS.test(c) && !/\.(png|jpe?g|svg|webp|gif|js|mjs|css|json|md)$/i.test(c));
}

/** Teléfonos de España: con prefijo (+34 / 0034) o 9 cifras que empiezan por 6, 7, 8 o 9 con forma de teléfono. */
const RE_TEL = [
  /(?<![\w+])(?:\+|00)34[\s.-]?[6789](?:[\s.-]?\d){8}(?![\w.])/g,
  /(?<![\w.+/=-])[6789]\d{2}(?:[\s.-]\d{3}[\s.-]\d{3}|[\s.-]\d{2}[\s.-]\d{2}[\s.-]\d{2})(?![\w.])/g,
  /(?<![\w.+/=:#-])[67]\d{8}(?![\w.])/g,
];
export function telefonosDe(linea) {
  const out = new Map(); // cifras → texto (el mismo número puede casar con dos patrones)
  for (const re of RE_TEL) {
    re.lastIndex = 0;
    for (const m of linea.matchAll(re)) {
      const d = m[0].replace(/\D/g, '').replace(/^(00)?34(?=\d{9}$)/, '');
      if (/(\d)\1{5}/.test(d) || /0{5}/.test(d) || /^(\d)\1+$/.test(d) || /123456|987654/.test(d)) continue; // 600000000, 666666666, 612345678…
      if (!out.has(d)) out.set(d, m[0]);
    }
  }
  return [...out.values()];
}

/** IPv4 públicas (no privadas, loopback, enlace local, CGNAT, documentación ni multicast). */
const RE_IP = /(?<![\w.@/-])(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?![\w.-]|\/\d)/g;
export function esIpPublica(a, b, c, d) {
  if ([a, b, c, d].some((x) => x > 255)) return false;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  if ((a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113)) return false;
  if ((a === 1 && b === 1 && c === 1) || (a === 8 && b === 8)) return false; // DNS públicos conocidos: no son de nadie
  return true;
}
export function ipsDe(linea) {
  return [...linea.matchAll(RE_IP)].filter((m) => esIpPublica(+m[1], +m[2], +m[3], +m[4])).map((m) => m[0]);
}

/** Nombres típicos de vídeos y fotos sacados del móvil, la cámara o una grabación de pantalla. */
export const RE_VIDEO_PRUEBA = /\b(?:IMG|VID|PXL|MVI|DSC|DSCF|DJI|GOPR|GX\d{2}|GH\d{2}|MAH|MOV|REC|CIMG|P\d{3})[_-]?\d{4,}[\w-]*\.(?:mp4|mov|m4v|mkv|avi|3gp|jpe?g|heic|png)\b|WhatsApp (?:Video|Image|Audio) \d{4}-\d{2}-\d{2}|Grabaci[oó]n de pantalla \d|Screen Recording \d{4}|Captura de pantalla \d{4}|Screenshot[_ ]\d{4}|VID-\d{8}-WA\d+/gi;

// ---------- EXIF / GPS ----------

const EXT_IMAGEN = new Set(['.jpg', '.jpeg', '.png', '.webp', '.tif', '.tiff', '.heic', '.avif']);
/** { exif: bool, gps: bool } leyendo solo la cabecera de la imagen. */
export function metadatosImagen(buf) {
  let tiff = -1;
  const i = buf.indexOf('Exif\0\0', 0, 'latin1');
  if (i >= 0) tiff = i + 6;
  else {
    const p = buf.indexOf('eXIf', 0, 'latin1'); // PNG: el bloque eXIf lleva el TIFF tal cual
    if (p >= 4) tiff = p + 4;
  }
  const xmpGps = buf.indexOf('GPSLatitude', 0, 'latin1') >= 0 || buf.indexOf('GPSLongitude', 0, 'latin1') >= 0;
  if (tiff < 0 || tiff + 8 > buf.length) return { exif: tiff >= 0, gps: xmpGps };
  let gps = xmpGps;
  try {
    const le = buf.toString('latin1', tiff, tiff + 2) === 'II';
    const u16 = (o) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o));
    const u32 = (o) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
    const ifd = tiff + u32(tiff + 4);
    const n = u16(ifd);
    for (let k = 0; k < n && ifd + 2 + k * 12 + 2 <= buf.length; k++) if (u16(ifd + 2 + k * 12) === 0x8825) gps = true;
  } catch { /* EXIF roto: cuenta como EXIF */ }
  return { exif: true, gps };
}

function leerInicio(ruta, n) {
  const fd = openSync(ruta, 'r');
  try { const b = Buffer.alloc(n); return b.subarray(0, readSync(fd, b, 0, n, 0)); } finally { closeSync(fd); }
}

// ---------- pruebas-locales ----------

/** Nombres de los vídeos, audios e imágenes que hay en pruebas-locales/ (sin los que genera ReelKit ni los genéricos). */
const GENERICOS = /^(base|final|limpio|viral|animado|voz|musica[\w-]*|mezcla|audio[\w-]*|proxy[\w-]*|previa[\w-]*|trozo_\d+|\d+|prueba[\w-]*|[\w-]*-prueba|demo[\w-]*|clip[\w-]*|tmp[\w-]*|subs|captura[\w-]*|\d\d-[\w-]+|fotograma[\w-]*|miniatura|icon[\w-]*|cara|referencia)\.\w+$/i;
// Solo vídeo y audio: las capturas .png que sacan las pruebas del panel tienen nombres genéricos.
const EXT_MEDIA_TODAS = /\.(mp4|mov|m4v|mkv|webm|avi|3gp|mp3|wav|m4a|aac|ogg|flac|opus)$/i;
export function nombresDePruebas(raiz, max = 20000) {
  const dir = join(raiz, 'pruebas-locales');
  const nombres = new Set();
  if (!existsSync(dir)) return nombres;
  let vistos = 0;
  const pila = [[dir, 0]];
  while (pila.length && vistos < max) {
    const [d, prof] = pila.pop();
    let ents;
    try { ents = readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      if (++vistos > max) break;
      if (e.isDirectory() && prof < 6 && e.name !== 'node_modules') pila.push([join(d, e.name), prof + 1]);
      else if (e.isFile() && EXT_MEDIA_TODAS.test(e.name) && !GENERICOS.test(e.name) && e.name.length >= 6 && !/^[a-f0-9]{8,}\./i.test(e.name) && !/^r[a-z0-9]{8,}\./.test(e.name)) nombres.add(e.name.toLowerCase());
    }
  }
  return nombres;
}

/** Que pruebas-locales/ no se pueda publicar: .gitignore, .npmignore, "files" de package.json y git. */
export function revisarPruebasLocales(raiz) {
  const hallazgos = [];
  const add = (archivo, detalle) => hallazgos.push({ archivo, tipo: 'pruebas-locales', detalle });
  const leer = (f) => { try { return readFileSync(join(raiz, f), 'utf8'); } catch { return null; } };
  const ignora = (txt) => txt !== null && txt.split(/\r?\n/).some((l) => /^\/?pruebas-locales\/?(\*\*)?\s*$/.test(l.trim()));
  const gi = leer('.gitignore');
  if ((gi !== null || existsSync(join(raiz, 'pruebas-locales'))) && !ignora(gi)) add('.gitignore', 'falta la línea "pruebas-locales/": los vídeos de prueba se subirían');
  const ni = leer('.npmignore');
  if (ni !== null && !ignora(ni)) add('.npmignore', 'falta "pruebas-locales/": npm publish se lo llevaría');
  try {
    const files = JSON.parse(leer('package.json') || '{}').files;
    if (Array.isArray(files) && files.some((f) => /^(\.\/)?(pruebas-locales|\*|\*\*)/.test(f))) add('package.json', '"files" incluye pruebas-locales');
  } catch { /* package.json roto: lo dirá npm */ }
  if (existsSync(join(raiz, '.git'))) {
    const r = spawnSync('git', ['ls-files', '--', 'pruebas-locales'], { cwd: raiz, encoding: 'utf8', timeout: 15000, windowsHide: true });
    const lista = (r.stdout || '').split(/\r?\n/).filter(Boolean);
    if (lista.length) add('pruebas-locales/', `git tiene ${lista.length} archivo(s) de pruebas-locales (p. ej. ${lista[0]}): git rm --cached -r pruebas-locales`);
  }
  return hallazgos;
}

/** Patrones de claves. Cada uno: [nombre, regex]. */
export const PATRONES_CLAVES = [
  ['clave sk- (OpenAI/Anthropic u otras)', /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/g],
  ['clave sk_ (ElevenLabs u otras)', /\bsk_[A-Za-z0-9]{32,}/g],
  ['cabecera xi-api-key con valor', /xi-api-key['"]?\s*[:=]\s*['"`]?(?!\$\{|process\.|<)[A-Za-z0-9_-]{16,}/gi],
  ['token Bearer escrito', /\bBearer\s+(?!\$\{|<|\{\{)[A-Za-z0-9._~+/-]{20,}=*/g],
  ['clave de AWS', /\bAKIA[0-9A-Z]{16}\b/g],
  ['token de GitHub', /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g],
  ['clave de Google', /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ['token de Slack', /\bxox[abprs]-[A-Za-z0-9-]{10,}/g],
  ['JWT', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g],
  ['clave privada', /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/g],
  ['asignación de clave con valor largo',
    /\b(?:api[_-]?key|apikey|secret|token|password|passwd|clave|contrasena|access[_-]?key)\w*['"]?\s*[:=]\s*['"`]([A-Za-z0-9_\-.+/]{24,})['"`]/gi],
];

const ARCHIVOS_SECRETOS = [
  [/^\.env(\..+)?$/i, (n) => !/\.(example|ejemplo|sample)$/i.test(n)],
  [/\.(key|pem|p12|pfx)$/i, () => true],
  [/^id_(rsa|ed25519|ecdsa|dsa)$/i, () => true],
  [/^(credentials|secrets?|service-account)\.json$/i, () => true],
  [/^\.npmrc$/i, () => true],
];

/** Rutas personales. Se permite un marcador: C:\Users\<tu-usuario>, %USERPROFILE%, $HOME… */
const RUTAS = [
  ['ruta de usuario de Windows', /\b[A-Za-z]:[\\/]{1,2}Users[\\/]{1,2}(?![<%$\{\[]|Public\b|Default\b)[A-Za-z0-9._-]+/gi],
  ['ruta de usuario de Git Bash', /(?<![\w.])\/[a-z]\/Users\/(?![<$\{])[A-Za-z0-9._-]+/g],
  ['ruta de usuario de Mac', /(?<![\w.])\/Users\/(?![<$\{]|Shared\b|tu-usuario|usuario\b|you\b|me\b|name\b)[A-Za-z0-9._-]+/g],
  ['ruta de usuario de Linux', /(?<![\w.])\/home\/(?![<$\{]|tu-usuario|usuario\b|user\b|runner\b|you\b|name\b)[A-Za-z0-9._-]+/g],
];

function esBinario(buf) {
  const n = Math.min(buf.length, 8000);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
}

function* recorrer(raiz, dir = raiz) {
  let entradas;
  try { entradas = readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entradas) {
    if (CARPETAS_IGNORADAS.has(e.name)) continue;
    const ruta = join(dir, e.name);
    if (e.isDirectory()) yield* recorrer(raiz, ruta);
    else if (e.isFile()) yield ruta;
  }
}

function tokensDe(linea) {
  return normalizar(linea).split(/[^a-z0-9]+/).filter(Boolean);
}

/**
 * Revisa una carpeta y devuelve la lista de hallazgos.
 * @param {{ raiz?: string, extra?: string[] }} opciones  extra: nombres prohibidos en claro (no se guardan).
 * @returns {{ hallazgos: {archivo, linea?, tipo, detalle}[], revisados: number }}
 */
export function revisar({ raiz = process.cwd(), extra = [], tiempos = null } = {}) {
  raiz = resolve(raiz);
  const huellas = new Set([...HUELLAS_PROHIBIDAS, ...extra.filter(Boolean).map(huella)]);
  const hallazgos = [];
  let revisados = 0;
  const yo = resolve(fileURLToPath(import.meta.url));
  const yoTest = yo.replace(/\.mjs$/, '.test.mjs');
  const deLaPrueba = nombresDePruebas(raiz);
  for (const h of revisarPruebasLocales(raiz)) hallazgos.push(h);

  for (const ruta of recorrer(raiz)) {
    revisados++;
    const t0 = tiempos ? Date.now() : 0;
    const rel = relative(raiz, ruta).split(sep).join('/');
    const nombre = basename(ruta);
    const add = (tipo, detalle, linea) => hallazgos.push({ archivo: rel, linea, tipo, detalle });

    for (const [re, aplica] of ARCHIVOS_SECRETOS) if (re.test(nombre) && aplica(nombre)) add('archivo secreto', `${nombre} no se publica nunca`);

    // Los nombres de archivo y carpeta también cuentan.
    for (const t of [...new Set(tokensDe(rel))]) if (huellas.has(huellaRapida(t))) add('nombre prohibido', `en la ruta del archivo: "${t}"`);
    RE_VIDEO_PRUEBA.lastIndex = 0;
    if (RE_VIDEO_PRUEBA.test(nombre) || deLaPrueba.has(nombre.toLowerCase())) add('vídeo de prueba', `el nombre "${nombre}" parece de un vídeo o foto personal`);

    let st;
    try { st = statSync(ruta); } catch { continue; }
    if (st.size > MAX_BYTES) add('archivo grande', `${(st.size / 1048576).toFixed(1)} MB (máximo 5 MB)`);
    if (EXT_MEDIA.has(extname(nombre).toLowerCase()) && !MEDIA_PERMITIDA.some((p) => rel.startsWith(p))) {
      add('audio o vídeo fuera de sitio', `solo se permiten en ${MEDIA_PERMITIDA.join(', ')}`);
    }

    const ext = extname(nombre).toLowerCase();
    if (EXT_IMAGEN.has(ext)) {
      // EXIF (cámara, autor, fecha) y GPS: solo hace falta la cabecera.
      let cab;
      try { cab = leerInicio(ruta, 256 * 1024); } catch { cab = null; }
      if (cab) {
        const m = metadatosImagen(cab);
        if (m.gps) add('GPS en imagen', 'la imagen lleva coordenadas GPS: quítalas (exiftool -all= archivo)');
        else if (m.exif) add('metadatos EXIF', 'la imagen lleva EXIF (cámara, fecha, autor…): quítalos (exiftool -all= archivo)');
      }
      tiempos?.push([rel, Date.now() - t0]);
      continue;
    }
    if (st.size > 3 * MAX_BYTES) continue;
    // Los binarios (fuentes, iconos…) no se leen enteros: con los primeros 8 KB basta para saberlo.
    try { if (esBinario(leerInicio(ruta, 8000))) { tiempos?.push([rel, Date.now() - t0]); continue; } } catch { continue; }
    let buf;
    try { buf = readFileSync(ruta); } catch { continue; }
    if (esBinario(buf)) continue;
    const texto = buf.toString('utf8');
    const esLock = nombre === 'package-lock.json';
    const esYo = resolve(ruta) === yo || resolve(ruta) === yoTest;
    const lineas = texto.split(/\r?\n/);

    lineas.forEach((l, i) => {
      if (l.includes(PERMITIR)) return;
      const n = i + 1;
      if (!esLock && !esYo) {
        for (const c of correosDe(l)) add('correo', `"${c}"`, n);
        for (const t of telefonosDe(l)) add('teléfono', `"${t}"`, n);
        for (const ip of ipsDe(l)) add('IP pública', `"${ip}"`, n);
        RE_VIDEO_PRUEBA.lastIndex = 0;
        for (const m of l.matchAll(RE_VIDEO_PRUEBA)) add('vídeo de prueba', `"${m[0]}" parece el nombre de un vídeo o foto personal`, n);
        if (deLaPrueba.size) {
          for (const m of l.matchAll(/[\w.() -]+?\.(?:mp4|mov|m4v|mkv|webm|avi|3gp|mp3|wav|m4a|aac|ogg|flac|opus)\b/gi)) {
            const nom = m[0].trim().split(/[\\/ ]/).pop().toLowerCase();
            if (deLaPrueba.has(nom)) add('vídeo de prueba', `"${nom}" es un archivo de pruebas-locales/`, n);
          }
        }
      }
      if (!esLock && resolve(ruta) !== yo) {
        for (const [tipo, re] of PATRONES_CLAVES) {
          re.lastIndex = 0;
          for (const m of l.matchAll(re)) add('posible clave', `${tipo}: ${tapar(m[0])}`, n);
        }
      }
      if (resolve(ruta) !== yo) {
        for (const [tipo, re] of RUTAS) {
          re.lastIndex = 0;
          for (const m of l.matchAll(re)) add('ruta personal', `${tipo}: ${m[0]}`, n);
        }
      }
      const toks = tokensDe(l);
      const vistos = new Set();
      for (let k = 0; k < toks.length; k++) {
        for (const cand of [toks[k], k + 1 < toks.length ? `${toks[k]} ${toks[k + 1]}` : null]) {
          if (!cand || vistos.has(cand)) continue;
          if (huellas.has(huellaRapida(cand))) { vistos.add(cand); add('nombre prohibido', `"${cand}"`, n); }
        }
      }
    });
    tiempos?.push([rel, Date.now() - t0]);
  }
  return { hallazgos, revisados };
}

function tapar(s) {
  return s.length <= 12 ? s : `${s.slice(0, 8)}…${s.slice(-3)} (${s.length} caracteres)`;
}

function leerExtra(ruta) {
  if (!ruta || !existsSync(ruta)) return [];
  return readFileSync(ruta, 'utf8').split(/\r?\n/).map((s) => s.replace(/#.*/, '').trim()).filter(Boolean);
}

// ---------- uso por línea de comandos ----------
if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const opt = (k) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
  if (opt('huella')) { console.log(huella(opt('huella'))); process.exit(0); }
  const conValor = new Set(['--extra', '--huella']);
  const raiz = args.find((a, i) => !a.startsWith('--') && !conValor.has(args[i - 1])) || resolve(fileURLToPath(import.meta.url), '..', '..');
  const extra = [...leerExtra(opt('extra')), ...(process.env.REELKIT_PROHIBIDOS || '').split(',').map((s) => s.trim())];
  if (!args.includes('--json')) console.log('Revisando… (unos segundos)');
  const tiempos = args.includes('--tiempos') ? [] : null;
  const t0 = Date.now();
  const { hallazgos, revisados } = revisar({ raiz, extra, tiempos });
  if (tiempos) {
    console.log(`Tiempo total: ${Date.now() - t0} ms. Los 10 archivos más lentos:`);
    for (const [r, ms] of tiempos.sort((a, b) => b[1] - a[1]).slice(0, 10)) console.log(`  ${String(ms).padStart(6)} ms  ${r}`);
  }

  if (args.includes('--json')) {
    console.log(JSON.stringify({ revisados, hallazgos }, null, 2));
  } else {
    console.log(`Revisados ${revisados} archivos en ${raiz}`);
    if (!hallazgos.length) console.log('✓ Nada que impida publicar.');
    else {
      const porArchivo = new Map();
      for (const h of hallazgos) {
        if (!porArchivo.has(h.archivo)) porArchivo.set(h.archivo, []);
        porArchivo.get(h.archivo).push(h);
      }
      for (const [archivo, lista] of porArchivo) {
        console.log(`\n✗ ${archivo}`);
        for (const h of lista) console.log(`   ${h.linea ? `línea ${String(h.linea).padEnd(5)}` : '           '}${h.tipo}: ${h.detalle}`);
      }
      console.log(`\n${hallazgos.length} problema(s) en ${porArchivo.size} archivo(s). Arréglalos antes de publicar.`);
      console.log(`Si es un falso positivo, añade en esa línea el comentario "${PERMITIR}".`);
    }
  }
  process.exit(hallazgos.length ? 1 : 0);
}
