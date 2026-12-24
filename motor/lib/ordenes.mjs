/**
 * ÓRDENES — aplica una orden del contrato (zoom, cortar, volumen, efecto, sfx, subtitulos, escena, quitar, musica)
 * sobre un plan y devuelve el plan nuevo y una descripción del cambio en español. No toca disco (eso es index.mjs).
 */
import { existsSync } from 'node:fs';
import { r3, clamp, probe } from './util.mjs';
import { cargarEfectos, paramsDe, ID_SEGURO, textoSeguro } from './catalogo.mjs';
import { cortar, duracionDe } from './linea.mjs';
import { ESCALA_MIN, ESCALA_MAX } from './gustos.mjs';

const seg = (x) => `${String(r3(x)).replace('.', ',')} s`;
const num = (x, nombre) => { const n = Number(x); if (!Number.isFinite(n)) throw new Error(`Falta "${nombre}" o no es un número`); return n; };

// Las órdenes llegan del panel y de Claude por MCP (que puede traer texto ajeno): todo lo que va al plan se valida,
// porque acaba en el HTML que renderiza Chrome y en filtros de ffmpeg.
const idSeguro = (v, nombre) => { const s = String(v ?? ''); if (!ID_SEGURO.test(s)) throw new Error(`"${nombre}" no válido: ${textoSeguro(s, 40)}`); return s; };
const numEn = (v, def, min, max) => { const n = Number(v); return Number.isFinite(n) ? clamp(n, min, max) : def; };
const MODOS_ESCENA = ['tarjeta', 'fondo', 'completa'];
const EXT_BROLL = /\.(mp4|mov|m4v|webm|mkv|avi|png|jpe?g|webp|gif)$/i;

/** params de una escena: solo lo conocido, validado. params.params (los de la escena) → números, booleanos o texto saneado. */
function paramsEscena(p) {
  const out = { modo: 'tarjeta', estilo: 'plano', semilla: 1 };
  out.escena = idSeguro(p.escena, 'escena');
  if (p.estilo !== undefined) out.estilo = idSeguro(p.estilo, 'estilo');
  if (p.modo !== undefined) { if (!MODOS_ESCENA.includes(p.modo)) throw new Error(`modo de escena: ${MODOS_ESCENA.join(', ')}`); out.modo = p.modo; }
  if (p.semilla !== undefined) out.semilla = Math.round(numEn(p.semilla, 1, 0, 1e6));
  if (p.params && typeof p.params === 'object') {
    out.params = {};
    for (const [k, v] of Object.entries(p.params).slice(0, 30)) {
      if (!/^[a-z0-9_]{1,30}$/i.test(k)) continue;
      if (typeof v === 'number' && Number.isFinite(v)) out.params[k] = v;
      else if (typeof v === 'boolean') out.params[k] = v;
      else if (typeof v === 'string') out.params[k] = textoSeguro(v, 200);
      else if (Array.isArray(v)) out.params[k] = v.slice(0, 20).map((x) => (typeof x === 'number' && Number.isFinite(x) ? x : textoSeguro(x, 80)));
    }
  }
  return out;
}

function nuevoId(plan) {
  const max = (plan.eventos || []).reduce((m, e) => Math.max(m, Number(String(e.id).replace(/\D/g, '')) || 0), 0);
  return `e${max + 1}`;
}

function insertar(plan, ev) {
  const e = { id: nuevoId(plan), ...ev };
  plan.eventos = [...(plan.eventos || []), e].sort((a, b) => a.t - b.t);
  return e;
}

/**
 * @returns {Promise<{ plan, cambio: { tipo, descripcion, ids? } }>}
 */
/**
 * Lleva un instante de corte (tiempo final) al borde más cercano de la palabra que esté sonando, para no cortar a
 * mitad de palabra. Solo se mueve si cae DENTRO de una palabra; en un hueco se queda donde está.
 */
export function ajustarAPalabras(t, palabras = []) {
  const w = palabras.find((x) => t > x.inicio + 0.01 && t < x.fin - 0.01);
  if (!w) return t;
  return t - w.inicio <= w.fin - t ? w.inicio : w.fin;
}

