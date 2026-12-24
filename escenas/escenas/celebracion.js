/* CELEBRACIÓN: dos cañones de confeti disparan desde las esquinas de abajo, el texto aparece con un golpe
   y luego sigue cayendo confeti suave. Todo es física simple en función de t (posición = v·t + g·t²).
   params: texto, cantidad (piezas por cañón), subtitulo (opcional). */
(function () {
  window.Escenas.escenas.celebracion = {
    nombre: 'Celebración',
    name: 'Celebration',
    autor: 'ReelKit',
    descripcion: 'Explosión de confeti con un texto grande. Para logros, cifras redondas, lanzamientos, "¡lo conseguimos!", finales de vídeo.',
    description: 'A burst of confetti with big text. For milestones, round numbers, launches, "we did it!", video endings.',
    params: { texto: '¡Conseguido!', subtitulo: '', cantidad: 70 },
    dibujar(api, t, p) {
      const { ctx, zona, pal, ease, clamp, mix, tono, azar } = api;
      const S = zona.s, W = api.w, H = api.h;
      const oscuro = api.oscuro(pal.fondo);
      const colT = oscuro ? pal.claro : pal.tinta;
      const cols = [pal.acento, pal.rojo, pal.verde, pal.azul, (pal.petalo || [pal.rojo])[0], oscuro ? pal.claro : tono(pal.acento, -0.2)];
      const G = H * 0.9; // gravedad (px/s²)

      // cada pieza de confeti se pinta con el pincel del estilo: redondas con mancha, tiras con un trazo corto
      const pieza = (x, y, ang, giro, col, tam, alfa, id) => {
        const vista = Math.max(0.15, Math.abs(Math.cos(giro)));
        const c = Math.cos(giro) > 0 ? col : tono(col, -0.25);
        if (id % 3 === 0) api.mancha(x, y, tam * 0.5 * vista, tam * 0.5, ang, c, { alfa, id: 'cf' + (id % 7), sombra: false });
        else {
          const l = tam * 0.55 * vista, dx = Math.cos(ang) * l, dy = Math.sin(ang) * l;
          api.trazo([[x - dx, y - dy], [x + dx, y + dy]], c, tam * 0.5, { alfa, id: 'ct' + (id % 7) });
        }
      };
      // cañones
      const n = Math.max(10, Math.round(p.cantidad));
      for (const lado of [-1, 1]) {
        const x0 = lado < 0 ? zona.x - S * 0.02 : zona.x + zona.w + S * 0.02, y0 = zona.y + zona.h * 1.02;
        for (let i = 0; i < n; i++) {
          const k = lado + ':' + i;
          const t0 = 0.05 + azar('t0', k) * 0.25;
          const tt = t - t0;
          if (tt <= 0) continue;
          const ang = -Math.PI / 2 - lado * (0.25 + azar('a', k) * 0.55);
          const v = S * (1.4 + azar('v', k) * 1.3);
          // rozamiento del aire: la velocidad horizontal se frena con el tiempo
          const fr = 1.8, frenado = (1 - Math.exp(-fr * tt)) / fr;
          const x = x0 + Math.cos(ang) * v * frenado + Math.sin(tt * 3 + i) * S * 0.02 * tt;
          const y = y0 + Math.sin(ang) * v * frenado + 0.5 * G * 0.35 * tt * tt;
          if (y > H + 40) continue;
          const alfa = clamp(1 - (tt - 2.6) / 1.2);
          if (alfa <= 0) continue;
          pieza(x, y, tt * (2 + azar('r', k) * 4), tt * (6 + azar('g', k) * 8), cols[i % cols.length], S * (0.018 + azar('s', k) * 0.016), alfa, i);
        }
      }
      // lluvia suave que sigue después
      for (let i = 0; i < 40; i++) {
        const t0 = 0.8 + azar('lt', i) * 1.5;
        if (t < t0) continue;
        const tt = t - t0;
        const x = azar('lx', i) * W + Math.sin(tt * 1.6 + i) * S * 0.04;
        const y = -20 + tt * H * (0.12 + azar('lv', i) * 0.1);
        if (y > H + 20) continue;
        pieza(x, y, tt * 1.5 + i, tt * 5 + i, cols[i % cols.length], S * 0.02, 0.9, i);
      }

      // texto con golpe
      if (p.texto) {
        const k = ease.back((t - 0.25) / 0.45);
        if (k > 0) {
          const latido = 1 + Math.sin(Math.max(0, t - 0.7) * 3) * 0.015;
          ctx.save(); ctx.translate(zona.cx, zona.cy - (p.subtitulo ? S * 0.05 : 0)); ctx.scale(k * latido, k * latido); ctx.rotate(-0.03);
          api.mancha(0, 0, S * 0.42, S * 0.14, 0, mix(pal.acento, pal.claro, oscuro ? 0 : 0.1), { id: 'placa', sombra: true });
          let tam = S * 0.1;
          ctx.font = `700 ${tam}px ${window.Escenas.fuente}`;
          const ancho = ctx.measureText(p.texto).width;
          if (ancho > S * 0.72) tam *= (S * 0.72) / ancho;
          api.texto(p.texto, 0, tam * 0.05, tam, pal.tinta);
          ctx.restore();
        }
        if (p.subtitulo) {
          const ks = ease.out((t - 0.7) / 0.4);
          api.texto(p.subtitulo, zona.cx, zona.cy + S * 0.15, S * 0.045, colT, { peso: 500, alfa: ks });
        }
      }
    },
  };
})();
