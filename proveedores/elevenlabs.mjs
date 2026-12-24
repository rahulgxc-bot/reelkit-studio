// Efectos de sonido con IA de ElevenLabs (OPCIONAL: ReelKit sintetiza sus propios sfx sin esto).
//
// API (revisada en la documentación oficial el 21/12/2026):
//   POST https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128
//   cabecera xi-api-key · cuerpo JSON { text, duration_seconds (0,5-30 o null = automática),
//   prompt_influence (0-1, por defecto 0,3), loop (bool), model_id }
//   Respuesta: el audio en binario. Errores de validación: 422 { detail: [{ loc, msg, type }] }.
//   Modelos: eleven_text_to_sound_v2 (el de siempre; ElevenLabs lo retira el 01/03/2027) y eleven_text_to_sound_v3.
//   Coste: 10 créditos por segundo con la duración fijada y 50 por sonido con la automática (MEDIDO el 22/12/2026;
//   la documentación dice 40 y 200). La respuesta trae la cabecera `character-cost` con lo cobrado de verdad.
//
// Caché: REELKIT_HOME/cache/elevenlabs/<huella>.mp3, con huella = texto + parámetros. Pedir dos veces lo mismo
// no se paga dos veces. Dos peticiones iguales a la vez comparten una sola llamada.

import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  ajustes, clave, enHome, errorDeRespuesta, ErrorProveedor, esSimulado, esperar, escribirAtomico, huella, pedir, redondear, reelkitHome,
} from './comun.mjs';

export const URL_SFX = 'https://api.elevenlabs.io/v1/sound-generation';
export const MODELOS_SFX = ['eleven_text_to_sound_v2', 'eleven_text_to_sound_v3'];
export const MODELO_POR_DEFECTO = 'eleven_text_to_sound_v2';
export const FORMATO_SALIDA = 'mp3_44100_128'; // vale en todos los planes (192 kbps y WAV 44,1 kHz piden planes de pago)

// Licencia, revisada el 21/12/2026:
//  - Condiciones de uso (Terms of Use, "Last Updated: 09 October 2026"), https://elevenlabs.io/terms-of-use, §1(c):
//    (i) si usas los Servicios gratis, "you may only use the Services for non-commercial purposes";
//    (ii) con un plan de pago, "you may use the Services for commercial purposes". §4(c): el Output es tuyo.
//  - Centro de ayuda, https://elevenlabs.io/docs/help-center/legal/can-i-publish-the-content-i-generate-on-the-platform:
//    el plan gratis "does not include a commercial license and cannot be used for any commercial purpose"; si publicas
//    contenido del plan gratis (o generado sin iniciar sesión), tienes que atribuirlo a ElevenLabs poniendo "elevenlabs.io"
//    o "11.ai" en el TÍTULO. Lo generado con un plan de pago se puede usar comercialmente para siempre; lo generado fuera
//    de una suscripción siempre necesita la atribución. Lo generado con "Beta Services" no puede usarse comercialmente.
//  - No hemos encontrado condiciones específicas de los efectos de sonido (solo las tiene Eleven Music, que no usamos).

/** Aviso de licencia para que el panel lo enseñe ANTES de pedir la clave y junto a cada sonido generado. */
export const AVISO_LICENCIA = 'ElevenLabs es opcional y se paga con los créditos de tu cuenta. Con el plan GRATIS solo puedes usar lo que generes para fines NO comerciales, y si lo publicas tienes que atribuirlo a ElevenLabs poniendo "elevenlabs.io" o "11.ai" en el TÍTULO de la publicación. Para uso comercial necesitas un plan de pago; lo generado mientras pagas se puede usar comercialmente siempre. Fuente: condiciones de uso de ElevenLabs (elevenlabs.io/terms-of-use, actualizadas el 09/10/2026) y su centro de ayuda, consultados el 21/12/2026: revísalos por si han cambiado. ReelKit no envía tus vídeos: solo el texto que describe el sonido.';

/** Texto de atribución para el TÍTULO del vídeo cuando se usó el plan gratis (lo que pide ElevenLabs). */
export const ATRIBUCION = 'Sonido: elevenlabs.io';

