/* PASOS: una lista de pasos que entran uno a uno; cada número se rellena, una línea los va uniendo
   y a cada paso se le pone su check. Sirve para "en 3 pasos", tutoriales y listas.
   params: titulo, pasos [textos], cada (segundos entre pasos). */
(function () {
  window.Escenas.escenas.pasos = {
    nombre: 'Lista de pasos',
    name: 'Steps',
    autor: 'ReelKit',
    descripcion: 'Pasos numerados que entran uno a uno, se unen con una línea y se marcan con un check. Para tutoriales, "en 3 pasos", listas y procesos.',
    description: 'Numbered steps that come in one by one, get joined by a line and ticked off. For tutorials, "in 3 steps", lists and processes.',
    params: { titulo: 'Cómo hacerlo', pasos: ['Graba el vídeo', 'Súbelo al editor', 'Elige un estilo', 'Publica'], cada: 0.7 },
    dibujar(api, t, p) {
      const { zona, pal, ease, clamp, mix, tono, lerp } = api;
      const S = zona.s;
      const oscuro = api.oscuro(pal.fondo);
      const colT = oscuro ? pal.claro : pal.tinta;
      const pasos = (p.pasos || []).slice(0, 6);
      const n = Math.max(1, pasos.length);
      const cada = p.cada || 0.7;

      const hayTitulo = !!p.titulo;
      const y0 = zona.y + zona.h * (hayTitulo ? 0.25 : 0.12), y1 = zona.y + zona.h * 0.9;
      const paso = n > 1 ? (y1 - y0) / (n - 1) : 0;
      const yDe = (i) => (n > 1 ? y0 + i * paso : (y0 + y1) / 2);
      const R = Math.min(S * 0.06, paso * 0.32 || S * 0.06);
      const xC = zona.x + zona.w * 0.14, xT = xC + R * 1.9;
      const tam = Math.min(S * 0.056, R * 0.95);

      if (hayTitulo) {
        const k = ease.out(t / 0.4);
        api.texto(p.titulo, zona.cx, zona.y + zona.h * 0.08, S * 0.07, colT, { alfa: k });
        api.trazo([[zona.cx - S * 0.12 * k, zona.y + zona.h * 0.135], [zona.cx + S * 0.12 * k, zona.y + zona.h * 0.135]], pal.acento, S * 0.012, { id: 'subr', alfa: k });
      }

      // línea que une los círculos y avanza con los pasos
      const T0 = 0.35;
      const avance = clamp((t - T0) / (cada * Math.max(1, n - 1) + 0.001));
      if (n > 1) {
        api.trazo([[xC, yDe(0)], [xC, yDe(n - 1)]], tono(pal.gris || '#999999', oscuro ? -0.2 : 0.3), R * 0.22, { id: 'guia', alfa: 0.7 * ease.out(t / 0.4) });
        const yA = lerp(yDe(0), yDe(n - 1), avance);
        if (yA > yDe(0) + 1) api.trazo([[xC, yDe(0)], [xC, yA]], pal.acento, R * 0.22, { id: 'avance' });
      }

      pasos.forEach((txt, i) => {
        const ti = T0 + i * cada;
        const k = ease.back((t - ti) / 0.45);
        if (k <= 0) return;
        const y = yDe(i);
        const hecho = ease.out((t - ti - cada * 0.75) / 0.3);
        const ctx = api.ctx;
        // círculo con número (o check cuando está hecho)
        ctx.save(); ctx.translate(xC, y); ctx.scale(k, k);
        api.mancha(0, 0, R, R, 0, mix(pal.acento, pal.verde, hecho), { id: 'c' + i, sombra: true });
        if (hecho < 0.5) api.texto(String(i + 1), 0, R * 0.05, R * 1.05, pal.tinta, { alfa: 1 - hecho * 2 });
        else {
          const s = (hecho - 0.5) * 2;
          const a = [-R * 0.42, R * 0.02], b = [-R * 0.1, R * 0.34], c = [R * 0.45, -R * 0.3];
          const pts = [a, [lerp(a[0], b[0], clamp(s * 2)), lerp(a[1], b[1], clamp(s * 2))]];
          if (s > 0.5) pts.push([lerp(b[0], c[0], clamp(s * 2 - 1)), lerp(b[1], c[1], clamp(s * 2 - 1))]);
          api.trazo(pts, pal.claro, R * 0.22, { id: 'ck' + i });
        }
        ctx.restore();
        // texto que entra desde la derecha
        const kt = ease.out((t - ti - 0.08) / 0.45);
        api.texto(txt, xT + (1 - kt) * S * 0.08, y + R * 0.05, tam, colT, { alinear: 'left', alfa: kt * (0.75 + 0.25 * (1 - hecho * 0.3)) });
      });
    },
  };
})();
