/* CRECIMIENTO: un brote sale de la tierra, crece, despliega hojas y abre una flor mientras sale el sol.
   params: desde, hasta (contador que sube; hasta: null lo oculta), sufijo (texto bajo el número),
           grafica (true/false: curva que sube detrás), texto (rótulo abajo). */
(function () {
  window.Escenas.escenas.crecimiento = {
    nombre: 'Crecimiento',
    name: 'Growth',
    autor: 'ReelKit',
    descripcion: 'Brote que crece hasta florecer con el sol saliendo, contador que sube y gráfica opcional. Para crecimiento, seguidores, ventas, resultados.',
    description: 'A sprout grows into a flower as the sun rises, with a counter going up and an optional chart. For growth, followers, sales, results.',
    params: { desde: 120, hasta: 480, sufijo: 'seguidores', grafica: true, texto: '' },
    dibujar(api, t, p) {
      const { zona, pal, azar, ease, lerp, mix, tono, clamp } = api;
      const S = zona.s, W = zona.w, H = zona.h, cx = zona.cx;
      const oscuro = esOscuro(api, pal.fondo);
      const colTexto = oscuro ? pal.claro : pal.tinta;
      const hayContador = p.hasta !== null && p.hasta !== undefined && p.hasta !== '';
      const suelo = zona.y + H * (p.texto ? 0.76 : 0.8);
      const lx = W * 0.5, ly = H * 0.14, lcy = suelo + H * 0.11; // loma (isla de tierra)
      const [tr, tg, tb] = api.hexA(pal.tinta);
      const tierra = mix(pal.centro, 0.299 * tr + 0.587 * tg + 0.114 * tb < 110 ? '#3b2716' : pal.fondo2, 0.55);

      // ---------- sol que sale por detrás de la loma ----------
      const ks = ease.out((t - 0.1) / 2.8);
      const sR = S * 0.085, sx = zona.x + W * 0.2, sy = lerp(suelo + sR * 1.6, zona.y + H * 0.36, ks);
      const solC = pal.acento;
      api.mancha(sx, sy, sR * 2.3, sR * 2.3, 0, mix(solC, pal.claro, 0.4), { alfa: 0.1 * ks, id: 'sg1', sombra: false });
      api.mancha(sx, sy, sR * 1.6, sR * 1.6, 0, mix(solC, pal.claro, 0.3), { alfa: 0.16 * ks, id: 'sg2', sombra: false });
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + t * 0.18;
        const r0 = sR * 1.3, r1 = sR * (1.6 + (i % 2 ? 0.12 : 0.3) + Math.sin(t * 2.2 + i) * 0.05);
        api.trazo([[sx + Math.cos(a) * r0, sy + Math.sin(a) * r0], [sx + Math.cos(a) * r1, sy + Math.sin(a) * r1]], solC, S * 0.012, { alfa: 0.85 * ks, id: 'rayo' + i });
      }
      api.mancha(sx, sy, sR, sR, 0, solC, { alfa: clamp(ks * 4) * 0.95, id: 'sol' });
      api.mancha(sx - sR * 0.25, sy - sR * 0.28, sR * 0.45, sR * 0.35, -0.4, tono(solC, 0.35), { alfa: 0.6, id: 'solb', sombra: false });

      // ---------- gráfica que sube ----------
      if (p.grafica) {
        const kg = ease.io((t - 0.4) / 3.2);
        const gcol = oscuro ? mix(pal.azul, pal.claro, 0.55) : pal.azul;
        const N = 28, pts = [];
        const gx = (f) => zona.x + W * (0.08 + 0.84 * f);
        const gy = (f) => suelo - H * 0.05 - H * 0.44 * (0.12 * f + 0.88 * Math.pow(f, 2.1)) + (f > 0 && f < 1 ? (azar('gr', Math.round(f * N)) - 0.5) * H * 0.03 : 0);
        for (let i = 0; i <= N; i++) { const f = i / N; if (f > kg) break; pts.push([gx(f), gy(f)]); }
        if (kg > 0.01) {
          const fi = Math.floor(kg * N) / N, ff = Math.min(1, fi + 1 / N);
          const q = (kg - fi) * N;
          const tip = [lerp(gx(fi), gx(ff), q), lerp(gy(fi), gy(ff), q)];
          pts.push(tip);
          // rayado suave bajo la curva
          for (let i = 0; i < pts.length; i += 2) api.trazo([[pts[i][0], pts[i][1] + S * 0.02], [pts[i][0], suelo]], gcol, S * 0.008, { alfa: 0.16, id: 'gh' + i });
          api.trazo(pts, gcol, S * 0.014, { alfa: 0.95, id: 'curva' });
          const lat = 1 + Math.sin(t * 4) * 0.15;
          api.arco(tip[0], tip[1], S * 0.03 * lat, 0, Math.PI * 2, gcol, S * 0.006, { alfa: 0.5, id: 'anillo' });
          api.mancha(tip[0], tip[1], S * 0.017, S * 0.017, 0, gcol, { id: 'punta' });
        }
      }

      // ---------- loma de tierra ----------
      api.mancha(cx, lcy, lx, ly, 0, tierra, { id: 'loma' });
      api.mancha(cx - W * 0.06, suelo + H * 0.05, lx * 0.7, ly * 0.3, 0.02, tono(tierra, 0.12), { alfa: 0.55, id: 'loma2', sombra: false });
      api.mancha(cx + W * 0.1, lcy + ly * 0.55, lx * 0.6, ly * 0.28, -0.03, tono(tierra, -0.15), { alfa: 0.5, id: 'loma3', sombra: false });
      for (let i = 0; i < 9; i++) {
        const x = cx + (azar('pi', i) - 0.5) * lx * 1.3, y = suelo + H * (0.04 + azar('py', i) * 0.09);
        api.mancha(x, y, S * (0.008 + azar('pr', i) * 0.01), S * 0.007, azar('pa', i), tono(tierra, azar('pc', i) > 0.5 ? 0.25 : -0.25), { alfa: 0.7, id: 'piedra' + i, sombra: false });
      }
      // hierba en la loma
      for (let i = 0; i < 26; i++) {
        const f = (i + azar('hx', i) * 0.8) / 26;
        const x = cx + (f - 0.5) * lx * 1.84;
        const dxc = (x - cx) / lx;
        const yb = lcy - ly * Math.sqrt(Math.max(0, 1 - dxc * dxc)) + S * 0.01;
        const alto = S * (0.025 + azar('hh', i) * 0.03) * ease.out((t - azar('ht', i) * 0.6) / 0.6);
        if (Math.abs(x - cx) < S * 0.04 || alto < 1) continue;
        api.mancha(x, yb - alto * 0.45, S * 0.007, alto * 0.55, (azar('ha', i) - 0.5) * 0.5 + Math.sin(t * 1.3 + i) * 0.08, tono(pal.hoja, (azar('hc', i) - 0.5) * 0.25), { alfa: 0.9, id: 'h' + i, sombra: false });
      }

      // ---------- la planta ----------
      const L = suelo - (zona.y + H * 0.41);
      const k = ease.io((t - 0.35) / 2.1);          // altura del tallo
      const aire = Math.sin(t * 1.1) * S * 0.012;   // brisa
      const punto = (s) => [cx + Math.sin(s * 3.4) * S * 0.028 * s + aire * s * s, suelo - L * s];
      if (k > 0.004) {
        const tallo = [];
        for (let i = 0; i <= 18; i++) tallo.push(punto((i / 18) * k));
        api.trazo(tallo, pal.tallo, S * 0.022, { id: 'tallo' });
        api.trazo(tallo.slice(0, 10), tono(pal.tallo, 0.18), S * 0.007, { alfa: 0.5, id: 'tallob' });
      }
      // montoncito donde sale
      api.mancha(cx, suelo + S * 0.008, S * 0.06, S * 0.018, 0, tono(tierra, -0.15), { id: 'monton' });

      // hojas
      const nudos = [[0.2, 1, 0.1], [0.36, -1, 0.092], [0.53, 1, 0.08], [0.69, -1, 0.066]];
      nudos.forEach(([s, lado, tam], n) => {
        const kk = ease.back(clamp((k - s - 0.02) / 0.22));
        if (kk <= 0.01) return;
        const [px, py] = punto(s);
        const len = S * tam * kk;
        const ang = (lado > 0 ? -0.5 : Math.PI + 0.5) + lado * Math.sin(t * 1.4 + n) * 0.07 - lado * (1 - kk) * 0.9;
        const ux = Math.cos(ang), uy = Math.sin(ang);
        const hx = px + ux * len * 0.95, hy = py + uy * len * 0.95;
        api.mancha(hx, hy, len, len * 0.4, ang, pal.hoja, { id: 'hoja' + n });
        api.mancha(hx - uy * len * 0.1 * lado, hy + ux * len * 0.1 * lado, len * 0.75, len * 0.18, ang, tono(pal.hoja, 0.2), { alfa: 0.55, id: 'hojab' + n, sombra: false });
        api.trazo([[px, py], [px + ux * len * 1.7, py + uy * len * 1.7]], tono(pal.hoja, -0.28), Math.max(1.2, S * 0.004), { alfa: 0.6, id: 'vena' + n });
      });

      // brote / capullo / flor
      const [fx, fy] = punto(k);
      const kb = ease.out((t - 1.9) / 0.6);        // el capullo se hincha
      const fo = ease.back((t - 2.45) / 1.1);      // la flor se abre
      const F = S * 0.12;
      if (k > 0.004 && kb <= 0.01) {
        api.mancha(fx, fy - S * 0.012, S * 0.016, S * 0.026, 0, tono(pal.hoja, 0.1), { id: 'yema' });
      }
      if (kb > 0.01) {
        const respira = Math.sin(t * 1.8) * 0.03 * clamp((t - 3.6) / 0.5);
        for (let capa = 0; capa < 2; capa++) {
          const np = 10;
          for (let i = 0; i < np; i++) {
            const u = (i + 0.5 + capa * 0.5) / np - 0.5;
            const aFin = -Math.PI / 2 + u * Math.PI * 2, aCer = -Math.PI / 2 + u * 0.5;
            const a = lerp(aCer, aFin, clamp(fo, 0, 1.08)) + Math.sin(t * 0.9) * 0.03;
            const esc = kb * (1 - capa * 0.22);
            const d = F * lerp(0.28, 0.5 + respira, fo) * esc;
            const rl = F * lerp(0.3, 0.46, clamp(fo)) * esc, rc = F * lerp(0.12, 0.2, clamp(fo)) * esc;
            api.mancha(fx + Math.cos(a) * d, fy - F * 0.25 * kb * (1 - clamp(fo)) + Math.sin(a) * d, rl, rc, a,
              pal.petalo[(i + capa * 3) % pal.petalo.length], { alfa: 0.92, id: 'pe' + capa + i });
          }
        }
        // sépalos mientras está cerrado
        if (fo < 0.6) for (const s of [-1, 1]) api.mancha(fx + s * F * 0.14 * kb, fy + F * 0.06, F * 0.2 * kb, F * 0.07 * kb, s * 0.9, pal.hoja, { alfa: 1 - clamp(fo / 0.6), id: 'sep' + s });
        const kc = ease.back((t - 2.8) / 0.6);
        if (kc > 0.01) {
          api.mancha(fx, fy, F * 0.24 * kc, F * 0.24 * kc, 0, pal.centro, { id: 'centro' });
          for (let i = 0; i < 7; i++) {
            const a = (i / 7) * Math.PI * 2 + 0.3, d = F * 0.12 * kc;
            api.mancha(fx + Math.cos(a) * d, fy + Math.sin(a) * d, F * 0.04 * kc, F * 0.04 * kc, 0, tono(pal.centro, -0.3), { alfa: 0.8, id: 'cp' + i, sombra: false });
          }
        }
      }
      // chispas que suben de la flor
      if (t > 3.2) {
        for (let j = 0; j < 7; j++) {
          const ph = ((t - 3.2) * 0.35 + j / 7) % 1;
          const x = fx + (azar('chx', j) - 0.5) * F * 2.4 + Math.sin(ph * 5 + j) * F * 0.25;
          const y = fy - F * 0.4 - ph * S * 0.2;
          const r = S * (0.006 + azar('chr', j) * 0.006);
          api.mancha(x, y, r, r, 0, pal.acento, { alfa: Math.sin(ph * Math.PI) * 0.85 * clamp((t - 3.2) / 0.5), id: 'ch' + j, sombra: false });
        }
      }

      // ---------- contador ----------
      if (hayContador) {
        const kn = ease.out((t - 0.5) / 3.1);
        const v = lerp(Number(p.desde) || 0, Number(p.hasta) || 0, kn);
        const golpe = t > 3.6 ? Math.sin((t - 3.6) * 10) * Math.exp(-(t - 3.6) * 4) * 0.08 : 0;
        const ny = zona.y + H * 0.1;
        api.texto(fmt(v), cx, ny, S * 0.12 * (1 + golpe), colTexto, { alfa: ease.out(t / 0.4) });
        if (p.sufijo) api.texto(String(p.sufijo), cx, ny + S * 0.105, S * 0.05, colTexto, { peso: 500, alfa: 0.8 * ease.out((t - 0.2) / 0.5) });
      }
      if (p.texto) api.rotulo(p.texto, cx, zona.y + H * 0.93, S * 0.048);
    },
  };

  function fmt(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function esOscuro(api, c) {
    const [r, g, b] = api.hexA(c);
    return 0.299 * r + 0.587 * g + 0.114 * b < 110;
  }
})();
