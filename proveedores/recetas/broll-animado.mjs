// Receta: b-roll animado (plano de recurso).
//
// Dos pasos, y se aprueba el primero antes de pagar el segundo:
//   1. Una imagen 2K del plano (barata, se puede repetir hasta que guste).
//   2. Vídeo DESDE ESE PRIMER FOTOGRAMA con "Make a NEW shot": así el modelo continúa la imagen en movimiento
//      en lugar de inventar otra escena.
// Sirve para insertos de 2-6 s que ilustran lo que se dice (unos 2,6 $ por minuto de vídeo con modelos baratos).
//
// construir() devuelve `prompt` (el de la imagen) y `pasos` con los dos encargos listos para la cola.

import { coste, limpiar, rellenar, traductor } from './_util.mjs';

const ESTILOS = {
  '3d': 'Clean 3D render, soft studio light, matte materials, simple shapes, shallow depth of field',
  'papel': 'Handmade paper cut-out diorama, visible paper fibres and glue edges, soft daylight',
  'plastilina': 'Claymation set, fingerprints in the clay, small imperfections, warm practical lights',
  'real': 'Real-world footage look, natural light, nothing stylised',
};

const campos = [
  { k: 'escena', etiqueta: 'Qué se ve', tipo: 'texto', obligatorio: true, ayuda: 'Ej.: a tiny delivery van driving across a desk full of invoices' },
  { k: 'accion', etiqueta: 'Qué pasa en el vídeo', tipo: 'texto', obligatorio: true, ayuda: 'Ej.: the van speeds up and jumps over a stapler' },
  { k: 'estilo', etiqueta: 'Estilo', tipo: 'select', ops: Object.keys(ESTILOS), def: '3d' },
  { k: 'duracion', etiqueta: 'Duración (s)', tipo: 'num', min: 4, max: 10, def: 5 },
  { k: 'formato', etiqueta: 'Formato', tipo: 'select', ops: ['9:16', '16:9', '1:1'], def: '9:16' },
  { k: 'modeloImagen', etiqueta: 'Modelo de imagen', tipo: 'select', ops: ['nano-banana-pro', 'seedream-5.5', 'gpt-image'], def: 'seedream-5.5' },
];

export default {
  id: 'broll-animado',
  nombre: 'B-roll animado',
  descripcion: 'Un plano de recurso en dos pasos: imagen 2K y, si gusta, vídeo desde ese primer fotograma ("Make a NEW shot").',
  autor: 'ReelKit',
  tipo: 'video',
  campos,
  construir(valores, { idioma = 'es' } = {}) {
    const T = traductor(idioma);
    const v = rellenar(campos, valores);
    const escena = limpiar(v.escena).texto;
    const accion = String(v.accion).trim();
    const promptImagen = `${escena}.\nStyle: ${ESTILOS[v.estilo]}.\nComposed for a ${v.formato} frame with room for motion. No on-screen text, no watermark.`;
    const promptVideo = `Make a NEW shot that starts exactly from the first frame (the attached image) and continues it in motion: ${accion.replace(/\.$/, '')}. Keep the same style, objects and light as the first frame. One continuous shot, no cuts, no on-screen text.`;
    const pImagen = v.modeloImagen === 'gpt-image' ? { size: v.formato, resolution: '2k' } : { size: v.formato, resolution: '2K' };
    const pVideo = { duration: v.duracion, resolution: '720p', size: 'adaptive', generate_audio: false };
    const cImagen = coste(v.modeloImagen, pImagen);
    const cVideo = coste('seedance-2.5', pVideo);
    return {
      prompt: promptImagen,
      modeloRecomendado: v.modeloImagen,
      parametros: pImagen,
      costeAprox: cImagen == null || cVideo == null ? null : Math.round((cImagen + cVideo) * 10000) / 10000,
      pasos: [
        { paso: 1, tipo: 'imagen', modelo: v.modeloImagen, prompt: promptImagen, parametros: pImagen, costeAprox: cImagen },
        { paso: 2, tipo: 'video', modelo: 'seedance-2.5', prompt: promptVideo, parametros: pVideo, costeAprox: cVideo, referencias: { primerFotograma: T('<resultado del paso 1>', '<result of step 1>') } },
      ],
      avisos: [T('Aprueba la imagen antes de generar el vídeo: el vídeo es lo caro.', 'Approve the image before generating the video: the video is the expensive part.')],
    };
  },
};
