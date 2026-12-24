// Biblioteca: proyectos anteriores y referencias guardadas (vídeos o imágenes con nota).
import { h, t, icono, aviso, fecha, seg } from '../ui.js';
import { api, subirArchivo } from '../api.js';

export async function montar(raiz, _params, { ir }) {
  const [proyectos, referencias] = await Promise.all([api.get('/api/proyectos'), api.get('/api/biblioteca')]);

  function tarjetaProyecto(p, i) {
    const destino = p.estilo ? `#/editor/${p.id}` : p.estado === 'procesado' ? `#/estilos/${p.id}` : `#/procesando/${p.id}`;
    const img = h('img', { src: p.miniatura, alt: '', loading: 'lazy' });
    img.addEventListener('error', () => img.remove());
    const detalles = [p.creado ? fecha(p.creado) : null, p.duracion ? `${seg(p.duracion)} s` : null, p.estilo ? t(`estilos.nombres.${p.estilo}`) : t('biblioteca.sinEstilo')].filter(Boolean).join(' · ');
    return h('a', { class: 'proyecto', href: destino, style: { animationDelay: `${Math.min(i, 12) * 30}ms` } },
      h('div', { class: 'poster' }, img, p.exportado ? h('span', { class: 'marca-exp' }, t('biblioteca.exportado')) : null),
      h('strong', { title: p.nombre }, p.nombre || p.id),
      h('small', {}, detalles));
  }

  const rejillaRefs = h('div', { class: 'rejilla' });
  const entrada = h('input', { type: 'file', accept: 'video/*,image/*', multiple: true, class: 'oculto', onchange: (e) => { subirRefs(e.target.files); e.target.value = ''; } });

  function tarjetaRef(r) {
    const medio = r.tipo === 'video'
      ? h('video', { src: r.url, muted: true, loop: true, playsInline: true, preload: 'metadata', onmouseenter: (e) => e.target.play().catch(() => {}), onmouseleave: (e) => e.target.pause() })
      : h('img', { src: r.url, alt: r.nota || r.nombre, loading: 'lazy' });
    const nota = h('textarea', { placeholder: t('biblioteca.notaPlaceholder'), 'aria-label': t('biblioteca.nota') }, r.nota || '');
    let temporizador;
    nota.addEventListener('input', () => {
      clearTimeout(temporizador);
      temporizador = setTimeout(() => api.patch(`/api/biblioteca/${r.id}`, { nota: nota.value }).catch((e) => aviso(e.message, 'mal')), 500);
    });
    const tarjeta = h('div', { class: 'referencia' },
      h('div', { class: 'medio' }, medio),
      nota,
      h('div', { class: 'pie' }, h('span', {}, fecha(r.creado)),
        h('button', { class: 'btn icono peq fantasma peligro', title: t('biblioteca.borrar'), 'aria-label': t('biblioteca.borrar'), onclick: async () => {
          if (!confirm(t('biblioteca.borrarSeguro'))) return;
          await api.borrar(`/api/biblioteca/${r.id}`);
          referencias.splice(referencias.indexOf(r), 1);
          pintarRefs();
        } }, icono('papelera'))));
    return tarjeta;
  }

  function pintarRefs() {
    rejillaRefs.replaceChildren(...(referencias.length ? referencias.map(tarjetaRef) : []));
    vacioRefs.classList.toggle('oculto', referencias.length > 0);
    rejillaRefs.classList.toggle('oculto', referencias.length === 0);
  }

  async function subirRefs(archivos) {
    for (const archivo of archivos) {
      try {
        const { promesa } = subirArchivo(`/api/biblioteca?nombre=${encodeURIComponent(archivo.name)}`, archivo);
        const r = await promesa;
        referencias.unshift(r);
        pintarRefs();
        aviso(t('biblioteca.guardada'), 'ok');
      } catch (e) { aviso(e.message, 'mal'); }
    }
  }

  const vacioRefs = h('div', { class: 'vacio', role: 'button', tabindex: '0', style: { cursor: 'pointer' }, onclick: () => entrada.click() }, h('span', {}, t('biblioteca.sinReferencias')));

  raiz.append(h('div', { class: 'contenedor pantalla' },
    h('div', { class: 'cabecera' }, h('h1', {}, t('biblioteca.titulo'))),
    h('section', {},
      h('div', { class: 'seccion-cab' }, h('h2', {}, t('biblioteca.proyectos')), h('button', { class: 'btn', onclick: () => ir('/nuevo') }, icono('mas'), t('biblioteca.nuevo'))),
      proyectos.length
        ? h('div', { class: 'rejilla' }, ...proyectos.map(tarjetaProyecto))
        : h('div', { class: 'vacio' }, h('span', {}, t('biblioteca.sinProyectos')), h('button', { class: 'btn primario', onclick: () => ir('/nuevo') }, t('biblioteca.nuevo')))),
    h('section', { class: 'seccion' },
      h('div', { class: 'seccion-cab' },
        h('div', {}, h('h2', {}, t('biblioteca.referencias')), h('p', {}, t('biblioteca.referenciasAyuda'))),
        h('button', { class: 'btn', onclick: () => entrada.click() }, icono('subir'), t('biblioteca.anadir'))),
      entrada, rejillaRefs, vacioRefs)));
  pintarRefs();

  // Soltar archivos sobre la pantalla los guarda como referencia
  const soltar = (e) => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); if (e.type === 'drop') subirRefs(e.dataTransfer.files); } };
  window.addEventListener('dragover', soltar);
  window.addEventListener('drop', soltar);
  return () => { window.removeEventListener('dragover', soltar); window.removeEventListener('drop', soltar); };
}
