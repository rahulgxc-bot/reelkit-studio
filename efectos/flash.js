/** FLASH — destello blanco corto (en un corte o en el gancho). */
// Los parámetros pueden venir de fuera (órdenes, Claude): números y colores se validan aquí también.
const num = (v, d, a, b) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
const color = (v, d) => (/^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i.test(String(v ?? '')) ? String(v) : d);

export default {
  id: 'flash',
  nombre: 'Flash',
  name: 'Flash',
  autor: 'ReelKit',
  descripcion: 'Destello blanco de unos fotogramas que se apaga. Para marcar un corte o un golpe.',
  description: 'A white flash lasting a few frames that fades out. To mark a cut or a hit.',
  capa: 'encima',
  durPorDefecto: 0.25,
  params: {
    color: { tipo: 'color', defecto: '#ffffff', descripcion: 'Color del destello' },
    intensidad: { tipo: 'numero', defecto: 0.85, min: 0.1, max: 1, descripcion: 'Opacidad inicial' },
  },
  html(e, ctx) {
    return {
      html: `<div class="${ctx.id}-luz"></div>`,
      css: `.${ctx.id}-luz { position: absolute; inset: 0; background: ${color(e.params.color, '#ffffff')}; }`,
      js: `tl.fromTo('${ctx.sel} .${ctx.id}-luz', { opacity: ${num(e.params.intensidad, 0.85, 0.1, 1)} }, { opacity: 0, duration: ${ctx.r3(e.dur)}, ease: 'power2.out', immediateRender: false }, ${ctx.r3(e.t)});`,
    };
  },
};
