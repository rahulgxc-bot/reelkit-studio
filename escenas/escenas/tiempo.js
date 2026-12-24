/* TIEMPO: un reloj despertador cuyas manecillas giran a toda velocidad y frenan; de la esfera salen volando
   "horas" (fichas doradas) que se apilan a un lado; el anillo de la esfera y el contador suben con la pila.
   params: horas (número del contador), texto (debajo del número), fichas (máx. de fichas dibujadas). */
(function () {
  window.Escenas.escenas.tiempo = {
    nombre: 'Tiempo',
    name: 'Time',
    autor: 'ReelKit',
    descripcion: 'Reloj que frena y suelta "horas" (fichas) que se apilan con un contador. Para automatizar, ahorrar tiempo, "recupera X horas a la semana".',
    description: 'A clock slows down and releases "hours" (tokens) that stack up with a counter. For automation, saving time, "get back X hours a week".',
    params: { horas: 12, texto: 'horas a la semana', fichas: 14 },
    dibujar(api, t, p) {
      const { zona, pal, ease, lerp, clamp, mix, tono, ctx } = api;
      const S = zona.s;
      const oscuro = esOscuro(api, pal.fondo);
      const colT = oscuro ? pal.claro : pal.tinta;
      const noche = esOscuro(api, pal.fondo, 70); // fondo muy oscuro (neón, tiza): superficies oscuras y líneas claras
      const tintaOsc = esOscuro(api, pal.tinta) ? pal.tinta : pal.fondo; // tinta legible sobre superficies claras

      // ---- composición ----
      const R = Math.min(zona.w * 0.25, zona.h * 0.29);
      const cx = zona.x + Math.max(zona.w * 0.36, R * 1.25), cy = zona.y + zona.h * 0.42;
      const suelo = cy + R * 1.08;
      const px0 = cx + R * 1.3, px1 = zona.x + zona.w * 0.97; // zona de la pila
      const N = Math.max(1, Math.min(Math.round(p.horas), p.fichas || 14));
      const cols = N > 7 ? 2 : 1, filas = Math.ceil(N / cols);
      const colW = (px1 - px0) / cols;
      const bh = Math.min(S * 0.075, (suelo - (zona.y + zona.h * 0.06)) / filas);
      const bw = Math.min(colW * 0.88, bh * 2.3);
      const conEtiqueta = Math.round(p.horas) <= (p.fichas || 14);

      // ---- fichas: salida, vuelo y aterrizaje ----
      const t0 = (i) => 0.75 + i * (2.5 / N);
      const VUELO = 0.8;
      let aterrizadas = 0, ultimoGolpe = -9;
      const fichas = [];
      for (let i = 0; i < N; i++) {
        const fila = Math.floor(i / cols), col = i % cols;
        const dx = px0 + colW * (col + 0.5) + (fila % 2 ? 1 : -1) * colW * 0.03;
        const dy = suelo - bh * (fila + 0.5);
        const k = (t - t0(i)) / VUELO;
        if (k <= 0) continue;
        const a = -Math.PI * 0.35 + (api.azar('sa', i) - 0.5) * 1.3; // sale por la parte derecha-alta de la esfera
        const sx = cx + Math.cos(a) * R * 0.55, sy = cy + Math.sin(a) * R * 0.55;
        const inclinacion = (api.azar('inc', i) - 0.5) * 0.09;
        let x, y, rot, esc;
        if (k < 1) {
          const e = ease.io(k);
          const ctrlX = lerp(sx, dx, 0.5), ctrlY = Math.min(sy, dy) - S * (0.22 + api.azar('alto', i) * 0.1);
          x = (1 - e) * (1 - e) * sx + 2 * (1 - e) * e * ctrlX + e * e * dx;
          y = (1 - e) * (1 - e) * sy + 2 * (1 - e) * e * ctrlY + e * e * dy;
          rot = (1 - e) * (api.azar('giro', i) > 0.5 ? 1 : -1) * Math.PI * 1.2 + inclinacion;
          esc = lerp(0.25, 1, ease.out(k * 1.6));
        } else {
          aterrizadas++;
          const tl = t - t0(i) - VUELO;
          ultimoGolpe = Math.max(ultimoGolpe, t0(i) + VUELO);
          x = dx; y = dy - Math.sin(Math.min(1, tl / 0.3) * Math.PI) * bh * 0.18 * Math.exp(-tl * 4);
          rot = inclinacion + Math.sin(t * 1.3 + i) * 0.012;
          esc = 1 + Math.sin(Math.min(1, tl / 0.25) * Math.PI) * 0.08;
        }
        fichas.push({ i, x, y, rot, esc, volando: k < 1 });
      }

      // ---- estante y sombra del reloj ----
      const aparece = ease.back(t / 0.6);
      api.mancha(cx, suelo + R * 0.02, R * 0.85 * clamp(aparece), R * 0.08, 0, pal.tinta, { alfa: 0.18, id: 'sombraReloj', sombra: false });
      api.trazo([[px0 - colW * 0.05, suelo + bh * 0.08], [px1, suelo + bh * 0.08]], oscuro ? tono(pal.claro, -0.2) : pal.tinta, S * 0.012, { alfa: 0.55 * clamp(t / 0.6), id: 'estante' });

      // ---- reloj ----
      ctx.save();
      const bamboleo = Math.sin(t * 1.7) * 0.02 + Math.sin(t * 23) * 0.03 * Math.exp(-t * 1.6); // tiembla al principio (va a mil) y luego respira
      ctx.translate(cx, cy + R); ctx.rotate(bamboleo); ctx.scale(Math.max(0.01, aparece), Math.max(0.01, aparece)); ctx.translate(0, -R);
      reloj(api, t, R, aterrizadas / N, noche);
      ctx.restore();

      // ---- fichas (las que vuelan por encima) ----
      fichas.sort((a, b) => (a.volando === b.volando ? a.i - b.i : a.volando ? 1 : -1));
      for (const f of fichas) {
        ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot); ctx.scale(f.esc, f.esc);
        caja(api, -bw / 2 + bh * 0.06, -bh / 2 + bh * 0.1, bw * 0.96, bh * 0.86, bh * 0.2, pal.tinta, { alfa: 0.2, id: 'fs' + f.i });
        caja(api, -bw / 2, -bh / 2 + bh * 0.04, bw, bh * 0.86, bh * 0.2, tono(pal.acento, f.i % 2 ? -0.06 : 0.04), { id: 'f' + f.i });
        if (conEtiqueta) api.texto('+1h', 0, bh * 0.02, bh * 0.44, mix(tintaOsc, pal.acento, 0.1), { alfa: 0.85 });
        else relojito(api, 0, bh * 0.02, bh * 0.26, tintaOsc, 'fr' + f.i);
        ctx.restore();
      }

      // ---- chispas sobre la pila (estado final vivo) ----
      if (aterrizadas > 0) {
        const alturaPila = bh * Math.ceil(aterrizadas / cols);
        for (let k = 0; k < 8; k++) {
          const ph = (t * 0.22 + k / 8) % 1;
          const x = px0 + (api.azar('cx', k) * 0.9 + 0.05) * (px1 - px0);
          const y = suelo - alturaPila - ph * S * 0.14;
          chispa(api, x, y, S * 0.012 * (0.7 + api.azar('ct', k) * 0.6), pal.acento, Math.sin(ph * Math.PI) * 0.8 * clamp((t - 1.6) / 0.6), 'ch' + k);
        }
      }

      // ---- contador ----
      const n = Math.round(p.horas * aterrizadas / N);
      const golpe = Math.exp(-(t - ultimoGolpe) * 7) * 0.08;
      const yN = suelo + (zona.y + zona.h - suelo) * 0.4, tamN = Math.min(S * 0.11, (zona.y + zona.h - suelo) * 0.42);
      const aN = ease.out((t - 0.5) / 0.6);
      ctx.save(); ctx.translate(zona.cx, yN); ctx.scale(1 + golpe, 1 + golpe);
      api.texto('+' + n, 0, 0, tamN, oscuro ? pal.acento : pal.tinta, { alfa: aN });
      ctx.restore();
      if (p.texto) api.texto(p.texto, zona.cx, yN + tamN * 0.78, tamN * 0.38, colT, { peso: 500, alfa: aN * 0.85 });
    },
  };

  // reloj despertador centrado en (0,0) con radio R; prog = fracción de horas recuperadas (anillo)
  function reloj(api, t, R, prog, oscuro) {
    const { pal, tono, mix } = api;
    const gris = pal.gris || '#999999';
    // patas y campanas
    for (const lado of [-1, 1]) {
      api.trazo([[lado * R * 0.55, R * 0.72], [lado * R * 0.78, R * 1.05]], pal.tinta, R * 0.07, { id: 'pata' + lado });
      const a = -Math.PI / 2 + lado * 0.72;
      api.trazo([[Math.cos(a) * R * 0.92, Math.sin(a) * R * 0.92], [Math.cos(a) * R * 1.12, Math.sin(a) * R * 1.12]], pal.tinta, R * 0.05, { id: 'var' + lado });
      api.mancha(Math.cos(a) * R * 1.13, Math.sin(a) * R * 1.13, R * 0.3, R * 0.2, a + Math.PI / 2, pal.rojo, { id: 'camp' + lado });
    }
    api.mancha(0, -R * 1.12, R * 0.07, R * 0.07, 0, pal.tinta, { id: 'boton' });
    // caja y esfera
    const cara = oscuro ? pal.fondo2 : pal.claro;
    api.mancha(0, 0, R * 1.0, R * 1.0, 0, cara, { id: 'esfera' });
    api.arco(0, 0, R * 0.98, -Math.PI / 2, Math.PI * 1.5, pal.rojo, R * 0.16, { id: 'caja' });
    // anillo de progreso: horas recuperadas
    api.arco(0, 0, R * 0.8, -Math.PI / 2, Math.PI * 1.5, tono(gris, 0.35), R * 0.06, { id: 'pista', alfa: 0.5 });
    if (prog > 0.005) api.arco(0, 0, R * 0.8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog, pal.verde, R * 0.06, { id: 'prog' });
    // marcas
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, larga = i % 3 === 0;
      const d = R * (larga ? 0.62 : 0.65);
      api.mancha(Math.cos(a) * d, Math.sin(a) * d, R * (larga ? 0.07 : 0.035), R * (larga ? 0.022 : 0.016), a, pal.tinta, { alfa: 0.85, id: 'm' + i, sombra: false });
    }
    // manecillas: giran muy rápido y frenan
    const W0 = Math.PI * 2 * 2.6, tau = 0.9, w1 = 0.5;
    const giro = W0 * tau * (1 - Math.exp(-t / tau)) + w1 * t;
    const vel = W0 * Math.exp(-t / tau) + w1;
    const am = -Math.PI / 2 + 0.3 + giro, ah = -Math.PI / 2 - 1.6 + giro / 12;
    // estela de velocidad
    const estela = Math.min(2.4, vel * 0.09);
    if (estela > 0.12) {
      for (let k = 0; k < 3; k++) {
        const r = R * (0.2 + k * 0.17);
        api.arco(0, 0, r, am - estela * (1 - k * 0.15), am, mix(pal.tinta, cara, 0.55), R * 0.15, { alfa: 0.18 * Math.min(1, estela), id: 'estela' + k });
      }
    }
    api.trazo([[-Math.cos(ah) * R * 0.08, -Math.sin(ah) * R * 0.08], [Math.cos(ah) * R * 0.4, Math.sin(ah) * R * 0.4]], pal.tinta, R * 0.065, { id: 'horaria' });
    api.trazo([[-Math.cos(am) * R * 0.1, -Math.sin(am) * R * 0.1], [Math.cos(am) * R * 0.6, Math.sin(am) * R * 0.6]], pal.tinta, R * 0.04, { id: 'minutero' });
    api.mancha(0, 0, R * 0.075, R * 0.075, 0, pal.acento, { id: 'eje' });
    api.mancha(-R * 0.4, -R * 0.4, R * 0.26, R * 0.08, -0.78, '#ffffff', { alfa: oscuro ? 0.08 : 0.2, id: 'brillo', sombra: false });
  }

  function relojito(api, x, y, r, color, id) {
    api.arco(x, y, r, 0, Math.PI * 2, color, r * 0.28, { id: id + 'a' });
    api.trazo([[x, y - r * 0.6], [x, y], [x + r * 0.45, y + r * 0.2]], color, r * 0.24, { id: id + 'm' });
  }

  function chispa(api, x, y, r, color, alfa, id) {
    if (alfa <= 0.02) return;
    api.mancha(x, y, r * 2.2, r * 0.45, 0, color, { alfa, id: id + 'h', sombra: false });
    api.mancha(x, y, r * 0.45, r * 2.2, 0, color, { alfa, id: id + 'v', sombra: false });
  }

  // rectángulo redondeado (radio = lado menor / 4) relleno con UN trazo cerrado: sin rayas en ningún estilo
  function caja(api, x, y, w, h, _r, color, o) {
    const g = Math.min(w, h) / 2, q = g / 2;
    if (g < 0.5) return;
    const x0 = x + q, x1 = Math.max(x0 + 0.01, x + w - q), y0 = y + q, y1 = Math.max(y0 + 0.01, y + h - q);
    api.trazo([[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0], [x1, y0]], color, g * 1.04, o);
  }

  function esOscuro(api, c, umbral = 110) {
    const [r, g, b] = api.hexA(c);
    return 0.299 * r + 0.587 * g + 0.114 * b < umbral;
  }
})();
