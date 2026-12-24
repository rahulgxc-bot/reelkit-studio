/**
 * PALABRA GIGANTE — una palabra o dos a pantalla completa, con un golpe de escala. Tapa la cara un instante.
 *
 * La palabra entra ENTERA (nunca letra a letra: con el escalonado, las letras que aún no habían empezado se veían en su
 * sitio y las que sí, abajo, y salía "GR A IS"). Sin overflow que recorte las letras, y el tamaño se ajusta en la
 * página (data-encajar) para que, con el golpe de escala incluido, quepa siempre en el encuadre.
 */
const GOLPE = 1.18; // escala de entrada (se tiene en cuenta al encajar)

export default {
  id: 'palabra-gigante',
  nombre: 'Palabra gigante',
  name: 'Giant word',
  autor: 'ReelKit',
  descripcion: 'Una palabra enorme a pantalla completa (0,6-1,2 s) que entra entera con un golpe de escala. Para el dato o la idea clave. Usa | para partir líneas.',
  description: 'One huge full-screen word (0.6-1.2 s) that lands whole with a scale punch. For the key fact or idea. Use | to split lines.',
  capa: 'encima',
  durPorDefecto: 0.9,
  sonido: 'golpe',
  params: {
    texto: { tipo: 'texto', defecto: 'GRATIS', descripcion: 'La palabra (| parte líneas)' },
    fondo: { tipo: 'opcion', opciones: ['acento', 'negro', 'blanco'], defecto: 'acento', descripcion: 'Color del fondo' },
    sub: { tipo: 'texto', defecto: '', descripcion: 'Línea pequeña debajo (opcional)' },
  },
  html(e, ctx) {
    const lineas = String(e.params.texto || '').toUpperCase().split('|').map((l) => l.trim()).filter(Boolean);
    const L = Math.max(1, ...lineas.map((l) => l.length));
    const fs = Math.round(Math.min(lineas.length > 2 ? 300 : 440, 1000 / (0.5 * L)));
    const col = { acento: [ctx.acento, '#111'], negro: ['#111', ctx.acento], blanco: ['#fafafa', '#111'] }[e.params.fondo] || [ctx.acento, '#111'];
    const ls = lineas.map((l) => `<span class="${ctx.id}-l">${ctx.esc(l)}</span>`).join('');
    const a = ctx.r3(e.t), b = ctx.r3(e.t + e.dur), s = ctx.sel;
    // tiempos: el fondo barre 0,2 s; la palabra entra cuando el barrido ya ha pasado por su altura; sale antes de
    // que el barrido de salida la cruce (así ningún fotograma enseña media palabra)
    const tIn = ctx.r3(a + 0.07), finGolpe = ctx.r3(a + 0.07 + 0.3);
    const tOut = ctx.r3(Math.max(finGolpe, b - 0.22));
    const js = [
      `tl.fromTo('${s} .${ctx.id}-p', { clipPath: 'polygon(0% 112%, 100% 100%, 100% 100%, 0% 100%)' }, { clipPath: 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)', duration: 0.2, ease: 'power4.out', immediateRender: false }, ${a});`,
      `tl.fromTo('${s} .${ctx.id}-w', { scale: ${GOLPE} }, { scale: 1, duration: 0.3, ease: 'back.out(1.6)', immediateRender: false }, ${tIn});`,
      `tl.fromTo('${s} .${ctx.id}-w', { opacity: 0 }, { opacity: 1, duration: 0.07, ease: 'none', immediateRender: false }, ${tIn});`,
    ];
    if (tOut - finGolpe > 0.1) js.push(`tl.fromTo('${s} .${ctx.id}-w', { scale: 1 }, { scale: 0.965, duration: ${ctx.r3(tOut - finGolpe)}, ease: 'none', immediateRender: false }, ${finGolpe});`);
    js.push(
      `tl.to('${s} .${ctx.id}-w', { opacity: 0, scale: 0.92, duration: 0.1, ease: 'power2.in' }, ${tOut});`,
      `tl.to('${s} .${ctx.id}-p', { clipPath: 'polygon(0% 0%, 100% 0%, 100% 0%, 0% -12%)', duration: 0.18, ease: 'power3.in' }, ${ctx.r3(Math.max(tOut + 0.04, b - 0.18))});`,
      ctx.ocultarSubtitulos(a, b),
    );
    return {
      html: `<div class="${ctx.id}-p"><div class="${ctx.id}-w" data-encajar="${GOLPE}" style="font-size:${fs}px">${ls}</div>${e.params.sub ? `<div class="${ctx.id}-s">${ctx.esc(e.params.sub)}</div>` : ''}</div>`,
      css: `.${ctx.id}-p { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; background: ${col[0]}; color: ${col[1]}; }
        .${ctx.id}-w { width: max-content; text-align: center; font-family: 'RK Display', 'RK Sans', sans-serif; transform-origin: 50% 50%; margin-top: -120px; opacity: 0; } /* no se ve hasta su golpe (el barrido ya ha empezado) */
        .${ctx.id}-l { display: block; line-height: .92; padding: .04em .03em 0; white-space: nowrap; }
        .${ctx.id}-s { font-family: 'RK Sans', sans-serif; font-weight: 700; font-size: 58px; margin-top: 30px; opacity: .85; text-align: center; max-width: 920px; }`,
      js: js.filter(Boolean).join('\n'),
    };
  },
};
