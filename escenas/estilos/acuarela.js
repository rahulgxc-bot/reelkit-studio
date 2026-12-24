/* Estilo ACUARELA: papel de acuarela crema con grano y fibras, manchas de agua translúcidas con borde de pigmento. */
(function () {
  const E = window.Escenas;
  const PAL = {
    fondo: '#f7f1e3', fondo2: '#efe4cc', tinta: '#2d2b3d', claro: '#fffaf0', acento: '#f2b134',
    rojo: '#e8606a', verde: '#5cb87a', azul: '#5b8fd1', hoja: '#6db35f', tallo: '#4a8a55', centro: '#e99a2c',
    petalo: ['#f07b8a', '#f59aa5', '#e8606a', '#f28fb4', '#ef806e', '#f5a0a8'], piel: '#f3c8a6', gris: '#a9a39a',
  };
  const N = 20; // puntos del contorno de cada mancha
  const COS = [], SIN = [];
  for (let i = 0; i < N; i++) { COS.push(Math.cos((i / N) * Math.PI * 2)); SIN.push(Math.sin((i / N) * Math.PI * 2)); }

  E.estilos.acuarela = function (ctx, w, h, U) {
    const { tono, mix } = U;

    // forma deformada de cada mancha: depende solo de la clave (id), nunca del fotograma
    const formas = new Map();
    function forma(clave) {
      let f = formas.get(clave);
      if (f) return f;
      if (formas.size > 6000) formas.clear();
      const r = U.rng('acu|' + clave);
      const a1 = 0.04 + r() * 0.05, p1 = r() * 6.3, a2 = 0.03 + r() * 0.05, p2 = r() * 6.3, a3 = 0.015 + r() * 0.03, p3 = r() * 6.3;
      f = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const th = (i / N) * Math.PI * 2;
        f[i] = 1 + a1 * Math.sin(2 * th + p1) + a2 * Math.sin(3 * th + p2) + a3 * Math.sin(5 * th + p3) + (r() - 0.5) * 0.05;
      }
      formas.set(clave, f);
      return f;
    }
    function camino(f, rx, ry, dx, dy) {
      ctx.beginPath();
      let px = COS[N - 1] * rx * f[N - 1] + dx, py = SIN[N - 1] * ry * f[N - 1] + dy;
      let qx = COS[0] * rx * f[0] + dx, qy = SIN[0] * ry * f[0] + dy;
      ctx.moveTo((px + qx) / 2, (py + qy) / 2);
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        const nx = COS[j] * rx * f[j] + dx, ny = SIN[j] * ry * f[j] + dy;
        ctx.quadraticCurveTo(qx, qy, (qx + nx) / 2, (qy + ny) / 2);
        qx = nx; qy = ny;
      }
      ctx.closePath();
    }
    // colores derivados cacheados (tono() parsea strings)
    const oscuros = new Map(), claros = new Map();
    const oscuro = (c) => { let v = oscuros.get(c); if (!v) { v = tono(c, -0.28); oscuros.set(c, v); } return v; };
    // variación de tono de la segunda capa (el pigmento nunca queda igual), fija por id
    const variantes = new Map();
    function variante(c, id) {
      const k = c + '|' + id; let v = variantes.get(k);
      if (!v) { if (variantes.size > 6000) variantes.clear(); v = tono(c, (U.azar('acv', id) - 0.55) * 0.22); variantes.set(k, v); }
      return v;
    }
    const clarito = (c) => { let v = claros.get(c); if (!v) { v = tono(c, 0.35); claros.set(c, v); } return v; };

    function mancha(x, y, rx, ry, ang, color, o = {}) {
      const alfa = o.alfa ?? 0.9;
      if (alfa <= 0.004 || rx < 0.3 || ry < 0.3) return;
      const id = o.id ?? U.hash(color, Math.round(rx), Math.round(ry));
      ctx.save();
      ctx.translate(x, y); ctx.rotate(ang || 0);
      ctx.fillStyle = color;
      const m = Math.min(rx, ry);
      if (m < 3) { // gota pequeña: una sola capa
        ctx.globalAlpha = alfa * 0.8; ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore(); return;
      }
      const f1 = forma(id), f2 = forma(id + '~');
      // velo exterior (el agua se expande)
      ctx.globalAlpha = alfa * 0.42;
      camino(f1, rx * 1.06, ry * 1.06, 0, 0); ctx.fill();
      // borde oscuro por acumulación de pigmento
      ctx.globalAlpha = alfa * 0.45; ctx.strokeStyle = oscuro(color);
      ctx.lineWidth = Math.max(0.8, Math.min(3.2, m * 0.07)); ctx.stroke();
      // segunda capa, más cargada y algo desplazada
      ctx.globalAlpha = alfa * 0.5; ctx.fillStyle = variante(color, id);
      camino(f2, rx * 0.86, ry * 0.86, -rx * 0.05, ry * 0.04); ctx.fill();
      // zona clara donde el agua levantó pigmento
      if (m > 6) {
        ctx.globalAlpha = alfa * 0.28; ctx.fillStyle = clarito(color);
        ctx.beginPath(); ctx.ellipse(-rx * 0.28, -ry * 0.3, rx * 0.36, ry * 0.26, 0.3, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    function trazo(pts, color, grosor, o = {}) {
      if (pts.length < 2) return;
      const alfa = o.alfa ?? 0.9, id = o.id ?? U.hash('t', color, grosor, pts.length);
      ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const pasadas = [
        { c: oscuro(color), a: 0.35, g: 1.08, j: 0.1 },
        { c: color, a: 0.62, g: 0.86, j: 0.12 },
        { c: color, a: 0.3, g: 0.45, j: 0.2 },
      ];
      for (let k = 0; k < pasadas.length; k++) {
        const P = pasadas[k];
        ctx.globalAlpha = alfa * P.a; ctx.strokeStyle = P.c; ctx.lineWidth = Math.max(0.8, grosor * P.g);
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          // pulso húmedo irregular: desplazamiento suave según id y posición en la línea
          const d = U.ruido(i * 0.35, id + '|' + k) * grosor * P.j;
          const dd = U.ruido(i * 0.35 + 7, id + '|' + k) * grosor * P.j;
          if (i === 0) ctx.moveTo(pts[i][0] + d, pts[i][1] + dd); else ctx.lineTo(pts[i][0] + d, pts[i][1] + dd);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    function arco(cx, cy, r, a0, a1, color, grosor, o = {}) {
      const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) * r / 14));
      const pts = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * (i / n); pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
      trazo(pts, color, grosor, o);
    }

    // grano del papel en una tesela
    function tesela() {
      return U.cacheado('acuarela-grano', 256, 256, (c, W, H) => {
        const r = U.rng('acuarela-grano');
        for (let i = 0; i < 5200; i++) {
          const x = r() * W, y = r() * H, s = 0.6 + r() * 1.6;
          c.fillStyle = r() > 0.5 ? `rgba(120,95,60,${0.02 + r() * 0.035})` : `rgba(255,255,255,${0.1 + r() * 0.14})`;
          c.fillRect(x, y, s, s);
        }
        // hoyuelos del papel prensado en frío
        for (let i = 0; i < 90; i++) {
          const x = r() * W, y = r() * H, s = 2 + r() * 4;
          const g = c.createRadialGradient(x, y, 0, x, y, s);
          g.addColorStop(0, 'rgba(110,85,50,0.045)'); g.addColorStop(1, 'rgba(110,85,50,0)');
          c.fillStyle = g; c.fillRect(x - s, y - s, s * 2, s * 2);
        }
      });
    }

    function fondo() {
      const img = U.cacheado('acuarela-fondo', w, h, (c, W, H) => {
        c.fillStyle = PAL.fondo; c.fillRect(0, 0, W, H);
        const r = U.rng('acuarela-fondo');
        // leves variaciones de tono del papel
        for (let i = 0; i < 14; i++) {
          const x = r() * W, y = r() * H, s = (0.2 + r() * 0.35) * Math.max(W, H);
          const g = c.createRadialGradient(x, y, 0, x, y, s);
          const col = r() > 0.5 ? '238,222,190' : '252,248,238';
          g.addColorStop(0, `rgba(${col},0.35)`); g.addColorStop(1, `rgba(${col},0)`);
          c.fillStyle = g; c.fillRect(0, 0, W, H);
        }
        // fibras
        c.lineCap = 'round';
        for (let i = 0; i < (W * H) / 3500; i++) {
          const x = r() * W, y = r() * H, l = 6 + r() * 22, a = r() * Math.PI * 2;
          c.strokeStyle = r() > 0.5 ? 'rgba(150,120,80,0.10)' : 'rgba(255,255,255,0.35)';
          c.lineWidth = 0.6 + r() * 0.8;
          c.beginPath(); c.moveTo(x, y);
          c.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (r() - 0.5) * 6, y + Math.sin(a) * l * 0.5 + (r() - 0.5) * 6, x + Math.cos(a) * l, y + Math.sin(a) * l);
          c.stroke();
        }
        c.fillStyle = c.createPattern(tesela(), 'repeat'); c.fillRect(0, 0, W, H);
      });
      ctx.drawImage(img, 0, 0);
    }

    function post() {
      const img = U.cacheado('acuarela-post', w, h, (c, W, H) => {
        c.globalAlpha = 0.55; c.fillStyle = c.createPattern(tesela(), 'repeat'); c.fillRect(0, 0, W, H);
        c.globalAlpha = 1;
        const v = c.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.78);
        v.addColorStop(0, 'rgba(150,100,40,0)'); v.addColorStop(1, 'rgba(150,100,40,0.2)');
        c.fillStyle = v; c.fillRect(0, 0, W, H);
      });
      ctx.save(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(img, 0, 0); ctx.restore();
    }

    function texto(str, x, y, tam, color, o = {}) {
      ctx.save();
      ctx.font = `${o.peso || 700} ${tam}px ${window.Escenas.fuente}`;
      ctx.textAlign = o.alinear || 'center'; ctx.textBaseline = 'middle';
      const a = o.alfa ?? 1;
      // tinta aguada: un halo del mismo color muy suave y el trazo encima
      ctx.globalAlpha = a * 0.18; ctx.fillStyle = color; ctx.fillText(str, x + tam * 0.025, y + tam * 0.03);
      ctx.globalAlpha = a * 0.92; ctx.fillText(str, x, y);
      ctx.restore();
    }

    function rotulo(str, x, y, tam) {
      ctx.save();
      ctx.font = `700 ${tam}px ${window.Escenas.fuente}`;
      const ancho = ctx.measureText(str).width;
      ctx.restore();
      const col = mix(PAL.acento, '#ffffff', 0.25);
      mancha(x, y, ancho / 2 + tam * 0.8, tam * 0.95, -0.03, col, { alfa: 0.85, id: 'rot' + str });
      texto(str, x, y + tam * 0.04, tam, PAL.tinta);
    }

    // polígono relleno (relieves, edificios…) con el acabado del estilo: api.poligono(puntos, color, {alfa, id, sombra})
    const caminoPol = (pts) => { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); };
    const cajaPol = (pts) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; };
    function poligono(pts, color, o = {}) {
      if (pts.length < 3) return;
      const a = o.alfa ?? 1;
      ctx.save(); ctx.fillStyle = color;
      ctx.globalAlpha = a * 0.55; caminoPol(pts); ctx.fill();
      ctx.globalAlpha = a * 0.22; ctx.translate(2, 4); caminoPol(pts); ctx.fill(); ctx.translate(-2, -4);
      ctx.globalAlpha = a * 0.45; ctx.strokeStyle = tono(color, -0.25); ctx.lineWidth = 3; ctx.lineJoin = 'round'; caminoPol(pts); ctx.stroke();
      ctx.restore();
    }
    return { pal: PAL, mancha, trazo, arco, fondo, post, texto, rotulo, poligono };
  };
  Object.assign(E.estilos.acuarela, { nombre: 'Acuarela', nameEn: 'Watercolour', descripcion: 'Manchas de agua translúcidas con borde de pigmento sobre papel de grano.', description: 'Translucent watercolor washes with pigment edges on grainy paper.', autor: 'ReelKit' });
})();
