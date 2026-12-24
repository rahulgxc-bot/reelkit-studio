/** SACUDIDA — temblor corto de cámara (un golpe, una sorpresa). */
// Los parámetros pueden venir de fuera (órdenes, Claude): números y colores se validan aquí también.
const num = (v, d, a, b) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };

export default {
  id: 'sacudida',
  nombre: 'Sacudida',
  name: 'Shake',
  autor: 'ReelKit',
  descripcion: 'Temblor corto de la cámara, como un golpe. Úsalo poco.',
  description: 'A short camera shake, like a hit. Use it sparingly.',
  capa: 'camara',
  durPorDefecto: 0.35,
  params: {
    fuerza: { tipo: 'numero', defecto: 1, min: 0.2, max: 3, descripcion: 'Cuánto tiembla' },
  },
  html(e, ctx) {
    const f = num(e.params.fuerza, 1, 0.2, 3), pasos = [[-14, 1.2], [11, -0.9], [-7, 0.5], [3, -0.2], [0, 0]];
    const d = Math.max(0.15, e.dur) / pasos.length;
    const js = [`tl.set('${ctx.cam}', { scale: 1.04 }, ${ctx.r3(e.t)});`];
    pasos.forEach(([x, r], k) => js.push(`tl.to('${ctx.cam}', { x: ${ctx.r3(x * f)}, rotation: ${ctx.r3(r * f)}, duration: ${ctx.r3(d)}, ease: 'sine.inOut' }, ${ctx.r3(e.t + k * d)});`));
    js.push(`tl.set('${ctx.cam}', { scale: 1, x: 0, rotation: 0 }, ${ctx.r3(e.t + e.dur)});`);
    return { js: js.join('\n') };
  },
};
