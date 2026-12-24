/**
 * GUSTOS — las preferencias de la bienvenida del panel (config.json → gustos) traducidas a ajustes del motor:
 *
 *   ritmo: 'tranquilo' | 'medio' | 'rapido'   → cortes de silencio (cortes.mjs, preparar.mjs) y densidad de efectos (plan.mjs)
 *   musica: { activa, genero }                 → música del plan: genero 'estilo' (o null) = la de cada estilo;
 *                                                 otro género = ese en los tres estilos
 *   subtitulos: { tamano: 'pequeno' | 'mediano' | 'grande' } → plan.subtitulos.escala
 *
 * "medio", la música por defecto del estilo y "mediano" dejan todo exactamente como sin gustos.
 * Después, una orden ("pon música lo-fi", "subtítulos más grandes") manda sobre lo que se eligió aquí.
 */
import { r3 } from './util.mjs';

export const RITMOS = ['tranquilo', 'medio', 'rapido'];
export const ESCALA_TAMANO = { pequeno: 0.85, mediano: 1, grande: 1.18 };
/** Límites de plan.subtitulos.escala (los mismos para las órdenes y para los dos renderizadores). */
export const ESCALA_MIN = 0.6, ESCALA_MAX = 1.6;

// Nombres de género que usan el panel y las órdenes → géneros que tiene sonido/musica.mjs.
const ALIAS_MUSICA = {
  electronica: 'house-suave', electronic: 'house-suave', house: 'house-suave', pop: 'house-suave', funk: 'house-suave',
  hiphop: 'lofi', 'hip-hop': 'lofi', 'lo-fi': 'lofi', piano: 'lofi',
  ambiente: 'ambient', acustica: 'acustico', acoustic: 'acustico',
};
/** Valor de gustos.musica.genero que deja a cada estilo con su propia música (el de por defecto). */
export const GENERO_ESTILO = 'estilo';

/** Género de música real a partir del nombre que llega (alias incluidos). 'ninguna' se queda tal cual. */
export const generoMusica = (g) => (typeof g === 'string' && g ? ALIAS_MUSICA[g] || g : g);

/** Gustos saneados (lo que no sea válido se ignora: cuenta como "sin gusto" y manda el estilo). */
export function normalizarGustos(g) {
  const o = g && typeof g === 'object' ? g : {};
  const ritmo = RITMOS.includes(o.ritmo) ? o.ritmo : 'medio';
  const m = o.musica && typeof o.musica === 'object' ? o.musica : {};
  // null = "según el estilo": crearPlan usa la música de cada estilo (como antes de los gustos).
  const genero = typeof m.genero === 'string' && m.genero !== GENERO_ESTILO && /^[a-z0-9-]{1,30}$/.test(m.genero) ? generoMusica(m.genero) : null;
  const tamano = Object.hasOwn(ESCALA_TAMANO, o.subtitulos?.tamano) ? o.subtitulos.tamano : 'mediano';
  return { ritmo, musica: { activa: m.activa !== false, genero }, subtitulos: { tamano, escala: ESCALA_TAMANO[tamano] } };
}

// Cuánto se estiran (tranquilo) o se aprietan (rápido) los cortes: pausa mínima que se quita y aire alrededor.
const FACTOR_CORTES = { tranquilo: { pausa: 1.6, aire: 1.5 }, rapido: { pausa: 0.75, aire: 0.75 } };

/** config.cortes ajustada al ritmo. 'medio' devuelve el mismo objeto (comportamiento de siempre). */
export function cortesConRitmo(cortes, ritmo) {
  const f = FACTOR_CORTES[ritmo];
  if (!f || !cortes) return cortes;
  const x = (v, k, def) => r3((Number.isFinite(v) ? v : def) * k);
  return {
    ...cortes,
    hueco_max: x(cortes.hueco_max, f.pausa, 0.28),
    silencio_min_seg: x(cortes.silencio_min_seg, f.pausa, 0.28),
    corte_antes: x(cortes.corte_antes, f.aire, 0.06),
    corte_despues: x(cortes.corte_despues, f.aire, 0.1),
    margen_antes: x(cortes.margen_antes, f.aire, 0.06),
    margen_despues: x(cortes.margen_despues, f.aire, 0.1),
  };
}

/**
 * Estilo (estilos/<id>.json) con la densidad de efectos del ritmo. 'medio' devuelve el mismo objeto.
 *  - tranquilo: la mitad de golpes y palabras gigantes, sin whip, menos efectos de sonido, escenas más espaciadas,
 *    menos cortes de encuadre y zooms más suaves;
 *  - rapido: cambios de encuadre más seguidos (también en los estilos de zoom por frase), más golpes (en los que no
 *    tienen, un par suaves), una palabra gigante y un whip más donde ya los hay, más sonidos y escenas más seguidas.
 */
export function estiloConRitmo(E, ritmo) {
  if (!E || (ritmo !== 'tranquilo' && ritmo !== 'rapido')) return E;
  const e = structuredClone(E);
  const z = e.zoom || {}, pu = e.punch || {}, pg = e.palabraGigante || {}, wh = e.whip || {}, esc = e.escenas || {}, sfx = e.sfx || {};
  if (ritmo === 'tranquilo') {
    if (z.cada === 'grupo') z.minimo = r3((z.minimo ?? 1.1) * 1.6);
    if (z.escala > 1) z.escala = r3(1 + (z.escala - 1) * 0.7); // encuadres más suaves
    if (pu.max) pu.max = Math.floor(pu.max / 2);
    if (pg.max) pg.max = Math.floor(pg.max / 2);
    if (wh.max) wh.max = 0;
    if (esc.cada > 0) { esc.cada = r3(esc.cada * 1.5); esc.max = Math.max(1, Math.ceil((esc.max ?? 4) * 0.75)); }
    if (sfx.momentos) sfx.momentos = Math.round(sfx.momentos * 0.6);
  } else {
    if (z.escala > 1) {
      if (z.cada === 'grupo') z.minimo = r3((z.minimo ?? 1.1) * 0.75);
      else { z.cada = 'grupo'; z.minimo = 1.6; }
    }
    if (pu.max) { pu.max += 2; pu.separacion = r3((pu.separacion ?? 4) * 0.75); } else Object.assign(pu, { max: 2, escala: 1.1, separacion: 5 });
    if (pg.max) pg.max += 1;
    if (wh.max) wh.max += 1;
    if (esc.cada > 0) { esc.cada = r3(esc.cada * 0.7); esc.max = (esc.max ?? 4) + 1; }
    if (sfx.momentos) sfx.momentos = Math.ceil(sfx.momentos * 1.4);
  }
  Object.assign(e, { zoom: z, punch: pu, palabraGigante: pg, whip: wh, escenas: esc, sfx });
  return e;
}

/** Resumen en español para el registro: "ritmo tranquilo (pausas de más de 0,45 s), música lofi, subtítulos ×1,18". */
export function resumenGustos(g, cortes) {
  const n = normalizarGustos(g);
  const coma = (x) => String(x).replace('.', ',');
  const partes = [`ritmo ${n.ritmo}${cortes?.hueco_max ? ` (pausas de más de ${coma(cortes.hueco_max)} s)` : ''}`];
  partes.push(!n.musica.activa ? 'sin música' : n.musica.genero ? `música ${n.musica.genero}` : 'música del estilo');
  partes.push(`subtítulos ×${coma(n.subtitulos.escala)}`);
  return partes.join(', ');
}
