/* EMBUDO: muchas personitas caen en un embudo de cristal, giran dentro y la mayoría se filtra (se desvanece);
   unas pocas atraviesan el cuello, se convierten en monedas doradas y se apilan abajo. Etiquetas de fase a un lado.
   params: fases [nombres], numeros [valor por fase], texto (rótulo arriba), cada (1 de cada N se convierte). */
(function () {
  window.Escenas.escenas.embudo = {
    nombre: 'Embudo',
    name: 'Funnel',
    autor: 'ReelKit',
    descripcion: 'Embudo: muchas personas entran, pocas salen convertidas en monedas que se apilan. Para pipeline, leads, conversión, "de visitas a clientes".',
    description: 'Funnel: many people go in, a few come out turned into coins that stack up. For pipeline, leads, conversion, "from visitors to customers".',
    params: { fases: ['Visitas', 'Interesados', 'Clientes'], numeros: [1200, 85, 12], texto: '', cada: 5 },
    dibujar(api, t, p) {
      const { zona, pal, ease, lerp, clamp, mix, tono, ctx } = api;
      const S = zona.s;
      const oscuro = esOscuro(api, pal.fondo);
      const colT = oscuro ? pal.claro : pal.tinta;
      const noche = esOscuro(api, pal.fondo, 70);
      const fases = p.fases || [];
      const hayFases = fases.length > 0;

      // ---- composición ----
      const RW = Math.min(zona.w * (hayFases ? 0.27 : 0.32), S * 0.32); // media anchura de la boca
      const fx = hayFases ? zona.x + Math.max(zona.w * 0.39, RW * 1.18) : zona.cx;
      const topY = zona.y + zona.h * (p.texto ? 0.29 : 0.24), RY = RW * 0.2;
      const cuelloY = zona.y + zona.h * 0.62, CW = RW * 0.14;
      const picoY = cuelloY + zona.h * 0.07;
      const suelo = zona.y + zona.h * 0.96;
      const perfil = (y) => (y >= cuelloY ? CW : lerp(RW, CW, Math.pow((y - topY) / (cuelloY - topY), 0.8)));
      const u = S * 0.019; // tamaño de una personita
      const aparece = ease.out(t / 0.6);

      // ---- montón de monedas: huecos ----
      const cw = S * 0.088, ch = cw * 0.36, paso = ch * 0.7;
      const huecos = [];
      const capas = [[0, 7], [-1, 6], [1, 6], [-2, 4], [2, 4], [-3, 2], [3, 2]];
      for (let lvl = 0; lvl < 7; lvl++) for (const [c, cap] of capas) if (lvl < cap) huecos.push([fx + c * cw * 1.04 + (lvl % 2 ? cw * 0.05 : -cw * 0.03), suelo - ch * 0.5 - lvl * paso, c, lvl]);
      huecos.sort((a, b) => (a[3] + Math.abs(a[2]) * 1.6) - (b[3] + Math.abs(b[2]) * 1.6) || a[2] - b[2]);

      // ---- partículas ----
      const DT = 0.06, T0 = 0.25, VIDA = 4.2, cada = Math.max(2, p.cada || 6);
      const iMax = Math.floor((t - T0) / DT), iMin = Math.max(0, Math.floor((t - T0 - VIDA) / DT));
      const dentro = [], fuera = [], monedasCayendo = [];
      let aterrizadas = 0, ultimoGolpe = -9;
      const posMoneda = [];
      for (let i = 0; i <= iMax; i++) {
        const elegida = i % cada === 2;
        if (!elegida && i < iMin) continue;
        const edad = t - (T0 + i * DT);
        if (edad < 0) continue;
        const k = elegida ? Math.floor(i / cada) : -1;
        const fa = 0.55 + api.azar('fa', i) * 0.3, fb = 1.1 + api.azar('fb', i) * 0.4;
        const tx = fx + (api.azar('tx', i) - 0.5) * RW * 1.4;
        const col = [pal.azul, pal.rojo, pal.verde, pal.petalo[1 % pal.petalo.length], pal.gris || '#999999', tono(pal.azul, 0.25)][Math.floor(api.azar('c', i) * 6)];
        if (edad < fa) { // cae hacia la boca
          const e = ease.in(edad / fa);
          const sx = fx + (api.azar('sx', i) - 0.5) * RW * 2.4;
          const y = lerp(zona.y + zona.h * 0.01 - u * 3, topY, e * 0.85 + edad / fa * 0.15);
          fuera.push({ i, x: lerp(sx, tx, e), y, col, alfa: clamp(edad / 0.2), esc: 1, rot: Math.sin(edad * 9 + i) * 0.25 });
          continue;
        }
        const e2 = edad - fa;
        const dFin = elegida ? 1 : 0.3 + api.azar('df', i) * 0.55;
        if (e2 < fb) { // gira dentro y baja
          const d = Math.min(e2 / fb, dFin) , y0 = lerp(topY, cuelloY, d);
          const phi = api.azar('phi', i) * 6.28 + e2 * (4 + d * 6);
          const r = perfil(y0) * 0.72 * (1 - (d / Math.max(dFin, 0.01)) * 0.1);
          let alfa = 1, gris = 0, esc = 1 - d * 0.35;
          if (!elegida && e2 / fb > dFin) { const q = clamp((e2 / fb - dFin) * fb / 0.35); alfa = 1 - q; gris = q; esc *= 1 - q * 0.5; }
          if (alfa <= 0.02) continue;
          const x = fx + Math.cos(phi) * r * (d < 0.05 ? d / 0.05 * 0.7 + 0.3 : 1) + (d < 0.05 ? (tx - fx) * (1 - d / 0.05) : 0);
          const y = y0 + Math.sin(phi) * r * 0.22;
          const brillo = elegida ? clamp((d - 0.5) * 2) : 0;
          dentro.push({ i, x, y, col: mix(mix(col, pal.gris || '#999999', gris * 0.8), pal.acento, brillo), alfa, esc, rot: 0, gris });
          continue;
        }
        if (!elegida) continue;
        // atraviesa el cuello y se vuelve moneda
        const e3 = e2 - fb, FC = 0.3, FD = 0.55;
        if (e3 < FC) { dentro.push({ i, x: fx, y: lerp(cuelloY, picoY, e3 / FC), col: pal.acento, alfa: 1, esc: 0.7, moneda: e3 / FC }); continue; }
        const hueco = huecos[k];
        const e4 = e3 - FC;
        if (!hueco) { if (e4 < FD) monedasCayendo.push({ i, x: fx, y: lerp(picoY, suelo - huecos.length * 0, e4 / FD), alfa: 1 - e4 / FD }); continue; }
        if (e4 < FD) {
          const q = ease.in(e4 / FD);
          monedasCayendo.push({ i, x: lerp(fx, hueco[0], ease.out(e4 / FD)), y: lerp(picoY, hueco[1], q) - Math.sin(e4 / FD * Math.PI) * S * 0.02, alfa: 1, gira: e4 });
        } else {
          aterrizadas++;
          ultimoGolpe = Math.max(ultimoGolpe, t - (e4 - FD));
          posMoneda[k] = { x: hueco[0], y: hueco[1], lvl: hueco[3], c: hueco[2], edad: e4 - FD, i };
        }
      }

      // ---- dibujo ----
      // sombra del montón
      api.mancha(fx, suelo + ch * 0.2, cw * 4.2 * clamp(aparece), ch * 0.7, 0, pal.tinta, { alfa: 0.16, id: 'sombra', sombra: false });

      // personitas cayendo por encima
      for (const q of fuera) persona(api, q, u);

      // boca (interior oscuro del embudo)
      ctx.save(); ctx.globalAlpha = 1;
      const interior = mix(noche ? pal.fondo : pal.tinta, pal.azul, 0.35);
      api.mancha(fx, topY, RW * aparece, RY * aparece, 0, interior, { alfa: 0.85, id: 'boca', sombra: false });
      ctx.restore();

      // personitas dentro (bajo el cristal)
      dentro.sort((a, b) => a.y - b.y);
      for (const q of dentro) {
        if (q.moneda !== undefined) moneda(api, q.x, q.y, cw * lerp(0.35, 0.55, q.moneda), 0, q.alfa, 'mc' + q.i);
        else persona(api, q, u);
      }

      // cuerpo de cristal
      const cristal = noche ? mix(pal.fondo2, pal.azul, 0.35) : mix(pal.claro, pal.azul, 0.22);
      if (aparece > 0.02) {
        const filas = [];
        const n = 14;
        for (let j = 0; j <= n; j++) {
          const y = lerp(topY, picoY, j / n);
          filas.push(y);
        }
        const g = (picoY - topY) / n * 1.25;
        const pts = [];
        filas.forEach((y, j) => {
          const hw = Math.max(0.5, perfil(y) * aparece - g / 2);
          if (j % 2 === 0) pts.push([fx - hw, y], [fx + hw, y]); else pts.push([fx + hw, y], [fx - hw, y]);
        });
        api.trazo(pts, cristal, g, { alfa: 0.45, id: 'cristal' });
        // bordes
        const borde = noche ? pal.azul : mix(pal.azul, pal.tinta, 0.35);
        for (const lado of [-1, 1]) {
          const lin = [];
          for (let j = 0; j <= 12; j++) { const y = lerp(topY, picoY, j / 12); lin.push([fx + lado * perfil(y) * aparece, y]); }
          api.trazo(lin, borde, S * 0.012, { id: 'borde' + lado });
        }
        // reflejo
        const refl = [];
        for (let j = 1; j <= 8; j++) { const y = lerp(topY + RY, cuelloY, j / 10); refl.push([fx - perfil(y) * aparece * 0.62, y]); }
        api.trazo(refl, '#ffffff', S * 0.014, { alfa: noche ? 0.18 : 0.45, id: 'reflejo' });
        // aro de la boca
        const aro = [];
        for (let j = 0; j <= 40; j++) { const a = (j / 40) * Math.PI * 2; aro.push([fx + Math.cos(a) * RW * aparece, topY + Math.sin(a) * RY * aparece]); }
        api.trazo(aro, borde, S * 0.014, { id: 'aro' });
        // pico
        api.trazo([[fx - CW, picoY], [fx + CW, picoY]], borde, S * 0.012, { id: 'pico' });
      }

      // monedas cayendo y montón
      const orden = posMoneda.filter(Boolean).sort((a, b) => a.lvl - b.lvl || Math.abs(b.c) - Math.abs(a.c));
      for (const m of orden) {
        const k = m.i;
        const bote = Math.exp(-m.edad * 6) * Math.sin(Math.min(1, m.edad / 0.25) * Math.PI) * ch * 0.5;
        moneda(api, m.x, m.y - bote, cw, 0, 1, 'm' + k);
      }
      for (const m of monedasCayendo) moneda(api, m.x, m.y, cw * 0.8, clamp(0.3 + (m.gira || 0) * 1.5), m.alfa, 'mv' + m.i);

      // destellos sobre el montón
      if (aterrizadas > 0) {
        const alto = posMoneda.reduce((a, m) => (m ? Math.min(a, m.y) : a), suelo);
        for (let s = 0; s < 5; s++) {
          const ph = (t * 0.35 + s / 5) % 1;
          const x = fx + (api.azar('dx', s) - 0.5) * cw * 5;
          const y = alto - ch - ph * S * 0.08 + api.azar('dy', s) * ch * 3;
          chispa(api, x, y, S * 0.01 * (0.7 + api.azar('dt', s) * 0.6), pal.acento, Math.sin(ph * Math.PI) * 0.85, 'ds' + s);
        }
        const g = Math.exp(-(t - ultimoGolpe) * 5);
        if (g > 0.05) chispa(api, fx + (api.azar('gx', aterrizadas) - 0.5) * cw * 2, alto - ch * 1.5, S * 0.018 * g + S * 0.006, pal.acento, g, 'golpe');
      }

      // etiquetas de fase
      if (hayFases) {
        const lx = zona.x + zona.w * 0.72;
        const ys = [topY, lerp(topY, cuelloY, 0.62), suelo - ch * 2.5];
        const ins = [0.5, 1.4, 2.9];
        for (let j = 0; j < Math.min(3, fases.length); j++) {
          const a = ease.out((t - ins[j]) / 0.6);
          if (a <= 0) continue;
          const y = ys[j];
          const cnt = ease.out((t - ins[j]) / 1.6);
          const borde = fx + (j === 2 ? cw * 3.6 : perfil(y) + S * 0.03);
          // guía punteada
          for (let d = 0; d < 6; d++) {
            const x0 = lerp(borde, lx - S * 0.03, d / 6), x1 = lerp(borde, lx - S * 0.03, (d + 0.5) / 6);
            if (x1 - x0 > 1) api.trazo([[x0, y], [x1, y]], colT, S * 0.005, { alfa: 0.35 * a, id: 'g' + j + d });
          }
          api.texto(fases[j], lx, y - S * 0.042, S * 0.036, colT, { alinear: 'left', peso: 500, alfa: a * 0.85 });
          const num = p.numeros && p.numeros[j] !== undefined ? formato(Math.round(p.numeros[j] * cnt)) : '';
          if (num) api.texto(num, lx, y + S * 0.025, S * 0.07, j === 2 ? (oscuro ? pal.acento : mix(pal.acento, pal.tinta, 0.35)) : colT, { alinear: 'left', alfa: a });
        }
      }

      if (p.texto) api.rotulo(p.texto, zona.cx, zona.y + zona.h * 0.07, S * 0.045);
    },
  };

  function persona(api, q, u) {
    const { ctx, pal, mix } = api;
    ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.rot || 0); ctx.scale(q.esc, q.esc);
    api.mancha(0, u * 0.35, u * 0.62, u * 0.78, 0, q.col, { alfa: q.alfa, id: 'cu' + (q.i % 7), sombra: false });
    api.mancha(0, -u * 0.85, u * 0.46, u * 0.46, 0, mix(pal.piel, pal.gris || '#999999', (q.gris || 0) * 0.8), { alfa: q.alfa, id: 'ca' + (q.i % 5), sombra: false });
    ctx.restore();
  }

  // moneda vista de lado (giro 0) o de frente (giro 1)
  function moneda(api, x, y, w, giro, alfa, id) {
    const { pal, tono } = api;
    const ry = w * (0.34 + 0.66 * giro) * 0.5;
    if (alfa <= 0.02) return;
    api.mancha(x, y + w * 0.06, w * 0.5, ry, 0, tono(pal.acento, -0.3), { alfa, id: id + 'c', sombra: false });
    api.mancha(x, y, w * 0.5, ry, 0, pal.acento, { alfa, id: id + 'a', sombra: false });
    api.mancha(x, y, w * 0.34, ry * 0.62, 0, tono(pal.acento, 0.22), { alfa: alfa * 0.8, id: id + 'b', sombra: false });
  }

  function chispa(api, x, y, r, color, alfa, id) {
    if (alfa <= 0.02) return;
    api.mancha(x, y, r * 2.2, r * 0.42, 0, color, { alfa, id: id + 'h', sombra: false });
    api.mancha(x, y, r * 0.42, r * 2.2, 0, color, { alfa, id: id + 'v', sombra: false });
  }

  const formato = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  function esOscuro(api, c, umbral = 110) {
    const [r, g, b] = api.hexA(c);
    return 0.299 * r + 0.587 * g + 0.114 * b < umbral;
  }
})();
