/* IDEA: una bombilla apagada rodeada de interrogantes; parpadea, se enciende con un halo y rayos,
   los interrogantes se convierten en chispas y aparece el texto.
   params: texto (rótulo debajo), enciende (segundo en que se enciende). */
(function () {
  window.Escenas.escenas.idea = {
    nombre: 'Idea',
    name: 'Idea',
    autor: 'ReelKit',
    descripcion: 'Bombilla que se enciende y espanta las dudas. Para "la clave es…", trucos, ideas, el momento en que algo se entiende.',
    description: 'A light bulb switches on and chases the doubts away. For "the key is…", tips, ideas, the moment something clicks.',
    params: { texto: 'La clave', enciende: 1.0 },
    dibujar(api, t, p) {
      const { zona, pal, ease, clamp, mix, tono, lerp } = api;
      const S = zona.s, cx = zona.cx, cy = zona.y + zona.h * 0.42;
      const oscuro = api.oscuro(pal.fondo);
      const T = p.enciende;
      // parpadeo antes de encenderse del todo
      let luz = 0;
      if (t > T - 0.35 && t < T) luz = [0, 0.6, 0, 0.8, 0.2][Math.floor((t - (T - 0.35)) / 0.07) % 5] || 0;
      if (t >= T) luz = 1;
      const brillo = luz * (1 + Math.sin(t * 2.2) * 0.04);
      const amarillo = mix(pal.acento, '#ffd84a', 0.65);
      const R = S * 0.17;
      const entra = ease.back(t / 0.5);

      // halo
      if (luz > 0) {
        // degradado radial continuo (sin anillos): en fondos oscuros suma luz, en claros tiñe
        const rr = R * 3.6 * (t >= T ? 0.6 + 0.4 * ease.out((t - T) / 0.5) : 0.7);
        const ctxH = api.ctx;
        ctxH.save();
        if (oscuro) ctxH.globalCompositeOperation = 'lighter';
        const gH = ctxH.createRadialGradient(cx, cy, R * 0.6, cx, cy, rr);
        const fuerza = (oscuro ? 0.42 : 0.55) * brillo;
        gH.addColorStop(0, api.rgba(amarillo, fuerza));
        gH.addColorStop(0.35, api.rgba(amarillo, fuerza * 0.45));
        gH.addColorStop(0.7, api.rgba(amarillo, fuerza * 0.12));
        gH.addColorStop(1, api.rgba(amarillo, 0));
        ctxH.fillStyle = gH; ctxH.fillRect(cx - rr, cy - rr, rr * 2, rr * 2);
        ctxH.restore();
        // rayos
        const nR = 12;
        for (let i = 0; i < nR; i++) {
          const a = (i / nR) * Math.PI * 2 + t * 0.15;
          const k = t >= T ? ease.out((t - T - i * 0.02) / 0.4) : 0.5;
          const r0 = R * 1.55, r1 = R * (1.75 + 0.45 * k + (i % 2 ? 0 : 0.2));
          api.trazo([[cx + Math.cos(a) * r0, cy + Math.sin(a) * r0], [cx + Math.cos(a) * r1, cy + Math.sin(a) * r1]], amarillo, S * 0.018, { alfa: brillo, id: 'rayo' + i });
        }
      }

      // interrogantes alrededor que se van al encenderse
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.4;
        const d = S * (0.34 + api.azar('qd', i) * 0.06) + Math.sin(t * 1.5 + i) * S * 0.01;
        const aparece = ease.back((t - 0.1 - i * 0.07) / 0.4);
        const huye = t > T ? ease.in((t - T) / 0.4) : 0;
        if (aparece <= 0 || huye >= 1) continue;
        const x = cx + Math.cos(a) * d * (1 + huye * 0.6), y = cy + Math.sin(a) * d * 0.9 * (1 + huye * 0.6);
        api.texto('?', x, y, S * 0.09 * aparece * (1 - huye), oscuro ? tono(pal.gris || '#999999', 0.3) : tono(pal.gris || '#999999', -0.2), { alfa: (1 - huye) * 0.9 });
        // chispa en su sitio cuando se va
        if (huye > 0) api.mancha(x, y, S * 0.02 * (1 - huye) + 1, S * 0.02 * (1 - huye) + 1, 0, amarillo, { alfa: 1 - huye, id: 'ch' + i, sombra: false });
      }

      const ctx = api.ctx;
      ctx.save(); ctx.translate(cx, cy); ctx.scale(entra, entra); ctx.rotate(Math.sin(t * 1.3) * 0.03 * (t < T ? 1 : 0.3));
      // cristal
      const apagado = oscuro ? tono(pal.fondo, 0.25) : mix(pal.claro, pal.gris || '#999999', 0.25);
      const vidrio = mix(apagado, amarillo, luz);
      api.mancha(0, 0, R, R * 1.02, 0, vidrio, { id: 'vidrio', sombra: true });
      api.mancha(0, R * 0.75, R * 0.55, R * 0.5, 0, vidrio, { id: 'cuello', sombra: false });
      // brillo del cristal
      api.mancha(-R * 0.4, -R * 0.42, R * 0.22, R * 0.12, -0.7, '#ffffff', { alfa: 0.55, id: 'reflejo', sombra: false });
      // filamento
      const fil = []; for (let i = 0; i <= 16; i++) { const k = i / 16; fil.push([lerp(-R * 0.3, R * 0.3, k), R * 0.1 + Math.sin(k * Math.PI * 4) * R * 0.08]); }
      api.trazo([[-R * 0.18, R * 0.95], [-R * 0.3, R * 0.1]], tono(pal.gris || '#999999', -0.3), S * 0.008, { id: 'sop1' });
      api.trazo([[R * 0.18, R * 0.95], [R * 0.3, R * 0.1]], tono(pal.gris || '#999999', -0.3), S * 0.008, { id: 'sop2' });
      api.trazo(fil, luz > 0 ? mix('#ff9a3d', '#fff6c8', luz) : tono(pal.gris || '#999999', -0.3), S * 0.012, { id: 'fil' });
      // casquillo de rosca
      const metal = oscuro ? tono(pal.gris || '#999999', 0.15) : tono(pal.gris || '#999999', -0.15);
      for (let i = 0; i < 4; i++) api.mancha(0, R * (1.22 + i * 0.13), R * (0.5 - i * 0.03), R * 0.075, 0, i % 2 ? tono(metal, -0.15) : metal, { id: 'rosca' + i });
      api.mancha(0, R * 1.78, R * 0.16, R * 0.09, 0, tono(metal, -0.4), { id: 'punta' });
      ctx.restore();

      // texto
      if (p.texto) {
        const k = ease.back((t - T - 0.15) / 0.45);
        if (k > 0) {
          ctx.save(); ctx.translate(cx, zona.y + zona.h * 0.88); ctx.scale(k, k);
          api.rotulo(p.texto, 0, 0, S * 0.065);
          ctx.restore();
        }
      }
      void clamp;
    },
  };
})();
