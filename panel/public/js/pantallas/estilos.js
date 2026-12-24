// Elige estilo: 3 tarjetas con la vista previa en bucle (silenciada; suena al pasar el ratón o al pulsar).
import { h, t, icono, aviso, cajaAvisoProyecto } from '../ui.js';
import { api } from '../api.js';

// Qué estilo encaja con el ritmo que eligió en la bienvenida (solo es una pista visual).
const RECOMENDADO = { tranquilo: 'limpio', medio: 'limpio', rapido: 'viral' };

export async function montar(raiz, [id], { ir, estado }) {
  const datos = await api.get(`/api/proyectos/${id}`);
  const recomendado = RECOMENDADO[estado?.config?.gustos?.ritmo] || null;
  const videos = [];
  let fijado = null; // vídeo con el sonido fijado por clic

  function silenciarOtros(v) {
    for (const otro of videos) if (otro !== v) { otro.muted = true; otro.closest('.estilo')?.querySelector('.sonido')?.replaceChildren(icono('silencio'), t('estilos.silencio')); }
  }
  function sonar(v, si) {
    if (si) silenciarOtros(v);
    v.muted = !si;
    if (si && v.paused) v.play().catch(() => {});
    v.closest('.estilo').querySelector('.sonido').replaceChildren(icono(si ? 'volumen' : 'silencio'), t(si ? 'estilos.sonido' : 'estilos.silencio'));
  }

  function tarjeta(e) {
    const video = h('video', { src: e.previa || '', muted: true, loop: true, autoplay: true, playsInline: true, preload: 'auto' });
    videos.push(video);
    const botonSonido = h('button', { class: 'sonido', type: 'button', 'aria-label': t('estilos.sonido') }, icono('silencio'), t('estilos.silencio'));
    const caja = h('div', { class: 'video-estilo' }, e.previa ? video : h('div', { class: 'cargando' }, t('estilos.sinPrevia')), botonSonido);
    caja.addEventListener('mouseenter', () => { if (!fijado) sonar(video, true); });
    caja.addEventListener('mouseleave', () => { if (!fijado) sonar(video, false); });
    caja.addEventListener('click', () => {
      if (fijado === video) { fijado = null; sonar(video, false); } else { fijado = video; sonar(video, true); }
    });

    const elegir = h('button', { class: 'btn grande primario', onclick: async () => {
      elegir.disabled = true;
      elegir.replaceChildren(icono('cargando', 'girando'), t('estilos.elegir'));
      try {
        await api.post(`/api/proyectos/${id}/estilo`, { estilo: e.id });
        ir(`/editor/${id}`);
      } catch (err) { aviso(err.message, 'mal'); elegir.disabled = false; elegir.replaceChildren(t('estilos.elegir')); }
    } }, t('estilos.elegir'));

    const variar = (cuanto) => async (ev) => {
      const boton = ev.currentTarget;
      const velo = h('div', { class: 'cargando' }, h('span', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, icono('cargando', 'girando'), t('estilos.variando')));
      velo.querySelector('svg').style.width = '16px';
      caja.append(velo);
      boton.disabled = true;
      try {
        const r = await api.post(`/api/proyectos/${id}/variar`, { estilo: e.id, cuanto });
        if (r.previa) { video.src = r.previa; video.play().catch(() => {}); }
      } catch (err) {
        aviso(err.codigo === 'variar_no_disponible' ? t('estilos.variarNoDisponible') : err.message, 'mal');
      } finally { velo.remove(); boton.disabled = false; }
    };

    const incluye = t(`estilos.incluye.${e.id}`);
    const esRecomendado = e.id === recomendado;
    return h('article', { class: `tarjeta estilo${esRecomendado ? ' recomendado' : ''}` },
      caja,
      h('div', { class: 'texto' },
        h('div', { class: 'fila-nombre' }, h('h2', {}, t(`estilos.nombres.${e.id}`)), esRecomendado ? h('span', { class: 'insignia acento' }, t('estilos.recomendado')) : null),
        h('p', {}, t(`estilos.descripciones.${e.id}`)),
        Array.isArray(incluye) ? h('ul', { class: 'incluye' }, ...incluye.map((x) => h('li', {}, icono('check'), x))) : null),
      h('div', { class: 'acciones' }, elegir,
        h('button', { class: 'btn peq fantasma', onclick: variar('poco') }, t('estilos.variarPoco')),
        h('button', { class: 'btn peq fantasma', onclick: variar('mucho') }, t('estilos.variarMucho'))));
  }

  raiz.append(h('div', { class: 'contenedor pantalla pantalla-estilos' },
    h('div', { class: 'cabecera' }, h('h1', {}, t('estilos.titulo')), h('p', { class: 'sub' }, t('estilos.subtitulo'))),
    cajaAvisoProyecto(datos.proyecto, 'aviso-estilos'),
    h('div', { class: 'estilos-grid' }, ...datos.estilos.map(tarjeta))));

  return () => videos.forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); });
}
