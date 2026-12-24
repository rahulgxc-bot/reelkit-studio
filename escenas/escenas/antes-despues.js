/* ANTES / DESPUÉS: dos paneles. Primero aparece el "antes" (gris, barras bajas y temblonas, garabato de lío);
   una cortina barre de izquierda a derecha y descubre el "después" (barras altas, color y un check).
   params: antes, despues (títulos), valorAntes, valorDespues (números que cuentan), sufijo, texto (rótulo abajo). */
(function () {
  window.Escenas.escenas['antes-despues'] = {
    nombre: 'Antes y después',
    name: 'Before and after',
    autor: 'ReelKit',
    descripcion: 'Comparación en dos paneles: antes (gris, caótico) y después (ordenado, en color) con números. Para resultados, cambios, transformaciones, "así estaba y así está".',
    description: 'Two-panel comparison: before (gray, messy) and after (tidy, in color) with numbers. For results, changes, transformations, "how it was and how it is now".',
    params: { antes: 'Antes', despues: 'Después', valorAntes: 12, valorDespues: 87, sufijo: '%', texto: '' },
    dibujar(api, t, p) {
      const { zona, pal, ease, clamp, mix, tono, lerp } = api;
      const S = zona.s;
      const oscuro = api.oscuro(pal.fondo);
      const colT = oscuro ? pal.claro : pal.tinta;
      const gris = pal.gris || '#999999';
      const margen = zona.w * 0.04, hueco = zona.w * 0.04;
      const pw = (zona.w - margen * 2 - hueco) / 2;
      const top = zona.y + zona.h * 0.12, ph = zona.h * (p.texto ? 0.68 : 0.76);
      const xA = zona.x + margen, xD = xA + pw + hueco;
      const ctx = api.ctx;

      // panel: relleno liso + borde con el trazo del estilo (así queda bien en neón, tiza, acuarela…)
      const panel = (x, k, fondo, id) => {
        const r = S * 0.035;
        ctx.save(); ctx.globalAlpha = k * 0.92; ctx.fillStyle = fondo;
        if (!oscuro) { ctx.shadowColor = 'rgba(0,0,0,0.14)'; ctx.shadowBlur = S * 0.03; ctx.shadowOffsetY = S * 0.01; }
        api.rr(ctx, x, top, pw, ph, r); ctx.fill(); ctx.restore();
        const q = r * 0.3;
        api.trazo([[x + r, top], [x + pw - r, top], [x + pw - q, top + q], [x + pw, top + r], [x + pw, top + ph - r], [x + pw - q, top + ph - q], [x + pw - r, top + ph], [x + r, top + ph], [x + q, top + ph - q], [x, top + ph - r], [x, top + r], [x + q, top + q], [x + r, top]],
          oscuro ? tono(fondo, 0.25) : tono(fondo, -0.12), S * 0.006, { alfa: k, id: id + 'b' });
      };

      // ---- ANTES ----
      const kA = ease.out(t / 0.5);
      const fondoA = oscuro ? tono(pal.fondo, 0.08) : mix(pal.claro, gris, 0.22);
      panel(xA, kA, fondoA, 'pa');
      api.texto(p.antes, xA + pw / 2, top + ph * 0.09, S * 0.055, colT, { alfa: kA * 0.8 });
      // garabato de lío
      const gar = [];
      for (let i = 0; i <= 40; i++) {
        const k = i / 40, a = k * Math.PI * 9;
        gar.push([xA + pw * 0.5 + Math.cos(a) * pw * (0.18 + api.ruido(k * 6, 'gx') * 0.08) + Math.sin(t * 7 + i) * 1.5, top + ph * 0.3 + Math.sin(a * 1.3) * ph * 0.07 + api.ruido(k * 5, 'gy') * ph * 0.03]);
      }
      const nG = Math.floor(gar.length * clamp((t - 0.2) / 0.8));
      if (nG > 1) api.trazo(gar.slice(0, nG), tono(gris, oscuro ? 0.1 : -0.25), S * 0.008, { id: 'garabato', alfa: 0.85 });
      // barras bajas y temblonas
      const base = top + ph * 0.8, bw = pw * 0.12;
      for (let i = 0; i < 5; i++) {
        const v = 0.12 + api.azar('ba', i) * 0.22;
        const k = ease.out((t - 0.3 - i * 0.08) / 0.6);
        const hh = ph * 0.32 * v * 2 * k * (1 + Math.sin(t * 5 + i * 2) * 0.05);
        const x = xA + pw * 0.16 + i * pw * 0.17;
        if (hh > 2) api.trazo([[x + bw / 2, base - bw / 2], [x + bw / 2, Math.min(base - bw / 2, base - hh + bw / 2)]], tono(gris, oscuro ? 0 : -0.1), bw, { alfa: 0.9, id: 'bA' + i });
      }
      const vA = Math.round(lerp(0, p.valorAntes, ease.out((t - 0.3) / 0.9)));
      api.texto(vA + p.sufijo, xA + pw / 2, top + ph * 0.91, S * 0.075, tono(gris, oscuro ? 0.2 : -0.35), { alfa: kA });

      // ---- cortina que descubre el DESPUÉS ----
      const TC = 1.3;
      const kC = ease.io((t - TC) / 0.7);
      if (kC > 0) {
        ctx.save();
        ctx.beginPath(); ctx.rect(xD - 2, top - S * 0.05, (pw + 4) * kC, ph + S * 0.1); ctx.clip();
        panel(xD, 1, oscuro ? tono(pal.fondo, 0.14) : pal.claro, 'pd');
        api.texto(p.despues, xD + pw / 2, top + ph * 0.09, S * 0.055, colT);
        // check grande
        const kk = ease.out((t - TC - 0.5) / 0.5);
        const ck = [[-0.13, 0.0], [-0.03, 0.1], [0.15, -0.1]].map(([dx, dy]) => [xD + pw / 2 + dx * pw * 1.2, top + ph * 0.3 + dy * pw * 1.2]);
        if (kk > 0) {
          api.mancha(xD + pw / 2, top + ph * 0.3, pw * 0.25 * ease.back(kk), pw * 0.25 * ease.back(kk), 0, mix(pal.verde, pal.claro, oscuro ? 0 : 0.75), { id: 'cc', sombra: false, alfa: oscuro ? 0.3 : 1 });
          const seg = kk * 2;
          const pts = [ck[0], [lerp(ck[0][0], ck[1][0], clamp(seg)), lerp(ck[0][1], ck[1][1], clamp(seg))]];
          if (seg > 1) pts.push([lerp(ck[1][0], ck[2][0], clamp(seg - 1)), lerp(ck[1][1], ck[2][1], clamp(seg - 1))]);
          api.trazo(pts, pal.verde, S * 0.028, { id: 'check' });
        }
        // barras altas y ordenadas
        const cols = [pal.azul, pal.verde, pal.acento, pal.rojo, pal.verde];
        for (let i = 0; i < 5; i++) {
          const v = 0.62 + i * 0.09;
          const k = ease.back((t - TC - 0.35 - i * 0.08) / 0.6);
          const hh = ph * 0.38 * v * k;
          const x = xD + pw * 0.16 + i * pw * 0.17;
          if (hh > 2) api.trazo([[x + bw / 2, base - bw / 2], [x + bw / 2, Math.min(base - bw / 2, base - hh + bw / 2)]], cols[i % cols.length], bw, { id: 'bD' + i });
        }
        const vD = Math.round(lerp(p.valorAntes, p.valorDespues, ease.out((t - TC - 0.3) / 1.0)));
        api.texto(vD + p.sufijo, xD + pw / 2, top + ph * 0.91, S * 0.075, pal.verde);
        ctx.restore();
        // borde de la cortina
        if (kC < 1) api.trazo([[xD + pw * kC, top - S * 0.02], [xD + pw * kC, top + ph + S * 0.02]], pal.acento, S * 0.01, { id: 'cortina' });
      }

      // flecha entre los dos
      const kF = ease.back((t - TC + 0.2) / 0.4);
      if (kF > 0) {
        const fx = xA + pw + hueco / 2, fy = top + ph * 0.5;
        ctx.save(); ctx.translate(fx, fy); ctx.scale(kF, kF);
        api.mancha(0, 0, S * 0.045, S * 0.045, 0, pal.acento, { id: 'fl', sombra: true });
        api.trazo([[-S * 0.018, 0], [S * 0.018, 0]], pal.tinta, S * 0.01, { id: 'f1' });
        api.trazo([[S * 0.002, -S * 0.016], [S * 0.02, 0], [S * 0.002, S * 0.016]], pal.tinta, S * 0.01, { id: 'f2' });
        ctx.restore();
      }

      if (p.texto) api.rotulo(p.texto, zona.cx, zona.y + zona.h * 0.92, S * 0.048);
    },
  };
})();
