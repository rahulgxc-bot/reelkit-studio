/* Estilo PLANO: vector limpio, paleta neutra (gris cálido, pizarra y coral), sombras suaves. */
(function () {
  const E = window.Escenas;
  const PAL = {
    fondo: '#F3F2EF', fondo2: '#E6E4DF', tinta: '#1D2330', claro: '#FFFFFF', acento: '#FF8A6B',
    rojo: '#E5484D', verde: '#2FA36B', azul: '#3E63DD', hoja: '#46A758', tallo: '#2F7D4A', centro: '#F5A524',
    petalo: ['#F76B8A', '#FF8FA3', '#F25C7A', '#E54666'], piel: '#F1C7A3', gris: '#A9AEB8',
  };

  E.estilos.plano = function (ctx, w, h, U) {
    function mancha(x, y, rx, ry, ang, color, o = {}) {
      const alfa = o.alfa ?? 1;
      if (alfa <= 0.004 || rx < 0.3 || ry < 0.3) return;
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang || 0); ctx.globalAlpha = alfa;
      if (o.sombra) { ctx.shadowColor = 'rgba(20,20,20,0.18)'; ctx.shadowBlur = Math.min(30, rx * 0.4); ctx.shadowOffsetY = Math.min(12, ry * 0.15); }
      ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    function trazo(pts, color, grosor, o = {}) {
      if (pts.length < 2) return;
      ctx.save(); ctx.globalAlpha = o.alfa ?? 1; ctx.strokeStyle = color; ctx.lineWidth = grosor; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke();
      ctx.restore();
    }
    function arco(cx, cy, r, a0, a1, color, grosor, o = {}) {
      ctx.save(); ctx.globalAlpha = o.alfa ?? 1; ctx.strokeStyle = color; ctx.lineWidth = grosor; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1, a1 < a0); ctx.stroke(); ctx.restore();
    }
    function fondo() {
      const img = U.cacheado('plano-fondo', w, h, (c, W, H) => {
        c.fillStyle = PAL.fondo; c.fillRect(0, 0, W, H);
        c.fillStyle = 'rgba(29,35,48,0.08)';
        for (let y = 18; y < H; y += 36) for (let x = 18; x < W; x += 36) { c.beginPath(); c.arc(x, y, 1.6, 0, Math.PI * 2); c.fill(); }
      });
      ctx.drawImage(img, 0, 0);
    }
    function post() {}
    function texto(str, x, y, tam, color, o = {}) {
      ctx.save(); ctx.globalAlpha = o.alfa ?? 1;
      ctx.font = `${o.peso || 700} ${tam}px ${window.Escenas.fuente}`;
      ctx.textAlign = o.alinear || 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = color; ctx.fillText(str, x, y); ctx.restore();
    }
    function rotulo(str, x, y, tam) {
      ctx.save(); ctx.font = `700 ${tam}px ${window.Escenas.fuente}`;
      const aw = ctx.measureText(str).width + tam * 1.2, ah = tam * 1.6;
      ctx.shadowColor = 'rgba(20,20,20,0.18)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 8;
      ctx.fillStyle = PAL.acento; ctx.beginPath(); ctx.roundRect(x - aw / 2, y - ah / 2, aw, ah, ah / 2); ctx.fill(); ctx.restore();
      texto(str, x, y + tam * 0.04, tam, PAL.tinta);
    }
    // polígono relleno (relieves, edificios…) con el acabado del estilo: api.poligono(puntos, color, {alfa, id, sombra})
    const caminoPol = (pts) => { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); };
    const cajaPol = (pts) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; };
    function poligono(pts, color, o = {}) {
      if (pts.length < 3) return;
      ctx.save(); ctx.globalAlpha = o.alfa ?? 1;
      if (o.sombra) { ctx.shadowColor = 'rgba(29,35,48,0.16)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 8; }
      caminoPol(pts); ctx.fillStyle = color; ctx.fill(); ctx.restore();
    }
    return { pal: PAL, mancha, trazo, arco, fondo, post, texto, rotulo, poligono };
  };
  Object.assign(E.estilos.plano, { nombre: 'Plano', nameEn: 'Flat', descripcion: 'Vector limpio de paleta neutra con sombras suaves.', description: 'Clean vector art with a neutral palette and soft shadows.', autor: 'ReelKit' });
})();
