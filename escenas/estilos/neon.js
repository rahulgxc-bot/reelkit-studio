/* Estilo NEÓN: noche azul con rejilla en perspectiva, formas de tubo de neón con halo, líneas de escaneo y viñeta. */
(function () {
  const E = window.Escenas;
  const PAL = {
    fondo: '#07081a', fondo2: '#1a1244', tinta: '#e4f6ff', claro: '#f6f2ff', acento: '#ffe23d',
    rojo: '#ff3d7f', verde: '#39ff88', azul: '#27e3ff', hoja: '#39ff88', tallo: '#1fe07a', centro: '#ffd23d',
    petalo: ['#ff2bd6', '#ff3d7f', '#ff5ce0', '#c43dff', '#ff47a8', '#ff2bd6'], piel: '#ffb38a', gris: '#3a3f6e',
  };

  E.estilos.neon = function (ctx, w, h, U) {
    const { mix } = U;
    const nucleos = new Map();
    const nucleo = (c) => { let v = nucleos.get(c); if (!v) { v = mix(c, '#ffffff', 0.72); nucleos.set(c, v); } return v; };

    function tubo(lw, color, alfa) {
      // halo ancho, tubo de color y núcleo casi blanco (sin shadowBlur: los halos hacen el resplandor)
      ctx.strokeStyle = color;
      ctx.globalAlpha = alfa * 0.1; ctx.lineWidth = lw * 6; ctx.stroke();
      ctx.globalAlpha = alfa * 0.2; ctx.lineWidth = lw * 3.4; ctx.stroke();
      ctx.globalAlpha = alfa * 0.4; ctx.lineWidth = lw * 1.9; ctx.stroke();
      ctx.globalAlpha = alfa * 0.95; ctx.lineWidth = lw; ctx.stroke();
      ctx.strokeStyle = nucleo(color); ctx.globalAlpha = alfa * 0.9; ctx.lineWidth = Math.max(0.6, lw * 0.4); ctx.stroke();
    }

    function mancha(x, y, rx, ry, ang, color, o = {}) {
      const alfa = o.alfa ?? 1;
      if (alfa <= 0.004 || rx < 0.3 || ry < 0.3) return;
      ctx.save();
      ctx.translate(x, y); ctx.rotate(ang || 0);
      const m = Math.min(rx, ry);
      ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      if (m < 3.5) { // chispa: punto lleno brillante
        ctx.fillStyle = color; ctx.globalAlpha = alfa * 0.35;
        ctx.beginPath(); ctx.ellipse(0, 0, rx * 2, ry * 2, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = nucleo(color); ctx.globalAlpha = alfa;
        ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore(); return;
      }
      // relleno muy tenue
      ctx.fillStyle = color; ctx.globalAlpha = alfa * 0.16; ctx.fill();
      const lw = Math.max(1.2, Math.min(4.5, m * 0.16));
      tubo(lw, color, alfa);
      ctx.restore();
    }

    function trazo(pts, color, grosor, o = {}) {
      if (pts.length < 2) return;
      const alfa = o.alfa ?? 1;
      ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      // tubo: grosor pedido = diámetro del halo intermedio
      const lw = Math.max(1, grosor * 0.5);
      ctx.strokeStyle = color;
      ctx.globalAlpha = alfa * 0.08; ctx.lineWidth = grosor * 2.6; ctx.stroke();
      ctx.globalAlpha = alfa * 0.16; ctx.lineWidth = grosor * 1.7; ctx.stroke();
      ctx.globalAlpha = alfa * 0.32; ctx.lineWidth = grosor * 1.05; ctx.stroke();
      ctx.globalAlpha = alfa * 0.95; ctx.lineWidth = lw; ctx.stroke();
      ctx.strokeStyle = nucleo(color); ctx.globalAlpha = alfa * 0.95; ctx.lineWidth = Math.max(0.8, lw * 0.4); ctx.stroke();
      ctx.restore();
    }

    function arco(cx, cy, r, a0, a1, color, grosor, o = {}) {
      const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) * r / 10));
      const pts = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * (i / n); pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
      trazo(pts, color, grosor, o);
    }

    function fondo() {
      const img = U.cacheado('neon-fondo', w, h, (c, W, H) => {
        const g = c.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, '#05061a'); g.addColorStop(0.55, PAL.fondo); g.addColorStop(0.72, '#120a30'); g.addColorStop(1, '#05040f');
        c.fillStyle = g; c.fillRect(0, 0, W, H);
        const r = U.rng('neon-fondo');
        // estrellas
        for (let i = 0; i < (W * H) / 2500; i++) {
          c.fillStyle = `rgba(200,210,255,${0.08 + r() * 0.3})`; const s = 0.6 + r() * 1.3;
          c.fillRect(r() * W, r() * H * 0.68, s, s);
        }
        // resplandor del horizonte
        const hy = H * 0.72;
        const hg = c.createRadialGradient(W / 2, hy, 0, W / 2, hy, W * 0.75);
        hg.addColorStop(0, 'rgba(255,43,214,0.22)'); hg.addColorStop(0.5, 'rgba(120,40,255,0.08)'); hg.addColorStop(1, 'rgba(120,40,255,0)');
        c.fillStyle = hg; c.fillRect(0, 0, W, H);
        // rejilla en perspectiva bajo el horizonte
        c.save(); c.beginPath(); c.rect(0, hy, W, H - hy); c.clip();
        const linea = (x0, y0, x1, y1, col, a) => {
          c.strokeStyle = col;
          c.globalAlpha = a * 0.25; c.lineWidth = 6; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
          c.globalAlpha = a; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
        };
        for (let i = -14; i <= 14; i++) linea(W / 2 + i * W * 0.012, hy, W / 2 + i * W * 0.2, H * 1.05, '#ff2bd6', 0.22);
        for (let k = 1; k < 16; k++) { const y = hy + (H - hy) * Math.pow(k / 15, 2.2); linea(0, y, W, y, '#27e3ff', 0.08 + 0.18 * (k / 15)); }
        c.restore();
        c.globalAlpha = 1;
        c.strokeStyle = 'rgba(255,90,230,0.45)'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, hy); c.lineTo(W, hy); c.stroke();
      });
      ctx.drawImage(img, 0, 0);
    }

    function post() {
      // (sin bloom de pantalla completa: leer el propio lienzo cada fotograma cuesta más que todo el dibujo;
      //  el resplandor sale de los halos de cada tubo)
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      const img = U.cacheado('neon-post', w, h, (c, W, H) => {
        c.fillStyle = 'rgba(0,0,0,0.16)';
        for (let y = 0; y < H; y += 4) c.fillRect(0, y, W, 1.5);
        const v = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
        v.addColorStop(0, 'rgba(0,0,10,0)'); v.addColorStop(1, 'rgba(0,0,10,0.55)');
        c.fillStyle = v; c.fillRect(0, 0, W, H);
      });
      ctx.drawImage(img, 0, 0);
      ctx.restore();
    }

    function texto(str, x, y, tam, color, o = {}) {
      ctx.save();
      ctx.font = `${o.peso || 700} ${tam}px ${window.Escenas.fuente}`;
      ctx.textAlign = o.alinear || 'center'; ctx.textBaseline = 'middle';
      const a = o.alfa ?? 1;
      ctx.globalAlpha = a; ctx.fillStyle = color;
      ctx.shadowColor = color === PAL.claro || color === PAL.tinta ? '#27e3ff' : color;
      ctx.shadowBlur = Math.min(24, tam * 0.3);
      ctx.fillText(str, x, y);
      ctx.shadowBlur = 0; ctx.shadowColor = 'rgba(0,0,0,0)';
      ctx.fillStyle = nucleo(color); ctx.globalAlpha = a * 0.9; ctx.fillText(str, x, y);
      ctx.restore();
    }

    function rotulo(str, x, y, tam) {
      ctx.save();
      ctx.font = `700 ${tam}px ${window.Escenas.fuente}`;
      const aw = ctx.measureText(str).width + tam * 1.4, ah = tam * 1.7;
      ctx.beginPath(); ctx.roundRect(x - aw / 2, y - ah / 2, aw, ah, ah * 0.3);
      ctx.fillStyle = '#ff2bd6'; ctx.globalAlpha = 0.12; ctx.fill();
      ctx.shadowColor = '#ff2bd6'; ctx.shadowBlur = 16;
      ctx.lineJoin = 'round'; tubo(Math.max(2, tam * 0.07), '#ff2bd6', 1);
      ctx.restore();
      texto(str, x, y + tam * 0.04, tam, PAL.claro);
    }

    // polígono relleno (relieves, edificios…) con el acabado del estilo: api.poligono(puntos, color, {alfa, id, sombra})
    const caminoPol = (pts) => { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); };
    const cajaPol = (pts) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; };
    function poligono(pts, color, o = {}) {
      if (pts.length < 3) return;
      const a = o.alfa ?? 1;
      ctx.save(); caminoPol(pts); ctx.globalAlpha = a * 0.9; ctx.fillStyle = mix(color, PAL.fondo, 0.8); ctx.fill(); ctx.restore();
      trazo([...pts, pts[0]], color, 5, { alfa: a });
    }
    return { pal: PAL, mancha, trazo, arco, fondo, post, texto, rotulo, poligono };
  };
  Object.assign(E.estilos.neon, { nombre: 'Neón', nameEn: 'Neon', descripcion: 'Noche azul con rejilla en perspectiva y tubos de neón con halo.', description: 'Blue night with a perspective grid and glowing neon tubes.', autor: 'ReelKit' });
})();
