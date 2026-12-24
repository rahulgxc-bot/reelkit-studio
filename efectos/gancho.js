/**
 * GANCHO "DE PECHO" — 3-5 palabras grandes en la zona de los subtítulos, palabra a palabra con la voz y un golpe
 * de escala 1,35 → 1 (lo que quepa sin pisar a la palabra de al lado: data-pop). Una palabra en color. Sustituye a
 * los subtítulos mientras dura.
 */
const limpia = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ]/g, '');

// Los parámetros pueden venir de fuera (órdenes, Claude): números y colores se validan aquí también.
const num = (v, d, a, b) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };

export default {
  id: 'gancho',
  nombre: 'Gancho de pecho',
  name: 'Hook',
  autor: 'ReelKit',
  descripcion: 'Titular de 3-5 palabras que entra palabra a palabra con la voz, con golpe de escala. Para los primeros segundos.',
  description: 'A 3-5 word headline that comes in word by word with the voice, with a scale punch. For the first seconds.',
  capa: 'encima',
  durPorDefecto: 2,
  params: {
    texto: { tipo: 'texto', defecto: 'ESTO NO LO SABÍAS', descripcion: '3-5 palabras: la idea, no la frase entera' },
    destacar: { tipo: 'texto', defecto: '', descripcion: 'Palabra en color (por defecto, la última)' },
    escalaInicial: { tipo: 'numero', defecto: 1.35, min: 1, max: 2, descripcion: 'Golpe de escala de cada palabra' },
    posicionY: { tipo: 'numero', defecto: 0, min: 0, max: 1, descripcion: 'Altura (0 = la de los subtítulos)' },
  },
  html(e, ctx) {
    const ws = String(e.params.texto || '').trim().toUpperCase().split(/\s+/).filter(Boolean);
    // cada palabra se casa con la que suena (si se dice tal cual); si no, va 0,12 s detrás de la anterior
    const voz = ctx.palabras.filter((w) => w.inicio >= e.t - 0.3 && w.inicio <= e.t + e.dur + 0.5);
    let j = 0;
    const ts = ws.map((w) => {
      const n = limpia(w);
      for (let q = j; q < voz.length; q++) if (limpia(voz[q].texto) === n) { j = q + 1; return Math.max(e.t, voz[q].inicio); }
      return null;
    });
    ts.forEach((t, k) => { if (t === null) ts[k] = k === 0 ? e.t : ts[k - 1] + 0.12; });
    ts[0] = e.t; // la primera ya está en el primer fotograma
    const dest = limpia(e.params.destacar || ws.at(-1) || '');
    const L = ws.join(' ').length;
    const fs = L <= 12 ? 150 : L <= 20 ? 132 : L <= 30 ? 116 : 100;
    const y = Math.round((num(e.params.posicionY, 0, 0, 1) || ctx.subtitulosY) * ctx.H);
    const s = ctx.sel;
    const js = ts.map((t, k) => `tl.fromTo('${s} .${ctx.id}-w${k}', { scale: ${k === 0 ? 1.15 : '(window.__rkPop || 1.2)'}, opacity: ${k === 0 ? 1 : 0} }, { scale: 1, opacity: 1, duration: ${k === 0 ? 0.14 : 0.12}, ease: 'back.out(2.5)', immediateRender: ${k === 0} }, ${ctx.r3(t)});`);
    // Sale del todo antes de que vuelvan los subtítulos: así nunca se ven los dos textos a la vez.
    js.push(`tl.to('${s} .${ctx.id}-in', { y: -36, opacity: 0, duration: 0.12, ease: 'power2.in' }, ${ctx.r3(e.t + e.dur - 0.14)});`);
    js.push(ctx.ocultarSubtitulos(e.t, e.t + e.dur));
    return {
      html: `<div class="${ctx.id}-c" style="top:${y}px"><div class="${ctx.id}-in">${ws.map((w, k) => `<span class="${ctx.id}-w ${ctx.id}-w${k}${limpia(w) === dest ? ' dest' : ''}"${k ? ` data-pop="${num(e.params.escalaInicial, 1.35, 1, 2)}"` : ''} style="font-size:${fs}px">${ctx.esc(w)}</span>`).join('')}</div></div>`,
      css: `.${ctx.id}-c { position: absolute; left: 50px; right: 50px; height: 0; display: flex; align-items: center; justify-content: center; }
        .${ctx.id}-in { display: flex; flex-wrap: wrap; justify-content: center; align-content: center; gap: 0 28px; }
        .${ctx.id}-w { display: inline-block; font-family: 'RK Sans', sans-serif; font-weight: 900; line-height: 1.02; color: #fff; letter-spacing: -0.02em; transform-origin: 50% 70%;
          -webkit-text-stroke: 14px #000; paint-order: stroke fill; text-shadow: 0 8px 26px rgba(0,0,0,.45); }
        .${ctx.id}-w.dest { color: ${ctx.acento}; }
        .${ctx.id}-w:not(.${ctx.id}-w0) { opacity: 0; } /* las que aún no han sonado no se ven: su golpe las enseña */`,
      js: js.join('\n'),
    };
  },
};
