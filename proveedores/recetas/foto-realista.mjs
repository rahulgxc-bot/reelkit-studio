// Receta: foto realista (que no parezca IA).
//
// Orden CTLT, siempre en este orden:
//   C = Cámara real CON sus defectos (ruido, foco que falla, aberraciones…)
//   T = Tono (balance de blancos "de cámara", sin etalonar)
//   L = Luz que NO favorece (flash directo, fluorescente, farola…)
//   T = Textura: 2 a 4 detalles reales (poros, pelusas, huellas…)
// Nunca: beautiful, stunning, cinematic, 8K, photorealistic (estética de IA) ni "smartphone photo" (dibuja la interfaz del móvil).
// Cierre fijo: "No retouching, no beauty lighting, no camera interface, no on-screen text, no watermark."
//
// Para crear tu propia receta: copia este archivo, cambia id/nombre/campos y la función construir().

import { CAMARAS, CIERRE_FOTO, LUCES, TEXTURAS_POR_DEFECTO, TONOS, coste, limpiar, lista, rellenar, tieneProhibidas, traductor } from './_util.mjs';

const campos = [
  { k: 'sujeto', etiqueta: 'Quién o qué sale', tipo: 'texto', obligatorio: true, ayuda: 'Ej.: a man in his 40s fixing a bike chain' },
  { k: 'lugar', etiqueta: 'Dónde', tipo: 'texto', def: '', ayuda: 'Ej.: in a cramped garage' },
  { k: 'camara', etiqueta: 'Cámara', tipo: 'select', ops: Object.keys(CAMARAS), def: 'compacta' },
  { k: 'tono', etiqueta: 'Tono', tipo: 'select', ops: Object.keys(TONOS), def: 'neutro' },
  { k: 'luz', etiqueta: 'Luz (que no favorece)', tipo: 'select', ops: Object.keys(LUCES), def: 'flash' },
  { k: 'textura', etiqueta: 'Textura: 2-4 detalles reales', tipo: 'texto', def: '', ayuda: 'Separados por comas. Ej.: grease on the fingers, frayed sleeve cuff' },
  { k: 'formato', etiqueta: 'Formato', tipo: 'select', ops: ['9:16', '4:5', '1:1', '16:9'], def: '9:16' },
  { k: 'modelo', etiqueta: 'Modelo', tipo: 'select', ops: ['nano-banana-pro', 'seedream-5.5', 'gpt-image'], def: 'nano-banana-pro' },
];

export default {
  id: 'foto-realista',
  nombre: 'Foto realista',
  descripcion: 'Una foto que parece hecha por una persona con una cámara de verdad: Cámara, Tono, Luz y Textura (CTLT).',
  autor: 'ReelKit',
  tipo: 'imagen',
  campos,
  construir(valores, { idioma = 'es' } = {}) {
    const T = traductor(idioma);
    const v = rellenar(campos, valores);
    const avisos = [];
    const sujeto = limpiar(v.sujeto);
    const lugar = limpiar(v.lugar);
    let detalles = lista(limpiar(v.textura).texto);
    const quitadas = [...sujeto.quitadas, ...lugar.quitadas];
    if (quitadas.length) avisos.push(`${T('He quitado palabras que dan aspecto de IA', 'I removed words that make it look AI-generated')}: ${[...new Set(quitadas)].join(', ')}.`);
    if (!sujeto.texto) throw Object.assign(new Error(T('Falta "Quién o qué sale".', 'Missing "Who or what is in it".')), { campo: 'sujeto', idioma });
    if (detalles.length > 4) { avisos.push(T('Textura: me quedo con 4 detalles (con más, el modelo los ignora).', 'Texture: I kept 4 details (with more, the model ignores them).')); detalles = detalles.slice(0, 4); }
    for (let i = 0; detalles.length < 2; i++) detalles.push(TEXTURAS_POR_DEFECTO[i]);

    const prompt = [
      `${sujeto.texto}${lugar.texto ? `, ${lugar.texto}` : ''}.`,
      `Camera: ${CAMARAS[v.camara]}.`,
      `Tone: ${TONOS[v.tono]}.`,
      `Light: ${LUCES[v.luz]}.`,
      `Texture: ${detalles.join('; ')}.`,
      CIERRE_FOTO,
    ].join('\n');
    if (tieneProhibidas(prompt)) throw new Error(T('El prompt ha quedado con una palabra prohibida (revisa la receta).', 'The prompt ended up with a banned word (check the recipe).'));

    const parametros = v.modelo === 'gpt-image' ? { size: v.formato, resolution: '2k' } : { size: v.formato, resolution: '2K' };
    return { prompt, modeloRecomendado: v.modelo, parametros, costeAprox: coste(v.modelo, parametros), avisos };
  },
};
