/*
 * ESCENAS de ReelKit: motor de animaciones generativas en canvas 2D (MIT).
 *
 * Reglas para que HyperFrames pueda saltar a cualquier fotograma y salga siempre igual:
 *  - Todo se dibuja en función de t (segundos desde que empieza la escena). Nada de requestAnimationFrame ni Date.
 *  - Nada de Math.random: usa api.azar(...claves) -> número fijo en [0,1) o api.rng(semilla) -> función.
 *  - Las texturas de cada trazo dependen de su "id" (no del fotograma), así no parpadean.
 *
 * Piezas:
 *  - Escenas.estilos[nombre] = (ctx, w, h, util) => pincel   (CÓMO se pinta: óleo, plano, acuarela…)
 *  - Escenas.escenas[nombre] = { nombre, descripcion, params, dibujar(api, t, p) }   (QUÉ se pinta)
 *  - Escenas.crear(canvas, { escena, estilo, params, semilla, zona, dur, transparente }) -> { dibujar(t) }
 *
 * API que recibe una escena (api):
 *  api.w, api.h, api.zona {x,y,w,h,cx,cy,s}   zona donde debe ir lo importante (s = lado menor)
 *  api.dur                                   duración prevista de la escena en segundos (para salir a tiempo)
 *  api.pal.<rol>   colores del estilo: fondo, fondo2, tinta, claro, acento, rojo, verde, azul, hoja, tallo, centro, petalo[], piel, gris
 *  api.fondo(t)                              pinta el fondo del estilo (lo hace el núcleo salvo sinFondo/transparente)
 *  api.mancha(x, y, rx, ry, ang, color, {alfa, id, sombra})   forma rellena (pincelada, mancha, recorte…)
 *  api.trazo(puntos[[x,y],...], color, grosor, {alfa, id})     línea
 *  api.arco(cx, cy, r, a0, a1, color, grosor, {alfa, id})      arco de circunferencia
 *  api.texto(str, x, y, tam, color, {alinear, peso, alfa})    texto con el acabado del estilo
 *  api.rotulo(str, x, y, tam)                                texto sobre una etiqueta del estilo
 *  api.post(t)                                               acabado final (lienzo, grano, viñeta…)
 *  api.azar(...claves) -> [0,1)   api.rng(semilla) -> función   api.ruido(x, clave) -> [-1,1] suave
 *  api.ease.{io,out,in,back,elastic}(x)   api.lerp, api.clamp, api.mix(colorA, colorB, k), api.tono(color, dl)
 *  api.oscuro(color) -> true si el color es oscuro (para elegir tinta o claro encima)
 *  api.poligono(puntos, color, {alfa, id, sombra})  polígono relleno con el acabado del estilo (relieves, edificios…)
 *  api.caja(x, y, w, h, color, {alfa, id})  rectángulo relleno con el acabado del estilo
 *  api.rr(ctx, x, y, w, h, r)  trazado de rectángulo redondeado   api.envolver(api, texto, x, y, ancho, tam, color, o)
 */
