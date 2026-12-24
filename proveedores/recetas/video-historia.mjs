// Receta: vídeo con historia (Seedance 2.5 o MAGI-2 en modo referencias).
//
// Lo que funciona:
//  1. Primero UNA historia con principio, nudo y final. Después, los planos como trozos seguidos de esa historia
//     (no escenas sueltas).
//  2. El plano 1 empieza A MITAD de la acción (nada de "un hombre está de pie…").
//  3. Un verbo en cada corte: cada plano es algo que PASA.
//  4. Planos de 2 s o más (más cortos, el modelo los funde o los ignora).
//  5. Bloques con tiempo: "[00:00-00:02] Shot: ACCIÓN. lente, movimiento."
//  6. Prompt por bloques (Generation Goal, Reference Asset Roles, Subjects, Event Script, Camera and Sound,
//     Visual Style, Maintain Consistency) y como mucho unos 2.600 caracteres.
//  7. Aprueba las imágenes de referencia ANTES de pagar el vídeo, y en Seedance haz primero el borrador a 480p.
//
// Las referencias se nombran como las entiende cada modelo: Seedance usa @图片1, @图片2… (según su documentación);
// MAGI-2, "Image 1", "Image 2"… El orden es el de la lista de imágenes que adjuntas.

import { coste, lista, rellenar, traductor } from './_util.mjs';

export const MAX_CARACTERES = 2600;
const ESTILO_MOVIL = 'Consumer phone footage with auto everything: auto exposure hunting, auto white balance shifts, slight handheld shake, digital stabilisation wobble, compressed look. Not a film.';

const campos = [
  { k: 'principio', etiqueta: 'Principio de la historia', tipo: 'texto', obligatorio: true },
  { k: 'nudo', etiqueta: 'Nudo (qué se complica)', tipo: 'texto', obligatorio: true },
  { k: 'final', etiqueta: 'Final', tipo: 'texto', obligatorio: true },
  { k: 'personajes', etiqueta: 'Personajes (quién es quién)', tipo: 'texto', def: '' },
  { k: 'referencias', etiqueta: 'Qué es cada imagen adjunta, en orden', tipo: 'lista', def: [], ayuda: 'Una por línea. Ej.: hoja de personaje de Marta / la cocina' },
  { k: 'planos', etiqueta: 'Planos', tipo: 'planos', def: [], ayuda: 'Lista de { accion, lente, movimiento, dur }. Si la dejas vacía, uno por parte de la historia.' },
  { k: 'duracion', etiqueta: 'Duración total si no das planos (s)', tipo: 'num', min: 4, max: 30, def: 10 },
  { k: 'sonido', etiqueta: 'Sonido', tipo: 'texto', def: 'Natural ambient sound of the place, no music.' },
  { k: 'estilo', etiqueta: 'Estilo visual', tipo: 'texto', def: '' },
  { k: 'estiloMovil', etiqueta: 'Que parezca grabado con un móvil', tipo: 'bool', def: false },
  { k: 'formato', etiqueta: 'Formato', tipo: 'select', ops: ['9:16', '16:9', '1:1'], def: '9:16' },
  { k: 'modelo', etiqueta: 'Modelo', tipo: 'select', ops: ['seedance-2.5', 'magi-2'], def: 'seedance-2.5' },
  { k: 'borrador', etiqueta: 'Borrador 480p primero (Seedance)', tipo: 'bool', def: true },
];

const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const punto = (s) => { const t = String(s ?? '').trim(); return !t ? '' : /[.!?]$/.test(t) ? t : `${t}.`; };

/** Normaliza los planos: lista de objetos o texto "acción | lente | movimiento | dur" por línea. */
export function normalizarPlanos(planos) {
  const arr = Array.isArray(planos) ? planos : String(planos ?? '').split('\n').filter((l) => l.trim());
  return arr.map((p) => {
    if (typeof p === 'string') {
      const [accion, lente, movimiento, dur] = p.split('|').map((x) => x.trim());
      return { accion, lente, movimiento, dur: dur ? Number(String(dur).replace(',', '.').replace(/s$/i, '')) : undefined };
    }
    return { ...p };
  });
}

