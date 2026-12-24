/* MENSAJES: un bocadillo central con el mensaje ya preparado; un pulgar pulsa "Enviar" antes de cada tanda
   y los sobres vuelan en curva hasta los avatares, que hacen "pop" y reciben su check.
   Idea: los mensajes se preparan con calma y la persona los envía con un toque.
   params: cantidad (destinatarios), texto (rótulo abajo), boton (texto del botón). */
(function () {
  window.Escenas.escenas.mensajes = {
    nombre: 'Mensajes',
    name: 'Messages',
    autor: 'ReelKit',
    descripcion: 'Mensajes preparados que la persona envía con un toque: sobres que vuelan del bocadillo central a varios avatares, que reciben su check. Para seguimiento, mensajes personalizados, avisos, reactivar clientes.',
    description: 'Ready-made messages the person sends with one tap: envelopes fly from the central speech bubble to several avatars, which get their check mark. For follow-ups, personalized messages, reminders, re-engaging customers.',
    params: { cantidad: 6, texto: '', boton: 'Enviar' },
    dibujar(api, t, p) {
      const { zona, pal, azar, ease, lerp, mix, tono, clamp } = api;
      const S = zona.s, W = zona.w, H = zona.h, cx = zona.cx;
      const n = Math.max(2, Math.min(12, Math.round(p.cantidad || 6)));
      const gris = pal.gris || '#999999';
      const oscuro = esOscuro(api, pal.fondo);
      const cy = zona.cy - H * (p.texto ? 0.04 : 0.01);

      // ---------- tandas: cada una empieza con un toque ----------
      const porTanda = Math.ceil(n / 5), tandas = Math.ceil(n / porTanda);
      const hueco = Math.min(0.85, 2.7 / tandas);
      const T = (j) => 0.75 + j * hueco;
      const tFin = T(tandas - 1);
      const VUELO = 0.9;

      // ---------- avatares en elipse (con un hueco abajo para la mano) ----------
      const rA = S * (n > 8 ? 0.062 : 0.076);
      const erx = Math.min(W * 0.5 - rA * 1.5, W * 0.4), ery = Math.min(H * 0.5 - rA * 1.6, H * 0.37) - (p.texto ? H * 0.03 : 0);
      const cols = [pal.rojo, pal.azul, pal.verde, pal.acento, pal.petalo[1 % pal.petalo.length], pal.centro];
      const av = [];
      for (let i = 0; i < n; i++) {
        const a = Math.PI / 2 + ((i + 0.5) / n) * Math.PI * 2;
        const tanda = i % tandas;
        av.push({ i, a, x: cx + Math.cos(a) * erx, y: cy + Math.sin(a) * ery, col: cols[i % cols.length], tanda, llega: T(tanda) + VUELO + azar('lag', i) * 0.08 });
      }

      // ---------- bocadillo central ----------
      const kb = ease.back(t / 0.55);
      const bR = S * 0.24, bRy = S * 0.175;
      const by = cy - S * 0.02;
      const fondoB = luz(api, pal.fondo) < 60 ? mix(pal.fondo2, pal.claro, 0.12) : pal.claro;
      const textoB = luz(api, fondoB) < 110 ? pal.claro : (luz(api, pal.tinta) < 110 ? pal.tinta : '#1c1a17');
      api.mancha(cx - bR * 0.5, by + bRy * 0.8, bR * 0.3 * kb, bRy * 0.2 * kb, -0.75, fondoB, { id: 'cola', sombra: true });
      api.mancha(cx, by, bR * kb, bRy * kb, 0, fondoB, { id: 'bocadillo', sombra: true });

      // contenido: líneas del mensaje preparado (se escriben solas antes de cada toque)
      const lineas = [0.78, 0.9, 0.55];
      const x0 = cx - bR * 0.62, anchoL = bR * 1.24;
      let jAct = 0; for (let j = 0; j < tandas; j++) if (t >= T(j) - 0.05) jAct = j + 1;
      const fin = t > tFin + 0.25;
      if (!fin) {
        const j = Math.min(jAct, tandas - 1);
        const ini = j === 0 ? 0.2 : T(j - 1) + 0.15, fn = T(j) - 0.12;
        const kp = ease.out((t - ini) / Math.max(0.2, fn - ini));
        const sale = jAct > j ? 1 - clamp((t - T(j)) / 0.15) : 1; // tras el último toque se vacían
        lineas.forEach((l, li) => {
          const kl = clamp(kp * 3 - li);
          if (kl <= 0.02) return;
          const y = by - bRy * 0.42 + li * bRy * 0.28;
          api.trazo([[x0, y], [x0 + anchoL * l * kl, y]], mix(textoB, gris, 0.35), S * 0.018, { alfa: 0.8 * sale * kb, id: 'l' + li });
        });
        // chispa: "preparado"
        const ch = clamp(kp * 2) * sale * (0.75 + Math.sin(t * 9) * 0.25);
        if (ch > 0.02) chispa(api, cx + bR * 0.7, by - bRy * 0.62, S * 0.03 * ch, pal.acento, t);
      } else {
        const kf = ease.back((t - tFin - 0.25) / 0.5);
        const vx = cx - bR * 0.5, vy = by - bRy * 0.14;
        api.mancha(vx, vy, S * 0.045 * kf, S * 0.045 * kf, 0, pal.verde, { id: 'okc', sombra: false });
        check(api, vx, vy, S * 0.045 * kf, pal.claro, 'okv');
        api.texto(n + ' enviados', vx + S * 0.065, vy, S * 0.04, textoB, { alinear: 'left', alfa: clamp(kf) });
      }

      // botón Enviar
      const bx = cx, byB = by + bRy * 0.52;
      let pulsado = 0;
      for (let j = 0; j < tandas; j++) pulsado = Math.max(pulsado, 1 - clamp(Math.abs(t - T(j) - 0.03) / 0.12));
      const bw = bR * 0.62, bh = S * 0.05 * (1 - pulsado * 0.1);
      const colBoton = fin ? mix(pal.acento, gris, 0.55) : tono(pal.acento, -0.2 * pulsado);
      api.trazo([[bx - bw / 2, byB], [bx + bw / 2, byB]], colBoton, bh * kb, { id: 'boton', alfa: 1 });
      if (kb > 0.6) api.texto(p.boton || 'Enviar', bx, byB + S * 0.002, S * 0.028 * (1 - pulsado * 0.08), pal.tinta === pal.claro ? pal.fondo : pal.tinta, { alfa: clamp((kb - 0.6) / 0.4) });
      // onda del toque
      for (let j = 0; j < tandas; j++) {
        const q = (t - T(j)) / 0.5;
        if (q > 0 && q < 1) api.arco(bx, byB, bw * 0.45 + S * 0.08 * ease.out(q), 0, Math.PI * 2, pal.acento, S * 0.008, { alfa: (1 - q) * 0.8, id: 'onda' + j });
      }

      // ---------- avatares ----------
      for (const v of av) {
        const te = 0.1 + v.i * 0.06;
        const ke = ease.back((t - te) / 0.45);
        if (ke <= 0.01) continue;
        const q = (t - v.llega) / 0.4;
        const pop = q > 0 && q < 1 ? Math.sin(q * Math.PI) * 0.22 : 0;
        const vivo = clamp((t - v.llega) / 0.25);
        const r = rA * ke * (1 + pop) * (1 + Math.sin(t * 1.8 + v.i) * 0.015 * vivo);
        const ay = v.y + Math.sin(t * 1.5 + v.i * 1.3) * S * 0.006;
        avatar(api, v, v.x, ay, r, vivo, gris, oscuro);
        if (q > 0 && q < 1) api.arco(v.x, ay, rA * (1.1 + 0.6 * ease.out(q)), 0, Math.PI * 2, v.col, S * 0.007, { alfa: (1 - q) * 0.8, id: 'ra' + v.i });
        const kc = ease.back((t - v.llega - 0.12) / 0.4);
        if (kc > 0.01) {
          const cxk = v.x + rA * 0.74, cyk = ay + rA * 0.66, rk = rA * 0.36 * kc;
          api.mancha(cxk, cyk, rk, rk, 0, pal.verde, { id: 'ck' + v.i, sombra: true });
          check(api, cxk, cyk, rk, pal.claro, 'ckv' + v.i);
        }
        // "escribiendo..." de vuelta en el estado final
        const tr = 3.9 + azar('resp', v.i) * 1.4;
        if (azar('r?', v.i) < 0.5 && t > tr) {
          const kr = ease.back((t - tr) / 0.4);
          const lado = Math.cos(v.a) >= 0 ? 1 : -1;
          const rx = v.x + lado * rA * 0.9, ry = ay - rA * 1.25;
          api.mancha(rx, ry, rA * 0.55 * kr, rA * 0.34 * kr, 0, fondoB, { id: 'rb' + v.i, sombra: true });
          for (let d = 0; d < 3; d++) {
            const sube = Math.max(0, Math.sin(t * 7 - d * 0.9)) * rA * 0.08;
            api.mancha(rx + (d - 1) * rA * 0.2 * kr, ry - sube, rA * 0.065 * kr, rA * 0.065 * kr, 0, gris, { alfa: 0.9, id: 'rd' + v.i + d, sombra: false });
          }
        }
      }

      // ---------- sobres volando ----------
      for (const v of av) {
        const t0 = T(v.tanda) + 0.02, k = (t - t0) / VUELO;
        if (k <= 0 || k >= 1.02) continue;
        const P0 = [cx, by - bRy * 0.1], P2 = [v.x, v.y];
        const mx = (P0[0] + P2[0]) / 2, my = (P0[1] + P2[1]) / 2;
        const dx = P2[0] - P0[0], dy = P2[1] - P0[1], L = Math.hypot(dx, dy) || 1;
        const curva = 0.35 * (v.i % 2 ? 1 : -1);
        const P1 = [mx - (dy / L) * L * curva, my + (dx / L) * L * curva];
        const en = (kk) => { const e = ease.io(kk), u = 1 - e; return [u * u * P0[0] + 2 * u * e * P1[0] + e * e * P2[0], u * u * P0[1] + 2 * u * e * P1[1] + e * e * P2[1]]; };
        const [ex, ey] = en(k);
        for (let s = 1; s <= 3; s++) {
          const kk = k - s * 0.06;
          if (kk <= 0) continue;
          const [sx, sy] = en(kk);
          api.mancha(sx, sy, S * (0.01 - s * 0.002), S * (0.01 - s * 0.002), 0, pal.acento, { alfa: 0.7 - s * 0.18, id: 'st' + v.i + s, sombra: false });
        }
        const [ax2, ay2] = en(Math.min(1, k + 0.02));
        const inc = clamp(Math.atan2(ay2 - ey, ax2 - ex), -0.5, 0.5) * 0.4 * (ax2 >= ex ? 1 : -1);
        const esc = (0.55 + Math.sin(Math.min(1, k) * Math.PI) * 0.6) * (1 - clamp((k - 0.9) / 0.12) * 0.6);
        sobre(api, ex, ey, S * 0.08 * esc, inc, v.i, oscuro);
      }

      if (p.texto) api.rotulo(p.texto, cx, zona.y + H * 0.95, S * 0.046);

      // ---------- el pulgar que pulsa ----------
      pulgar(api, t, T, tandas, bx, byB, S);
    },
  };

  function pulgar(api, t, T, tandas, bx, by, S) {
    const { ease, lerp, clamp, pal, tono } = api;
    const B = [bx + S * 0.012, by + S * 0.008], hover = [bx + S * 0.035, by + S * 0.2], lejos = [bx + S * 0.08, by + S * 0.62];
    const L = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
    let pos, alfa = 1, apretado = 0;
    const t0 = T(0), tu = T(tandas - 1);
    if (t < t0 - 0.3) { const k = ease.out((t - 0.1) / Math.max(0.2, t0 - 0.4)); pos = L(lejos, hover, k); alfa = clamp((t - 0.1) / 0.3); }
    else if (t > tu + 0.4) { const k = ease.io((t - tu - 0.4) / 0.8); pos = L(hover, lejos, k); alfa = 1 - clamp((k - 0.4) / 0.6); }
    else {
      let j = 0; for (let i = 0; i < tandas; i++) if (t >= T(i) - 0.3) j = i;
      const Tj = T(j);
      if (t < Tj) pos = L(hover, B, ease.in((t - (Tj - 0.3)) / 0.3) * 0.7 + ease.io((t - (Tj - 0.3)) / 0.3) * 0.3);
      else if (t < Tj + 0.1) { pos = B; apretado = 1; }
      else pos = L(B, hover, ease.out((t - Tj - 0.1) / 0.28));
    }
    if (alfa <= 0.01) return;
    const d = [0.16, 1], dl = Math.hypot(d[0], d[1]); const ux = d[0] / dl, uy = d[1] / dl;
    const ang = Math.atan2(uy, ux);
    const at = (s) => [pos[0] + ux * s, pos[1] + uy * s];
    const piel = pal.piel, rx = S * 0.078 * (1 - apretado * 0.04), ry = S * 0.04 * (1 + apretado * 0.06);
    const puno = at(S * 0.2), dedo = at(rx * 0.95), una = at(rx * 0.42), pliegue = at(rx * 1.05);
    const nx = -uy, ny = ux; // normal (hacia la izquierda del pulgar)
    api.mancha(puno[0], puno[1], S * 0.1, S * 0.078, ang + 0.1, tono(piel, -0.08), { alfa, id: 'mano', sombra: true });
    for (let f = 0; f < 3; f++) {
      const b = at(S * (0.15 + f * 0.045));
      api.mancha(b[0] + nx * S * 0.06, b[1] + ny * S * 0.06, S * 0.03, S * 0.024, ang, tono(piel, -0.14 - f * 0.03), { alfa, id: 'nudillo' + f, sombra: false });
    }
    api.mancha(dedo[0], dedo[1], rx, ry, ang, piel, { alfa, id: 'pulgar', sombra: true });
    api.mancha(una[0], una[1], rx * 0.36, ry * 0.62, ang, api.mix(piel, pal.claro, 0.5), { alfa: alfa * 0.95, id: 'una', sombra: false });
    api.trazo([[pliegue[0] - uy * ry * 0.5, pliegue[1] + ux * ry * 0.5], [pliegue[0] + uy * ry * 0.3, pliegue[1] - ux * ry * 0.3]], tono(piel, -0.3), Math.max(1.2, S * 0.004), { alfa: alfa * 0.6, id: 'pliegue' });
  }

  function sobre(api, x, y, w, inc, i, oscuro) {
    const { pal } = api;
    const h = w * 0.66, c = Math.cos(inc), s = Math.sin(inc);
    const P = (px, py) => [x + px * c - py * s, y + px * s + py * c];
    const a = w / 2, b = h / 2;
    const papel = oscuro ? api.mix(pal.claro, pal.fondo2, 0.1) : pal.claro;
    const linea = oscuro ? pal.fondo : pal.tinta;
    api.trazo([P(-a + b / 2, -b / 2), P(a - b / 2, -b / 2), P(a - b / 2, b / 2), P(-a + b / 2, b / 2), P(-a + b / 2, -b / 2)], papel, b, { alfa: 1, id: 'sf' + i });
    api.trazo([P(-a, -b), P(a, -b), P(a, b), P(-a, b), P(-a, -b)], linea, Math.max(1.2, w * 0.045), { alfa: 0.75, id: 'so' + i });
    api.trazo([P(-a, -b), P(0, b * 0.15), P(a, -b)], linea, Math.max(1.2, w * 0.045), { alfa: 0.75, id: 'sv' + i });
    api.mancha(P(0, b * 0.2)[0], P(0, b * 0.2)[1], w * 0.08, w * 0.08, 0, pal.rojo, { alfa: 0.95, id: 'sello' + i, sombra: false });
  }

  function avatar(api, v, x, y, r, vivo, gris, oscuro) {
    const { mix, pal, tono } = api;
    const apagado = 1 - vivo;
    const col = mix(v.col, gris, apagado * 0.55);
    const id = 'av' + v.i;
    api.mancha(x, y, r, r, 0, mix(mix(v.col, pal.claro, 0.6), gris, apagado * 0.4), { id: id + 'f', sombra: true });
    api.mancha(x, y + r * 0.5, r * 0.6, r * 0.36, 0, col, { id: id + 'c', sombra: false });
    const hy = y - r * 0.14;
    api.mancha(x, hy, r * 0.32, r * 0.35, 0, mix(pal.piel, gris, apagado * 0.4), { id: id + 'h', sombra: false });
    const pelo = [pal.tinta, tono(pal.centro, -0.45), tono(pal.rojo, -0.5)][v.i % 3];
    api.mancha(x, hy - r * 0.2, r * 0.33, r * 0.19, 0, oscuro && pelo === pal.tinta ? tono(pal.centro, -0.3) : pelo, { alfa: 0.95, id: id + 'p', sombra: false });
    api.arco(x, y, r * 1.02, 0, Math.PI * 2, mix(col, gris, 0.2), Math.max(1.5, r * 0.07), { alfa: 0.9, id: id + 'o' });
  }

  function check(api, x, y, r, color, id) {
    if (r < 1) return;
    api.trazo([[x - r * 0.45, y + r * 0.02], [x - r * 0.12, y + r * 0.35], [x + r * 0.48, y - r * 0.32]], color, Math.max(1.5, r * 0.22), { alfa: 1, id });
  }

  function chispa(api, x, y, r, color, t) {
    if (r < 1) return;
    const g = 0.2 + Math.sin(t * 3) * 0.1;
    api.mancha(x, y, r, r * 0.22, g, color, { id: 'chA', sombra: false });
    api.mancha(x, y, r, r * 0.22, g + Math.PI / 2, color, { id: 'chB', sombra: false });
    api.mancha(x + r * 1.1, y + r * 0.9, r * 0.45, r * 0.12, g, color, { alfa: 0.8, id: 'chC', sombra: false });
    api.mancha(x + r * 1.1, y + r * 0.9, r * 0.45, r * 0.12, g + Math.PI / 2, color, { alfa: 0.8, id: 'chD', sombra: false });
  }

  function luz(api, c) { const [r, g, b] = api.hexA(c); return 0.299 * r + 0.587 * g + 0.114 * b; }
  function esOscuro(api, c) {
    const [r, g, b] = api.hexA(c);
    return 0.299 * r + 0.587 * g + 0.114 * b < 110;
  }
})();