(function () {
  const Escenas = (window.Escenas = window.Escenas || { estilos: {}, escenas: {} });
  Escenas.estilos = Escenas.estilos || {};
  Escenas.escenas = Escenas.escenas || {};
  // tipografía de todas las escenas (Space Grotesk, OFL, se carga con el CSS de registro.mjs)
  Escenas.fuente = Escenas.fuente || '"RK Grotesk", "Space Grotesk", system-ui, "Segoe UI", sans-serif';

  // ---------- azar determinista ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(...xs) {
    let h = 2166136261;
    for (const x of xs) {
      const s = String(x);
      for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
      h ^= 0x9e3779b9;
    }
    return h >>> 0;
  }
  const azar = (...k) => mulberry32(hash(...k))();
  function ruido(x, clave) {
    // ruido de valor 1D suavizado, [-1, 1]
    const i = Math.floor(x), f = x - i;
    const a = azar(clave, i) * 2 - 1, b = azar(clave, i + 1) * 2 - 1;
    const u = f * f * (3 - 2 * f);
    return a + (b - a) * u;
  }

  // ---------- color ----------
  function hexA(c) {
    if (c.startsWith('rgb')) { const m = c.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2]]; }
    let h = c.replace('#', ''); if (h.length === 3) h = h.split('').map((x) => x + x).join('');
    const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const aHex = (r, g, b) => '#' + [r, g, b].map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
  function mix(a, b, k) { const A = hexA(a), B = hexA(b); return aHex(A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k); }
  function tono(c, dl) { return dl >= 0 ? mix(c, '#ffffff', dl) : mix(c, '#000000', -dl); }
  function rgba(c, a) { const [r, g, b] = hexA(c); return `rgba(${r},${g},${b},${a})`; }
  function oscuro(c) { const [r, g, b] = hexA(c); return 0.299 * r + 0.587 * g + 0.114 * b < 110; }

  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, k) => a + (b - a) * k;
  const ease = {
    io: (x) => { x = clamp(x); return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; },
    out: (x) => 1 - Math.pow(1 - clamp(x), 3),
    in: (x) => Math.pow(clamp(x), 3),
    back: (x) => { x = clamp(x); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); },
    elastic: (x) => { x = clamp(x); if (x === 0 || x === 1) return x; return Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1; },
  };

  const util = { azar, rng: (s) => mulberry32(hash(s)), ruido, mix, tono, rgba, hexA, oscuro, clamp, lerp, ease, hash };
  // formas comunes: tarjeta redondeada (solo el trazado) y corazón
  util.rr = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
  util.corazon = (ctx, x, y, s, relleno, borde) => {
    ctx.save(); ctx.translate(x, y); ctx.beginPath();
    ctx.moveTo(0, s * 0.9);
    ctx.bezierCurveTo(-s * 1.4, -s * 0.1, -s * 0.6, -s * 1.1, 0, -s * 0.35);
    ctx.bezierCurveTo(s * 0.6, -s * 1.1, s * 1.4, -s * 0.1, 0, s * 0.9);
    if (relleno) { ctx.fillStyle = relleno; ctx.fill(); }
    if (borde) { ctx.strokeStyle = borde; ctx.lineWidth = s * 0.18; ctx.stroke(); }
    ctx.restore();
  };
  // texto en varias líneas dentro de un ancho (usa api.texto para el acabado del estilo); devuelve el nº de líneas
  util.envolver = (api, texto, x, y, ancho, tam, color, o = {}) => {
    const c = api.ctx; c.save(); c.font = `${o.peso || 700} ${tam}px ${Escenas.fuente}`;
    const lineas = []; let cur = '';
    for (const w of String(texto).split(' ')) { const pr = cur ? cur + ' ' + w : w; if (c.measureText(pr).width > ancho && cur) { lineas.push(cur); cur = w; } else cur = pr; }
    if (cur) lineas.push(cur); c.restore();
    lineas.forEach((l, i) => api.texto(l, x, y + i * tam * 1.15, tam, color, { alinear: 'left', ...o }));
    return lineas.length;
  };
  Escenas.util = util;

  // caché de texturas pre-renderizadas (fondos, lienzo) por estilo+tamaño: no depende de t, así que es determinista
  const cache = new Map();
  util.cacheado = function (clave, w, h, pintar) {
    const k = clave + '|' + w + 'x' + h;
    if (!cache.has(k)) {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      pintar(c.getContext('2d'), w, h); cache.set(k, c);
    }
    return cache.get(k);
  };

  Escenas.crear = function (canvas, opciones) {
    const o = Object.assign({ estilo: 'plano', params: {}, semilla: 1, dur: 5 }, opciones);
    const def = Escenas.escenas[o.escena];
    if (!def) throw new Error('Escena desconocida: ' + o.escena);
    const fabrica = Escenas.estilos[o.estilo] || Escenas.estilos.plano;
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    const z = o.zona || { x: 0, y: 0, w, h };
    const zona = Object.assign({}, z, { cx: z.x + z.w / 2, cy: z.y + z.h / 2, s: Math.min(z.w, z.h) });
    const pincel = fabrica(ctx, w, h, util);
    const p = Object.assign({}, def.params || {}, o.params || {});
    const api = Object.assign({}, util, pincel, {
      ctx, w, h, zona, estilo: o.estilo, semilla: o.semilla, dur: o.dur,
      azar: (...k) => azar(o.semilla, ...k),
    });
    // polígono relleno con el acabado del estilo; si el estilo no trae uno, relleno liso con borde
    if (!api.poligono) api.poligono = (pts, color, op = {}) => {
      if (pts.length < 3) return;
      ctx.save(); ctx.globalAlpha = op.alfa ?? 1; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath(); ctx.fillStyle = color; ctx.fill(); ctx.restore();
      api.trazo([...pts, pts[0]], tono(color, -0.15), 2, { alfa: op.alfa ?? 1, id: op.id });
    };
    // rectángulo relleno con el acabado del estilo (un trazo grueso que da la vuelta): api.caja(x, y, w, h, color, {alfa, id})
    api.caja = (x, y, bw, bh, color, op) => {
      const g = Math.min(bw, bh) / 2, q = g / 2;
      if (g < 0.5) return;
      const x0 = x + q, x1 = Math.max(x0 + 0.01, x + bw - q), y0 = y + q, y1 = Math.max(y0 + 0.01, y + bh - q);
      api.trazo([[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0], [x1, y0]], color, g * 1.04, op);
    };
    return {
      dibujar(t) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.restore();
        ctx.save();
        if (!def.sinFondo && !o.transparente) api.fondo(t);
        def.dibujar(api, Math.max(0, t), p);
        if (!o.transparente) api.post(t);
        ctx.restore();
      },
    };
  };
})();
