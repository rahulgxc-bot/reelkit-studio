// Receta: casting de caras (sin foto de referencia).
//
// Para inventar a un protagonista que no existe: se generan 6-8 caras con EXACTAMENTE el mismo prompt de cámara,
// tono y luz (así se comparan entre sí) y solo cambia la persona. Cada cara es "8/10 para su edad" (atractiva pero
// normal, nada de modelo de revista) y lleva 1-2 imperfecciones reales. Luego eliges una y haces su hoja de personaje.
//
// construir() devuelve `prompt` (la primera cara) y `variantes` (todas): el panel lanza una tarea por variante.

import { CAMARAS, CIERRE_FOTO, LUCES, TONOS, coste, elegir, limpiar, rellenar, tieneProhibidas, traductor } from './_util.mjs';

const IMPERFECCIONES = [
  'a small scar on the chin', 'slightly uneven eyebrows', 'a few acne marks on the cheeks', 'a chipped front tooth',
  'dark circles under the eyes', 'a mole near the nose', 'slightly crooked nose', 'chapped lips', 'freckles only on one side',
  'a receding hairline at the temples', 'stubble with patchy spots', 'a faint birthmark on the neck', 'visible veins on the temples',
  'one ear sticking out a little more', 'a small cold sore scar on the lip', 'flyaway frizzy hairs',
];
const RASGOS = [
  'round face, short dark hair', 'long face, wavy light-brown hair', 'square jaw, buzz cut', 'soft features, shoulder-length straight hair',
  'high cheekbones, curly hair tied back', 'wide face, thick eyebrows, short messy hair', 'narrow face, glasses with thin frames',
  'strong nose, hair parted on the side',
];

const campos = [
  { k: 'quien', etiqueta: 'Quién (edad, género, origen)', tipo: 'texto', obligatorio: true, ayuda: 'Ej.: a Spanish woman around 35' },
  { k: 'ropa', etiqueta: 'Ropa', tipo: 'texto', def: 'a plain everyday t-shirt' },
  { k: 'cuantas', etiqueta: 'Cuántas caras', tipo: 'num', min: 6, max: 8, def: 6 },
  { k: 'camara', etiqueta: 'Cámara', tipo: 'select', ops: Object.keys(CAMARAS), def: 'compacta' },
  { k: 'luz', etiqueta: 'Luz', tipo: 'select', ops: Object.keys(LUCES), def: 'ventana' },
  { k: 'semilla', etiqueta: 'Semilla (para repetir el mismo casting)', tipo: 'num', min: 0, max: 1e9, def: 1 },
  { k: 'modelo', etiqueta: 'Modelo', tipo: 'select', ops: ['nano-banana-pro', 'seedream-5.5'], def: 'seedream-5.5' },
];

export default {
  id: 'casting-caras',
  nombre: 'Casting de caras',
  descripcion: '6-8 caras inventadas con la misma cámara y luz para elegir protagonista. Realistas: "8/10 para su edad" y con imperfecciones.',
  autor: 'ReelKit',
  tipo: 'imagen',
  campos,
  construir(valores, { idioma = 'es' } = {}) {
    const T = traductor(idioma);
    const v = rellenar(campos, valores);
    const quien = limpiar(v.quien);
    const ropa = limpiar(v.ropa);
    const avisos = [];
    if (quien.quitadas.length || ropa.quitadas.length) avisos.push(T('He quitado palabras que dan aspecto de IA.', 'I removed words that make it look AI-generated.'));
    // Mismo bloque de cámara para todas: es lo que permite comparar.
    const fijo = [
      'Plain head-and-shoulders portrait, facing the camera, neutral expression, plain light wall behind.',
      `Camera: ${CAMARAS[v.camara]}.`,
      `Tone: ${TONOS.neutro}.`,
      `Light: ${LUCES[v.luz]}.`,
      CIERRE_FOTO,
    ].join('\n');
    const variantes = Array.from({ length: v.cuantas }, (_, i) => {
      const imp1 = elegir(IMPERFECCIONES, v.semilla, i * 2);
      let imp2 = elegir(IMPERFECCIONES, v.semilla, i * 2 + 1);
      const dos = i % 2 === 0;
      if (imp2 === imp1) imp2 = IMPERFECCIONES[(IMPERFECCIONES.indexOf(imp1) + 1) % IMPERFECCIONES.length];
      const rasgo = RASGOS[(i + Number(v.semilla)) % RASGOS.length];
      const persona = `${quien.texto}, ${rasgo}, wearing ${ropa.texto}. An 8/10 for their age: attractive in an ordinary way, not a model. Real imperfections: ${dos ? `${imp1} and ${imp2}` : imp1}.`;
      return `${persona}\n${fijo}`;
    });
    if (variantes.some((p) => tieneProhibidas(p))) throw new Error(T('Palabra prohibida en el casting (revisa la receta).', 'Banned word in the casting (check the recipe).'));
    const parametros = { size: '3:4', resolution: v.modelo === 'seedream-5.5' ? '1.5K' : '1K' };
    const una = coste(v.modelo, parametros);
    return {
      prompt: variantes[0], variantes, modeloRecomendado: v.modelo, parametros,
      costeAprox: una == null ? null : Math.round(una * variantes.length * 10000) / 10000, avisos,
    };
  },
};
