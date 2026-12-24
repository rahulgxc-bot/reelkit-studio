/**
 * ZOOM — acerca la cámara a la cara y vuelve.
 * Para crear un efecto nuevo: copia este archivo, cambia id/nombre/params y lo que devuelve html().
 *
 * html(evento, ctx) devuelve { html?, css?, js? }:
 *   - html: lo que se pinta ENCIMA del vídeo (dentro de ctx.sel, que solo se ve entre evento.t y evento.t + evento.dur)
 *   - css:  estilos (usa ctx.id para no chocar con otros efectos)
 *   - js:   tweens de GSAP sobre `tl` (la línea de tiempo del reel, en segundos del vídeo final)
 * Con capa: 'camara', ctx.cam es una capa que envuelve la cámara: lo que le hagas (scale, x, filter…) lo sufre el vídeo.
 */
// Los parámetros pueden venir de fuera (órdenes, Claude): números y colores se validan aquí también.
const num = (v, d, a, b) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };

export default {
  id: 'zoom',
  nombre: 'Zoom',
  name: 'Zoom',
  autor: 'ReelKit',
  descripcion: 'Acerca la cámara a la cara. "golpe" entra de golpe y sale suave, "suave" va despacio y "corte" cambia el encuadre sin transición.',
  description: 'Pushes the camera in on the face. "golpe" snaps in and eases out, "suave" moves slowly and "corte" changes the framing with no transition.',
  capa: 'camara',
  durPorDefecto: 0.6,
  params: {
    escala: { tipo: 'numero', defecto: 1.15, min: 1, max: 2, descripcion: 'Cuánto se acerca (1 = nada)' },
    modo: { tipo: 'opcion', opciones: ['golpe', 'suave', 'corte'], defecto: 'golpe', descripcion: 'Cómo entra y sale' },
  },
  html(e, ctx) {
    const escala = num(e.params.escala, 1.15, 1, 2);
    const modo = ['golpe', 'suave', 'corte'].includes(e.params.modo) ? e.params.modo : 'golpe';
    const t = ctx.r3(e.t), d = Math.max(0.1, e.dur);
    if (modo === 'corte') {
      return { js: `tl.set('${ctx.cam}', { scale: ${escala} }, ${t}); tl.set('${ctx.cam}', { scale: 1 }, ${ctx.r3(t + d)});` };
    }
    const ent = modo === 'suave' ? Math.min(0.9, d * 0.4) : Math.min(0.14, d / 3);
    const sal = modo === 'suave' ? Math.min(0.9, d * 0.4) : Math.min(0.35, d / 2);
    const js = [
      `tl.fromTo('${ctx.cam}', { scale: 1 }, { scale: ${escala}, duration: ${ctx.r3(ent)}, ease: '${modo === 'suave' ? 'sine.inOut' : 'power3.out'}', immediateRender: false }, ${t});`,
      `tl.to('${ctx.cam}', { scale: 1, duration: ${ctx.r3(sal)}, ease: 'power2.inOut' }, ${ctx.r3(t + d - sal)});`,
    ];
    return { js: js.join('\n') };
  },
};