/** @param {object} [ctx]  { palabras } en tiempo del vídeo FINAL (para que los cortes no partan palabras) */
export async function aplicar(planOriginal, orden, ctx = {}) {
  if (!orden || typeof orden !== 'object' || !orden.tipo) throw new Error('Orden sin "tipo"');
  const plan = structuredClone(planOriginal);
  plan.eventos = plan.eventos || [];
  plan.audio = plan.audio || { musica: {}, voz: { ganancia: 0 }, sfx: { ganancia: 0 }, ajustes: [] };
  plan.audio.ajustes = plan.audio.ajustes || [];
  const D = plan.duracion;
  const enRango = (t) => clamp(t, 0, Math.max(0, D - 0.05));
  const efectos = await cargarEfectos();

  switch (orden.tipo) {
    case 'zoom': {
      const t = enRango(num(orden.t, 't'));
      const dur = r3(clamp(numEn(orden.dur, 0.6, 0.1, 60), 0.1, Math.max(0.1, D - t)));
      const params = paramsDe(efectos.zoom, orden.params || {});
      const e = insertar(plan, { t: r3(t), dur, tipo: 'zoom', params });
      return { plan, cambio: { tipo: 'zoom', descripcion: `Zoom ×${params.escala} en el ${seg(t)} (${seg(dur)})`, ids: [e.id] } };
    }
    case 'cortar': {
      const a0 = num(orden.desde, 'desde'), b0 = num(orden.hasta, 'hasta');
      if (!(b0 > a0)) throw new Error('"hasta" tiene que ser mayor que "desde"');
      // no partir palabras (salvo que la orden lo pida con exacto: true)
      let a = a0, b = b0;
      if (!orden.exacto && ctx.palabras?.length) {
        a = r3(ajustarAPalabras(a0, ctx.palabras)); b = r3(ajustarAPalabras(b0, ctx.palabras));
        if (!(b > a)) { a = a0; b = b0; }
      }
      const ajustado = a !== a0 || b !== b0;
      const r = cortar(plan.tramos, plan.eventos, a, b);
      plan.tramos = r.tramos;
      plan.eventos = r.eventos;
      plan.duracion = duracionDe(plan.tramos);
      // los ajustes de volumen por tramos también se mueven
      plan.audio.ajustes = plan.audio.ajustes.flatMap((x) => {
        const len = Math.min(b, D) - a;
        const d = x.desde ?? 0, h = x.hasta ?? D;
        if (d >= a && h <= b) return [];
        const mv = (t) => (t >= b ? t - len : t >= a ? a : t);
        return [{ ...x, desde: r3(mv(d)), hasta: r3(mv(h)) }];
      });
      return { plan, cambio: { tipo: 'cortar', descripcion: `Cortado del ${seg(a)} al ${seg(Math.min(b, D))} (${seg(Math.min(b, D) - a)} menos${ajustado ? ', ajustado para no partir palabras' : ''}${r.quitados.length ? `, ${r.quitados.length} efecto(s) quitados` : ''})`, ids: r.quitados.map((e) => e.id), ...(ajustado ? { desde: a, hasta: b } : {}) } };
    }
    case 'volumen': {
      const pista = orden.pista || 'musica';
      if (!['musica', 'voz', 'sfx'].includes(pista)) throw new Error('pista: musica, voz o sfx');
      const db = r3(clamp(num(orden.db, 'db'), -40, 40));
      if (orden.desde !== undefined || orden.hasta !== undefined) {
        const desde = r3(enRango(numEn(orden.desde, 0, 0, D))), hasta = r3(clamp(numEn(orden.hasta, D, 0, D), desde, D));
        plan.audio.ajustes.push({ pista, db, desde, hasta });
        return { plan, cambio: { tipo: 'volumen', descripcion: `${pista === 'musica' ? 'Música' : pista === 'voz' ? 'Voz' : 'Efectos'} ${db > 0 ? '+' : ''}${db} dB del ${seg(desde)} al ${seg(hasta)}` } };
      }
      if (pista === 'musica') { plan.audio.musica = plan.audio.musica || {}; plan.audio.musica.volumenDb = r3(clamp((plan.audio.musica.volumenDb ?? -17.5) + db, -40, -6)); }
      else { plan.audio[pista] = plan.audio[pista] || {}; plan.audio[pista].ganancia = r3(clamp((plan.audio[pista].ganancia ?? 0) + db, -30, 12)); }
      return { plan, cambio: { tipo: 'volumen', descripcion: `${pista === 'musica' ? 'Música' : pista === 'voz' ? 'Voz' : 'Efectos'} ${db > 0 ? 'sube' : 'baja'} ${Math.abs(db)} dB` } };
    }
    case 'efecto': {
      const nombre = orden.nombre || orden.params?.nombre;
      const ef = efectos[nombre];
      if (!ef) throw new Error(`No existe el efecto "${nombre}". Hay: ${Object.keys(efectos).join(', ')}`);
      const t = enRango(num(orden.t, 't'));
      const dur = r3(clamp(numEn(orden.dur, ef.durPorDefecto ?? 0.6, 0.05, 60), 0.05, Math.max(0.05, D - t)));
      const e = insertar(plan, { t: r3(t), dur, tipo: ef.id, params: paramsDe(ef, orden.params || {}) });
      const ids = [e.id];
      if (ef.sonido && orden.sonido !== false) {
        const s = insertar(plan, { t: r3(t), dur: 0.4, tipo: 'sfx', params: { sonido: ef.sonido, volumen: 0.3 }, vinculado: e.id });
        ids.push(s.id);
      }
      return { plan, cambio: { tipo: 'efecto', descripcion: `${ef.nombre} en el ${seg(t)}`, ids } };
    }
    case 'sfx': {
      const t = enRango(num(orden.t, 't'));
      const sonido = idSeguro(orden.sonido || orden.params?.sonido || 'pop', 'sonido');
      // ia: descripción para generarlo con IA (ElevenLabs, si hay clave); si no hay, suena el sintetizado "sonido"
      const ia = textoSeguro(orden.ia ?? orden.params?.ia ?? '', 300).trim() || undefined;
      const dur = ia ? r3(numEn(orden.dur ?? orden.params?.dur, 1.5, 0.5, 22)) : 0.4;
      const e = insertar(plan, { t: r3(t), dur, tipo: 'sfx', params: { sonido, volumen: r3(numEn(orden.volumen ?? orden.params?.volumen, 0.3, 0, 2)), ...(ia ? { ia } : {}) } });
      return { plan, cambio: { tipo: 'sfx', descripcion: ia ? `Sonido con IA ("${ia.slice(0, 40)}") en el ${seg(t)}` : `Sonido "${sonido}" en el ${seg(t)}`, ids: [e.id] } };
    }
    case 'broll': {
      // { tipo:'broll', t, dur?, archivo, modo?: 'tarjeta'|'completa', desde? } — vídeo sin audio dentro del reel
      const t = enRango(num(orden.t, 't'));
      const archivo = orden.archivo || orden.params?.archivo;
      if (!archivo || typeof archivo !== 'string' || !existsSync(archivo)) throw new Error(`No existe el vídeo del b-roll: ${archivo ? textoSeguro(archivo, 200) : '(falta "archivo")'}`);
      if (!EXT_BROLL.test(archivo)) throw new Error('El b-roll tiene que ser un vídeo o una imagen (mp4, mov, webm, png, jpg…)');
      let durVideo = 4;
      try { durVideo = probe(archivo).duracion || 4; } catch { /* imagen o vídeo raro: 4 s */ }
      const desde = numEn(orden.desde ?? orden.params?.desde, 0, 0, 36000);
      const dur = r3(clamp(numEn(orden.dur ?? orden.params?.dur, Math.min(5, durVideo - desde), 0.3, 600), 0.3, Math.max(0.3, D - t)));
      const modo = (orden.modo || orden.params?.modo) === 'completa' ? 'completa' : 'tarjeta';
      const e = insertar(plan, { t: r3(t), dur, tipo: 'broll', params: { archivo, modo, desde } });
      return { plan, cambio: { tipo: 'broll', descripcion: `Vídeo ${modo === 'completa' ? 'a pantalla completa' : 'en tarjeta'} del ${seg(t)} al ${seg(t + dur)}`, ids: [e.id] } };
    }
    case 'subtitulos': {
      const p = orden.params || {};
      const nuevo = { ...plan.subtitulos };
      if (p.estilo !== undefined) nuevo.estilo = idSeguro(p.estilo, 'estilo de subtítulos');
      if (p.posicionY !== undefined) {
        const y = Number(p.posicionY);
        if (!Number.isFinite(y)) throw new Error('posicionY tiene que ser un número (0,1-0,92)');
        nuevo.posicionY = r3(clamp(y, 0.1, 0.92));
      }
      if (p.claves !== undefined) {
        if (!Array.isArray(p.claves)) throw new Error('claves tiene que ser una lista de palabras');
        nuevo.claves = p.claves.slice(0, 100).map((c) => textoSeguro(c, 50).trim()).filter(Boolean);
      }
      // tamaño: escala = el tamaño nuevo (el intérprete ya la calcula sobre la actual: actual × 1,15 o ÷ 1,15);
      // factor = relativo a la actual. Siempre entre ESCALA_MIN y ESCALA_MAX (los dos renderizadores lo respetan).
      const escala0 = clamp(Number(plan.subtitulos?.escala) || 1, ESCALA_MIN, ESCALA_MAX);
      if (p.escala !== undefined || p.factor !== undefined) {
        const k = p.escala !== undefined ? Number(p.escala) : escala0 * Number(p.factor);
        if (!Number.isFinite(k) || k <= 0) throw new Error(`${p.escala !== undefined ? 'escala' : 'factor'} tiene que ser un número mayor que 0 (escala de ${ESCALA_MIN} a ${ESCALA_MAX})`);
        nuevo.escala = r3(clamp(k, ESCALA_MIN, ESCALA_MAX));
      }
      if (p.visibles !== undefined) nuevo.visibles = !(p.visibles === false || p.visibles === 'false' || p.visibles === 0);
      plan.subtitulos = nuevo;
      const partes = [];
      if (p.visibles !== undefined) partes.push(nuevo.visibles ? 'visibles' : 'ocultos');
      if (nuevo.escala !== undefined && (p.escala !== undefined || p.factor !== undefined)) {
        const x = `×${String(nuevo.escala).replace('.', ',')}`;
        if (nuevo.escala > escala0) partes.push(`más grandes (${x})`);
        else if (nuevo.escala < escala0) partes.push(`más pequeños (${x})`);
        else partes.push(`ya están al tamaño ${nuevo.escala >= ESCALA_MAX ? 'máximo' : nuevo.escala <= ESCALA_MIN ? 'mínimo' : 'pedido'} (${x})`);
      }
      if (p.estilo) partes.push(`estilo ${nuevo.estilo}`);
      if (p.posicionY !== undefined) partes.push(`al ${Math.round(nuevo.posicionY * 100)} % de alto`);
      if (p.claves) partes.push(`${nuevo.claves.length} palabras clave`);
      return { plan, cambio: { tipo: 'subtitulos', descripcion: `Subtítulos: ${partes.join(', ') || 'cambiados'}` } };
    }
    case 'escena': {
      const t = enRango(num(orden.t, 't'));
      const dur = r3(clamp(numEn(orden.dur, 3.5, 0.5, 120), 0.5, Math.max(0.5, D - t)));
      const p0 = orden.params || {};
      if (!p0.escena) throw new Error('Falta params.escena');
      const p = paramsEscena(p0);
      // la tarjeta va arriba (y≈0,08-0,55): si la cara está ahí la taparía mientras habla → pantalla completa + cara en círculo
      let movida = false;
      if (p.modo === 'tarjeta' && !orden.forzarModo && ctx.cara && (ctx.cara.y ?? 0.4) < 0.6) { p.modo = 'completa'; movida = true; }
      const e = insertar(plan, { t: r3(t), dur, tipo: 'escena', params: p });
      const ids = [e.id];
      if (p.modo === 'completa') ids.push(insertar(plan, { t: r3(t), dur, tipo: 'circulo-cara', params: {}, vinculado: e.id }).id);
      return { plan, cambio: { tipo: 'escena', descripcion: `Escena "${p.escena}" (${movida ? 'pantalla completa con la cara en un círculo, para no taparla' : p.modo}) en el ${seg(t)}`, ids } };
    }
    case 'quitar': {
      let id = orden.id;
      if (id === 'ultimo' || id === 'último') {
        const vis = plan.eventos.filter((e) => e.tipo !== 'sfx' || !e.vinculado);
        id = vis.reduce((m, e) => (!m || Number(String(e.id).replace(/\D/g, '')) > Number(String(m.id).replace(/\D/g, '')) ? e : m), null)?.id;
      }
      const e = plan.eventos.find((x) => x.id === id);
      if (!e) throw new Error(`No hay ningún evento "${orden.id}"`);
      const fuera = new Set([id, ...plan.eventos.filter((x) => x.vinculado === id).map((x) => x.id)]);
      plan.eventos = plan.eventos.filter((x) => !fuera.has(x.id));
      return { plan, cambio: { tipo: 'quitar', descripcion: `Quitado ${e.tipo} del ${seg(e.t)}`, ids: [...fuera] } };
    }
    case 'musica': {
      const p = orden.params || {};
      const m = { ...plan.audio.musica };
      if (p.genero !== undefined) m.genero = idSeguro(p.genero, 'genero');
      // pedir un género vuelve a encender la música (aunque estuviera apagada en los gustos o por no haber voz)
      if (p.genero !== undefined && m.genero !== 'ninguna' && p.activa === undefined) delete m.activa;
      if (p.activa !== undefined) m.activa = p.activa !== false;
      if (p.volumenDb !== undefined) m.volumenDb = p.volumenDb === null ? null : r3(numEn(p.volumenDb, -17.5, -40, -6));
      if (p.bpm !== undefined) m.bpm = Math.round(numEn(p.bpm, 100, 50, 200));
      if (p.fundidoFinal !== undefined) m.fundidoFinal = r3(numEn(p.fundidoFinal, 1.5, 0, 10));
      if (p.semilla !== undefined) m.semilla = Math.round(numEn(p.semilla, 1, 0, 1e6));
      plan.audio.musica = m;
      if (m.genero === 'ninguna' || m.activa === false) return { plan, cambio: { tipo: 'musica', descripcion: 'Sin música' } };
      return { plan, cambio: { tipo: 'musica', descripcion: `Música: ${[p.genero !== undefined ? m.genero : null, p.volumenDb !== undefined ? `${m.volumenDb} dB` : null].filter(Boolean).join(', ') || 'cambiada'}` } };
    }
    default:
      throw new Error(`Tipo de orden desconocido: ${orden.tipo}`);
  }
}
