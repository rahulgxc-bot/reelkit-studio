/* Estilo TIZA: pizarra verde oscuro con restos de borrado; rellenos rayados, contornos y letras de tiza granulada. */
(function () {
  const E = window.Escenas;
  const PAL = {
    fondo: '#1f2d27', fondo2: '#2b3c34', tinta: '#ecebe3', claro: '#f7f5ee', acento: '#f6d77a',
    rojo: '#f29a9a', verde: '#a8dca0', azul: '#9cc6ea', hoja: '#98d193', tallo: '#86c08a', centro: '#f3c96b',
    petalo: ['#f5a3b5', '#f7c0cb', '#f29a9a', '#eeb0d8', '#f6b58f', '#f5a3b5'], piel: '#f3d2b4', gris: '#5f6e68',
  };
  const N = 24;
  const COS = [], SIN = [];
  for (let i = 0; i < N; i++) { COS.push(Math.cos((i / N) * Math.PI * 2)); SIN.push(Math.sin((i / N) * Math.PI * 2)); }

  E.estilos.tiza = function (ctx, w, h, U) {
    const { tono } = U;
    const [fr, fg, fb] = U.hexA(PAL.fondo);
    const PIZ = (a) => `rgba(${fr},${fg},${fb},${a})`;

    // Tesela de "huecos": la pizarra tapando el color salvo en rayas de tiza irregulares (grosor, alfa y saltos
    // variables). Se pinta ENCIMA del relleno de color y deja un rayado a mano. Casa en los bordes (copias cada 128 px).
    const huecos = U.cacheado('tiza-huecos', 128, 128, (c, W, H) => {
      const r = U.rng('tiza-huecos');
      c.fillStyle = PIZ(0.7); c.fillRect(0, 0, W, H);
      c.globalCompositeOperation = 'destination-out'; c.lineCap = 'round';
      const pos = []; for (let x = 0; x < W - 3; x += 5.2 + r() * 3.2) pos.push(x);
      for (const x0 of pos) {
        const lw = 2 + r() * 2.4, al = 0.55 + r() * 0.45;
        const dash = [14 + r() * 40, 2 + r() * 6], off = r() * 60;
        for (let k = -2; k <= 3; k++) {
          c.globalAlpha = al; c.lineWidth = lw; c.setLineDash(dash); c.lineDashOffset = off;
          c.beginPath(); c.moveTo(x0 + k * W, 0); c.lineTo(x0 + k * W - H, H); c.stroke();
        }
      }
      c.setLineDash([]); c.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 380; i++) { c.globalAlpha = 0.3 + r() * 0.6; c.fillStyle = PIZ(1); const s = 0.6 + r() * 1.4; c.fillRect(r() * W, r() * H, s, s); }
    });
    // Tesela de grano: motas finas del color de la pizarra para que la tiza no sea continua
    const grano = U.cacheado('tiza-grano', 128, 128, (c, W, H) => {
      const r = U.rng('tiza-grano');
      for (let i = 0; i < 1300; i++) { c.fillStyle = PIZ(0.25 + r() * 0.6); const s = 0.6 + r() * 1.2; c.fillRect(r() * W, r() * H, s, s * (0.6 + r() * 0.8)); }
    });
    let patH = null, patG = null;
    const pH = () => patH || (patH = ctx.createPattern(huecos, 'repeat'));
    const pG = () => patG || (patG = ctx.createPattern(grano, 'repeat'));

    const formas = new Map();
    function forma(clave) {
      let f = formas.get(clave);
      if (f) return f;
      if (formas.size > 6000) formas.clear();
      const r = U.rng('tiza|' + clave);
      f = { r: new Float32Array(N), dash: [0, 0], ox: r() * 64, oy: r() * 64 };
      for (let i = 0; i < N; i++) f.r[i] = 1 + (r() - 0.5) * 0.045;
      f.dash = [18 + r() * 40, 2 + r() * 3];
      f.fase = r() * 40;
      formas.set(clave, f);
      return f;
    }
    function camino(f, rx, ry, rot) {
      ctx.beginPath();
      for (let i = 0; i <= N; i++) {
        const k = i % N, j = (i + rot) % N;
        const x = COS[k] * rx * f.r[j], y = SIN[k] * ry * f.r[j];
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
    }
    const claros = new Map();
    const clarito = (c) => { let v = claros.get(c); if (!v) { v = tono(c, 0.3); claros.set(c, v); } return v; };

    function mancha(x, y, rx, ry, ang, color, o = {}) {
      const alfa = o.alfa ?? 0.95;
      if (alfa <= 0.004 || rx < 0.3 || ry < 0.3) return;
      const id = o.id ?? U.hash(color, Math.round(rx), Math.round(ry));
      const f = forma(id);
      ctx.save();
      ctx.translate(x, y); ctx.rotate(ang || 0);
      const m = Math.min(rx, ry);
      ctx.globalAlpha = alfa * 0.9; ctx.fillStyle = color;
      if (m < 4) { // punto de tiza
        ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = alfa * 0.6; ctx.fillStyle = pG(); ctx.fill();
        ctx.restore(); return;
      }
      camino(f, rx * 0.94, ry * 0.94, 0); ctx.fill();
      // rayado: se pintan los huecos del color de la pizarra, desplazados según id
      ctx.globalAlpha = alfa * 0.85;
      ctx.translate(f.ox, f.oy); ctx.fillStyle = pH(); ctx.fill(); ctx.translate(-f.ox, -f.oy);
      // contorno de tiza (dos pasadas sueltas)
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const lw = Math.max(1.4, Math.min(4, m * 0.12));
      ctx.strokeStyle = clarito(color); ctx.lineWidth = lw;
      ctx.setLineDash(f.dash); ctx.lineDashOffset = f.fase;
      ctx.globalAlpha = alfa * 0.95; camino(f, rx, ry, 3); ctx.stroke();
      ctx.setLineDash([]);
      // segunda pasada suelta (sin patrón de grano en el contorno: los rellenos con patrón son lo caro)
      if (m > 12) { ctx.globalAlpha = alfa * 0.4; ctx.lineWidth = lw * 0.6; camino(f, rx * 1.03, ry * 0.98, 7); ctx.stroke(); }
      ctx.restore();
    }

    function linea(pts, dx, dy) {
      ctx.beginPath(); ctx.moveTo(pts[0][0] + dx, pts[0][1] + dy);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] + dx, pts[i][1] + dy);
    }
    function trazo(pts, color, grosor, o = {}) {
      if (pts.length < 2) return;
      const alfa = o.alfa ?? 0.95, id = o.id ?? U.hash('t', color, grosor, pts.length);
      const r = U.rng('tizat|' + id);
      ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = color;
      // pasada principal
      ctx.globalAlpha = alfa * 0.85; ctx.lineWidth = grosor * 0.82; linea(pts, 0, 0); ctx.stroke();
      // pasadas finas desplazadas, con algún salto
      for (let k = 0; k < 3; k++) {
        const dx = (r() - 0.5) * grosor * 0.35, dy = (r() - 0.5) * grosor * 0.35;
        ctx.globalAlpha = alfa * (0.35 + r() * 0.35); ctx.lineWidth = Math.max(1, grosor * (0.25 + r() * 0.25));
        ctx.setLineDash([grosor * 3 + r() * grosor * 8, grosor * (0.2 + r() * 0.5)]); ctx.lineDashOffset = r() * 50;
        if (k === 0) ctx.strokeStyle = tono(color, 0.3);
        linea(pts, dx, dy); ctx.stroke();
      }
      ctx.setLineDash([]);
      // grano: motas de pizarra por encima
      ctx.globalAlpha = alfa; ctx.strokeStyle = pG(); ctx.lineWidth = grosor * 1.15;
      const ox = r() * 64, oy = r() * 64; ctx.translate(ox, oy); linea(pts, -ox, -oy); ctx.stroke();
      ctx.restore();
    }

    function arco(cx, cy, r, a0, a1, color, grosor, o = {}) {
      const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) * r / 12));
      const pts = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * (i / n); pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
      trazo(pts, color, grosor, o);
    }

    function fondo() {
      const img = U.cacheado('tiza-fondo', w, h, (c, W, H) => {
        const g = c.createLinearGradient(0, 0, W * 0.3, H);
        g.addColorStop(0, PAL.fondo2); g.addColorStop(0.5, PAL.fondo); g.addColorStop(1, tono(PAL.fondo, -0.2));
        c.fillStyle = g; c.fillRect(0, 0, W, H);
        const r = U.rng('tiza-fondo');
        // restos de borrado: barridos del borrador (muchas líneas finas muy diluidas, bordes difusos)
        c.lineCap = 'round';
        for (let i = 0; i < 16; i++) {
          const y0 = r() * H, x0 = -100 + r() * W * 0.5, x1 = x0 + W * (0.4 + r() * 0.8);
          const banda = 60 + r() * 110, onda = 20 + r() * 60, fase = r() * 6.3, inc = (r() - 0.5) * 0.25;
          for (let k = 0; k < 30; k++) {
            const d = (k / 29 - 0.5) * banda, borde = 1 - Math.abs(k / 29 - 0.5) * 2;
            c.strokeStyle = `rgba(225,238,230,${(0.006 + r() * 0.018) * (0.4 + borde)})`; c.lineWidth = 2 + r() * 5;
            c.beginPath();
            const a0 = x0 + r() * 140, a1 = x1 - r() * 140;
            for (let x = a0; x <= a1; x += 40) {
              const y = y0 + d + Math.sin(x / 180 + fase) * onda + (x - x0) * inc;
              if (x === a0) c.moveTo(x, y); else c.lineTo(x, y);
            }
            c.stroke();
          }
        }
        // fantasmas de escritura antigua
        for (let i = 0; i < 18; i++) {
          const x = r() * W, y = r() * H;
          c.strokeStyle = `rgba(230,240,232,${0.03 + r() * 0.03})`; c.lineWidth = 2 + r() * 2;
          c.beginPath(); c.moveTo(x, y);
          for (let k = 0; k < 6; k++) c.lineTo(x + k * (14 + r() * 16), y + (r() - 0.5) * 30);
          c.stroke();
        }
        // polvo
        for (let i = 0; i < (W * H) / 120; i++) {
          c.fillStyle = `rgba(235,240,235,${0.02 + r() * 0.06})`; const s = 0.6 + r() * 1.6;
          c.fillRect(r() * W, r() * H, s, s);
        }
        // viñeta
        const v = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.8);
        v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.35)');
        c.fillStyle = v; c.fillRect(0, 0, W, H);
      });
      ctx.drawImage(img, 0, 0);
    }

    function post() {}

    function texto(str, x, y, tam, color, o = {}) {
      ctx.save();
      ctx.font = `${o.peso || 700} ${tam}px ${window.Escenas.fuente}`;
      ctx.textAlign = o.alinear || 'center'; ctx.textBaseline = 'middle';
      const a = o.alfa ?? 1;
      ctx.fillStyle = color;
      ctx.globalAlpha = a * 0.25; ctx.fillText(str, x + tam * 0.02, y + tam * 0.015); // polvo alrededor
      ctx.globalAlpha = a * 0.95; ctx.fillText(str, x, y);
      // textura: motas de pizarra encima de las letras
      ctx.globalAlpha = a * 0.8; ctx.fillStyle = pG(); ctx.fillText(str, x, y);
      ctx.restore();
    }

    function rotulo(str, x, y, tam) {
      ctx.save();
      ctx.font = `700 ${tam}px ${window.Escenas.fuente}`;
      const aw = ctx.measureText(str).width / 2 + tam * 0.7, ah = tam * 0.85;
      ctx.restore();
      const r = U.rng('tizarot|' + str), j = () => (r() - 0.5) * tam * 0.25;
      // recuadro dibujado a mano, con esquinas que se pasan un poco
      const esq = [[x - aw + j(), y - ah + j()], [x + aw + j(), y - ah + j()], [x + aw + j(), y + ah + j()], [x - aw + j(), y + ah + j()]];
      for (let i = 0; i < 4; i++) {
        const a = esq[i], b = esq[(i + 1) % 4];
        const ex = (b[0] - a[0]) * 0.04, ey = (b[1] - a[1]) * 0.04;
        trazo([[a[0] - ex, a[1] - ey], [(a[0] + b[0]) / 2 + j() * 0.3, (a[1] + b[1]) / 2 + j() * 0.3], [b[0] + ex, b[1] + ey]], PAL.acento, tam * 0.1, { id: 'rot' + str + i });
      }
      texto(str, x, y + tam * 0.04, tam, PAL.claro);
    }

    // polígono relleno (relieves, edificios…) con el acabado del estilo: api.poligono(puntos, color, {alfa, id, sombra})
    const caminoPol = (pts) => { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); };
    const cajaPol = (pts) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; };
    function poligono(pts, color, o = {}) {
      if (pts.length < 3) return;
      const a = o.alfa ?? 1, b = cajaPol(pts);
      ctx.save(); caminoPol(pts); ctx.globalAlpha = a * 0.2; ctx.fillStyle = color; ctx.fill(); ctx.clip();
      ctx.globalAlpha = a * 0.5; ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.lineCap = 'round';
      for (let k = -b.h; k < b.w; k += 9) { ctx.beginPath(); ctx.moveTo(b.x + k, b.y + b.h); ctx.lineTo(b.x + k + b.h * 0.6, b.y); ctx.stroke(); }
      ctx.restore();
      trazo([...pts, pts[0]], color, 3, { alfa: a * 0.9, id: o.id ?? 'pol' });
    }
    return { pal: PAL, mancha, trazo, arco, fondo, post, texto, rotulo, poligono };
  };
  Object.assign(E.estilos.tiza, { nombre: 'Tiza', nameEn: 'Chalk', descripcion: 'Pizarra verde con rellenos rayados y trazos granulados.', description: 'Green chalkboard with hatched fills and grainy strokes.', autor: 'ReelKit' });
})();
