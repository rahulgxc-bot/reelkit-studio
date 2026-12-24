/* PAISAJE: fondo animado a pantalla completa con profundidad por capas (parallax):
   cielo según la hora → astro con halo y rayos → nubes → montes lejanos con neblina → ciudad opcional → colinas → hierba.
   Una sola fuente de luz manda; lo lejano es más claro y del color del horizonte. La cámara se desliza despacio.
   params: hora ('amanecer' | 'dia' | 'atardecer' | 'noche'), ciudad (true/false), confeti (true/false),
           velocidad (de la cámara, 1 = normal), texto (rótulo arriba, opcional). */
(function () {
  const HORAS = {
    amanecer: { sombra: 0.25, cielo: ['#2c3e70', '#e58f8a', '#ffd3a1'], horizonte: '#ffe2bd', luz: '#ffd9a0', astro: 'sol', ax: 0.72, ay: 0.44, estrellas: 0.2 },
    dia: { sombra: 0, cielo: ['#2f78d0', '#7fbef0', '#d6edf9'], horizonte: '#f3ead2', luz: '#fff4d6', astro: 'sol', ax: 0.24, ay: 0.33, estrellas: 0 },
    atardecer: { sombra: 0.3, cielo: ['#1d3550', '#c4673f', '#f5b45a'], horizonte: '#ffd98a', luz: '#ffc35a', astro: 'sol', ax: 0.3, ay: 0.42, estrellas: 0.1 },
    noche: { sombra: 0.62, cielo: ['#060b1c', '#122046', '#2b3d6b'], horizonte: '#4c5f8c', luz: '#f2e6b8', astro: 'luna', ax: 0.76, ay: 0.16, estrellas: 1 },
  };

  window.Escenas.escenas.paisaje = {
    nombre: 'Paisaje (fondo)',
    name: 'Landscape',
    autor: 'ReelKit',
    descripcion: 'Fondo animado de paisaje con capas en parallax, hora del día (amanecer, día, atardecer, noche), ciudad y confeti opcionales. Para poner detrás de la cara o entre partes.',
    description: 'Animated landscape background with parallax layers, time of day (sunrise, day, sunset, night), optional city and confetti. To put behind the face or between sections.',
    params: { hora: 'atardecer', ciudad: false, confeti: false, velocidad: 1, texto: '' },
    sinFondo: true,
    dibujar(api, t, p) {
      const { ctx, w: W, h: H, pal, mix, tono, rgba, azar, rng, zona } = api;
      const P = HORAS[p.hora] || HORAS.atardecer;
      // la paleta del estilo tiñe un poco la de la hora (así el neón o la tiza siguen pareciendo lo suyo)
      const tinte = api.oscuro(pal.fondo) ? 0.35 : 0.18;
      const c = (col) => mix(col, pal.fondo, tinte);
      const HZ = H * 0.56; // horizonte
      const cam = t * 14 * (p.velocidad ?? 1); // desplazamiento de cámara en px (las capas lejanas se mueven menos)

      // ---- cielo ----
      const g = ctx.createLinearGradient(0, 0, 0, HZ);
      g.addColorStop(0, c(P.cielo[0])); g.addColorStop(0.55, c(P.cielo[1])); g.addColorStop(0.9, c(P.cielo[2])); g.addColorStop(1, c(P.horizonte));
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, HZ + 2);
      // suelo opaco bajo el horizonte: es un fondo, nada de detrás debe transparentarse (las colinas de acuarela son translúcidas)
      ctx.fillStyle = tono(c(pal.tallo || '#2f6b3a'), -0.15 - P.sombra * 0.5); ctx.fillRect(0, HZ, W, H - HZ);
      if (P.estrellas) {
        const r = rng('estrellas' + api.semilla);
        for (let i = 0; i < 160; i++) {
          const x = r() * W, y = r() * HZ * 0.75, f = r(), tw = 0.55 + 0.45 * Math.sin(t * (1 + f * 2) + i);
          ctx.fillStyle = `rgba(255,250,230,${(0.25 + 0.6 * f) * tw * P.estrellas})`;
          const s = f > 0.9 ? 3 : 2; ctx.fillRect(x, y, s, s);
        }
      }

      // ---- astro, halo y rayos ----
      const ax = W * P.ax - cam * 0.02, ay = H * P.ay;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const [rr, a] of [[W * 0.6, 0.1], [W * 0.32, 0.16], [W * 0.16, 0.26]]) {
        const gg = ctx.createRadialGradient(ax, ay, 0, ax, ay, rr); gg.addColorStop(0, rgba(P.luz, a)); gg.addColorStop(1, rgba(P.luz, 0));
        ctx.fillStyle = gg; ctx.fillRect(ax - rr, ay - rr, rr * 2, rr * 2);
      }
      if (P.astro === 'sol') {
        for (let i = 0; i < 7; i++) {
          const a = 0.9 + i * 0.16 + Math.sin(t * 0.3 + i) * 0.02, l = H, ww = 0.035 + (i % 3) * 0.015;
          const gr = ctx.createLinearGradient(ax, ay, ax + Math.cos(a) * l, ay + Math.sin(a) * l); gr.addColorStop(0, rgba(P.luz, 0.12)); gr.addColorStop(1, rgba(P.luz, 0));
          ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + Math.cos(a - ww) * l, ay + Math.sin(a - ww) * l); ctx.lineTo(ax + Math.cos(a + ww) * l, ay + Math.sin(a + ww) * l); ctx.closePath(); ctx.fill();
        }
      }
      ctx.restore();
      const RA = W * 0.075;
      api.mancha(ax, ay, RA, RA, 0, P.astro === 'luna' ? '#f4ecc8' : mix(P.luz, '#ffffff', 0.45), { id: 'astro', sombra: false });
      if (P.astro === 'luna') for (const [dx, dy, r] of [[-0.25, -0.12, 0.18], [0.22, 0.2, 0.13], [0.12, -0.33, 0.09]]) api.mancha(ax + dx * RA, ay + dy * RA, r * RA, r * RA, 0, '#cfc59a', { alfa: 0.5, id: 'crater', sombra: false });

      // ---- nubes (con el pincel del estilo) ----
      const lado = P.ax < 0.5 ? -1 : 1;
      for (let i = 0; i < 6; i++) {
        const y = H * 0.06 + azar('ny', i) * HZ * 0.32, esc = 0.6 + azar('ne', i) * 0.8, vel = 8 + azar('nv', i) * 12;
        const x = (((azar('nx', i) * (W + 700) + t * vel - cam * 0.1) % (W + 700)) + (W + 700)) % (W + 700) - 350;
        const base = mix(c(P.cielo[2]), c(P.cielo[0]), 0.25), lit = mix('#ffffff', P.luz, 0.35);
        for (let k = 0; k < 5; k++) {
          const bx = x + (k - 2) * 52 * esc, by = y - Math.sin((k / 4) * Math.PI) * 34 * esc, br = (42 + azar('nb', i, k) * 30) * esc;
          api.mancha(bx, by, br, br * 0.8, 0, mix(base, lit, 0.55 + 0.1 * lado * (k - 2) / 2), { alfa: 0.85, id: 'nube' + i + k, sombra: false });
        }
      }

      // ---- capas de relieve: cuanto más lejos, más neblina y menos parallax ----
      const capa = (k, alto, frec, color, velocidad, clave) => {
        const off = cam * velocidad;
        const pts = [];
        for (let x = -20; x <= W + 20; x += 18) {
          const xx = x + off;
          const y = HZ + k * H * 0.06 - alto * (0.55 + 0.25 * Math.sin(xx / W * Math.PI * frec + azar(clave, 1) * 6) + 0.2 * Math.sin(xx / W * Math.PI * frec * 2.7 + azar(clave, 2) * 6));
          pts.push([x, y]);
        }
        // relleno con el acabado del estilo (pinceladas, papel recortado, tiza rayada, tubo de neón…)
        api.poligono([...pts, [W + 20, H + 20], [-20, H + 20]], color, { id: 'relieve' + clave });
      };
      // la luz de la hora oscurece y tiñe el relieve (de noche, todo más azul y apagado)
      const neblina = (col, kk) => mix(mix(tono(col, -P.sombra * 0.6), c(P.cielo[0]), P.sombra * 0.45), c(P.horizonte), kk * (1 - P.sombra * 0.5));
      capa(0, H * 0.11, 1.6, neblina(tono(pal.azul, -0.2), 0.62), 0.15, 'm0');
      capa(1, H * 0.09, 2.3, neblina(tono(pal.hoja, -0.35), 0.4), 0.3, 'm1');

      // ciudad opcional entre los montes y las colinas
      if (p.ciudad) {
        const r = rng('ciudad' + api.semilla); let x = -40 - ((cam * 0.4) % 140);
        const noche = P.astro === 'luna';
        const colC = mix(c(P.cielo[0]), c(P.horizonte), noche ? 0.12 : 0.45);
        while (x < W + 40) {
          const bw = 50 + r() * 90, bh = H * (0.05 + r() * 0.12);
          const by = HZ + H * 0.08 - bh;
          api.poligono([[x, by], [x + bw, by], [x + bw, by + bh + H * 0.1], [x, by + bh + H * 0.1]], colC, { id: 'edificio' + Math.round(x) });
          if (noche) for (let yy = by + 14; yy < by + bh - 8; yy += 22) for (let xx = x + 8; xx < x + bw - 10; xx += 16) if (r() < 0.45) {
            ctx.fillStyle = `rgba(255,${200 + r() * 40},${110 + r() * 50},${0.55 + 0.35 * Math.sin(t * 0.5 + xx + yy)})`; ctx.fillRect(xx, yy, 8, 11);
          }
          x += bw + 4;
        }
      }

      capa(2, H * 0.07, 1.2, neblina(pal.hoja, 0.15), 0.55, 'c0');
      capa(3, H * 0.05, 1.9, neblina(tono(pal.hoja, -0.15), 0), 0.9, 'c1');

      // hierba en primer plano (la capa más rápida)
      for (let i = 0; i < 40; i++) {
        const x = ((((i / 40) * (W + 200) - cam * 1.4) % (W + 200)) + (W + 200)) % (W + 200) - 100;
        const alto = H * (0.035 + azar('hh', i) * 0.03);
        api.mancha(x, H - alto * 0.4, W * 0.012, alto * 0.55, Math.sin(t * 1.3 + i * 0.7) * 0.08 + (azar('ha', i) - 0.5) * 0.4, neblina(tono(pal.hoja, -0.25 + azar('hc', i) * 0.2), 0), { alfa: 0.95, id: 'hierba' + i });
      }

      // luz cálida del lado del astro y viñeta suave
      ctx.save(); ctx.globalCompositeOperation = 'soft-light';
      const gl = ctx.createLinearGradient(P.ax < 0.5 ? 0 : W, 0, P.ax < 0.5 ? W : 0, 0); gl.addColorStop(0, rgba(P.luz, 0.35)); gl.addColorStop(1, rgba('#000000', 0.2));
      ctx.fillStyle = gl; ctx.fillRect(0, 0, W, H); ctx.restore();

      // confeti opcional
      if (p.confeti) {
        const cols = [pal.acento, pal.rojo, pal.verde, pal.azul, pal.claro];
        for (let i = 0; i < 70; i++) {
          const x = azar('cx', i) * W + Math.sin(t + i) * 30, vel = 60 + azar('cv', i) * 70;
          const y = ((azar('cy', i) * H + t * vel) % (H + 40)) - 20, a = t * 3 + i;
          ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = cols[i % cols.length];
          ctx.fillRect(-8, -4, 16 * Math.abs(Math.cos(a)), 8); ctx.restore();
        }
      }

      if (p.texto) api.rotulo(p.texto, zona.cx, zona.y + zona.h * 0.08, zona.s * 0.05);
    },
  };
})();
