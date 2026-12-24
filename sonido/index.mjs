/**
 * Sonido de ReelKit: efectos y música de fondo sintetizados aquí mismo, sin licencias de terceros.
 *
 *   import { generarSfx, listarSfx, generarMusica, listarGeneros } from './sonido/index.mjs';
 *   const wav = await generarSfx('whoosh', { semilla: 1 });                 // ruta a un WAV mono 48 kHz
 *   const { wav, golpes } = await generarMusica({ genero: 'lofi', duracion: 40, semilla: 3 });
 *
 * Todo se cachea en REELKIT_HOME/cache (por defecto ~/ReelKit/cache): la misma petición devuelve el mismo archivo.
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { SR, rng, hash, escribirWav, fundidos } from './dsp.mjs';
import { SFX } from './sfx.mjs';
import { GENEROS, componer } from './musica.mjs';

/** Sube este número si cambia la síntesis: invalida la caché vieja. */
export const VERSION_SONIDO = 2;

export function carpetaCache() {
  const home = process.env.REELKIT_HOME || join(homedir(), 'ReelKit');
  return join(home, 'cache');
}

/** [{ id, nombre, autor, dur, ancla }]: ancla = fracción del sonido que cae en el instante del efecto (0 empieza ahí, 1 acaba ahí). */
export function listarSfx() {
  return Object.entries(SFX).map(([id, s]) => ({ id, nombre: s.nombre, name: s.name || s.nombre, description: s.description, autor: s.autor || 'ReelKit', dur: s.dur, ancla: s.ancla }));
}

/** Muestras (Float32Array mono, pico 0,7) de un efecto. Útil para mezclar sin pasar por disco. */
export function sintetizarSfx(tipo, { semilla = 1, dur } = {}) {
  const def = SFX[tipo];
  if (!def) throw new Error(`Efecto desconocido: ${tipo} (${Object.keys(SFX).join(', ')})`);
  const d = Math.max(0.03, Math.min(10, dur || def.dur));
  const n = Math.round(d * SR);
  const x = def.hacer(n, d, rng(hash(tipo, semilla)));
  // fundidos cortos para que no chasquee: si acaba en el efecto (ancla 1), entrada larga y salida corta
  fundidos(x, null, def.ancla >= 1 ? 0.05 : 0.002, def.ancla >= 1 ? 0.004 : Math.min(0.05, d * 0.2));
  let pico = 0; for (const v of x) pico = Math.max(pico, Math.abs(v));
  const g = pico > 0 ? 0.7 / pico : 1;
  for (let i = 0; i < n; i++) x[i] *= g;
  return x;
}

/** Ruta a un WAV (mono, 48 kHz, 16 bits) del efecto `tipo`. */
export async function generarSfx(tipo, { semilla = 1, dur } = {}) {
  const def = SFX[tipo];
  if (!def) throw new Error(`Efecto desconocido: ${tipo} (${Object.keys(SFX).join(', ')})`);
  const d = Math.round((dur || def.dur) * 1000) / 1000;
  const ruta = join(carpetaCache(), 'sfx', `${tipo}-s${semilla}-${d}s-v${VERSION_SONIDO}.wav`);
  if (!existsSync(ruta)) escribirWav(ruta, sintetizarSfx(tipo, { semilla, dur: d }));
  return ruta;
}

/** [{ id, nombre, descripcion, autor, bpm }] */
export function listarGeneros() {
  return Object.entries(GENEROS).map(([id, g]) => ({ id, nombre: g.nombre, descripcion: g.descripcion, description: g.description, autor: g.autor || 'ReelKit', bpm: g.bpm }));
}

/**
 * Música de fondo del género pedido, de `duracion` segundos exactos (entra suave y se va bajando al final).
 * @returns {Promise<{ wav: string, golpes: number[], meta: object }>}  golpes = segundos de bombo y caja (o de cada compás en ambient)
 */
export async function generarMusica({ genero = 'lofi', bpm, duracion = 30, semilla = 1 } = {}) {
  if (!GENEROS[genero]) throw new Error(`Género desconocido: ${genero} (${Object.keys(GENEROS).join(', ')})`);
  const dur = Math.max(2, Math.min(600, Math.round(duracion * 100) / 100));
  const clave = hash(genero, bpm || 0, dur, semilla, VERSION_SONIDO).toString(16);
  const base = join(carpetaCache(), 'musica', `${genero}-${clave}`);
  const wav = base + '.wav', json = base + '.json';
  if (existsSync(wav) && existsSync(json)) {
    const { golpes, meta } = JSON.parse(readFileSync(json, 'utf8'));
    return { wav, golpes, meta };
  }
  const { L, R, golpes, meta } = componer({ genero, bpm, duracion: dur, semilla });
  escribirWav(wav, L, R);
  mkdirSync(join(carpetaCache(), 'musica'), { recursive: true });
  writeFileSync(json, JSON.stringify({ golpes, meta }, null, 1));
  return { wav, golpes, meta };
}
