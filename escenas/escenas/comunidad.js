/* COMUNIDAD: una flor (tu comunidad) con abejas (miembros) revoloteando.
   params: miembros (abejas que están), nuevos (llegan volando), bajas (se van y se apagan), texto (rótulo abajo). */
(function () {
  window.Escenas.escenas.comunidad = {
    nombre: 'Comunidad',
    name: 'Community',
    autor: 'ReelKit',
    descripcion: 'Flor = tu comunidad o tu negocio; abejas = personas. Para seguidores, clientes, actividad, gente que llega (nuevos) o se va (bajas).',
    description: 'Flower = your community or business; bees = people. For followers, customers, activity, people arriving (new) or leaving (churn).',
    params: { miembros: 7, nuevos: 0, bajas: 0, texto: '' },
    dibujar(api, t, p) {
      const { zona, pal, azar, ruido, ease, lerp, mix, tono } = api;
      const S = zona.s, cx = zona.cx, fy = zona.y + zona.h * 0.42, F = S * 0.17;
      const pie = zona.y + zona.h * 0.97;

      // hierba al pie
      for (let i = 0; i < 46; i++) {
        const x = zona.x + (i / 45) * zona.w + (azar('hx', i) - 0.5) * 30;
        const alto = S * (0.07 + azar('hh', i) * 0.07);
        const sw = Math.sin(t * 1.3 + i * 0.7) * 0.08;
        api.mancha(x, pie - alto * 0.45, S * 0.012, alto * 0.55, sw + (azar('ha', i) - 0.5) * 0.4,
          tono(pal.hoja, (azar('hc', i) - 0.5) * 0.3), { alfa: 0.9, id: 'h' + i });
      }

      // tallo y hojas
      const tallo = [];
      for (let i = 0; i <= 16; i++) {
        const k = i / 16;
        tallo.push([cx + Math.sin(k * 2.4 + 0.4) * F * 0.18 * (1 - k * 0.3) + Math.sin(t * 0.8) * F * 0.04 * (1 - k), lerp(fy + F * 0.3, pie, k)]);
      }
      api.trazo(tallo, pal.tallo, F * 0.12, { id: 'tallo' });
      for (const [lado, k] of [[-1, 0.45], [1, 0.62]]) {
        const [tx, ty] = tallo[Math.round(k * 16)];
        for (let j = 0; j < 7; j++) {
          api.mancha(tx + lado * (F * 0.16 + j * F * 0.09), ty - j * F * 0.05, F * (0.12 + j * 0.012), F * (0.06 + j * 0.006),
            lado * 0.55 - j * 0.03 * lado + Math.sin(t * 1.1 + lado) * 0.05, j % 2 ? pal.hoja : tono(pal.hoja, -0.12), { id: 'hoja' + lado + j });
        }
      }

      // pétalos (tres capas) con brisa
      const brisa = Math.sin(t * 0.9) * 0.035;
      for (let capa = 0; capa < 3; capa++) {
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2 + capa * 0.13 + brisa;
          const d = F * (0.42 + capa * 0.13);
          api.mancha(cx + Math.cos(a) * d, fy + Math.sin(a) * d * 0.88, F * (0.5 - capa * 0.07), F * (0.24 - capa * 0.025), a,
            pal.petalo[(i + capa) % pal.petalo.length], { alfa: 0.82 + capa * 0.06, id: 'p' + capa + '-' + i });
        }
      }
      // centro
      for (let r = 0; r < 3; r++) {
        const n = 7 + r * 6;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + r * 0.4, d = F * (0.05 + r * 0.075);
          api.mancha(cx + Math.cos(a) * d, fy + Math.sin(a) * d, F * 0.075, F * 0.06, a, tono(pal.centro, (azar('c', r, i) - 0.5) * 0.3), { id: 'c' + r + i });
        }
      }

      // polen
      for (let k = 0; k < 18; k++) {
        const ph = (t * 0.17 + k / 18) % 1;
        const x = cx + (azar('px', k) - 0.5) * F * 1.3 + Math.sin(ph * 6 + k) * F * 0.2;
        const y = fy - ph * S * 0.38;
        api.mancha(x, y, F * 0.035, F * 0.03, 0, pal.acento, { alfa: Math.sin(ph * Math.PI) * 0.75, id: 'pol', sombra: false });
      }

      // abejas
      const total = p.miembros + p.nuevos;
      const abejas = [];
      for (let i = 0; i < total; i++) {
        const rxo = S * (0.2 + azar('o', i) * 0.2), ryo = rxo * (0.42 + azar('e', i) * 0.22);
        const dir = azar('d', i) > 0.35 ? 1 : -1, vel = (0.45 + azar('v', i) * 0.45) * dir;
        const ang = azar('a', i) * Math.PI * 2 + vel * t;
        let x = cx + Math.cos(ang) * rxo + ruido(t * 0.9, 'bx' + i) * S * 0.02;
        let y = fy + Math.sin(ang) * ryo + Math.sin(t * 1.4 + i) * S * 0.022;
        let rumbo = Math.atan2(Math.cos(ang) * ryo * vel, -Math.sin(ang) * rxo * vel);
        let alfa = 1, gris = 0;
        if (i >= p.miembros) { // nuevos: llegan desde fuera
          const t0 = 0.3 + (i - p.miembros) * 0.45, k = ease.out((t - t0) / 1.5);
          const sx = azar('sx', i) > 0.5 ? zona.x - S * 0.15 : zona.x + zona.w + S * 0.15, sy = zona.y + azar('sy', i) * zona.h * 0.8;
          if (t < t0) { alfa = 0; } else if (k < 1) { rumbo = Math.atan2(y - sy, x - sx); }
          x = lerp(sx, x, k); y = lerp(sy, y, k);
        } else if (i < p.bajas) { // bajas: se van y se apagan
          const t0 = 0.8 + i * 0.55, k = ease.in((t - t0) / 2.2);
          if (k > 0) {
            const ex = cx + (azar('ex', i) > 0.5 ? 1 : -1) * S * 0.9, ey = zona.y - S * 0.15;
            rumbo = Math.atan2(ey - y, ex - x);
            x = lerp(x, ex, k); y = lerp(y, ey, k); alfa = 1 - k * 0.85; gris = Math.min(1, k * 1.6);
          }
        }
        if (alfa > 0.01) abejas.push({ i, x, y, rumbo, alfa, gris, tam: S * 0.045 * (0.85 + azar('t', i) * 0.3) });
      }
      abejas.sort((a, b) => a.y - b.y);
      for (const b of abejas) abeja(api, b, t);

      if (p.texto) api.rotulo(p.texto, cx, zona.y + zona.h * 0.08, S * 0.05);
      void mix;
    },
  };

  function abeja(api, b, t) {
    const { ctx, pal, mix } = api;
    const s = b.tam, amarillo = mix('#e0a820', pal.gris || '#999999', b.gris), negro = mix(pal.tinta, pal.gris || '#999999', b.gris * 0.6);
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.rumbo);
    const ala = 0.45 + Math.sin(t * 42 + b.i * 1.7) * 0.55;
    for (const lado of [-1, 1]) {
      api.mancha(-s * 0.1, lado * s * 0.55 * ala, s * 0.62, s * 0.3, lado * 0.3 * ala, '#f2eee0', { alfa: 0.45 * b.alfa, id: 'ala', sombra: false });
    }
    api.mancha(-s * 0.3, 0, s * 0.55, s * 0.4, 0, amarillo, { alfa: b.alfa, id: 'abd' });
    api.mancha(-s * 0.45, 0, s * 0.1, s * 0.38, 0, negro, { alfa: b.alfa * 0.9, id: 'r1', sombra: false });
    api.mancha(-s * 0.15, 0, s * 0.1, s * 0.4, 0, negro, { alfa: b.alfa * 0.9, id: 'r2', sombra: false });
    api.mancha(s * 0.22, 0, s * 0.3, s * 0.3, 0, negro, { alfa: b.alfa, id: 'tor' });
    api.mancha(s * 0.5, 0, s * 0.2, s * 0.2, 0, negro, { alfa: b.alfa, id: 'cab' });
    api.mancha(s * 0.58, -s * 0.07, s * 0.05, s * 0.05, 0, '#fff6d8', { alfa: b.alfa * 0.8, id: 'ojo', sombra: false });
    ctx.restore();
  }
})();
