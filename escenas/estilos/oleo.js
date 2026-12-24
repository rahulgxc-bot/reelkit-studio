/* Estilo ÓLEO: pinceladas con impasto (capas, cerdas, brillo y sombra), fondo de pinceladas y textura de lienzo. */
(function () {
  const E = window.Escenas;
  const PAL = {
    fondo: '#56764a', fondo2: '#8ab57a', tinta: '#1d160a', claro: '#f4ead0', acento: '#e3a52f',
    rojo: '#c43a3a', verde: '#4a8a35', azul: '#3e6d9c', hoja: '#3b7228', tallo: '#2d5a1e', centro: '#a07820',
    petalo: ['#c43a3a', '#d94f4f', '#e86565', '#b22828', '#a01e1e', '#e04848'], piel: '#e8c39e', gris: '#8a8a7a',
  };

  E.estilos.oleo = function (ctx, w, h, U) {
    const { azar, tono, mix, rgba } = U;

    function mancha(x, y, rx, ry, ang, color, o = {}) {
      const alfa = o.alfa ?? 0.9;
      if (alfa <= 0.004 || rx < 0.3 || ry < 0.3) return;
      const id = o.id ?? U.hash(color, Math.round(rx), Math.round(ry));
      ctx.save();
      ctx.translate(x, y); ctx.rotate(ang || 0);
      // sombra del relieve
      if (o.sombra !== false) {
        ctx.globalAlpha = alfa * 0.16; ctx.fillStyle = '#000';
        ctx.beginPath(); ctx.ellipse(rx * 0.08 + 1.5, ry * 0.12 + 2, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
      }
      // capas de pintura con variaciones de tono
      for (let k = 0; k < 3; k++) {
        const dx = (azar(id, k, 'x') - 0.5) * rx * 0.14, dy = (azar(id, k, 'y') - 0.5) * ry * 0.14;
        const c = tono(color, (azar(id, k, 'l') - 0.5) * 0.16);
        ctx.globalAlpha = alfa * (k === 0 ? 1 : 0.55);
        ctx.fillStyle = c;
        ctx.beginPath(); ctx.ellipse(dx, dy, rx * (1 - k * 0.12), ry * (1 - k * 0.1), (azar(id, k, 'a') - 0.5) * 0.25, 0, Math.PI * 2); ctx.fill();
      }
      // cerdas del pincel: rayas a lo largo del eje largo
      if (rx > 4 && ry > 2.5) {
        const n = Math.min(9, 3 + Math.floor(ry / 3));
        ctx.lineCap = 'round';
        for (let i = 0; i < n; i++) {
          const yy = (i / (n - 1) - 0.5) * ry * 1.4;
          const claro = azar(id, i, 'c') > 0.5;
          ctx.globalAlpha = alfa * (0.16 + azar(id, i, 'b') * 0.14);
          ctx.strokeStyle = claro ? tono(color, 0.35) : tono(color, -0.35);
          ctx.lineWidth = Math.max(0.6, ry * 0.07);
          const len = rx * (0.55 + azar(id, i, 'n') * 0.35);
          ctx.beginPath(); ctx.moveTo(-len, yy); ctx.quadraticCurveTo(0, yy + (azar(id, i, 'q') - 0.5) * ry * 0.3, len, yy + (azar(id, i, 'e') - 0.5) * 2); ctx.stroke();
        }
      }
      // brillo del óleo
      ctx.globalAlpha = alfa * 0.13; ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.ellipse(-rx * 0.25, -ry * 0.28, rx * 0.35, ry * 0.2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    function trazo(pts, color, grosor, o = {}) {
      if (pts.length < 2) return;
      const alfa = o.alfa ?? 0.9, id = o.id ?? U.hash('t', color, grosor, pts.length);
      ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (let k = 0; k < 4; k++) {
        ctx.globalAlpha = alfa * (k === 0 ? 0.95 : 0.35);
        ctx.strokeStyle = k === 0 ? color : tono(color, (azar(id, k) - 0.5) * 0.4);
        ctx.lineWidth = grosor * (k === 0 ? 1 : 0.35);
        const off = k === 0 ? 0 : (azar(id, k, 'o') - 0.5) * grosor * 0.5;
        ctx.beginPath(); ctx.moveTo(pts[0][0] + off, pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] + off, pts[i][1] + off * 0.3);
        ctx.stroke();
      }
      ctx.restore();
    }

    function arco(cx, cy, r, a0, a1, color, grosor, o = {}) {
      const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) * r / 12));
      const pts = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * (i / n); pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
      trazo(pts, color, grosor, o);
    }

    function fondo() {
      const img = U.cacheado('oleo-fondo', w, h, (c, W, H) => {
        const g = c.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, PAL.fondo2); g.addColorStop(0.55, PAL.fondo); g.addColorStop(1, tono(PAL.fondo, -0.25));
        c.fillStyle = g; c.fillRect(0, 0, W, H);
        const cols = [PAL.fondo, PAL.fondo2, tono(PAL.fondo, 0.12), tono(PAL.fondo, -0.12), '#6b8f5e', '#7aa06a'];
        for (let i = 0; i < (W * H) / 2600; i++) {
          const x = azar('fx', i) * W, y = azar('fy', i) * H;
          c.save(); c.translate(x, y); c.rotate((azar('fa', i) - 0.5) * 0.9);
          c.globalAlpha = 0.18 + azar('fo', i) * 0.3; c.fillStyle = cols[Math.floor(azar('fc', i) * cols.length)];
          c.beginPath(); c.ellipse(0, 0, 20 + azar('fw', i) * 55, 5 + azar('fh', i) * 11, 0, 0, Math.PI * 2); c.fill(); c.restore();
        }
        // luz cálida arriba a la derecha
        const s = c.createRadialGradient(W * 0.75, H * 0.08, 0, W * 0.75, H * 0.08, W * 0.8);
        s.addColorStop(0, 'rgba(255,238,180,0.22)'); s.addColorStop(1, 'rgba(255,238,180,0)');
        c.fillStyle = s; c.fillRect(0, 0, W, H);
      });
      ctx.drawImage(img, 0, 0);
    }

    function post() {
      const img = U.cacheado('oleo-lienzo', w, h, (c, W, H) => {
        c.globalAlpha = 0.05; c.fillStyle = '#20180a';
        for (let y = 0; y < H; y += 3) c.fillRect(0, y, W, 1);
        c.globalAlpha = 0.035; for (let x = 0; x < W; x += 4) c.fillRect(x, 0, 1, H);
        c.globalAlpha = 1;
        const v = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
        v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(20,12,4,0.5)');
        c.fillStyle = v; c.fillRect(0, 0, W, H);
      });
      ctx.save(); ctx.globalAlpha = 1; ctx.drawImage(img, 0, 0); ctx.restore();
    }

    function texto(str, x, y, tam, color, o = {}) {
      ctx.save();
      ctx.globalAlpha = o.alfa ?? 1;
      ctx.font = `${o.peso || 700} ${tam}px ${window.Escenas.fuente}`;
      ctx.textAlign = o.alinear || 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = rgba('#000000', 0.25); ctx.fillText(str, x + tam * 0.03, y + tam * 0.05);
      ctx.fillStyle = color; ctx.fillText(str, x, y);
      ctx.restore();
    }

    function rotulo(str, x, y, tam) {
      ctx.save();
      ctx.font = `700 ${tam}px ${window.Escenas.fuente}`;
      const ancho = ctx.measureText(str).width;
      ctx.restore();
      mancha(x, y, ancho / 2 + tam * 0.7, tam * 0.85, -0.02, PAL.claro, { alfa: 0.95, id: 'rot' + str });
      texto(str, x, y + tam * 0.04, tam, PAL.tinta);
    }

    // polígono relleno (relieves, edificios…) con el acabado del estilo: api.poligono(puntos, color, {alfa, id, sombra})
    const caminoPol = (pts) => { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); };
    const cajaPol = (pts) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; };
    function poligono(pts, color, o = {}) {
      if (pts.length < 3) return;
      const a = o.alfa ?? 1, id = o.id ?? U.hash('pol', color, pts.length), b = cajaPol(pts);
      ctx.save(); ctx.globalAlpha = a; caminoPol(pts); ctx.fillStyle = color; ctx.fill(); ctx.clip();
      // pinceladas por encima (dependen del id, no del fotograma)
      const n = Math.min(160, Math.max(12, (b.w * b.h) / 2200)); ctx.lineCap = 'round';
      for (let i = 0; i < n; i++) {
        const x = b.x + azar(id, i, 'x') * b.w, y = b.y + azar(id, i, 'y') * b.h, l = 25 + azar(id, i, 'l') * 60;
        ctx.globalAlpha = a * (0.12 + azar(id, i, 'a') * 0.16); ctx.strokeStyle = tono(color, (azar(id, i, 'c') - 0.5) * 0.34);
        ctx.lineWidth = 3 + azar(id, i, 'w') * 7;
        ctx.beginPath(); ctx.moveTo(x - l / 2, y); ctx.quadraticCurveTo(x, y + (azar(id, i, 'q') - 0.5) * 12, x + l / 2, y + (azar(id, i, 'e') - 0.5) * 6); ctx.stroke();
      }
      ctx.restore();
    }
    return { pal: PAL, mancha, trazo, arco, fondo, post, texto, rotulo, poligono };
  };
  Object.assign(E.estilos.oleo, { nombre: 'Óleo', nameEn: 'Oil paint', descripcion: 'Pinceladas con relieve, cerdas y textura de lienzo.', description: 'Raised brushstrokes, bristle marks and canvas texture.', autor: 'ReelKit' });
})();
