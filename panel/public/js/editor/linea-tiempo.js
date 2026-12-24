// Línea de tiempo: regla, tramos, subtítulos, eventos (bloques que se pueden pulsar y quitar) y forma de onda.
import { h, t, icono, seg } from '../ui.js';
import { nombreEvento } from './describir.js';

const CLASE_EV = { zoom: 'ev-zoom', efecto: 'ev-efecto', sfx: 'ev-sfx', escena: 'ev-escena', gancho: 'ev-gancho' };

export function crearLineaTiempo({ alSaltar, alQuitar }) {
  let plan = null;
  let palabras = [];
  let onda = null;
  let duracion = 1;
  let pxs = 20;
  let seleccion = null;
  let nuevos = new Set();

  const regla = h('div', { class: 'lt-regla' });
  const pTramos = h('div', { class: 'lt-pista' });
  const pSubs = h('div', { class: 'lt-pista' });
  const pEventos = h('div', { class: 'lt-pista' });
  const lienzoOnda = h('canvas', { class: 'lt-onda' });
  const pAudio = h('div', { class: 'lt-pista' }, lienzoOnda);
  const cabezal = h('div', { class: 'cabezal' });
  const lienzo = h('div', { class: 'lt-lienzo' }, regla, pTramos, pSubs, pEventos, pAudio, cabezal);
  const pistas = h('div', { class: 'lt-pistas' }, lienzo);
  const infoDer = h('span', { class: 'der num' });
  const raiz = h('section', { class: 'linea-tiempo', 'aria-label': t('editor.lineaTiempo') },
    h('div', { class: 'lt-cab' }, h('span', { class: 'atajos' }, t('editor.atajos')),
      // Leyenda de colores de la pista de efectos
      h('span', { class: 'leyenda', 'aria-hidden': 'true' }, ...['zoom', 'efecto', 'sfx', 'escena'].map((k) => h('span', {}, h('i', { class: `ev-${k}` }), t(`editor.leyenda.${k}`)))),
      infoDer),
    h('div', { class: 'lt-cuerpo' },
      h('div', { class: 'lt-nombres' }, h('span'), h('span', {}, t('editor.pistas.video')), h('span', {}, t('editor.pistas.subtitulos')), h('span', {}, t('editor.pistas.efectos')), h('span', {}, t('editor.pistas.audio'))),
      pistas));

  const x = (s) => s * pxs;

  function medir() {
    const ancho = Math.max(200, pistas.clientWidth - 16);
    pxs = Math.max(ancho / duracion, 14);
    lienzo.style.width = `${Math.ceil(duracion * pxs)}px`;
  }

  function pintarRegla() {
    const pasos = [0.5, 1, 2, 5, 10, 15, 30, 60];
    const paso = pasos.find((p) => p * pxs >= 56) || 60;
    const marcas = [];
    for (let s = 0; s <= duracion + 0.001; s += paso) {
      marcas.push(h('i', { style: { left: `${x(s)}px` } }));
      if (s > 0 && s < duracion - paso * 0.3) marcas.push(h('span', { style: { left: `${x(s)}px` } }, s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : `${seg(s, paso < 1 ? 1 : 0)} s`));
    }
    regla.replaceChildren(...marcas);
  }

  function bloque(clase, desde, hasta, contenido, attrs = {}) {
    return h('div', { class: `bloque ${clase}`, style: { left: `${x(desde)}px`, width: `${Math.max(6, x(hasta - desde))}px` }, ...attrs }, contenido ? h('span', {}, contenido) : null);
  }

  function pintarTramos() {
    const tramos = plan?.tramos?.length ? plan.tramos : [{ desde: 0, hasta: duracion }];
    let acc = 0;
    const bloques = tramos.map((tr) => {
      const len = tr.hasta - tr.desde;
      const b = bloque('tramo', acc, acc + len - 0.03, len * pxs > 70 ? `${seg(tr.desde)}–${seg(tr.hasta)} s` : '', { title: `${seg(tr.desde)}–${seg(tr.hasta)} s` });
      const inicio = acc;
      b.addEventListener('click', (e) => { e.stopPropagation(); alSaltar(inicio); });
      acc += len;
      return b;
    });
    pTramos.replaceChildren(...bloques);
  }

  function pintarSubs() {
    const grupos = [];
    for (let i = 0; i < palabras.length; i += 2) {
      const a = palabras[i];
      const b = palabras[i + 1];
      const hasta = b && b.desde - a.hasta < 0.5 ? b.hasta : a.hasta;
      grupos.push({ texto: b && b.desde - a.hasta < 0.5 ? `${a.texto} ${b.texto}` : a.texto, desde: a.desde, hasta: Math.max(hasta, a.desde + 0.15) });
      if (!(b && b.desde - a.hasta < 0.5)) i -= 1;
    }
    pSubs.replaceChildren(...grupos.map((g) => {
      const b = bloque('subt', g.desde, g.hasta, x(g.hasta - g.desde) > 26 ? g.texto : '', { title: g.texto });
      b.addEventListener('click', (e) => { e.stopPropagation(); alSaltar(g.desde); });
      return b;
    }));
  }

  function pintarEventos() {
    const todos = [...(plan?.eventos || [])].sort((a, b) => a.t - b.t);
    // Los sonidos van como marcas en la pista de audio; el resto, en la de efectos.
    const eventos = todos.filter((e) => e.tipo !== 'sfx');
    const sonidos = todos.filter((e) => e.tipo === 'sfx');
    // Carriles: si se solapan, se apilan (hasta 2).
    const finCarril = [];
    const colocados = eventos.map((ev) => {
      const dur = Math.max(ev.dur || 0.3, 8 / pxs);
      let carril = finCarril.findIndex((fin) => fin <= ev.t + 0.001);
      if (carril < 0) carril = finCarril.length;
      finCarril[carril] = ev.t + dur;
      return { ev, dur, carril };
    });
    const carriles = Math.max(1, Math.min(2, finCarril.length));
    const alto = ((pEventos.clientHeight || 44) - 6) / carriles; // la altura de la pista cambia en pantallas bajas
    const nodoEvento = (ev, dur, clase) => {
      const nombre = nombreEvento(ev);
      const b = bloque(`${CLASE_EV[ev.tipo] || 'ev-efecto'} ${clase} ${seleccion === ev.id ? 'sel' : ''} ${nuevos.has(ev.id) ? 'nuevo' : ''}`, ev.t, ev.t + dur,
        clase || x(dur) <= 46 ? '' : nombre, { title: `${nombre} · ${seg(ev.t)} s`, 'data-id': ev.id, role: 'button', tabindex: '0', 'aria-label': `${nombre} · ${seg(ev.t)} s` });
      b.addEventListener('click', (e) => { e.stopPropagation(); seleccionar(ev.id); alSaltar(ev.t); });
      b.addEventListener('keydown', (e) => { if (e.key === 'Enter') { seleccionar(ev.id); alSaltar(ev.t); } });
      return b;
    };
    pEventos.replaceChildren(...colocados.map(({ ev, dur, carril }) => {
      const b = nodoEvento(ev, dur, '');
      const c = Math.min(carril, carriles - 1);
      b.style.top = `${3 + c * alto}px`;
      b.style.bottom = 'auto';
      b.style.height = `${alto - 2}px`;
      return b;
    }));
    pAudio.querySelectorAll('.marca-sfx').forEach((n) => n.remove());
    pAudio.append(...sonidos.map((ev) => nodoEvento(ev, Math.max(ev.dur || 0.4, 8 / pxs), 'marca-sfx')));
    pintarPop();
  }

  let pop = null;
  function pintarPop() {
    pop?.remove();
    pop = null;
    const ev = plan?.eventos?.find((e) => e.id === seleccion);
    if (!ev) return;
    const quitar = h('button', { class: 'btn peq', onclick: (e) => { e.stopPropagation(); alQuitar(ev); } }, icono('papelera'), t('editor.quitarEvento'));
    pop = h('div', { class: 'pop-evento', style: { left: `${Math.max(110, x(ev.t + Math.min(ev.dur || 0.3, 2) / 2))}px`, top: `${ev.tipo === 'sfx' ? 20 + 34 + 26 + 44 + 16 : 20 + 34 + 26 + 12}px` } },
      h('span', {}, t('editor.eventoSeleccionado', { nombre: nombreEvento(ev), t: seg(ev.t) })), quitar);
    pop.addEventListener('click', (e) => e.stopPropagation());
    lienzo.append(pop);
  }

  function pintarOnda() {
    const dpr = window.devicePixelRatio || 1;
    const ancho = Math.ceil(duracion * pxs);
    const alto = 48;
    lienzoOnda.width = ancho * dpr;
    lienzoOnda.height = alto * dpr;
    lienzoOnda.style.width = `${ancho}px`;
    const ctx = lienzoOnda.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, ancho, alto);
    if (!onda?.picos?.length) return;
    const porSeg = onda.porSegundo || 40;
    const paso = 3;
    ctx.fillStyle = '#4a5060';
    for (let px = 0; px < ancho; px += paso) {
      const i0 = Math.floor((px / pxs) * porSeg);
      const i1 = Math.max(i0 + 1, Math.floor(((px + paso) / pxs) * porSeg));
      let m = 0;
      for (let i = i0; i < i1 && i < onda.picos.length; i++) m = Math.max(m, onda.picos[i]);
      const hgt = Math.max(1.5, (m / 100) * (alto - 8));
      ctx.fillRect(px, (alto - hgt) / 2, paso - 1, hgt);
    }
  }

  function pintar() {
    medir();
    pintarRegla();
    pintarTramos();
    pintarSubs();
    pintarEventos();
    pintarOnda();
    infoDer.textContent = `${seg(duracion)} s`;
  }

  function seleccionar(id) {
    seleccion = id;
    lienzo.querySelectorAll('.bloque[data-id]').forEach((b) => b.classList.toggle('sel', b.dataset.id === id));
    pintarPop();
  }

  // Saltar al pulsar en cualquier sitio de la línea
  lienzo.addEventListener('click', (e) => {
    const r = lienzo.getBoundingClientRect();
    const s = Math.max(0, Math.min(duracion, (e.clientX - r.left) / pxs));
    seleccionar(null);
    alSaltar(s);
  });
  // Arrastrar el cabezal
  let arrastrando = false;
  lienzo.addEventListener('pointerdown', (e) => { if (e.target === regla || e.target.parentElement === regla) { arrastrando = true; lienzo.setPointerCapture(e.pointerId); } });
  lienzo.addEventListener('pointermove', (e) => {
    if (!arrastrando) return;
    const r = lienzo.getBoundingClientRect();
    alSaltar(Math.max(0, Math.min(duracion, (e.clientX - r.left) / pxs)));
  });
  lienzo.addEventListener('pointerup', () => { arrastrando = false; });

  const observador = new ResizeObserver(() => { if (plan) pintar(); });
  observador.observe(pistas);

  return {
    raiz,
    actualizar({ plan: p, palabras: w, duracion: d }) {
      const antes = new Set((plan?.eventos || []).map((e) => e.id));
      plan = p;
      palabras = w || [];
      duracion = Math.max(0.5, d || p?.duracion || 1);
      nuevos = plan && antes.size ? new Set(plan.eventos.filter((e) => !antes.has(e.id)).map((e) => e.id)) : new Set();
      if (seleccion && !plan?.eventos?.some((e) => e.id === seleccion)) seleccion = null;
      pintar();
    },
    ponerOnda(o) { onda = o; pintarOnda(); },
    cabezal(s) {
      cabezal.style.left = `${x(Math.min(s, duracion))}px`;
      // Mantener el cabezal a la vista si la línea es más ancha que la pantalla
      const px = x(s);
      if (px < pistas.scrollLeft || px > pistas.scrollLeft + pistas.clientWidth - 30) pistas.scrollLeft = Math.max(0, px - 60);
    },
    seleccion: () => plan?.eventos?.find((e) => e.id === seleccion) || null,
    deseleccionar: () => seleccionar(null),
    destruir: () => observador.disconnect(),
  };
}