// Los mismos textos en inglés (el panel en inglés). Misma fuente y fechas que los de arriba.
export const AVISO_LICENCIA_EN = 'ElevenLabs is optional and is paid with your own account credits. On the FREE plan you can only use what you generate for NON-commercial purposes, and if you publish it you must credit ElevenLabs by putting "elevenlabs.io" or "11.ai" in the TITLE of the post. Commercial use needs a paid plan; anything generated while you pay can always be used commercially. Source: ElevenLabs terms of use (elevenlabs.io/terms-of-use, updated 09/10/2026) and their help centre, checked on 21/12/2026: check them in case they have changed. ReelKit never sends your videos: only the text that describes the sound.';
export const ATRIBUCION_EN = 'Sound: elevenlabs.io';

/** Aviso de licencia y atribución en el idioma pedido ('es' por defecto). */
export const textosLicencia = (idioma = 'es') => (idioma === 'en' ? { aviso: AVISO_LICENCIA_EN, atribucion: ATRIBUCION_EN } : { aviso: AVISO_LICENCIA, atribucion: ATRIBUCION });

// Coste en créditos. MEDIDO con la API real el 22/12/2026 (cabecera `character-cost` de la respuesta, que coincide con
// lo que sube `character_count` en /v1/user/subscription), con eleven_text_to_sound_v2 y v3:
//   - duración fijada: 10 créditos por segundo (2 s → 20 créditos);
//   - duración automática: 50 créditos por sonido.
// La documentación (https://elevenlabs.io/docs/capabilities/sound-effects y /pricing, 21/12/2026) dice 40 por segundo y 200
// por generación: cobra 4 veces menos de lo que publica. Usamos lo medido para estimar y, al generar, devolvemos lo que
// diga la cabecera `character-cost` (`coste.creditosReales`), que es lo que cuenta.
// En dólares: la API de pago cuesta 0,12 $/min = 0,002 $/s (https://elevenlabs.io/pricing/api) → 0,0002 $ por crédito.
const CREDITOS_POR_SEGUNDO = 10;
const CREDITOS_DURACION_AUTO = 50;
const DOLARES_POR_CREDITO = 0.12 / 60 / CREDITOS_POR_SEGUNDO; // 0,002 $/s repartidos entre los créditos de un segundo

/**
 * Estimación de coste. ElevenLabs cobra en créditos de tu plan; el dólar es orientativo (precio de la API de pago).
 * @param {{ duracion?: number|null }} [opc]
 * @returns {{ creditos: number, dolares: number, aprox: boolean, nota: string }}
 */
export function estimarCoste({ duracion = null, idioma = 'es' } = {}) {
  const creditos = duracion == null ? CREDITOS_DURACION_AUTO : Math.ceil(normalizarDuracion(duracion) * CREDITOS_POR_SEGUNDO);
  return {
    creditos,
    dolares: redondear(creditos * DOLARES_POR_CREDITO, 4),
    aprox: true,
    nota: idioma === 'en'
      ? (duracion == null
        ? `Automatic duration: ${CREDITOS_DURACION_AUTO} credits per sound. A fixed duration is cheaper if it lasts under 5 s. If it is already cached, it costs nothing.`
        : `${CREDITOS_POR_SEGUNDO} credits per second. If it is already cached, it costs nothing.`)
      : (duracion == null
        ? `Duración automática: ${CREDITOS_DURACION_AUTO} créditos por sonido. Con la duración fijada sale más barato si dura menos de 5 s. Si ya está en la caché, no cuesta nada.`
        : `${CREDITOS_POR_SEGUNDO} créditos por segundo. Si ya está en la caché, no cuesta nada.`),
  };
}

function normalizarDuracion(d) {
  const n = Number(d);
  if (!Number.isFinite(n)) throw new ErrorProveedor('parametros', 'La duración tiene que ser un número de segundos (0,5 a 30).');
  return Math.min(30, Math.max(0.5, Math.round(n * 100) / 100));
}

/** Cuerpo exacto que se envía (también sirve de huella de caché). */
export function cuerpoSfx({ descripcion, duracion = null, loop = false, influencia = 0.3, modelo } = {}) {
  const text = String(descripcion ?? '').trim();
  if (!text) throw new ErrorProveedor('parametros', 'Describe el sonido (por ejemplo: "whoosh rápido de aire, corto").');
  if (text.length > 1000) throw new ErrorProveedor('parametros', 'La descripción es demasiado larga (máx. 1000 caracteres).');
  const inf = Number(influencia);
  if (!Number.isFinite(inf) || inf < 0 || inf > 1) throw new ErrorProveedor('parametros', 'La influencia del texto va de 0 a 1.');
  const model_id = modelo || ajustes('elevenlabs').modelo || MODELO_POR_DEFECTO;
  if (!MODELOS_SFX.includes(model_id)) throw new ErrorProveedor('parametros', `Modelo de ElevenLabs desconocido: ${model_id}`);
  return { text, duration_seconds: duracion == null ? null : normalizarDuracion(duracion), prompt_influence: inf, loop: !!loop, model_id };
}

