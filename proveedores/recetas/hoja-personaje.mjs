// Receta: hoja de personaje como tira de contactos de carrete.
//
// Con UNA foto de la cara elegida (@Image 1) se pide una tira de contactos con el mismo personaje en
// frente, tres cuartos, perfil y cuerpo entero. Esa hoja es la referencia de todo lo que venga después
// (fotos y vídeos), y mantiene la identidad mucho mejor que una sola foto.
// Claves: "@Image 1 supplies only identity. Copy nothing else." (si no, copia la ropa, la luz y el fondo)
// y, si el modelo hace un collage raro, "one single uninterrupted photograph".

import { CIERRE_FOTO, coste, limpiar, rellenar, tieneProhibidas, traductor } from './_util.mjs';

const campos = [
  { k: 'quien', etiqueta: 'Cómo es (breve)', tipo: 'texto', obligatorio: true, ayuda: 'Ej.: woman around 35, short dark hair, small scar on the chin' },
  { k: 'ropa', etiqueta: 'Ropa para la hoja', tipo: 'texto', def: 'plain grey t-shirt and dark jeans' },
  { k: 'conReferencia', etiqueta: 'Tengo la foto de la cara (@Image 1)', tipo: 'bool', def: true },
  { k: 'unaSolaFoto', etiqueta: 'Forzar una sola foto (si sale un collage)', tipo: 'bool', def: false },
  { k: 'modelo', etiqueta: 'Modelo', tipo: 'select', ops: ['nano-banana-pro', 'seedream-5.5', 'gpt-image'], def: 'nano-banana-pro' },
];

export default {
  id: 'hoja-personaje',
  nombre: 'Hoja de personaje',
  descripcion: 'Tira de contactos de carrete con frente, tres cuartos, perfil y cuerpo entero del mismo personaje. Es la referencia para que no cambie de cara.',
  autor: 'ReelKit',
  tipo: 'imagen',
  necesitaReferencias: { imagenes: 1 },
  campos,
  construir(valores, { idioma = 'es' } = {}) {
    const T = traductor(idioma);
    const v = rellenar(campos, valores);
    const quien = limpiar(v.quien).texto;
    const ropa = limpiar(v.ropa).texto;
    const lineas = [
      v.conReferencia
        ? `A photographic contact sheet of the person in @Image 1. @Image 1 supplies only identity. Copy nothing else: not the clothes, not the light, not the background, not the framing.`
        : `A photographic contact sheet of one person: ${quien}.`,
      v.conReferencia ? `Person: ${quien}.` : null,
      `Four frames of the SAME person on one strip of 35mm film, left to right: 1) front, looking straight at the lens; 2) three-quarter view; 3) full side profile; 4) full body standing, head to shoes.`,
      `Same face, same hair, same body in every frame. Clothes: ${ropa}. Plain mid-grey paper backdrop, the same soft overcast light in all frames.`,
      'Film frame borders and edge numbers visible between frames, slight film grain.',
      v.unaSolaFoto ? 'This is one single uninterrupted photograph of the printed contact sheet, not a collage of separate images.' : null,
      CIERRE_FOTO,
    ].filter(Boolean);
    const prompt = lineas.join('\n');
    if (tieneProhibidas(prompt)) throw new Error(T('Palabra prohibida en la hoja (revisa la receta).', 'Banned word in the sheet (check the recipe).'));
    const parametros = v.modelo === 'gpt-image' ? { size: '16:9', resolution: '2k' } : { size: '16:9', resolution: '2K' };
    const avisos = v.conReferencia ? [T('Adjunta la foto de la cara elegida como primera referencia (@Image 1).', 'Attach the photo of the chosen face as the first reference (@Image 1).')] : [];
    return { prompt, modeloRecomendado: v.modelo, parametros, costeAprox: coste(v.modelo, parametros, { imagenes: v.conReferencia ? 1 : 0 }), avisos };
  },
};
