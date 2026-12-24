// Generar con IA: recetas de imagen y vídeo (APIMart) y efectos de sonido (ElevenLabs). Todo opcional.
// Coste aproximado antes de enviar, confirmación si pasa del límite por tarea (coste_alto) y tareas en directo por SSE.
import { h, t, icono, aviso, dialogo, fecha, IDIOMA } from '../ui.js';
import { api, escucharGlobal } from '../api.js';

const dinero = (n, exacto = false) => (n == null ? '—' : `${exacto ? '' : '≈ '}${new Intl.NumberFormat(IDIOMA, { minimumFractionDigits: 2, maximumFractionDigits: n < 0.1 ? 3 : 2 }).format(n)} $`);
const ACTIVOS = ['enviando', 'en_cola', 'procesando', 'descargando'];
const CON_REFERENCIAS = new Set(['foto-realista', 'hoja-personaje', 'video-historia']);
const CLAVE_VALORES = 'reelkit:ia:valores'; // id de tarea → { receta, valores } (para el paso 2 del b-roll)
const valorOp = (o) => (Array.isArray(o) ? o[0] : o);
// Error de una tarea: el proveedor lo da en español; en otro idioma, el texto de su código (o uno genérico).
function textoErrorTarea(err) {
  if (IDIOMA === 'es') return err.mensaje || err.codigo;
  for (const k of [err.descarga ? 'ia.erroresTarea.descarga' : null, `ia.erroresTarea.${err.codigo}`, `servidor.errores.${err.codigo}`]) {
    if (k && typeof t(k) === 'string' && t(k) !== k) return t(k);
  }
  return t('servidor.errores.servidor');
}

function recordarValores(tareas, receta, valores) {
  let m = {};
  try { m = JSON.parse(localStorage.getItem(CLAVE_VALORES) || '{}'); } catch { /* */ }
  for (const ta of tareas) m[ta.id] = { receta, valores };
  const ids = Object.keys(m);
  for (const k of ids.slice(0, Math.max(0, ids.length - 100))) delete m[k];
  localStorage.setItem(CLAVE_VALORES, JSON.stringify(m));
}
function valoresDe(idTarea) {
  try { return JSON.parse(localStorage.getItem(CLAVE_VALORES) || '{}')[idTarea] || null; } catch { return null; }
}

