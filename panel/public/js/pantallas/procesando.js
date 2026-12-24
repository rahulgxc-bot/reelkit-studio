// Procesando: pasos con nombre, barra y tiempo estimado (por SSE).
import { h, t, icono, duracionLegible, cajaAvisoProyecto } from '../ui.js';
import { api, escuchar } from '../api.js';

export async function montar(raiz, [id], { ir }) {
  const base = [...t('procesando.pasos')];
  const estilos = ['limpio', 'viral', 'animado'];
  let nombres = [...base];
  // El motor real hace una vista previa por estilo (3 + 3 pasos); el de prueba, una sola (4 pasos).
  const nombresPara = (total) => (total === 3 + estilos.length
    ? [...base.slice(0, 3), ...estilos.map((e) => t('procesando.vistaPrevia', { estilo: t(`estilos.nombres.${e}`) }))]
    : base);
  const marco = h('div', { class: 'marco', 'aria-hidden': 'true' },
    h('div', { class: 'barrido' }),
    h('div', { class: 'ondas' }, ...Array.from({ length: 9 }, () => h('i'))),
    h('div', { class: 'lineas-sub' }, h('i'), h('i')));
  const lista = h('ol', { class: 'lista-pasos' });
  const barra = h('i');
  const izq = h('span', { class: 'num' });
  const der = h('span', { class: 'num' });
  const zonaError = h('div');
  const zonaAviso = h('div', { class: 'zona-aviso' });
  const titulo = h('h1', {}, t('procesando.titulo'));

  raiz.append(h('div', { class: 'procesando pantalla' }, marco,
    h('div', {}, titulo, h('p', { class: 'sub' }, t('procesando.subtitulo')), lista,
      h('div', { class: 'barra-total', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100 }, barra),
      h('div', { class: 'pie-progreso' }, izq, der), zonaAviso, zonaError)));

  // El motor deja el aviso (vídeo sin voz, sin Whisper) al terminar los planes (paso 3): se enseña en cuanto está.
  let avisoMirado = false;
  async function mirarAviso(paso, pct) {
    if (avisoMirado || !(paso >= 4 || (paso === 3 && pct >= 100))) return;
    avisoMirado = true;
    try {
      const p = await api.get(`/api/proyectos/${id}`);
      const caja = cajaAvisoProyecto(p.proyecto);
      if (caja) zonaAviso.replaceChildren(caja);
    } catch { avisoMirado = false; }
  }

  let ultimo = { paso: 0, total: nombres.length, pct: 0, global: 0 };
  function pintar(tr) {
    const total = tr.total || nombres.length;
    if (tr.total && nombres.length !== tr.total) nombres = nombresPara(tr.total);
    lista.replaceChildren(...Array.from({ length: total }, (_, i) => {
      const n = i + 1;
      const estado = tr.estado === 'hecho' || n < tr.paso ? 'hecho' : n === tr.paso ? 'activo' : '';
      return h('li', { class: estado },
        h('span', { class: 'estado' }, estado === 'hecho' ? icono('check') : null),
        h('span', {}, nombres[i] || `${i + 1}`),
        h('span', { class: 'pct num' }, estado === 'activo' && tr.pct ? `${Math.round(tr.pct)} %` : ''));
    }));
    const g = Math.round(tr.global || 0);
    barra.style.width = `${g}%`;
    barra.parentElement.setAttribute('aria-valuenow', g);
    izq.textContent = tr.paso ? t('procesando.paso', { n: tr.paso, total }) : '';
    der.textContent = tr.estado === 'hecho' ? '' : tr.eta != null ? (tr.eta < 4 ? t('procesando.casi') : t('procesando.quedan', { tiempo: duracionLegible(tr.eta) })) : t('procesando.calculando');
  }

  function mostrarError(tr) {
    titulo.textContent = t('procesando.error');
    marco.querySelectorAll('.ondas i').forEach((i) => { i.style.animationPlayState = 'paused'; });
    const boton = h('button', { class: 'btn primario', onclick: async () => {
      boton.disabled = true;
      try { await api.post(`/api/proyectos/${id}/procesar`); zonaError.replaceChildren(); titulo.textContent = t('procesando.titulo'); marco.querySelectorAll('.ondas i').forEach((i) => { i.style.animationPlayState = ''; }); } catch (e) { boton.disabled = false; }
    } }, icono('recargar'), t('procesando.reintentar'));
    zonaError.replaceChildren(h('div', { class: 'caja-error' }, h('span', {}, tr.mensaje || tr.error || ''), boton));
  }

  pintar(ultimo);
  let terminado = false;
  let deClaude = false; // el proceso lo lleva Claude Code (avisos por /api/notificar)
  let esperaError = null;
  const cerrar = escuchar(id, async (tr) => {
    if (terminado) return;
    if (tr.tipo === 'externo') {
      const a = tr.aviso || {};
      if (a.tipo === 'progreso' && (!a.datos?.tarea || a.datos.tarea === 'procesar')) {
        clearTimeout(esperaError);
        if (!deClaude) { deClaude = true; zonaError.replaceChildren(h('p', { class: 'ayuda' }, t('claude.procesandoAlla'))); }
        const d = a.datos || {};
        const total = Number(d.total) || nombres.length;
        const paso = Number(d.paso) || 1;
        const pct = Math.max(0, Math.min(100, Number(d.pct) || 0));
        pintar({ estado: 'en-curso', paso, total, pct, global: ((paso - 1 + pct / 100) / total) * 100, eta: null });
        mirarAviso(paso, pct);
      }
      if (a.tipo === 'proyecto' && a.datos?.procesado) { terminado = true; marco.classList.add('hecho'); setTimeout(() => ir(`/estilos/${id}`), 650); }
      if (a.tipo === 'proyecto' && a.datos?.error) mostrarError({ mensaje: a.datos.error });
      return;
    }
    if (tr.estado === 'sin-trabajo') {
      // El servidor se reinició, el trabajo ya acabó o lo lleva Claude Code: miramos el proyecto.
      try {
        const p = await api.get(`/api/proyectos/${id}`);
        if (p.estilos?.some((e) => e.previa)) { terminado = true; ir(p.proyecto?.estilo ? `/editor/${id}` : `/estilos/${id}`); }
        else esperaError = setTimeout(() => { if (!deClaude) mostrarError({ mensaje: t('servidor.errores.trabajo_fallido') }); }, 4000);
      } catch (e) { mostrarError({ mensaje: e.message }); }
      return;
    }
    if (tr.tipo && tr.tipo !== 'procesar') return;
    ultimo = tr;
    pintar(tr);
    mirarAviso(tr.estado === 'hecho' ? 4 : Number(tr.paso) || 0, Number(tr.pct) || 0);
    if (tr.estado === 'error') mostrarError(tr);
    if (tr.estado === 'hecho') {
      terminado = true;
      marco.classList.add('hecho');
      setTimeout(() => ir(`/estilos/${id}`), 650);
    }
  });
  return () => { clearTimeout(esperaError); cerrar(); };
}
