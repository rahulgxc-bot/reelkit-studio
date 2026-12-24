/** WHIP — barrido rápido con desenfoque horizontal y una raya de luz, para pasar de una idea a otra. */
export default {
  id: 'whip',
  nombre: 'Barrido (whip)',
  name: 'Whip pan',
  autor: 'ReelKit',
  descripcion: 'Barrido lateral con desenfoque de movimiento y una raya de luz. Va en un corte entre dos ideas.',
  description: 'Sideways whip pan with motion blur and a streak of light. Goes on a cut between two ideas.',
  capa: 'camara',
  durPorDefecto: 0.3,
  sonido: 'whoosh',
  params: {
    direccion: { tipo: 'opcion', opciones: ['izquierda', 'derecha'], defecto: 'izquierda', descripcion: 'Hacia dónde barre' },
  },
  html(e, ctx) {
    const d = e.params.direccion === 'derecha' ? 1 : -1;
    const m = ctx.r3(e.t + Math.min(0.12, e.dur / 2.5)); // el centro del barrido
    const a = ctx.r3(e.t), f = `${ctx.id}-f`, b = `${ctx.id}-b`;
    return {
      camara: `<svg width="0" height="0" style="position:absolute"><filter id="${f}" x="-10%" y="0" width="120%" height="100%"><feGaussianBlur id="${b}" stdDeviation="0 0"/></filter></svg>`,
      html: `<div class="${ctx.id}-raya"></div>`,
      css: `.${ctx.id}-raya { position: absolute; top: 0; bottom: 0; left: 0; width: 70%; opacity: 0;
        background: linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,.55) 45%, color-mix(in srgb, ${ctx.acento} 45%, transparent) 60%, rgba(255,255,255,0)); }`,
      js: [
        `tl.set('${ctx.cam}', { filter: 'url(#${f})' }, ${a});`,
        `tl.fromTo('${ctx.cam}', { x: 0, scale: 1 }, { x: ${d * 130}, scale: 1.26, duration: ${ctx.r3(m - a)}, ease: 'power2.in', immediateRender: false }, ${a});`,
        `tl.fromTo('#${b}', { attr: { stdDeviation: '0 0' } }, { attr: { stdDeviation: '46 0' }, duration: ${ctx.r3(m - a)}, ease: 'power2.in', immediateRender: false }, ${a});`,
        `tl.fromTo('${ctx.cam}', { x: ${-d * 130}, scale: 1.26 }, { x: 0, scale: 1, duration: 0.17, ease: 'power3.out', immediateRender: false }, ${m});`,
        `tl.fromTo('#${b}', { attr: { stdDeviation: '46 0' } }, { attr: { stdDeviation: '0 0' }, duration: 0.17, ease: 'power3.out', immediateRender: false }, ${m});`,
        `tl.set('${ctx.cam}', { filter: 'none' }, ${ctx.r3(m + 0.18)});`,
        `tl.fromTo('${ctx.sel} .${ctx.id}-raya', { xPercent: ${d < 0 ? 160 : -100}, opacity: 0 }, { xPercent: ${d < 0 ? 40 : 20}, opacity: 1, duration: ${ctx.r3(m - a)}, ease: 'power2.in', immediateRender: false }, ${a});`,
        `tl.to('${ctx.sel} .${ctx.id}-raya', { xPercent: ${d < 0 ? -100 : 160}, opacity: 0, duration: 0.18, ease: 'power2.out' }, ${m});`,
      ].join('\n'),
    };
  },
};
