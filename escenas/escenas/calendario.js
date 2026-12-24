/* CALENDARIO: una hoja de calendario mensual cae y se asienta; en los días marcados van cayendo tarjetitas
   (publicaciones) y a cada una se le estampa un relojito verde de "programado". Abajo, contador + texto.
   params: mes, inicio (0 = el día 1 cae en lunes … 6 = domingo), diasMes, dias [días a marcar], texto. */
(function () {
  window.Escenas.escenas.calendario = {
    nombre: 'Calendario',
    name: 'Calendar',
    autor: 'ReelKit',
    descripcion: 'Hoja de calendario donde caen publicaciones programadas en sus días, con sello de reloj. Para posts programados, constancia, planificar el mes.',
    description: 'A calendar page where scheduled posts drop onto their days, with a clock stamp. For scheduled posts, consistency, planning the month.',
    params: { mes: 'Octubre', inicio: 3, diasMes: 31, dias: [2, 5, 7, 9, 12, 14, 16, 19, 21, 23, 26, 28, 30], texto: 'publicaciones programadas' },
    dibujar(api, t, p) {
      const { zona, pal, ease, lerp, clamp, mix, tono, ctx } = api;
      const S = zona.s;
      const oscuro = esOscuro(api, pal.fondo), noche = esOscuro(api, pal.fondo, 70);
      const colT = oscuro ? pal.claro : pal.tinta;
      const hoja = noche ? pal.fondo2 : pal.claro;
      const tintaHoja = pal.tinta; // en estilos de noche la tinta es clara y la hoja oscura
      const gris = pal.gris || '#999999';

      // ---- composición ----
      const reservaAbajo = p.texto ? 0.13 : 0.03;
      const sw = Math.min(zona.w * 0.94, zona.h * (0.95 - reservaAbajo) * 1.12), sh = sw / 1.12;
      const sx = zona.cx - sw / 2, sy = zona.y + zona.h * 0.035;
      const hh = sh * 0.14, wdH = sh * 0.075, pad = sw * 0.03;
      const semanas = Math.ceil((p.inicio + p.diasMes) / 7);
      const gx = sx, gy = sy + hh + wdH, gw = sw, gh = sh - hh - wdH; void pad;
      const cw = gw / 7, chh = gh / semanas;
      const celda = (d) => { const k = p.inicio + d - 1; return [gx + (k % 7) * cw, gy + Math.floor(k / 7) * chh]; };

      const listaDias = p.dias.filter((d) => d >= 1 && d <= p.diasMes);
      const GAP = Math.min(0.3, 2.7 / Math.max(1, listaDias.length)), CAE = 0.45;
      const marcadoEn = (d) => { const j = listaDias.indexOf(d); return j < 0 ? 0 : clamp((t - 1.0 - j * GAP - CAE) / 0.3); };

      // ---- entrada de la hoja ----
      const kE = ease.back(t / 0.75);
      const dy = (1 - kE) * -sh * 0.35;
      const alfaHoja = clamp(t / 0.25);
      ctx.save(); ctx.translate(zona.cx, sy + sh / 2 + dy); ctx.rotate((1 - clamp(kE)) * -0.06 + Math.sin(t * 0.9) * 0.004); ctx.translate(-zona.cx, -(sy + sh / 2));

      // sombra suave, cabecera y anillas
      caja(api, sx + sw * 0.008, sy + hh * 0.08, sw, hh, 0, pal.tinta, { alfa: 0.18 * alfaHoja, id: 'cabs' });
      caja(api, sx, sy, sw, hh, 0, pal.rojo, { alfa: alfaHoja, id: 'cab' });
      api.texto(p.mes, zona.cx, sy + hh * 0.54, hh * 0.46, noche ? pal.tinta : pal.claro, { alfa: alfaHoja });
      for (let i = 0; i < 4; i++) {
        const ax = sx + sw * (0.14 + i * 0.24);
        api.mancha(ax, sy + hh * 0.2, hh * 0.07, hh * 0.07, 0, tono(pal.rojo, -0.45), { alfa: alfaHoja, id: 'ag' + i, sombra: false });
        api.arco(ax, sy + hh * 0.03, hh * 0.17, Math.PI * 0.95, Math.PI * 2.05, noche ? pal.tinta : mix(gris, pal.tinta, 0.4), hh * 0.06, { alfa: alfaHoja, id: 'an' + i });
      }
      // días de la semana
      const iniciales = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
      for (let c = 0; c < 7; c++) api.texto(iniciales[c], gx + cw * (c + 0.5), sy + hh + wdH * 0.55, wdH * 0.5, colT, { alfa: alfaHoja * (c > 4 ? 0.55 : 0.8) });
      // casillas (aparecen en cascada) con su número
      const marcados = new Set(p.dias);
      const hueco = Math.min(cw, chh) * 0.06, tam = Math.min(cw, chh) * 0.22;
      for (let k = 0; k < semanas * 7; k++) {
        const d = k - p.inicio + 1, valido = d >= 1 && d <= p.diasMes;
        const x = gx + (k % 7) * cw, y = gy + Math.floor(k / 7) * chh;
        const e = ease.back((t - 0.3 - k * 0.012) / 0.35);
        if (e <= 0.01) continue;
        ctx.save(); ctx.translate(x + cw / 2, y + chh / 2); ctx.scale(e, e);
        const fin = marcadoEn(d);
        const color = valido ? mix(hoja, pal.verde, fin * (noche ? 0.25 : 0.14)) : hoja;
        if (valido) caja(api, -cw / 2 + hueco * 1.3, -chh / 2 + hueco * 1.8, cw - hueco * 2, chh - hueco * 2, 0, pal.tinta, { alfa: 0.12, id: 'cs' + k });
        caja(api, -cw / 2 + hueco, -chh / 2 + hueco, cw - hueco * 2, chh - hueco * 2, 0, color, { alfa: valido ? 1 : 0.35, id: 'c' + k });
        if (valido) api.texto(String(d), -cw / 2 + hueco + cw * 0.09, -chh / 2 + hueco + chh * 0.17, tam, (k % 7) > 4 ? pal.rojo : tintaHoja, { alinear: 'left', alfa: marcados.has(d) ? 0.95 : 0.6, peso: 500 });
        ctx.restore();
      }

      // ---- publicaciones que caen en su día ----
      const dias = listaDias, n = dias.length, gap = GAP;
      const colores = [pal.azul, pal.acento, pal.verde, pal.rojo, pal.petalo[1 % pal.petalo.length]];
      let hechos = 0, ultimo = -9;
      const tw = cw * 0.66, th = chh * 0.56;
      for (let j = 0; j < n; j++) {
        const d = dias[j];
        const t0 = 1.0 + j * gap, k = (t - t0) / CAE;
        if (k <= 0) continue;
        const [x, y] = celda(d);
        const tx = x + cw * 0.55, ty = y + chh * 0.6;
        const inc = (api.azar('inc', d) - 0.5) * 0.16;
        let yy, rot, alfa, esc;
        if (k < 1) {
          const e = ease.in(k);
          yy = lerp(ty - S * 0.35, ty, e); rot = inc + (1 - e) * (api.azar('g', d) - 0.5) * 1.4; alfa = clamp(k * 3); esc = lerp(1.35, 1, e);
        } else {
          const tl = t - t0 - CAE;
          yy = ty - Math.sin(Math.min(1, tl / 0.22) * Math.PI) * th * 0.12 * Math.exp(-tl * 5);
          rot = inc + Math.sin(t * 1.5 + d) * 0.025; alfa = 1; esc = 1 + Math.sin(Math.min(1, tl / 0.2) * Math.PI) * 0.06;
          hechos++; ultimo = Math.max(ultimo, t0 + CAE);
        }
        const col = colores[j % colores.length];
        ctx.save(); ctx.translate(tx, yy); ctx.rotate(rot); ctx.scale(esc, esc);
        caja(api, -tw / 2 + tw * 0.05, -th / 2 + th * 0.1, tw, th, th * 0.14, pal.tinta, { alfa: 0.2 * alfa, id: 'ts' + d });
        caja(api, -tw / 2, -th / 2, tw, th, th * 0.14, col, { alfa, id: 'tj' + d });
        // miniatura: sol y montañas
        api.mancha(-tw * 0.18, -th * 0.12, th * 0.12, th * 0.12, 0, pal.claro, { alfa: alfa * 0.9, id: 'sol' + d, sombra: false });
        api.trazo([[-tw * 0.36, th * 0.3], [-tw * 0.08, th * 0.02], [tw * 0.08, th * 0.18], [tw * 0.22, 0], [tw * 0.38, th * 0.3]], pal.claro, th * 0.09, { alfa: alfa * 0.85, id: 'mt' + d });
        ctx.restore();
        // sello de programado
        const ks = ease.back((t - t0 - CAE - 0.12) / 0.35);
        if (ks > 0) {
          const r = Math.min(cw, chh) * 0.15 * ks;
          const sxx = tx + tw * 0.42, syy = yy - th * 0.42;
          api.mancha(sxx, syy, r * 1.15, r * 1.15, 0, noche ? pal.fondo : pal.claro, { id: 'sb' + d });
          api.mancha(sxx, syy, r, r, 0, pal.verde, { id: 'sv' + d, sombra: false });
          const am = -Math.PI / 2 + t * 0.8 + d, ah = -Math.PI / 2 + 2.1 + t * 0.07;
          const manos = noche ? pal.fondo : pal.claro;
          api.trazo([[sxx + Math.cos(ah) * r * 0.45, syy + Math.sin(ah) * r * 0.45], [sxx, syy], [sxx + Math.cos(am) * r * 0.68, syy + Math.sin(am) * r * 0.68]], manos, r * 0.2, { id: 'sm' + d });
        }
      }
      ctx.restore();

      // ---- contador ----
      if (p.texto) {
        const golpe = 1 + Math.exp(-(t - ultimo) * 8) * 0.12;
        const yT = zona.y + zona.h * (1 - reservaAbajo * 0.45);
        const tam = Math.min(S * 0.055, zona.h * reservaAbajo * 0.42);
        const aT = ease.out((t - 0.9) / 0.5);
        ctx.save(); ctx.translate(zona.cx, yT); ctx.scale(golpe, golpe);
        api.texto(hechos + ' ' + p.texto, 0, 0, tam, colT, { alfa: aT });
        ctx.restore();
      }
    },
  };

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
