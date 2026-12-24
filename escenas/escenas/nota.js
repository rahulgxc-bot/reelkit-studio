/* NOTA: marcador semicircular que sube hasta la nota, el número cuenta y cinco barras (ejes) se llenan.
   params: valor (0-100), ejes [5 valores], nombres [5 textos], titulo. */
(function () {
  window.Escenas.escenas.nota = {
    nombre: 'Nota',
    name: 'Note',
    autor: 'ReelKit',
    descripcion: 'Marcador con una nota de 0 a 100 y cinco barras. Para puntuaciones, valoraciones, "cómo está tu negocio", comparativas.',
    description: 'A scoreboard with a 0-100 score and five bars. For scores, ratings, "how your business is doing", comparisons.',
    params: { valor: 41, ejes: [38, 57, 26, 44, 40], nombres: ['Constancia', 'Calidad', 'Alcance', 'Respuesta', 'Ventas'], titulo: 'Tu puntuación' },
    dibujar(api, t, p) {
      const { zona, pal, ease, mix, tono } = api;
      const S = zona.s, cx = zona.cx;
      const gy = zona.y + zona.h * 0.43, R = S * 0.26, G = S * 0.055;
      const colorDe = (v) => (v < 35 ? pal.rojo : v < 55 ? mix(pal.rojo, pal.acento, (v - 35) / 20) : mix(pal.acento, pal.verde, Math.min(1, (v - 55) / 25)));

      api.texto(p.titulo, cx, zona.y + zona.h * 0.07, S * 0.06, esOscuro(api, pal.fondo) ? pal.claro : pal.tinta, { alfa: ease.out(t / 0.5) });

      // pista del marcador y marcas
      api.arco(cx, gy, R, Math.PI, Math.PI * 2, tono(pal.gris || '#999999', 0.25), G, { id: 'pista', alfa: 0.9 });
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI + (i / 10) * Math.PI;
        api.mancha(cx + Math.cos(a) * (R + G * 1.1), gy + Math.sin(a) * (R + G * 1.1), S * 0.006, S * 0.018, a + Math.PI / 2, pal.tinta, { alfa: 0.5, id: 'm' + i, sombra: false });
      }

      // avance: sube con rebote y se asienta
      const k = ease.out(t / 1.6);
      const temblor = t > 1.6 ? Math.sin(t * 9) * 0.012 * Math.exp(-(t - 1.6) * 2.5) : 0;
      const v = p.valor * k;
      if (v > 0.5) api.arco(cx, gy, R, Math.PI, Math.PI + Math.PI * (v / 100), colorDe(v), G, { id: 'progreso' });

      // aguja
      const aa = Math.PI + Math.PI * (v / 100 + temblor);
      api.trazo([[cx, gy], [cx + Math.cos(aa) * R * 0.86, gy + Math.sin(aa) * R * 0.86]], pal.tinta, S * 0.016, { id: 'aguja' });
      api.mancha(cx, gy, S * 0.03, S * 0.03, 0, pal.tinta, { id: 'eje' });

      // número
      const colTexto = esOscuro(api, pal.fondo) ? pal.claro : pal.tinta;
      api.texto(String(Math.round(v)), cx, gy + S * 0.14, S * 0.17, colTexto);
      api.texto('de 100', cx, gy + S * 0.23, S * 0.035, colTexto, { peso: 500, alfa: 0.75 });

      // ejes
      const x0 = zona.x + zona.w * 0.1, x1 = zona.x + zona.w * 0.9, bx0 = zona.x + zona.w * 0.42;
      for (let i = 0; i < p.ejes.length; i++) {
        const y = zona.y + zona.h * (0.735 + i * 0.056);
        const kk = ease.out((t - 0.9 - i * 0.18) / 1.0);
        if (kk <= 0) continue;
        api.texto(p.nombres[i] || '', x0, y, S * 0.036, colTexto, { alinear: 'left', peso: 500, alfa: kk });
        api.trazo([[bx0, y], [x1 - S * 0.09, y]], tono(pal.gris || '#999999', 0.3), S * 0.024, { id: 'b' + i, alfa: 0.8 * kk });
        const fin = bx0 + (x1 - S * 0.09 - bx0) * (p.ejes[i] / 100) * kk;
        if (fin > bx0 + 2) api.trazo([[bx0, y], [fin, y]], colorDe(p.ejes[i]), S * 0.024, { id: 'bf' + i });
        api.texto(String(Math.round(p.ejes[i] * kk)), x1, y, S * 0.036, colTexto, { alinear: 'right', alfa: kk });
      }
    },
  };

  function esOscuro(api, c) {
    const [r, g, b] = api.hexA(c);
    return 0.299 * r + 0.587 * g + 0.114 * b < 110;
  }
})();
