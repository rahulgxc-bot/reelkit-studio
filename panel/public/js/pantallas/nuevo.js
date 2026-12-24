// Nuevo vídeo: arrastrar uno o varios clips (se pueden ordenar), guion opcional y a editar.
import { h, t, icono, aviso, tamano } from '../ui.js';
import { api, subirArchivo } from '../api.js';

const EXT = /\.(mp4|mov|m4v|webm|mkv|avi)$/i;

export async function montar(raiz, _params, { ir }) {
  const clips = []; // { id, archivo, url, pct, token, error, subida }
  let nId = 0;

  const entrada = h('input', { type: 'file', accept: 'video/*,.mp4,.mov,.m4v,.webm,.mkv', multiple: true, class: 'oculto', onchange: (e) => { anadir(e.target.files); e.target.value = ''; } });
  const zona = h('div', { class: 'zona', tabindex: '0', role: 'button', 'aria-label': t('nuevo.elegir'), onclick: () => entrada.click(), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); entrada.click(); } } });
  const lista = h('ul', { class: 'clips' });
  const cabClips = h('div', { class: 'clips-cab oculto' }, h('span', { class: 'etiqueta', style: { margin: 0 } }, t('nuevo.clips')), h('span', {}, t('nuevo.ordenAyuda')));
  const nombre = h('input', { class: 'campo', placeholder: t('nuevo.nombrePlaceholder'), maxlength: 80, id: 'nombre-proyecto' });
  const guion = h('textarea', { class: 'campo', placeholder: t('nuevo.guionPlaceholder'), rows: 8, id: 'guion' });
  const empezar = h('button', { class: 'btn grande primario', disabled: true, onclick: crear }, t('nuevo.empezar'), icono('derecha'));
  const notaCta = h('p', { class: 'ayuda oculto' }, t('nuevo.esperaSubida'));
  const como = h('ol', { class: 'como' }, ...t('nuevo.como').map(([titulo, texto], i) => h('li', {}, h('i', {}, `0${i + 1}`), h('b', {}, titulo), texto)));

  function pintarZona() {
    const compacta = clips.length > 0;
    zona.className = `zona ${compacta ? 'compacta' : ''}`;
    zona.replaceChildren(...[
      h('div', { class: 'circulo' }, icono('subir')),
      compacta
        ? h('div', {}, h('h2', {}, t('nuevo.soltar')), h('p', { class: 'formatos' }, t('nuevo.formatos')))
        : h('div', {}, h('h2', {}, t('nuevo.soltar')), h('p', { class: 'o' }, t('nuevo.o')),
          h('span', { class: 'btn' }, t('nuevo.elegir')), h('p', { class: 'formatos' }, t('nuevo.formatos'))),
      compacta ? h('span', { class: 'btn peq' }, icono('mas'), t('nuevo.elegir')) : null].filter(Boolean));
    como.classList.toggle('oculto', compacta);
  }

  // Arrastrar archivos desde el sistema
  let contador = 0;
  zona.addEventListener('dragenter', (e) => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); contador++; zona.classList.add('activa'); } });
  zona.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
  zona.addEventListener('dragleave', () => { if (--contador <= 0) { contador = 0; zona.classList.remove('activa'); } });
  zona.addEventListener('drop', (e) => { e.preventDefault(); contador = 0; zona.classList.remove('activa'); anadir(e.dataTransfer.files); });

  function anadir(archivos) {
    for (const archivo of archivos) {
      if (!EXT.test(archivo.name) && !archivo.type.startsWith('video/')) { aviso(t('nuevo.formatoNoValido', { nombre: archivo.name }), 'mal'); continue; }
      const clip = { id: ++nId, archivo, url: URL.createObjectURL(archivo), pct: 0, token: null, error: null };
      clips.push(clip);
      if (!nombre.value) nombre.value = archivo.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 60);
      subir(clip);
    }
    pintar();
  }

  function subir(clip) {
    clip.error = null;
    clip.subida = subirArchivo(`/api/subir?nombre=${encodeURIComponent(clip.archivo.name)}`, clip.archivo, {
      onProgreso: (p) => { clip.pct = p; actualizarFila(clip); },
    });
    clip.subida.promesa
      .then((r) => { clip.token = r.token; clip.pct = 1; })
      .catch((e) => { if (e.codigo !== 'cancelada') clip.error = e.message; })
      .finally(() => { actualizarFila(clip); actualizarCta(); });
  }

  const filas = new Map();
  function fila(clip, i) {
    const estadoEl = h('small', {});
    const barra = h('i', {});
    const li = h('li', { class: 'clip', draggable: 'true', 'data-id': clip.id },
      h('span', { class: 'asa', title: t('nuevo.ordenAyuda') }, icono('asa')),
      h('div', { class: 'mini' }, h('video', { src: `${clip.url}#t=0.5`, muted: true, preload: 'metadata', playsInline: true }), h('b', {}, String(i + 1))),
      h('div', { class: 'info' }, h('strong', { title: clip.archivo.name }, clip.archivo.name), estadoEl, h('div', { class: 'barrita' }, barra)),
      h('button', { class: 'btn icono peq fantasma peligro', title: t('nuevo.quitar'), 'aria-label': t('nuevo.quitar'), onclick: () => quitar(clip) }, icono('x')));
    // Reordenar arrastrando
    li.addEventListener('dragstart', (e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-clip', String(clip.id)); li.classList.add('arrastrando'); });
    li.addEventListener('dragend', () => li.classList.remove('arrastrando'));
    li.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/x-clip')) { e.preventDefault(); li.classList.add('sobre'); } });
    li.addEventListener('dragleave', () => li.classList.remove('sobre'));
    li.addEventListener('drop', (e) => {
      li.classList.remove('sobre');
      const origen = Number(e.dataTransfer.getData('text/x-clip'));
      if (!origen) return;
      e.preventDefault();
      const de = clips.findIndex((c) => c.id === origen);
      const a = clips.findIndex((c) => c.id === clip.id);
      if (de < 0 || a < 0 || de === a) return;
      const [movido] = clips.splice(de, 1);
      clips.splice(a, 0, movido);
      pintar();
    });
    filas.set(clip.id, { li, estadoEl, barra });
    actualizarFila(clip);
    return li;
  }

  function actualizarFila(clip) {
    const f = filas.get(clip.id);
    if (!f) return;
    f.barra.style.width = `${Math.round(clip.pct * 100)}%`;
    f.barra.parentElement.classList.toggle('oculto', !!clip.token || !!clip.error);
    if (clip.error) { f.estadoEl.className = 'mal'; f.estadoEl.textContent = `${t('nuevo.errorSubida')} · ${clip.error}`; }
    else if (clip.token) { f.estadoEl.className = 'ok'; f.estadoEl.replaceChildren(icono('check'), `${t('nuevo.subido')} · ${tamano(clip.archivo.size)}`); f.estadoEl.firstChild.style.width = '13px'; }
    else { f.estadoEl.className = ''; f.estadoEl.textContent = `${t('nuevo.subiendo', { pct: Math.round(clip.pct * 100) })} · ${tamano(clip.archivo.size)}`; }
  }

  function quitar(clip) {
    clip.subida?.cancelar();
    URL.revokeObjectURL(clip.url);
    clips.splice(clips.indexOf(clip), 1);
    pintar();
  }

  function actualizarCta() {
    const pendientes = clips.some((c) => !c.token && !c.error);
    const listos = clips.filter((c) => c.token).length;
    empezar.disabled = !listos || pendientes;
    notaCta.classList.toggle('oculto', !pendientes);
  }

  function pintar() {
    pintarZona();
    filas.clear();
    lista.replaceChildren(...clips.map(fila));
    cabClips.classList.toggle('oculto', !clips.length);
    actualizarCta();
  }

  async function crear() {
    empezar.disabled = true;
    empezar.replaceChildren(icono('cargando', 'girando'), t('nuevo.empezar'));
    try {
      const { id } = await api.post('/api/proyectos', {
        subidas: clips.filter((c) => c.token).map((c) => c.token),
        guion: guion.value.trim(),
        nombre: nombre.value.trim(),
      });
      ir(`/procesando/${id}`);
    } catch (e) {
      aviso(e.message, 'mal');
      empezar.replaceChildren(t('nuevo.empezar'), icono('derecha'));
      actualizarCta();
    }
  }

  const pantalla = h('div', { class: 'contenedor pantalla' },
    h('div', { class: 'cabecera' }, h('h1', {}, t('nuevo.titulo')), h('p', { class: 'sub' }, t('nuevo.subtitulo'))),
    h('div', { class: 'nuevo-grid' },
      h('div', {}, zona, entrada, como, cabClips, lista),
      h('div', { class: 'lateral' },
        h('div', { class: 'tarjeta' },
          h('div', {}, h('label', { class: 'etiqueta', for: 'nombre-proyecto' }, t('nuevo.nombre')), nombre),
          h('div', {}, h('label', { class: 'etiqueta', for: 'guion' }, t('nuevo.guion'), h('small', {}, t('nuevo.guionOpcional'))), guion, h('p', { class: 'ayuda' }, t('nuevo.guionAyuda')))),
        h('div', { class: 'cta-fila' }, empezar, notaCta))));
  raiz.append(pantalla);
  pintar();

  // Soltar archivos en cualquier parte de la pantalla también vale.
  const soltarGlobal = (e) => { if (e.dataTransfer?.types?.includes('Files') && !zona.contains(e.target)) { e.preventDefault(); if (e.type === 'drop') anadir(e.dataTransfer.files); } };
  window.addEventListener('dragover', soltarGlobal);
  window.addEventListener('drop', soltarGlobal);
  return () => {
    window.removeEventListener('dragover', soltarGlobal);
    window.removeEventListener('drop', soltarGlobal);
  };
}