const enCurso = new Map();

/** Carpeta de la caché (por si el panel quiere enseñarla o vaciarla). */
export const carpetaCache = () => join(reelkitHome(), 'cache', 'elevenlabs');

/**
 * Genera (o reutiliza de la caché) un efecto de sonido.
 * @param {{ descripcion: string, duracion?: number|null, loop?: boolean, influencia?: number, modelo?: string,
 *           signal?: AbortSignal, reintentos?: number, clave?: string, fetch?: Function }} opc
 * @returns {Promise<string>} ruta absoluta del .mp3
 */
export async function generarSfxIA(opc = {}) {
  return (await generarSfxIADetalle(opc)).ruta;
}

/** Igual que generarSfxIA, pero devuelve { ruta, deCache, coste, aviso, atribucion }. */
export async function generarSfxIADetalle(opc = {}) {
  const cuerpo = cuerpoSfx(opc);
  const id = huella({ ...cuerpo, output_format: FORMATO_SALIDA, simulado: esSimulado() });
  const ruta = enHome('cache', 'elevenlabs', `${id.slice(0, 32)}.mp3`);
  const coste = estimarCoste({ duracion: cuerpo.duration_seconds });
  const base = { aviso: AVISO_LICENCIA, atribucion: ATRIBUCION };
  if (existsSync(ruta) && statSync(ruta).size > 0) return { ruta, deCache: true, coste: { ...coste, creditos: 0, dolares: 0 }, ...base };
  if (enCurso.has(id)) { await enCurso.get(id); return { ruta, deCache: true, coste: { ...coste, creditos: 0, dolares: 0 }, ...base }; }

  let creditosReales = null;
  const trabajo = (async () => {
    const { audio, creditos } = await pedirSfx(cuerpo, opc);
    creditosReales = creditos;
    await escribirAtomico(ruta, audio);
  })();
  enCurso.set(id, trabajo);
  try { await trabajo; } finally { enCurso.delete(id); }
  return { ruta, deCache: false, coste: creditosReales == null ? coste : { ...coste, creditosReales, creditos: creditosReales, dolares: redondear(creditosReales * DOLARES_POR_CREDITO, 4), aprox: false }, ...base };
}

async function pedirSfx(cuerpo, opc) {
  const k = clave('elevenlabs', opc.clave);
  const reintentos = opc.reintentos ?? 3;
  const enviar = { ...cuerpo };
  if (enviar.duration_seconds == null) delete enviar.duration_seconds; // automática
  for (let intento = 0; ; intento++) {
    const r = await pedir(`${URL_SFX}?output_format=${FORMATO_SALIDA}`, {
      method: 'POST',
      headers: { 'xi-api-key': k, 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify(enviar),
      signal: opc.signal,
    }, opc);
    if (r.ok) {
      const buf = Buffer.from(await r.arrayBuffer());
      const tipo = r.headers.get('content-type') || '';
      if (!buf.length || tipo.includes('json')) throw new ErrorProveedor('servidor', 'ElevenLabs no ha devuelto audio.', { proveedor: 'elevenlabs' });
      // Lo que se ha cobrado de verdad (cabecera expuesta por ElevenLabs; p. ej. "20" para 2 s).
      const cc = Number(r.headers.get('character-cost'));
      return { audio: buf, creditos: Number.isFinite(cc) && r.headers.get('character-cost') !== null ? cc : null };
    }
    const err = await errorDeRespuesta(r, 'elevenlabs');
    // Solo se reintenta lo que no ha generado nada: límite (429) y caídas del servidor (5xx).
    if ((err.codigo === 'limite' || err.codigo === 'servidor') && intento < reintentos) {
      const ms = err.esperaSeg ? err.esperaSeg * 1000 : (opc.esperaBaseMs ?? 1500) * 2 ** intento;
      await esperar(Math.min(ms, 30000), opc.signal);
      continue;
    }
    throw err;
  }
}
