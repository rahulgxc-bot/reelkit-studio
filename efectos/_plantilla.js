/**
 * PLANTILLA DE EFECTO — cópiala como efectos/<tu-efecto>.js (sin el guion bajo) y cambia lo que quieras.
 * El motor carga solo todos los archivos de efectos/ que no empiezan por "_".
 *
 * Un evento del plan con { "tipo": "<id>", "t": 8, "dur": 0.6, "params": { ... } } usa este efecto.
 * También se puede pedir con una orden: { "tipo": "efecto", "t": 8, "nombre": "<id>", "params": { ... } }
 *
 * html(evento, ctx) devuelve { html?, css?, js?, camara? }:
 *   html    lo que se pinta encima del vídeo, dentro de ctx.sel (solo visible entre evento.t y evento.t + evento.dur)
 *   css     estilos; usa ctx.id en las clases para no chocar con otros efectos
 *   js      tweens de GSAP sobre `tl` (segundos del vídeo final). Todo determinista: nada de Math.random ni Date
 *   camara  (solo con capa: 'camara') HTML extra dentro de la capa de cámara
 *
 * ctx: { id, sel, cam (capa de cámara), W: 1080, H: 1920, acento, cara: { x, y, alto } en px, palabras (del vídeo final),
 *        subtitulosY (0-1), fondo (selector del fondo oscuro), r3, esc, ocultarSubtitulos(a, b), moverSubtitulos(a, b, y) }
 */
export default {
  id: 'mi-efecto',
  nombre: 'Mi efecto',
  name: 'My effect',
  autor: 'ReelKit',
  descripcion: 'Qué hace y cuándo usarlo.',
  description: 'What it does and when to use it.',
  capa: 'encima', // 'encima' (sobre el vídeo) o 'camara' (mueve o deforma el vídeo)
  durPorDefecto: 0.8,
  // sonido: 'pop',  // si lo pones, al pedirlo con una orden se añade este sfx al 30 %
  params: {
    texto: { tipo: 'texto', defecto: 'HOLA', descripcion: 'Texto que sale' },
  },
  html(e, ctx) {
    return {
      html: `<div class="${ctx.id}-caja">${ctx.esc(e.params.texto)}</div>`,
      css: `.${ctx.id}-caja { position: absolute; left: 0; right: 0; top: 300px; text-align: center; font: 900 120px 'RK Sans'; color: ${ctx.acento}; }`,
      js: `tl.fromTo('${ctx.sel} .${ctx.id}-caja', { scale: 0.5, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.25, ease: 'back.out(2)', immediateRender: false }, ${ctx.r3(e.t)});`,
    };
  },
};
