/* DINERO: una hucha en el centro; las monedas caen desde arriba, entran por la ranura y el contador sube.
   Al final la hucha da un saltito de alegría y salen unos destellos.
   params: desde, hasta (contador), moneda (símbolo), texto (debajo del número), monedas (cuántas caen). */
(function () {
  window.Escenas.escenas.dinero = {
    nombre: 'Dinero y ahorro',
    name: 'Money',
    autor: 'ReelKit',
    descripcion: 'Hucha que se llena de monedas mientras sube un contador. Para ahorro, ingresos, precios, "lo que te ahorras al mes".',
    description: 'A piggy bank filling with coins while a counter goes up. For savings, income, prices, "what you save each month".',
    params: { desde: 0, hasta: 1250, moneda: '€', texto: 'ahorrados al mes', monedas: 9 },
    dibujar(api, t, p) {
      const { zona, pal, ease, lerp, clamp, mix, tono } = api;
      const S = zona.s, cx = zona.cx;
      const oscuro = api.oscuro(pal.fondo);
      const colT = oscuro ? pal.claro : pal.tinta;
      const oro = mix(pal.acento, '#f2b134', 0.5);

      // dónde está la hucha
      const hy = zona.y + zona.h * 0.5, R = S * 0.25;
      const n = Math.max(1, Math.round(p.monedas));
      const GAP = 0.32, T0 = 0.35, CAE = 0.55;
      const finMonedas = T0 + (n - 1) * GAP + CAE;
      // saltito final y pequeños golpes cada vez que entra una moneda
      let golpe = 0;
      for (let i = 0; i < n; i++) { const dt = t - (T0 + i * GAP + CAE); if (dt > 0 && dt < 0.25) golpe = Math.max(golpe, Math.sin((dt / 0.25) * Math.PI) * 0.035); }
      const salto = t > finMonedas + 0.1 ? Math.max(0, Math.sin(clamp((t - finMonedas - 0.1) / 0.45) * Math.PI)) * S * 0.06 : 0;
      const entra = ease.back(t / 0.5);

      // sombra en el suelo
      api.mancha(cx, hy + R * 0.95, R * 0.95 * (1 - salto / (S * 0.3)), R * 0.12, 0, oscuro ? '#000000' : tono(pal.fondo, -0.35), { alfa: 0.35, id: 'sombra', sombra: false });

      const ctx = api.ctx;
      ctx.save();
      ctx.translate(cx, hy - salto);
      ctx.scale(entra * (1 + golpe), entra * (1 - golpe));
      const rosa = mix(pal.rojo, pal.claro, 0.45);
      // patas
      for (const [dx, k] of [[-0.55, 0], [-0.2, 1], [0.25, 2], [0.58, 3]]) api.mancha(R * dx, R * 0.72, R * 0.13, R * 0.2, 0, tono(rosa, -0.12), { id: 'pata' + k });
      // cola en espiral
      const cola = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI * 2.4; cola.push([-R * 1.0 - Math.cos(a) * R * 0.08 - i * R * 0.012, -R * 0.1 + Math.sin(a) * R * 0.08]); }
      api.trazo(cola, tono(rosa, -0.15), R * 0.045, { id: 'cola' });
      // cuerpo
      api.mancha(0, 0, R * 1.02, R * 0.8, 0, rosa, { id: 'cuerpo', sombra: true });
      api.mancha(-R * 0.25, -R * 0.32, R * 0.45, R * 0.22, -0.2, tono(rosa, 0.25), { alfa: 0.55, id: 'brillo', sombra: false });
      // oreja
      api.mancha(R * 0.45, -R * 0.72, R * 0.18, R * 0.24, 0.5, tono(rosa, -0.1), { id: 'oreja' });
      // hocico
      api.mancha(R * 0.98, R * 0.05, R * 0.2, R * 0.24, 0, tono(rosa, -0.08), { id: 'hocico' });
      api.mancha(R * 1.0, -R * 0.02, R * 0.035, R * 0.06, 0, tono(rosa, -0.45), { id: 'nariz1', sombra: false });
      api.mancha(R * 1.0, R * 0.12, R * 0.035, R * 0.06, 0, tono(rosa, -0.45), { id: 'nariz2', sombra: false });
      // ojo (parpadea de vez en cuando)
      const parpadeo = (t % 2.7) < 0.12 ? 0.15 : 1;
      api.mancha(R * 0.62, -R * 0.22, R * 0.07, R * 0.09 * parpadeo, 0, pal.tinta, { id: 'ojo', sombra: false });
      // ranura
      api.mancha(-R * 0.05, -R * 0.74, R * 0.3, R * 0.05, 0, tono(rosa, -0.5), { id: 'ranura', sombra: false });
      ctx.restore();

      // monedas que caen hasta la ranura
      const ry = hy - salto - R * 0.74 * entra;
      for (let i = 0; i < n; i++) {
        const t0 = T0 + i * GAP, k = (t - t0) / CAE;
        if (k <= 0 || k >= 1) continue;
        const kk = ease.in(k);
        const x0 = cx + (api.azar('mx', i) - 0.5) * S * 0.5, y0 = zona.y - S * 0.1;
        const x = lerp(x0, cx - R * 0.05, kk), y = lerp(y0, ry, kk);
        const giro = Math.abs(Math.cos(t * 9 + i)); // la moneda gira sobre sí misma
        const r = S * 0.05;
        api.mancha(x, y, r * Math.max(0.2, giro), r, 0, oro, { id: 'moneda' + i });
        if (giro > 0.55) {
          api.mancha(x, y, r * 0.72 * giro, r * 0.72, 0, tono(oro, 0.18), { id: 'mi' + i, sombra: false });
          api.texto(p.moneda, x, y + r * 0.04, r * 0.95 * giro, tono(oro, -0.45));
        }
      }

      // destellos al final
      if (t > finMonedas) {
        for (let i = 0; i < 8; i++) {
          const k = clamp((t - finMonedas - i * 0.05) / 0.9);
          if (k <= 0 || k >= 1) continue;
          const a = (i / 8) * Math.PI * 2 + 0.3, d = R * (1.1 + k * 0.5);
          api.mancha(cx + Math.cos(a) * d, hy - salto + Math.sin(a) * d * 0.8, S * 0.012 * (1 - k) + 1, S * 0.03 * (1 - k) + 1, a + Math.PI / 2, pal.acento, { alfa: 1 - k, id: 'des' + i, sombra: false });
        }
      }

      // contador
      const kN = ease.out((t - T0) / (finMonedas - T0 + 0.1));
      const valor = Math.round(lerp(p.desde, p.hasta, kN));
      const txt = valor.toLocaleString('es-ES') + ' ' + p.moneda;
      const yN = zona.y + zona.h * 0.86, tamN = S * 0.11;
      api.texto(txt, cx, yN, tamN * (1 + (t > finMonedas && t < finMonedas + 0.3 ? Math.sin((t - finMonedas) / 0.3 * Math.PI) * 0.08 : 0)), colT, { alfa: ease.out(t / 0.4) });
      if (p.texto) api.texto(p.texto, cx, yN + tamN * 0.75, tamN * 0.36, colT, { peso: 500, alfa: 0.85 * ease.out((t - 0.4) / 0.5) });
    },
  };
})();
