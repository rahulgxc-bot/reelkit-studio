/* Estilo PAPEL: collage de papel recortado sobre cartulina kraft; sombra dura, borde blanco de corte y fibra. */
(function () {
  const E = window.Escenas;
  const PAL = {
    fondo: '#c9a57a', fondo2: '#b8915f', tinta: '#2a211a', claro: '#fbf6ea', acento: '#f2b134',
    rojo: '#d9483b', verde: '#4f9d5d', azul: '#3d6fa8', hoja: '#5aa05a', tallo: '#3f7f45', centro: '#e39b2a',
    petalo: ['#e0533f', '#ef7a5a', '#d9483b', '#f0917a', '#c9392f', '#ea6a4f'], piel: '#f0c7a0', gris: '#8f8375',
  };
  const N = 14; // vértices del recorte (tijera: tramos casi rectos)

  E.estilos.papel = function (ctx, w, h, U) {


    // fibra del papel: tesela transparente con fibras claras y motas oscuras, se aplica sobre cada recorte
    const fibra = U.cacheado('papel-fibra', 200, 200, (c, W, H) => {
      const r = U.rng('papel-fibra');
      c.lineCap = 'round';
      for (let i = 0; i < 420; i++) {
        const x = r() * W, y = r() * H, l = 3 + r() * 12, a = r() * Math.PI * 2;
        c.strokeStyle = r() > 0.4 ? `rgba(255,255,255,${0.1 + r() * 0.18})` : `rgba(60,40,20,${0.06 + r() * 0.08})`;
        c.lineWidth = 0.5 + r() * 0.7;
        for (const ox of [0, -W, W]) for (const oy of [0, -H, H]) {
          c.beginPath(); c.moveTo(x + ox, y + oy);
          c.quadraticCurveTo(x + ox + Math.cos(a + 0.5) * l * 0.5, y + oy + Math.sin(a + 0.5) * l * 0.5, x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l);
          c.stroke();
        }
      }
      for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(50,35,20,${0.04 + r() * 0.07})`; const s = 0.5 + r() * 1.2; c.fillRect(r() * W, r() * H, s, s); }
    });
    let patF = null;
    const pF = () => patF || (patF = ctx.createPattern(fibra, 'repeat'));

    const formas = new Map();
    function forma(clave) {
      let f = formas.get(clave);
      if (f) return f;
      if (formas.size > 6000) formas.clear();
      const r = U.rng('papel|' + clave);
      f = { c: new Float32Array(N), s: new Float32Array(N), ox: r() * 100, oy: r() * 100 };
      const fase = r() * 6.3;
      for (let i = 0; i < N; i++) {
        const a = fase + ((i + (r() - 0.5) * 0.5) / N) * Math.PI * 2, k = 1 + (r() - 0.5) * 0.08;
        f.c[i] = Math.cos(a) * k; f.s[i] = Math.sin(a) * k;
      }
      formas.set(clave, f);
      return f;
    }
    function camino(f, rx, ry, dx, dy) {
      ctx.beginPath(); ctx.moveTo(f.c[0] * rx + dx, f.s[0] * ry + dy);
      for (let i = 1; i < N; i++) ctx.lineTo(f.c[i] * rx + dx, f.s[i] * ry + dy);
      ctx.closePath();
    }
    // desplazamiento de la sombra fijo en pantalla (abajo-derecha), pasado a coordenadas locales
    function local(dx, dy) {
      const m = ctx.getTransform(), det = m.a * m.d - m.b * m.c || 1;
      return [(m.d * dx - m.c * dy) / det, (-m.b * dx + m.a * dy) / det];
    }

    function mancha(x, y, rx, ry, ang, color, o = {}) {
      const alfa = o.alfa ?? 1;
      if (alfa <= 0.004 || rx < 0.3 || ry < 0.3) return;
      const id = o.id ?? U.hash(color, Math.round(rx), Math.round(ry));
      ctx.save();
      ctx.translate(x, y); ctx.rotate(ang || 0);
      const m = Math.min(rx, ry);
      if (m < 3) { // confeti
        ctx.globalAlpha = alfa; ctx.fillStyle = color;
        ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore(); return;
      }
      const f = forma(id);
      const e = Math.max(1, Math.min(4, m * 0.09)); // borde blanco del corte
      if (o.sombra !== false) {
        const d = Math.max(2, Math.min(9, m * 0.16));
        const [sx, sy] = local(d * 0.8, d * 1.1);
        ctx.globalAlpha = alfa * 0.3; ctx.fillStyle = '#2a1a0c';
        camino(f, rx + e, ry + e, sx, sy); ctx.fill();
      }
      if (m > 5) { ctx.globalAlpha = alfa; ctx.fillStyle = PAL.claro; camino(f, rx + e, ry + e, 0, 0); ctx.fill(); }
      ctx.globalAlpha = alfa; ctx.fillStyle = color;
      camino(f, rx, ry, 0, 0); ctx.fill();
      if (m > 5) {
        ctx.translate(f.ox, f.oy); ctx.fillStyle = pF(); ctx.fill(); ctx.translate(-f.ox, -f.oy);
      }
      ctx.restore();
    }

    function linea(pts, dx, dy) {
      ctx.beginPath(); ctx.moveTo(pts[0][0] + dx, pts[0][1] + dy);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] + dx, pts[i][1] + dy);
    }
    function trazo(pts, color, grosor, o = {}) {
      if (pts.length < 2) return;
      const alfa = o.alfa ?? 1;
      const d = Math.max(2, Math.min(8, grosor * 0.22)), e = Math.max(1, Math.min(4, grosor * 0.1));
      ctx.save(); ctx.lineCap = 'butt'; ctx.lineJoin = 'miter'; ctx.miterLimit = 3;
      const [sx, sy] = local(d * 0.8, d * 1.1);
      ctx.globalAlpha = alfa * 0.3; ctx.strokeStyle = '#2a1a0c'; ctx.lineWidth = grosor + e * 2; linea(pts, sx, sy); ctx.stroke();
      ctx.globalAlpha = alfa; ctx.strokeStyle = PAL.claro; linea(pts, 0, 0); ctx.stroke();
      ctx.strokeStyle = color; ctx.lineWidth = grosor; ctx.stroke();
      if (grosor > 6) { ctx.strokeStyle = pF(); ctx.stroke(); }
      ctx.restore();
    }

    function arco(cx, cy, r, a0, a1, color, grosor, o = {}) {
      const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) * r / 12));
      const pts = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * (i / n); pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
      trazo(pts, color, grosor, o);
    }

    function fondo() {
      const img = U.cacheado('papel-fondo', w, h, (c, W, H) => {
        c.fillStyle = PAL.fondo; c.fillRect(0, 0, W, H);
        const r = U.rng('papel-fondo');
        // manchas de tono de la cartulina
        for (let i = 0; i < 16; i++) {
          const x = r() * W, y = r() * H, s = (0.15 + r() * 0.35) * Math.max(W, H);
          const g = c.createRadialGradient(x, y, 0, x, y, s);
          const col = r() > 0.5 ? '160,120,75' : '222,196,160';
          g.addColorStop(0, `rgba(${col},0.22)`); g.addColorStop(1, `rgba(${col},0)`);
          c.fillStyle = g; c.fillRect(0, 0, W, H);
        }
        // fibras largas del kraft
        c.lineCap = 'round';
        for (let i = 0; i < (W * H) / 900; i++) {
          const x = r() * W, y = r() * H, l = 5 + r() * 26, a = (r() - 0.5) * 1.2;
          c.strokeStyle = r() > 0.5 ? `rgba(90,60,30,${0.06 + r() * 0.1})` : `rgba(240,220,190,${0.08 + r() * 0.14})`;
          c.lineWidth = 0.5 + r() * 1.1;
          c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + l * 0.5, y + (r() - 0.5) * 5, x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
        }
        for (let i = 0; i < (W * H) / 250; i++) {
          c.fillStyle = r() > 0.5 ? `rgba(70,45,20,${0.05 + r() * 0.1})` : `rgba(245,230,205,${0.05 + r() * 0.1})`;
          const s = 0.6 + r() * 1.5; c.fillRect(r() * W, r() * H, s, s);
        }
        const v = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.78);
        v.addColorStop(0, 'rgba(60,35,10,0)'); v.addColorStop(1, 'rgba(60,35,10,0.28)');
        c.fillStyle = v; c.fillRect(0, 0, W, H);
      });
      ctx.drawImage(img, 0, 0);
    }

    function post() {}

    function texto(str, x, y, tam, color, o = {}) {
      ctx.save();
      ctx.globalAlpha = o.alfa ?? 1;
      ctx.font = `${o.peso || 700} ${tam}px ${window.Escenas.fuente}`;
      ctx.textAlign = o.alinear || 'center'; ctx.textBaseline = 'middle';
      // letras recortadas: sombra dura y la letra encima
      const d = Math.max(1, Math.min(5, tam * 0.035));
      ctx.fillStyle = 'rgba(42,26,12,0.3)'; ctx.fillText(str, x + d * 0.8, y + d * 1.1);
      ctx.fillStyle = color; ctx.fillText(str, x, y);
      ctx.restore();
    }

    function rotulo(str, x, y, tam) {
      ctx.save();
      ctx.font = `700 ${tam}px ${window.Escenas.fuente}`;
      const aw = ctx.measureText(str).width / 2 + tam * 0.75, ah = tam * 0.85;
      const r = U.rng('paperot|' + str), j = () => (r() - 0.5) * tam * 0.18;
      const giro = (r() - 0.5) * 0.05;
      ctx.translate(x, y); ctx.rotate(giro);
      const q = [[-aw + j(), -ah + j()], [aw + j(), -ah + j()], [aw + j(), ah + j()], [-aw + j(), ah + j()]];
      const poli = (dx, dy) => { ctx.beginPath(); q.forEach(([a, b], i) => (i ? ctx.lineTo(a + dx, b + dy) : ctx.moveTo(a + dx, b + dy))); ctx.closePath(); };
      const d = Math.max(3, tam * 0.12);
      ctx.fillStyle = 'rgba(42,26,12,0.32)'; poli(d * 0.8, d * 1.1); ctx.fill();
      ctx.fillStyle = PAL.claro; poli(0, 0); ctx.fill();
      ctx.fillStyle = pF(); ctx.fill();
      // cinta adhesiva arriba
      ctx.save(); ctx.translate(-aw * 0.55, -ah); ctx.rotate(-0.35 + j() * 0.02);
      ctx.fillStyle = 'rgba(245,238,210,0.7)'; ctx.fillRect(-tam * 0.6, -tam * 0.22, tam * 1.2, tam * 0.44);
      ctx.restore();
      ctx.restore();
      ctx.save(); ctx.translate(x, y); ctx.rotate(giro);
      texto(str, 0, tam * 0.04, tam, PAL.tinta);
      ctx.restore();
    }

    // polígono relleno (relieves, edificios…) con el acabado del estilo: api.poligono(puntos, color, {alfa, id, sombra})
    const caminoPol = (pts) => { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); };
    const cajaPol = (pts) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; };
    function poligono(pts, color, o = {}) {
      if (pts.length < 3) return;
      const a = o.alfa ?? 1;
      ctx.save(); ctx.globalAlpha = a * 0.28; ctx.translate(5, 7); caminoPol(pts); ctx.fillStyle = '#1a120a'; ctx.fill(); ctx.restore();
      ctx.save(); ctx.globalAlpha = a; caminoPol(pts); ctx.fillStyle = color; ctx.fill();
      ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(255,252,244,0.85)'; ctx.lineWidth = 2.5; ctx.stroke(); ctx.restore();
    }
    return { pal: PAL, mancha, trazo, arco, fondo, post, texto, rotulo, poligono };
  };

  Object.assign(E.estilos.papel, { nombre: 'Papel', nameEn: 'Paper', descripcion: 'Collage de papel recortado sobre cartulina kraft, con sombra dura.', description: 'Cut-paper collage on kraft card, with hard shadows.', autor: 'ReelKit' });
})();