export async function montar(raiz, _params, { ir }) {
  const info = await api.get('/api/ia');
  const contenedor = h('div', { class: 'contenedor ia pantalla' });
  raiz.append(contenedor);

  if (!info.disponible) {
    contenedor.append(h('h1', {}, t('ia.titulo')), h('div', { class: 'aviso-caja' }, icono('alerta'), h('span', {}, t('ia.noDisponible'))));
    return () => {};
  }
  const est = info.estado;
  // La etiqueta de una tarea es "<id de receta> · <n>": se enseña con el nombre de la receta en el idioma del panel.
  const nombres = Object.fromEntries(info.recetas.map((r) => [r.id, r.nombre]));
  const nombreTarea = (ta) => {
    const e = String(ta.etiqueta || '');
    return ta.receta && nombres[ta.receta] && e.startsWith(ta.receta) ? nombres[ta.receta] + e.slice(ta.receta.length) : e || ta.modelo;
  };
  let tareas = await api.get('/api/ia/tareas').catch(() => []);

  // ── Cabecera: saldo y estado ──
  const saldo = h('span', { class: 'num' }, '…');
  const chipSaldo = h('button', { class: 'chip saldo', type: 'button', title: t('ia.saldoAyuda'), onclick: cargarSaldo }, icono('recargar'), h('span', {}, t('ia.saldo')), saldo);
  async function cargarSaldo() {
    if (!est.apimart.configurado) { saldo.textContent = '—'; return; }
    saldo.textContent = '…';
    try { const s = await api.get('/api/ia/saldo'); saldo.textContent = `${new Intl.NumberFormat(IDIOMA, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(s.dolares)} $`; } catch (e) { saldo.textContent = '—'; chipSaldo.title = e.message; }
  }

  const avisos = [];
  if (est.simulado) avisos.push(h('div', { class: 'aviso-caja info' }, icono('reloj'), h('span', {}, t('ia.simulado'))));
  if (!est.apimart.configurado) {
    avisos.push(h('div', { class: 'aviso-caja' }, icono('alerta'), h('span', {}, t('ia.sinClaveApimart'), ' ', h('a', { href: '#/bienvenida' }, t('ia.irAjustes')))));
  }

  // ── Recetas ──
  const tarjetas = info.recetas.map((r, i) => h('button', { class: 'receta', type: 'button', style: { animationDelay: `${i * 30}ms` }, onclick: () => abrirReceta(r) },
    h('span', { class: `tipo ${r.tipo}` }, icono(r.tipo === 'video' ? 'pelicula' : 'escena'), t(`ia.tipos.${r.tipo}`)),
    h('strong', {}, r.nombre),
    h('p', {}, r.descripcion),
    h('span', { class: 'coste num' }, r.costeAprox != null ? t('ia.desde', { coste: dinero(r.costeAprox) }) : '')));
  tarjetas.push(h('button', { class: 'receta', type: 'button', style: { animationDelay: `${tarjetas.length * 30}ms` }, onclick: abrirSfx },
    h('span', { class: 'tipo sonido' }, icono('onda'), t('ia.tipos.sonido')),
    h('strong', {}, t('ia.sfx.nombre')),
    h('p', {}, t('ia.sfx.descripcion')),
    h('span', { class: 'coste num' }, info.sfx?.coste?.dolares != null ? t('ia.desde', { coste: dinero(info.sfx.coste.dolares) }) : '')));

  // ── Tareas ──
  const listaTareas = h('div', { class: 'tareas' });
  const vacioTareas = h('p', { class: 'ayuda vacio-tareas' }, t('ia.sinTareas'));
  function pintarTareas() {
    listaTareas.replaceChildren(...tareas.map(nodoTarea));
    vacioTareas.classList.toggle('oculto', tareas.length > 0);
  }
  function nodoTarea(ta) {
    const activa = ACTIVOS.includes(ta.estado);
    const medios = (ta.archivos || []).map((a) => (a.tipo === 'video'
      ? h('video', { src: a.url, controls: true, playsInline: true, preload: 'metadata' })
      : h('a', { href: a.url, target: '_blank', rel: 'noopener' }, h('img', { src: a.url, alt: nombreTarea(ta), loading: 'lazy' }))));
    const acciones = [];
    if (ta.estado === 'fallida') acciones.push(h('button', { class: 'btn peq', onclick: () => accion(() => api.post(`/api/ia/tareas/${ta.id}/reintentar`)) }, icono('recargar'), t('app.reintentar')));
    if (ta.estado === 'hecha' && ta.archivos?.length) {
      acciones.push(h('button', { class: 'btn peq', onclick: () => accion(async () => { await api.post(`/api/ia/tareas/${ta.id}/guardar`, { nota: nombreTarea(ta) }); aviso(t('ia.guardada'), 'ok'); }) }, icono('carpeta'), t('ia.guardar')));
      const v = valoresDe(ta.id);
      if (ta.receta === 'broll-animado' && ta.tipo === 'imagen' && v) {
        acciones.push(h('button', { class: 'btn peq primario', onclick: () => generar({ receta: 'broll-animado', valores: v.valores, paso: 2, desdeTarea: ta.id }) }, icono('pelicula'), t('ia.animar')));
      }
    }
    if (!activa) acciones.push(h('button', { class: 'btn icono peq fantasma', title: t('ia.olvidar'), 'aria-label': t('ia.olvidar'), onclick: () => accion(async () => { await api.borrar(`/api/ia/tareas/${ta.id}`); tareas = tareas.filter((x) => x.id !== ta.id); pintarTareas(); }) }, icono('x')));
    const pct = Math.round(ta.progreso || 0);
    return h('div', { class: `tarea ${ta.estado}` },
      h('div', { class: 'cab-tarea' },
        h('span', { class: `estado-tarea ${ta.estado}` }, activa ? icono('cargando', 'girando') : ta.estado === 'hecha' ? icono('check') : icono('alerta'), t(`ia.estados.${ta.estado}`) || ta.estado),
        h('strong', {}, nombreTarea(ta)),
        h('span', { class: 'num meta' }, [ta.modelo, ta.coste != null ? dinero(ta.coste, true) : dinero(ta.costeEstimado), ta.creada ? fecha(new Date(ta.creada).toISOString()) : null].filter(Boolean).join(' · '))),
      activa ? h('div', { class: 'barrita' }, h('i', { style: { width: `${Math.max(4, pct)}%` } })) : null,
      ta.error ? h('p', { class: 'error-tarea' }, textoErrorTarea(ta.error)) : null,
      medios.length ? h('div', { class: 'medios' }, ...medios) : null,
      acciones.length ? h('div', { class: 'acciones-tarea' }, ...acciones) : null);
  }
  async function accion(fn) { try { await fn(); } catch (e) { aviso(e.message, 'mal'); } }

  const quitar = escucharGlobal('tarea', (ta) => {
    if (!ta) return;
    const i = tareas.findIndex((x) => x.id === ta.id);
    const antes = i >= 0 ? tareas[i].estado : null;
    if (i >= 0) tareas[i] = ta; else tareas.unshift(ta);
    // Al terminar una tarea (bien o mal) el saldo de APIMart ha cambiado: se vuelve a pedir.
    if (!ACTIVOS.includes(ta.estado) && (antes == null || ACTIVOS.includes(antes))) cargarSaldo();
    pintarTareas();
  });

  // ── Generar (con confirmación si supera el límite) ──
  async function generar(cuerpo, aceptarCoste = false) {
    try {
      const r = await api.post('/api/ia/generar', { ...cuerpo, aceptarCoste });
      recordarValores(r.tareas, cuerpo.receta, cuerpo.valores);
      for (const ta of r.tareas) if (!tareas.some((x) => x.id === ta.id)) tareas.unshift(ta);
      pintarTareas();
      aviso(t('ia.enviada'), 'ok');
      return true;
    } catch (e) {
      if (e.codigo === 'coste_alto') {
        const ok = await confirmar(t('ia.costeAltoTitulo'), t('ia.costeAlto', { coste: dinero(e.datos?.coste), limite: dinero(e.datos?.limite) }), t('ia.generarIgual'));
        return ok ? generar(cuerpo, true) : false;
      }
      aviso(e.message, 'mal');
      return false;
    }
  }
  function confirmar(titulo, texto, si) {
    return new Promise((resolver) => {
      let hecho = false;
      const fin = (v) => { if (!hecho) { hecho = true; resolver(v); } cerrar(); };
      const cerrar = dialogo(h('div', {},
        h('h2', {}, titulo), h('p', { class: 'ayuda' }, texto),
        h('div', { class: 'botones' }, h('button', { class: 'btn fantasma', onclick: () => fin(false) }, t('app.cancelar')), h('button', { class: 'btn primario', onclick: () => fin(true) }, si))),
      { alCerrar: () => { if (!hecho) { hecho = true; resolver(false); } } });
    });
  }

  // ── Formulario de una receta ──
  async function abrirReceta(r) {
    const valores = {};
    let refsElegidas = [];
    const campos = r.campos.filter((c) => c.tipo !== 'planos');
    const filas = campos.map((c) => {
      let control;
      const poner = (v) => { valores[c.k] = v; recalcular(); };
      if (c.tipo === 'select') {
        control = h('select', { class: 'campo', onchange: (e) => poner(isNaN(e.target.value) || c.ops.every((o) => typeof valorOp(o) === 'string') ? e.target.value : Number(e.target.value)) },
          ...c.ops.map((o) => { const [v, et] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v, selected: v === c.def }, String(et)); }));
      } else if (c.tipo === 'bool') {
        control = h('label', { class: 'interruptor' }, h('input', { type: 'checkbox', checked: !!c.def, onchange: (e) => poner(e.target.checked) }), h('span', {}, c.etiqueta));
      } else if (c.tipo === 'num') {
        control = h('input', { class: 'campo', type: 'number', min: c.min, max: c.max, value: c.def ?? '', oninput: (e) => poner(e.target.value === '' ? undefined : Number(e.target.value)) });
      } else if (c.tipo === 'lista') {
        control = h('textarea', { class: 'campo', rows: 3, placeholder: c.ayuda || '', oninput: (e) => poner(e.target.value.split('\n').map((x) => x.trim()).filter(Boolean)) });
      } else {
        control = h('input', { class: 'campo', type: 'text', placeholder: c.ayuda || '', oninput: (e) => poner(e.target.value) });
      }
      return h('div', { class: `fila-form${c.tipo === 'bool' ? ' bool' : ''}` },
        c.tipo === 'bool' ? null : h('label', {}, c.etiqueta, c.obligatorio ? h('span', { class: 'obligatorio' }, ' *') : null),
        control,
        c.ayuda && c.tipo !== 'texto' && c.tipo !== 'lista' ? h('small', { class: 'ayuda' }, c.ayuda) : null);
    });

    // Imágenes de referencia de la biblioteca
    let zonaRefs = null;
    if (CON_REFERENCIAS.has(r.id)) {
      const lista = (await api.get('/api/biblioteca').catch(() => [])).filter((x) => x.tipo === 'imagen');
      zonaRefs = h('div', { class: 'fila-form' }, h('label', {}, t('ia.referencias')),
        lista.length
          ? h('div', { class: 'refs-ia' }, ...lista.slice(0, 24).map((x) => {
            const b = h('button', { type: 'button', class: 'ref-ia', 'aria-pressed': 'false', title: x.nota || x.nombre, onclick: () => {
              const i = refsElegidas.indexOf(x.id);
              if (i >= 0) refsElegidas.splice(i, 1); else refsElegidas.push(x.id);
              b.setAttribute('aria-pressed', String(i < 0));
              recalcular();
            } }, h('img', { src: x.url, alt: '' }));
            return b;
          }))
          : h('small', { class: 'ayuda' }, t('ia.sinReferencias')));
    }

    const coste = h('strong', { class: 'num' }, '…');
    const avisosReceta = h('div', { class: 'avisos-receta' });
    const prompt = h('pre', { class: 'prompt' });
    const detalles = h('details', { class: 'ver-prompt' }, h('summary', {}, t('ia.verPrompt')), prompt);
    const botonGenerar = h('button', { class: 'btn primario', disabled: true }, icono('varita'), t('ia.generar'));
    let plan = null;
    let turno = 0;
    let temporizador = null;
    function recalcular() {
      clearTimeout(temporizador);
      temporizador = setTimeout(async () => {
        const mio = ++turno;
        try {
          const p = await api.post('/api/ia/preparar', { receta: r.id, valores, referencias: refsElegidas });
          if (mio !== turno) return;
          plan = p;
          coste.textContent = dinero(p.coste);
          coste.classList.toggle('alto', !!p.superaLimite);
          prompt.textContent = p.trabajos.map((x) => x.prompt).join('\n\n— — —\n\n');
          avisosReceta.replaceChildren(
            ...(p.trabajos.length > 1 ? [h('p', {}, t('ia.variasTareas', { n: p.trabajos.length }))] : []),
            ...(p.pasos ? [h('p', {}, t('ia.dosPasos'))] : []),
            ...(p.superaLimite ? [h('p', { class: 'alto' }, t('ia.superaLimite', { limite: dinero(p.limite) }))] : []),
            ...p.avisos.map((a) => h('p', {}, a)));
          botonGenerar.disabled = !est.apimart.configurado;
          botonGenerar.lastChild.textContent = t('ia.generarCoste', { coste: dinero(p.coste) });
        } catch (e) {
          if (mio !== turno) return;
          plan = null;
          coste.textContent = '—';
          avisosReceta.replaceChildren(h('p', { class: 'falta' }, e.message));
          botonGenerar.disabled = true;
          botonGenerar.lastChild.textContent = t('ia.generar');
        }
      }, 250);
    }
    botonGenerar.addEventListener('click', async () => {
      if (!plan) return;
      botonGenerar.disabled = true;
      const ok = await generar({ receta: r.id, valores: { ...valores }, referencias: refsElegidas });
      if (ok) cerrar(); else botonGenerar.disabled = false;
    });

    const cerrar = dialogo(h('div', { class: 'form-ia' },
      h('div', { class: 'cab-form' }, h('span', { class: `tipo ${r.tipo}` }, icono(r.tipo === 'video' ? 'pelicula' : 'escena'), t(`ia.tipos.${r.tipo}`)), h('h2', {}, r.nombre), h('p', { class: 'ayuda' }, r.descripcion)),
      h('div', { class: 'cuerpo-form' }, ...filas, zonaRefs),
      avisosReceta,
      detalles,
      h('div', { class: 'pie-form' }, h('div', { class: 'coste-total' }, h('small', {}, t('ia.costeAprox')), coste),
        h('div', { class: 'botones' }, h('button', { class: 'btn fantasma', onclick: () => cerrar() }, t('app.cancelar')), botonGenerar))));
    document.querySelector('.dialogo')?.classList.add('ancho');
    recalcular();
  }

  // ── Efecto de sonido (ElevenLabs) ──
  function abrirSfx() {
    const descripcion = h('textarea', { class: 'campo', rows: 3, placeholder: t('ia.sfx.placeholder') });
    const duracion = h('input', { class: 'campo', type: 'number', min: 0.5, max: 30, step: 0.5, placeholder: t('ia.sfx.automatica') });
    const resultado = h('div', { class: 'resultado-sfx' });
    const boton = h('button', { class: 'btn primario', disabled: !est.elevenlabs.configurado }, icono('onda'), t('ia.sfx.generar'));
    boton.addEventListener('click', async () => {
      if (!descripcion.value.trim()) { descripcion.focus(); return; }
      boton.disabled = true;
      resultado.replaceChildren(h('p', { class: 'ayuda' }, icono('cargando', 'girando'), ' ', t('ia.sfx.generando')));
      try {
        const r = await api.post('/api/ia/sfx', { descripcion: descripcion.value, duracion: duracion.value || null });
        resultado.replaceChildren(h('audio', { src: r.url, controls: true, autoplay: true }),
          h('p', { class: 'ayuda' }, r.deCache ? t('ia.sfx.deCache') : t('ia.sfx.coste', { creditos: r.coste?.creditos ?? '—' })),
          h('p', { class: 'atribucion' }, t('ia.sfx.atribucion', { texto: r.atribucion })));
      } catch (e) {
        resultado.replaceChildren(h('p', { class: 'falta' }, e.message));
      } finally { boton.disabled = !est.elevenlabs.configurado; }
    });
    const cerrar = dialogo(h('div', { class: 'form-ia' },
      h('div', { class: 'cab-form' }, h('span', { class: 'tipo sonido' }, icono('onda'), t('ia.tipos.sonido')), h('h2', {}, t('ia.sfx.nombre')), h('p', { class: 'ayuda' }, t('ia.sfx.descripcion'))),
      est.elevenlabs.configurado ? null : h('div', { class: 'aviso-caja' }, icono('alerta'), h('span', {}, t('ia.sinClaveEleven'), ' ', h('a', { href: '#/bienvenida', onclick: () => cerrar() }, t('ia.irAjustes')))),
      h('div', { class: 'cuerpo-form' },
        h('div', { class: 'fila-form' }, h('label', {}, t('ia.sfx.que')), descripcion),
        h('div', { class: 'fila-form' }, h('label', {}, t('ia.sfx.duracion')), duracion)),
      h('div', { class: 'aviso-caja licencia' }, icono('alerta'), h('span', {}, info.sfx.aviso)),
      resultado,
      h('div', { class: 'pie-form' }, h('span', {}), h('div', { class: 'botones' }, h('button', { class: 'btn fantasma', onclick: () => cerrar() }, t('app.cerrar')), boton))));
    document.querySelector('.dialogo')?.classList.add('ancho');
  }

  contenedor.append(
    h('div', { class: 'cab-ia' },
      h('div', {}, h('h1', {}, t('ia.titulo')), h('p', { class: 'sub' }, t('ia.subtitulo'))),
      h('div', { class: 'der' }, est.simulado ? h('span', { class: 'chip-estado' }, t('ia.modoSimulado')) : null, chipSaldo)),
    ...avisos,
    h('div', { class: 'recetas' }, ...tarjetas),
    h('div', { class: 'cab-seccion' }, h('h2', {}, t('ia.tareas')), h('p', { class: 'ayuda' }, t('ia.tareasAyuda'))),
    vacioTareas,
    listaTareas);
  pintarTareas();
  cargarSaldo();
  return () => quitar();
}
