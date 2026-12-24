/**
 * CÍRCULO DE CARA — la cámara se cierra en un círculo con aro y baja a una esquina, para dejar sitio a una escena,
 * una captura o un dato detrás. Vuelve a pantalla completa al acabar.
 */
// Los parámetros pueden venir de fuera (órdenes, Claude): números y colores se validan aquí también.
const num = (v, d, a, b) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
const color = (v, d) => (/^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i.test(String(v ?? '')) ? String(v) : d);

export default {
  id: 'circulo-cara',
  nombre: 'Cara en círculo',
  name: 'Face circle',
  autor: 'ReelKit',
  descripcion: 'La cámara se cierra en un círculo con aro (la cara sigue hablando) y deja la pantalla libre detrás. Va con escenas en modo "completa".',
  description: 'The camera closes into a ringed circle (the face keeps talking) and frees up the screen behind it. Goes with scenes in "completa" mode.',
  capa: 'camara',
  durPorDefecto: 3.5,
  params: {
    radio: { tipo: 'numero', defecto: 200, min: 100, max: 400, descripcion: 'Radio del círculo final (px)' },
    x: { tipo: 'numero', defecto: 540, min: 0, max: 1080, descripcion: 'Centro del círculo (px)' },
    y: { tipo: 'numero', defecto: 1080, min: 0, max: 1920, descripcion: 'Centro del círculo (px)' },
    aro: { tipo: 'color', defecto: '', descripcion: 'Color del aro (vacío = color de acento)' },
  },
  html(e, ctx) {
    const radio = num(e.params.radio, 200, 100, 400), x = num(e.params.x, 540, 0, 1080), y = num(e.params.y, 1080, 0, 1920);
    const fx = ctx.cara.x, fy = ctx.cara.y;
    const rl = Math.round(Math.max(160, ctx.cara.alto * 1.25)); // radio en el vídeo original, alrededor de la cara
    const s = ctx.r3(radio / rl);
    const big = Math.ceil(Math.hypot(Math.max(fx, ctx.W - fx), Math.max(fy, ctx.H - fy))) + 20;
    const a = ctx.r3(e.t), b = ctx.r3(e.t + e.dur), ent = 0.7, sal = 0.6;
    const c = ctx.cam, aro = color(e.params.aro, ctx.acento);
    return {
      html: `<div class="${ctx.id}-aro"></div>`,
      css: `.${ctx.id}-aro { position: absolute; left: ${x - radio - 9}px; top: ${y - radio - 9}px; width: ${(radio + 9) * 2}px; height: ${(radio + 9) * 2}px;
        border-radius: 50%; border: 10px solid ${aro}; box-shadow: 0 20px 60px rgba(0,0,0,.35); opacity: 0; }`,
      js: [
        `tl.set('${c}', { transformOrigin: '${fx}px ${fy}px' }, 0);`,
        `tl.fromTo('${c}', { clipPath: 'circle(${big}px at ${fx}px ${fy}px)' }, { clipPath: 'circle(${rl}px at ${fx}px ${fy}px)', duration: ${ent * 0.55}, ease: 'power2.in', immediateRender: false }, ${a});`,
        `tl.fromTo('${c}', { x: 0, y: 0, scale: 1 }, { x: ${x - fx}, y: ${y - fy}, scale: ${s}, duration: ${ent * 0.6}, ease: 'power3.inOut', immediateRender: false }, ${ctx.r3(a + ent * 0.4)});`,
        `tl.fromTo('${ctx.sel} .${ctx.id}-aro', { opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1, duration: 0.2, ease: 'power2.out', immediateRender: false }, ${ctx.r3(a + ent * 0.85)});`,
        `tl.to('${ctx.sel} .${ctx.id}-aro', { opacity: 0, duration: 0.12 }, ${ctx.r3(b - sal)});`,
        `tl.to('${c}', { x: 0, y: 0, scale: 1, duration: ${sal * 0.6}, ease: 'power3.inOut' }, ${ctx.r3(b - sal)});`,
        `tl.to('${c}', { clipPath: 'circle(${big}px at ${fx}px ${fy}px)', duration: ${sal * 0.5}, ease: 'power2.out' }, ${ctx.r3(b - sal * 0.5)});`,
        `tl.set('${c}', { clipPath: 'none' }, ${b});`,
        `tl.fromTo('${ctx.fondo}', { opacity: 0 }, { opacity: 1, duration: 0.2, immediateRender: false }, ${a});`,
        `tl.to('${ctx.fondo}', { opacity: 0, duration: 0.2 }, ${ctx.r3(b - 0.2)});`,
        ctx.moverSubtitulos(a, b, Math.min(0.9, (y + radio + 40) / ctx.H + 0.05)),
      ].join('\n'),
    };
  },
};
