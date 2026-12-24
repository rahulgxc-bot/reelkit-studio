// Configuración del usuario en REELKIT_HOME/config.json.
// Las claves nunca salen enteras hacia el navegador: solo enmascaradas.
import { mkdirSync, readFileSync, readdirSync, writeFileSync, renameSync, existsSync, chmodSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROVEEDORES = ['openai', 'elevenlabs', 'apimart'];

export function reelkitHome() {
  const dir = resolve(process.env.REELKIT_HOME || join(homedir(), 'ReelKit'));
  for (const sub of ['', 'proyectos', 'biblioteca', 'cache', 'subidas']) mkdirSync(join(dir, sub), { recursive: true, mode: 0o700 });
  return dir;
}

const POR_DEFECTO = {
  bienvenidaHecha: false,
  claves: {},
  gustos: {
    ritmo: 'medio', // tranquilo | medio | rapido
    // 'estilo' = cada estilo con su propia música (el Viral la suya, etc.); otro género = ese en los tres.
    // Quien ya tenga 'lofi' guardado lo conserva: no se distingue si lo eligió o venía por defecto.
    musica: { activa: true, genero: 'estilo' },
    subtitulos: { tamano: 'mediano' }, // pequeno | mediano | grande
  },
  voz: { navegador: false }, // usar Web Speech API en lugar de Whisper
  idioma: null, // null = el del navegador; si no, uno de IDIOMAS
};

// Idiomas del panel: uno por cada i18n/<código>.json. Para añadir uno basta con crear el archivo.
// Español primero (es el de reserva), luego inglés y el resto por orden alfabético.
const I18N = join(dirname(fileURLToPath(import.meta.url)), '..', 'i18n');
export const IDIOMAS = [...new Set(['es', 'en', ...readdirSync(I18N)
  .filter((f) => /^[a-z]{2}\.json$/.test(f)).map((f) => f.slice(0, 2)).sort()])]
  .filter((c) => c === 'es' || existsSync(join(I18N, `${c}.json`)));

function rutaConfig() {
  return join(reelkitHome(), 'config.json');
}

export function leerConfig() {
  const ruta = rutaConfig();
  let datos = {};
  if (existsSync(ruta)) {
    try { datos = JSON.parse(readFileSync(ruta, 'utf8')); } catch { datos = {}; }
  }
  return {
    ...POR_DEFECTO,
    ...datos,
    claves: { ...(datos.claves || {}) },
    gustos: {
      ...POR_DEFECTO.gustos,
      ...(datos.gustos || {}),
      musica: { ...POR_DEFECTO.gustos.musica, ...(datos.gustos?.musica || {}) },
      subtitulos: { ...POR_DEFECTO.gustos.subtitulos, ...(datos.gustos?.subtitulos || {}) },
    },
    voz: { ...POR_DEFECTO.voz, ...(datos.voz || {}) },
    proveedores: { ...(datos.proveedores || {}) },
  };
}

function guardar(config) {
  const ruta = rutaConfig();
  const tmp = `${ruta}.tmp`;
  // Solo el usuario puede leerlo (en Mac/Linux; en Windows lo protege la ACL de la carpeta del usuario).
  rmSync(tmp, { force: true }); // si quedó uno viejo, mode no se aplicaría
  writeFileSync(tmp, JSON.stringify(config, null, 2), { encoding: 'utf8', mode: 0o600 });
  renameSync(tmp, ruta);
  try { chmodSync(ruta, 0o600); } catch { /* sistemas sin permisos POSIX */ }
}

export function enmascarar(clave) {
  if (!clave) return null;
  const s = String(clave);
  // Las cortas no enseñan nada: 7 caracteres de una clave de 10 serían casi toda la clave.
  if (s.length < 20) return '••••';
  return `${s.slice(0, 3)}••••${s.slice(-4)}`;
}

// Lo que ve el navegador.
export function configPublica() {
  const c = leerConfig();
  const claves = {};
  for (const p of PROVEEDORES) claves[p] = { configurada: !!c.claves[p], mascara: enmascarar(c.claves[p]) };
  const sub = c.proveedores?.subidas || {};
  const subidas = sub.modo === 'http'
    ? { modo: 'http', url: sub.url || '', token: { configurada: !!sub.token, mascara: enmascarar(sub.token) } }
    : { modo: sub.modo === 'apimart' ? 'apimart' : 'desactivado' };
  return {
    bienvenidaHecha: !!c.bienvenidaHecha, claves, gustos: c.gustos, voz: c.voz,
    // Solo la elección de motor (nada de rutas ni prompts): por defecto, transcripción local.
    whisper: {
      motor: MOTORES_WHISPER.includes(c.whisper?.motor) ? c.whisper.motor : 'auto',
      openaiSiNoHayLocal: c.whisper?.openaiSiNoHayLocal === true,
      calidad: CALIDADES_WHISPER.includes(c.whisper?.calidad) ? c.whisper.calidad : 'equilibrada',
    },
    idioma: IDIOMAS.includes(c.idioma) ? c.idioma : null,
    proveedores: { subidas },
  };
}

const RITMOS = ['tranquilo', 'medio', 'rapido'];
// 'auto' = Whisper local si lo hay. 'openai' solo si el usuario lo elige (su audio sale a OpenAI).
const MOTORES_WHISPER = ['auto', 'openai', 'api', 'faster-whisper', 'openai-whisper']; // 'api' = nombre antiguo de 'openai'
const TAMANOS = ['pequeno', 'mediano', 'grande'];
// Calidad de Whisper local (motor/lib/whisper_local.py, PERFILES). 'equilibrada' por defecto.
const CALIDADES_WHISPER = ['rapida', 'equilibrada', 'maxima'];

// Aplica un parche validado. `claves`: { openai: 'sk-…' } guarda, { openai: null } borra.
export function actualizarConfig(parche = {}) {
  const c = leerConfig();
  if (parche.claves && typeof parche.claves === 'object') {
    for (const p of PROVEEDORES) {
      if (!(p in parche.claves)) continue;
      const v = parche.claves[p];
      if (v === null || v === '') delete c.claves[p];
      else if (typeof v === 'string' && v.trim().length >= 8 && v.trim().length <= 400 && !/\s/.test(v.trim())) c.claves[p] = v.trim();
      else throw Object.assign(new Error('clave_invalida'), { estado: 400, campo: p });
    }
  }
  const g = parche.gustos;
  if (g && typeof g === 'object') {
    if (RITMOS.includes(g.ritmo)) c.gustos.ritmo = g.ritmo;
    if (g.musica && typeof g.musica === 'object') {
      if (typeof g.musica.activa === 'boolean') c.gustos.musica.activa = g.musica.activa;
      if (g.musica.genero === null) c.gustos.musica.genero = 'estilo'; // null = según el estilo
      else if (typeof g.musica.genero === 'string' && /^[a-z0-9-]{1,30}$/.test(g.musica.genero)) c.gustos.musica.genero = g.musica.genero;
    }
    if (g.subtitulos && TAMANOS.includes(g.subtitulos.tamano)) c.gustos.subtitulos.tamano = g.subtitulos.tamano;
  }
  if (parche.voz && typeof parche.voz.navegador === 'boolean') c.voz.navegador = parche.voz.navegador;
  // whisper: { motor?, openaiSiNoHayLocal?, calidad? }. Se conservan el resto de campos (prompt, modelo…) que haya en config.json.
  const pw = parche.whisper;
  if (pw && typeof pw === 'object') {
    const w = { ...(c.whisper && typeof c.whisper === 'object' ? c.whisper : {}) };
    if ('motor' in pw) {
      if (!MOTORES_WHISPER.includes(pw.motor)) throw Object.assign(new Error('motor_no_valido'), { estado: 400, campo: 'whisper_motor' });
      w.motor = pw.motor;
    }
    if (typeof pw.openaiSiNoHayLocal === 'boolean') w.openaiSiNoHayLocal = pw.openaiSiNoHayLocal;
    if ('calidad' in pw) {
      if (!CALIDADES_WHISPER.includes(pw.calidad)) throw Object.assign(new Error('calidad_no_valida'), { estado: 400, campo: 'whisper_calidad' });
      w.calidad = pw.calidad;
    }
    c.whisper = w;
  }
  if (typeof parche.bienvenidaHecha === 'boolean') c.bienvenidaHecha = parche.bienvenidaHecha;
  if ('idioma' in parche) {
    if (parche.idioma === null || IDIOMAS.includes(parche.idioma)) c.idioma = parche.idioma;
    else throw Object.assign(new Error('idioma_no_valido'), { estado: 400, campo: 'idioma' });
  }
  // proveedores.subidas: { modo: 'desactivado' | 'apimart' } o { modo: 'http', url, token? }. El token nunca vuelve al navegador.
  const ps = parche.proveedores?.subidas;
  if (ps && typeof ps === 'object') {
    const actual = c.proveedores.subidas || {};
    if (ps.modo === 'desactivado' || ps.modo === null) delete c.proveedores.subidas;
    else if (ps.modo === 'apimart') c.proveedores.subidas = { modo: 'apimart' };
    else if (ps.modo === 'http') {
      let url;
      try { url = new URL(String(ps.url || '')); } catch { throw Object.assign(new Error('url_no_valida'), { estado: 400, campo: 'subidas_url' }); }
      // http sin cifrar solo hacia este mismo ordenador: si no, el token viajaría en claro.
      const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
      if (!(url.protocol === 'https:' || (url.protocol === 'http:' && local)) || url.username || url.password) {
        throw Object.assign(new Error('url_no_valida'), { estado: 400, campo: 'subidas_url' });
      }
      const nuevo = { modo: 'http', url: url.href };
      if (typeof ps.token === 'string' && ps.token.trim()) {
        if (ps.token.trim().length > 400 || /\s/.test(ps.token.trim())) throw Object.assign(new Error('clave_invalida'), { estado: 400, campo: 'subidas_token' });
        nuevo.token = ps.token.trim();
      } else if (ps.token !== null && actual.modo === 'http' && actual.token) nuevo.token = actual.token;
      c.proveedores.subidas = nuevo;
    } else throw Object.assign(new Error('modo_no_valido'), { estado: 400, campo: 'subidas_modo' });
  }
  if (!Object.keys(c.proveedores).length) delete c.proveedores;
  guardar(c);
  return configPublica();
}
