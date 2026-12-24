/**
 * LÍNEA DE TIEMPO — los tramos del plan son trozos del base.mp4 que se quedan; los eventos van en tiempo del vídeo
 * FINAL (después de los tramos). Aquí está la traducción entre los dos y los cortes.
 */
import { r3 } from './util.mjs';

export const duracionDe = (tramos) => r3(tramos.reduce((s, t) => s + (t.hasta - t.desde), 0));

/** segundo del base → segundo del final (null si ese trozo se quitó) */
export function baseAFinal(tramos, b) {
  let acc = 0;
  for (const t of tramos) {
    if (b >= t.desde - 1e-6 && b <= t.hasta + 1e-6) return acc + Math.min(Math.max(b, t.desde), t.hasta) - t.desde;
    acc += t.hasta - t.desde;
  }
  return null;
}

/** segundo del final → segundo del base */
export function finalABase(tramos, f) {
  let acc = 0;
  for (const t of tramos) {
    const d = t.hasta - t.desde;
    if (f <= acc + d + 1e-6) return t.desde + Math.max(0, f - acc);
    acc += d;
  }
  const u = tramos.at(-1);
  return u ? u.hasta : 0;
}

/** Palabras (tiempo del base) → palabras del vídeo final. Las que caen en un trozo quitado desaparecen. */
export function palabrasFinales(palabras, tramos) {
  const out = [];
  for (const w of palabras) {
    const medio = (w.inicio + w.fin) / 2;
    const tr = tramos.find((t) => medio >= t.desde && medio <= t.hasta);
    if (!tr) continue;
    const a = baseAFinal(tramos, Math.max(w.inicio, tr.desde)), b = baseAFinal(tramos, Math.min(w.fin, tr.hasta));
    out.push({ ...w, inicio: r3(a), fin: r3(Math.max(a + 0.04, b)) });
  }
  return out;
}

/**
 * Quita [desde, hasta) del vídeo final: parte los tramos y mueve los eventos.
 * Los eventos que empiezan dentro de lo cortado se quitan; los de después se adelantan.
 * Devuelve { tramos, eventos, quitados }.
 */
export function cortar(tramos, eventos, desde, hasta) {
  const D = duracionDe(tramos);
  desde = Math.max(0, Math.min(desde, D));
  hasta = Math.max(desde, Math.min(hasta, D));
  const len = hasta - desde;
  if (len <= 0) return { tramos, eventos, quitados: [] };
  const nuevos = [];
  let acc = 0;
  for (const t of tramos) {
    const d = t.hasta - t.desde, f0 = acc, f1 = acc + d;
    acc = f1;
    if (f1 <= desde || f0 >= hasta) { nuevos.push({ ...t }); continue; }
    if (f0 < desde) nuevos.push({ desde: t.desde, hasta: r3(t.desde + (desde - f0)) });
    if (f1 > hasta) nuevos.push({ desde: r3(t.desde + (hasta - f0)), hasta: t.hasta });
  }
  const quitados = [];
  const evs = [];
  for (const e of eventos) {
    if (e.t >= desde && e.t < hasta) { quitados.push(e); continue; }
    if (e.t >= hasta) evs.push({ ...e, t: r3(e.t - len) });
    else {
      // empieza antes del corte: si se metía dentro, se acorta
      const fin = e.t + (e.dur || 0);
      evs.push(fin > desde && e.dur ? { ...e, dur: r3(Math.max(0.1, fin > hasta ? e.dur - len : desde - e.t)) } : { ...e });
    }
  }
  return { tramos: nuevos.filter((t) => t.hasta - t.desde > 0.01), eventos: evs, quitados };
}

/** Frases a partir de las palabras: punto, interrogación o pausa larga. */
export function frasesDe(palabras, pausa = 0.6) {
  const out = [];
  let cur = [];
  palabras.forEach((w, i) => {
    cur.push(w);
    const sig = palabras[i + 1];
    if (/[.?!…]$/.test(w.texto) || !sig || sig.inicio - w.fin > pausa) { out.push(cur); cur = []; }
  });
  return out.map((ws) => ({ palabras: ws, texto: ws.map((w) => w.texto).join(' '), inicio: ws[0].inicio, fin: ws.at(-1).fin }));
}