export default {
  id: 'video-historia',
  nombre: 'Vídeo con historia',
  descripcion: 'Un clip con principio, nudo y final, contado en planos seguidos con tiempos. Para Seedance 2.5 (con borrador barato) o MAGI-2.',
  autor: 'ReelKit',
  tipo: 'video',
  campos,
  construir(valores, { idioma = 'es' } = {}) {
    const T = traductor(idioma);
    const v = rellenar(campos, valores);
    const avisos = [];
    const seedance = v.modelo === 'seedance-2.5';
    const marca = (n) => (seedance ? `@图片${n}` : `Image ${n}`);

    // 1) Planos: los del usuario o uno por parte de la historia.
    let planos = normalizarPlanos(v.planos).filter((p) => p.accion && String(p.accion).trim());
    if (!planos.length) {
      const d = Math.max(2, Math.floor(v.duracion / 3));
      planos = [
        { accion: v.principio, lente: '35mm', movimiento: 'handheld, following the action', dur: d },
        { accion: v.nudo, lente: '50mm', movimiento: 'slow push in', dur: d },
        { accion: v.final, lente: '24mm', movimiento: 'static', dur: Math.max(2, v.duracion - 2 * d) },
      ];
      avisos.push(T('No has dado planos: he hecho uno por cada parte de la historia. Mejor si los escribes tú, con un verbo cada uno.', "You gave no shots: I made one for each part of the story. It's better if you write them, with one verb each."));
    }
    for (const [i, p] of planos.entries()) {
      let d = Number(p.dur);
      if (!Number.isFinite(d) || d <= 0) d = 2;
      if (d < 2) { avisos.push(T(`Plano ${i + 1}: lo subo a 2 s (más corto, el modelo lo ignora).`, `Shot ${i + 1}: raised to 2 s (any shorter and the model ignores it).`)); d = 2; }
      p.dur = Math.round(d);
      if (String(p.accion).trim().split(/\s+/).length < 3) avisos.push(T(`Plano ${i + 1}: describe qué PASA, con un verbo (ej.: "she slams the door").`, `Shot ${i + 1}: describe what HAPPENS, with a verb (e.g. "she slams the door").`));
    }
    let total = planos.reduce((s, p) => s + p.dur, 0);
    if (total > 30) throw Object.assign(new Error(T(`Los planos suman ${total} s y el máximo es 30 s.`, `The shots add up to ${total} s and the maximum is 30 s.`)), { campo: 'planos', idioma });
    if (total < 4) { planos[planos.length - 1].dur += 4 - total; total = 4; }

    // 2) Guion de eventos con tiempos (se arma dentro de bloques() para poder recortarlo si el prompt es largo).
    const guion = (corta) => {
      let t = 0;
      return planos.map((p, i) => {
        const linea = `[${mmss(t)}-${mmss(t + p.dur)}] Shot ${i + 1}: ${punto(corta(String(p.accion).trim(), 260))} ${[p.lente || '35mm', p.movimiento || 'handheld'].join(', ')}.`;
        t += p.dur;
        return linea;
      });
    };

    const refs = lista(v.referencias);
    const bloques = (recorte = 1) => {
      const corta = (s, max) => (s.length > max * recorte ? `${s.slice(0, Math.floor(max * recorte)).trim()}…` : s);
      return [
        `Generation Goal: one continuous ${total}-second story, ${v.formato} vertical video. Beginning: ${punto(corta(v.principio, 300))} Middle: ${punto(corta(v.nudo, 300))} End: ${punto(corta(v.final, 300))}`,
        refs.length ? `Reference Asset Roles: ${refs.map((r, i) => `${marca(i + 1)} = ${r}`).join('; ')}. Use each reference only for what it is.` : null,
        v.personajes ? `Subjects: ${punto(corta(v.personajes, 500))}` : null,
        `Event Script: the shots are consecutive pieces of the same story. Shot 1 starts in the middle of the action, already moving. Every cut happens on an action.\n${guion(corta).join('\n')}`,
        `Camera and Sound: real lenses as written, motivated camera moves only. Sound: ${punto(corta(v.sonido, 300))}`,
        `Visual Style: ${[v.estiloMovil ? ESTILO_MOVIL : '', corta(String(v.estilo || ''), 400)].filter(Boolean).join(' ') || 'natural, believable, nothing stylised.'}`,
        `Maintain Consistency: same faces, hair, clothes and props in every shot${refs.length ? ', exactly as in the references' : ''}. No on-screen text, no subtitles, no watermark.`,
      ].filter(Boolean).join('\n\n');
    };
    let prompt = bloques();
    for (const r of [0.7, 0.5, 0.35, 0.2, 0.1]) { if (prompt.length <= MAX_CARACTERES) break; prompt = bloques(r); }
    if (prompt.length > MAX_CARACTERES) avisos.push(T(`El prompt tiene ${prompt.length} caracteres (recomendado ≤ ${MAX_CARACTERES}). Acorta los planos.`, `The prompt is ${prompt.length} characters long (recommended ≤ ${MAX_CARACTERES}). Shorten the shots.`));

    const parametros = seedance
      ? { duration: total, resolution: v.borrador ? '480p' : '720p', size: v.formato, generate_audio: true, draft: !!v.borrador }
      : { duration: total, aspect_ratio: v.formato, generate_audio: true };
    let costeAprox = coste(v.modelo, parametros, { imagenes: refs.length });
    if (seedance && v.borrador) {
      const final = coste('seedance-2.5', { duration: total, resolution: '1080p' });
      avisos.push(T(`Borrador ≈ ${costeAprox} $. Si te gusta, el final a 1080p desde el borrador ≈ ${final} $.`, `Draft ≈ ${costeAprox} $. If you like it, the final 1080p version from the draft ≈ ${final} $.`));
    }
    return { prompt, modeloRecomendado: v.modelo, parametros, costeAprox, avisos, duracion: total };
  },
};
