// Editor: reproductor 9:16, chat de órdenes (texto y voz) y línea de tiempo. Deshacer/rehacer y exportar.
import { h, t, icono, aviso, seg, reloj, dialogo, copiar, cajaAvisoProyecto } from '../ui.js';
import { api, escuchar, escucharGlobal } from '../api.js';
import { describir, iconoOrden, nombreEvento } from '../editor/describir.js';
import { crearLineaTiempo } from '../editor/linea-tiempo.js';
import { crearMicrofono } from '../editor/microfono.js';

// Tiempo que se espera la respuesta de Claude Code antes de ofrecer copiar la orden (el texto lo enseña).
const ESPERA_CLAUDE = 180000;

export async function montar(raiz, [id], { ir, estado }) {
  let datos = await api.get(`/api/proyectos/${id}`);
  if (!datos.plan || !datos.proyecto?.estilo) { ir(`/estilos/${id}`); return () => {}; }
  // Proyecto activo compartido con Claude Code (REELKIT_HOME/activo.json).
  api.post('/api/activo', { id }).catch(() => {});

  const claveChat = `reelkit:chat:${id}`;
  let chat = [];
  try { chat = JSON.parse(localStorage.getItem(claveChat) || '[]'); } catch { chat = []; }
  const guardarChat = () => { try { localStorage.setItem(claveChat, JSON.stringify(chat.slice(-80))); } catch { /* */ } };

  // ── Reproductor ──
  // La miniatura del proyecto hace de portada: el fotograma 0 puede ser negro o vacío.
  const video = h('video', { playsInline: true, preload: 'auto', poster: `/api/proyectos/${encodeURIComponent(id)}/miniatura` });
  const textoVelo = h('span', { class: 'num' }, t('editor.actualizando'));
  const velo = h('div', { class: 'velo' }, icono('cargando', 'girando'), textoVelo);
  const botonPlay = h('button', { class: 'btn icono', 'aria-label': t('editor.reproducir'), onclick: () => (video.paused ? video.play() : video.pause()) }, icono('play'));
  const tiempo = h('div', { class: 'tiempo num' });
  const pintarTiempo = () => tiempo.replaceChildren(h('b', {}, reloj(video.currentTime)), ` / ${reloj(datos.plan?.duracion || video.duration || 0)}`);
  video.addEventListener('play', () => { botonPlay.replaceChildren(icono('pausa')); botonPlay.setAttribute('aria-label', t('editor.pausa')); bucle(); });
  video.addEventListener('pause', () => { botonPlay.replaceChildren(icono('play')); botonPlay.setAttribute('aria-label', t('editor.reproducir')); });
  video.addEventListener('timeupdate', () => { pintarTiempo(); pintarBotonTiempo(); });
  video.addEventListener('loadedmetadata', pintarTiempo);
  video.addEventListener('click', () => (video.paused ? video.play() : video.pause()));
  let raf = 0;
  function bucle() {
    cancelAnimationFrame(raf);
    const paso = () => { linea.cabezal(video.currentTime); if (!video.paused) raf = requestAnimationFrame(paso); };
    raf = requestAnimationFrame(paso);
  }

  // ── Línea de tiempo ──
  const linea = crearLineaTiempo({
    alSaltar: (s) => { video.currentTime = s; linea.cabezal(s); pintarTiempo(); pintarBotonTiempo(); },
    alQuitar: (ev) => quitarEvento(ev),
  });

  // ── Chat ──
  const mensajes = h('div', { class: 'mensajes', 'data-vacio': t('editor.chatVacio'), 'aria-live': 'polite' });
  const campo = h('textarea', { rows: 1, placeholder: t('editor.placeholder'), 'aria-label': t('editor.placeholder') });
  const botonTiempo = h('button', { class: 'tiempo-btn', type: 'button', title: t('editor.insertarTiempoAyuda') }, icono('reloj'), '');
  const estadoVoz = h('div', { class: 'estado-voz' });
  const botonMicro = h('button', { class: 'btn icono micro', type: 'button', title: t('editor.microfono'), 'aria-label': t('editor.microfono') }, icono('micro'));
  const botonEnviar = h('button', { class: 'btn icono primario', type: 'submit', title: t('editor.enviar'), 'aria-label': t('editor.enviar') }, icono('enviar'));
  const ejemplos = h('div', { class: 'ejemplos' }, ...t('editor.ejemplos').map((e) => h('button', { class: 'chip', type: 'button', onclick: () => { campo.value = e; autoAlto(); campo.focus(); } }, e)));

  function pintarBotonTiempo() {
    botonTiempo.lastChild.textContent = t('editor.insertarTiempo', { t: seg(video.currentTime) });
  }
  botonTiempo.addEventListener('click', () => {
    const texto = `${t('editor.textoTiempo', { t: seg(video.currentTime) })} `;
    const ini = campo.selectionStart ?? campo.value.length;
    const fin = campo.selectionEnd ?? ini;
    campo.value = campo.value.slice(0, ini) + texto + campo.value.slice(fin);
    campo.focus();
    campo.selectionStart = campo.selectionEnd = ini + texto.length;
    autoAlto();
  });
  const autoAlto = () => { campo.style.height = 'auto'; campo.style.height = `${Math.min(120, campo.scrollHeight)}px`; };
  campo.addEventListener('input', autoAlto);
  campo.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); } });

  // ── Claude Code: destino del chat (ReelKit entiende órdenes sencillas; Claude Code, cualquier cosa) ──
  let destino = localStorage.getItem('reelkit:destino') === 'claude' ? 'claude' : 'reelkit';
  let canalConectado = 0;
  const esperas = new Map(); // id del mensaje → temporizador de 60 s
  const textoParaClaude = (texto) => t('claude.textoOrden', { id, texto });
  const COMANDO_CANAL = 'claude --dangerously-load-development-channels plugin:reelkit-canal@reelkit';
  const puntoCanal = h('span', { class: 'punto-canal' });
  const textoCanal = h('span', {});
  const estadoCanal = h('div', { class: 'estado-canal', title: t('claude.canalAyuda') }, puntoCanal, textoCanal);
  const botonesDestino = ['reelkit', 'claude'].map((d) => h('button', { type: 'button', class: 'seg', 'aria-pressed': String(destino === d), onclick: () => ponerDestino(d) }, t(`claude.destino.${d}`)));
  function ponerDestino(d) {
    destino = d;
    localStorage.setItem('reelkit:destino', d);
    botonesDestino.forEach((b, i) => b.setAttribute('aria-pressed', String(['reelkit', 'claude'][i] === d)));
    campo.placeholder = d === 'claude' ? t('claude.placeholder') : t('editor.placeholder');
    pintarCanal();
  }
  function pintarCanal() {
    puntoCanal.classList.toggle('si', canalConectado > 0);
    textoCanal.textContent = canalConectado > 0 ? t('claude.conectado') : t('claude.noConectado');
    estadoCanal.classList.toggle('oculto', destino !== 'claude');
  }
  api.get('/api/claude/estado').then((r) => { canalConectado = r.canal || 0; pintarCanal(); }).catch(() => {});

  // Tarjeta con la orden lista para pegar en Claude Code (cuando el canal no está o no contesta).
  function nodoPista(m) {
    const boton = h('button', { class: 'btn peq', type: 'button', onclick: () => copiar(textoParaClaude(m.texto), boton) }, icono('copiar'), t('claude.copiarOrden'));
    const botonCmd = h('button', { class: 'btn icono fantasma peq', type: 'button', title: t('app.copiar'), 'aria-label': t('app.copiar'), onclick: () => copiar(COMANDO_CANAL, botonCmd) }, icono('copiar'));
    return h('div', { class: 'msg pista-claude' },
      h('strong', {}, m.motivo === 'sin-respuesta' ? t('claude.sinRespuesta', { s: ESPERA_CLAUDE / 1000 }) : m.motivo === 'duda' ? t('claude.pistaDuda') : t('claude.sinCanal')),
      h('p', {}, t('claude.pistaAyuda')),
      boton,
      h('p', { class: 'cmd-ayuda' }, t('claude.pistaCanal')),
      h('div', { class: 'cmd' }, h('code', {}, COMANDO_CANAL), botonCmd));
  }

  async function enviarAClaude(texto) {
    if (canalConectado === 0) {
      chat.push({ tipo: 'pista', texto, motivo: 'sin-canal' });
      pintarChat(); guardarChat();
      return;
    }
    try {
      const r = await api.post('/api/claude/mensaje', { texto, proyecto: id });
      const item = { tipo: 'claude-espera', id: r.id, texto };
      chat.push(item);
      pintarChat(); guardarChat();
      esperas.set(r.id, setTimeout(() => {
        esperas.delete(r.id);
        const i = chat.indexOf(item);
        if (i >= 0) chat.splice(i, 1, { tipo: 'pista', texto, motivo: 'sin-respuesta', id: r.id });
        pintarChat(); guardarChat();
      }, ESPERA_CLAUDE)); // Claude puede tardar si usa varias herramientas; una respuesta tardía quita la tarjeta igualmente.
    } catch (e) {
      chat.push({ tipo: 'pista', texto, motivo: 'sin-canal' });
      pintarChat(); guardarChat();
    }
  }

  function nodoMensaje(m) {
    if (m.tipo === 'yo') return h('div', { class: `msg yo${m.claude ? ' a-claude' : ''}` }, m.claude ? h('span', { class: 'etiqueta-claude' }, t('claude.paraClaude')) : null, m.texto);
    if (m.tipo === 'claude') return h('div', { class: 'msg claude' }, h('span', { class: 'etiqueta-claude' }, 'Claude Code'), m.texto);
    if (m.tipo === 'claude-espera') return h('div', { class: 'msg bot espera' }, icono('cargando', 'girando'), t('claude.esperando'));
    if (m.tipo === 'claude-cambio') return h('div', { class: 'accion claude' }, h('span', { class: 'ico' }, icono('varita')), h('div', {}, h('strong', {}, m.texto), h('small', {}, t('claude.hechoPorClaude'))));
    if (m.tipo === 'pista') return nodoPista(m);
    if (m.tipo === 'duda') {
      return h('div', { class: 'msg bot duda' }, m.texto,
        m.original ? h('button', { class: 'btn peq fantasma pedir-claude', type: 'button', onclick: () => { chat.push({ tipo: 'yo', texto: m.original, claude: true }); pintarChat(); enviarAClaude(m.original); } }, t('claude.pedirselo')) : null);
    }
    if (m.tipo === 'bot') return h('div', { class: 'msg bot' }, m.texto);
    const clase = { pendiente: 'pendiente', deshecha: 'deshecha', descartada: 'deshecha', error: 'error' }[m.estado] || '';
    return h('div', { class: `accion ${clase}` },
      h('span', { class: 'ico' }, icono(m.estado === 'pendiente' ? 'cargando' : m.estado === 'error' ? 'alerta' : m.icono || 'varita')),
      h('div', {}, h('strong', {}, m.texto), m.detalle ? h('small', {}, m.detalle) : m.estado === 'deshecha' || m.estado === 'descartada' ? h('small', {}, t('editor.deshecha')) : null),
      m.estado === 'hecha' && esUltimaHecha(m) ? h('button', { class: 'btn icono fantasma', onclick: deshacer, title: `${t('editor.deshacer')} (${t('editor.atajoDeshacer')})`, 'aria-label': t('editor.deshacer') }, icono('deshacer')) : null);
  }
  const esUltimaHecha = (m) => [...chat].reverse().find((x) => x.tipo === 'accion' && x.estado === 'hecha') === m;
  function pintarChat() {
    mensajes.replaceChildren(...chat.map(nodoMensaje));
    ejemplos.classList.toggle('oculto', chat.length > 0);
    mensajes.scrollTop = mensajes.scrollHeight;
  }

  // ── Datos ──
  let previaActual = null;
  let previaEnCurso = null;
  let previaPendiente = false;
  // Pide la vista previa; si ya hay una en marcha, se pide otra al acabar (solo una).
  function pedirPrevia() {
    if (previaEnCurso) { previaPendiente = true; return previaEnCurso; }
    previaEnCurso = refrescarPrevia().finally(() => {
      previaEnCurso = null;
      if (previaPendiente) { previaPendiente = false; pedirPrevia(); }
    });
    return previaEnCurso;
  }
  async function refrescarPrevia() {
    textoVelo.textContent = t('editor.actualizando');
    velo.classList.add('si');
    try {
      const { previa } = await api.post(`/api/proyectos/${id}/previa`);
      if (previa !== previaActual) {
        const tActual = video.currentTime;
        const reproduciendo = !video.paused;
        previaActual = previa;
        video.src = previa;
        video.addEventListener('loadedmetadata', () => {
          // Sin moverse del 0 no se busca: así sigue viéndose la portada hasta que se reproduce.
          if (tActual > 0) video.currentTime = Math.min(tActual, Math.max(0, (video.duration || 0) - 0.05));
          if (reproduciendo) video.play().catch(() => {});
        }, { once: true });
        api.get(`/api/onda?media=${encodeURIComponent(previa)}`).then((o) => linea.ponerOnda(o)).catch(() => {});
      }
    } catch (e) {
      aviso(e.message, 'mal');
    } finally {
      velo.classList.remove('si');
    }
  }

  function aplicarDatos(nuevos) {
    datos = nuevos;
    linea.actualizar({ plan: datos.plan, palabras: datos.palabras, duracion: datos.plan?.duracion });
    linea.cabezal(video.currentTime);
    botonDeshacer.disabled = datos.puedeDeshacer === false;
    botonRehacer.disabled = datos.puedeRehacer === false;
    pintarTiempo();
  }

  // ── Órdenes ──
  // Todo lo que cambia el plan pasa por una cola: si escribes otra orden mientras se aplica la anterior, espera su turno.
  let cola = Promise.resolve();
  const encolar = (fn) => (cola = cola.then(fn).catch((e) => aviso(e.message, 'mal')));

  function enviar(textoForzado) {
    const texto = (typeof textoForzado === 'string' ? textoForzado : campo.value).trim();
    if (!texto) return;
    campo.value = '';
    autoAlto();
    chat.push({ tipo: 'yo', texto, claude: destino === 'claude' || undefined });
    pintarChat();
    guardarChat();
    if (destino === 'claude') enviarAClaude(texto);
    else encolar(() => procesarTexto(texto));
  }

  async function procesarTexto(texto) {
    let r;
    try {
      r = await api.post(`/api/proyectos/${id}/interpretar`, { texto, actual: video.currentTime });
    } catch (e) {
      chat.push({ tipo: 'duda', texto: e.message });
      pintarChat(); guardarChat();
      return;
    }
    if (r.ordenes?.length) await ejecutar(r.ordenes);
    // Si ReelKit no lo entiende, se ofrece pedírselo a Claude Code.
    if (r.dudas) { chat.push({ tipo: 'duda', texto: r.dudas, original: r.ordenes?.length ? undefined : texto }); pintarChat(); }
    guardarChat();
  }

  async function ejecutar(ordenes) {
    let cambio = false;
    for (const orden of ordenes) {
      if (orden.tipo === 'deshacer') { await hacerDeshacer(); continue; }
      if (orden.tipo === 'rehacer') { await hacerRehacer(); continue; }
      const item = { tipo: 'accion', texto: describir(orden, datos.plan), icono: iconoOrden(orden), estado: 'pendiente', orden };
      chat.push(item);
      pintarChat();
      try {
        const nuevos = await api.post(`/api/proyectos/${id}/orden`, { orden });
        // Lo deshecho que no se rehízo ya no se puede rehacer
        chat.forEach((m) => { if (m.tipo === 'accion' && m.estado === 'deshecha') m.estado = 'descartada'; });
        item.estado = 'hecha';
        aplicarDatos(nuevos);
        cambio = true;
      } catch (e) {
        item.estado = 'error';
        item.detalle = e.message;
      }
      pintarChat();
    }
    guardarChat();
    if (cambio) pedirPrevia();
  }

  async function hacerDeshacer() {
    try {
      const nuevos = await api.post(`/api/proyectos/${id}/deshacer`);
      const ultima = [...chat].reverse().find((m) => m.tipo === 'accion' && m.estado === 'hecha');
      if (ultima) ultima.estado = 'deshecha';
      aplicarDatos(nuevos);
      pintarChat();
      guardarChat();
      pedirPrevia();
    } catch (e) { aviso(e.message, 'mal'); }
  }
  async function hacerRehacer() {
    try {
      const nuevos = await api.post(`/api/proyectos/${id}/rehacer`);
      const primera = chat.find((m) => m.tipo === 'accion' && m.estado === 'deshecha');
      if (primera) primera.estado = 'hecha';
      aplicarDatos(nuevos);
      pintarChat();
      guardarChat();
      pedirPrevia();
    } catch (e) { aviso(e.message, 'mal'); }
  }
  const deshacer = () => encolar(hacerDeshacer);
  const rehacer = () => encolar(hacerRehacer);
  const quitarEvento = (ev) => encolar(async () => { await ejecutar([{ tipo: 'quitar', id: ev.id }]); linea.deseleccionar(); });

  // ── Micrófono ──
  const micro = crearMicrofono({
    usarNavegador: !!estado.config?.voz?.navegador,
    alEstado: (s) => {
      botonMicro.classList.toggle('grabando', s === 'grabando');
      botonMicro.replaceChildren(icono(s === 'grabando' ? 'pausa' : 'micro'));
      estadoVoz.replaceChildren(...(s === 'grabando' ? [t('editor.grabando')] : s === 'transcribiendo' ? [icono('cargando', 'girando'), t('editor.transcribiendo')] : []));
      const svg = estadoVoz.querySelector('svg');
      if (svg) svg.style.width = '13px';
    },
    alTexto: (texto) => { campo.value = texto; autoAlto(); enviar(texto); },
    alError: (m) => aviso(m || t('editor.sinMicro'), 'mal'),
  });
  botonMicro.addEventListener('click', () => micro.alternar());

  // ── Cabecera: deshacer, rehacer, exportar ──
  const botonDeshacer = h('button', { class: 'btn icono fantasma', title: `${t('editor.deshacer')} (${t('editor.atajoDeshacer')})`, 'aria-label': t('editor.deshacer'), onclick: deshacer }, icono('deshacer'));
  const botonRehacer = h('button', { class: 'btn icono fantasma', title: `${t('editor.rehacer')} (${t('editor.atajoRehacer')})`, 'aria-label': t('editor.rehacer'), onclick: rehacer }, icono('rehacer'));
  const zonaExportar = h('div', {});
  const botonExportar = h('button', { class: 'btn primario', onclick: exportar }, icono('descargar'), t('editor.exportar'));
  zonaExportar.append(botonExportar);
  let alRender = null;
  // Un solo canal SSE para el progreso de las vistas previas y del render final.
  const cerrarSse = escuchar(id, (tr) => {
    if (tr.tipo === 'previa' && tr.estado === 'en-curso' && velo.classList.contains('si')) textoVelo.textContent = t('editor.actualizandoPct', { pct: tr.pct || 0 });
    if (tr.tipo === 'render') alRender?.(tr);
    if (tr.tipo === 'externo') alAvisoExterno(tr.aviso || {});
  });

  // ── Cambios hechos desde Claude Code (POST /api/notificar → SSE): se ven en directo ──
  let recarga = null;
  function recargar({ previa = true } = {}) {
    clearTimeout(recarga);
    recarga = setTimeout(async () => {
      try {
        const nuevos = await api.get(`/api/proyectos/${id}`);
        if (nuevos.proyecto?.estilo && nuevos.proyecto.estilo !== datos.proyecto?.estilo) { ir(`/editor/${id}`); return; }
        aplicarDatos(nuevos);
        if (previa) pedirPrevia();
      } catch (e) { aviso(e.message, 'mal'); }
    }, 250);
  }
  let progresoClaude = null;
  function pintarProgresoClaude(d) {
    if (alRender) return; // ya hay un render del panel enseñándose
    const pct = Math.round(Math.max(0, Math.min(100, Number(d.pct) || 0)));
    if (!progresoClaude) {
      progresoClaude = { barra: h('i'), texto: h('span', { class: 'num' }) };
      zonaExportar.replaceChildren(h('div', { class: 'progreso-exp' }, progresoClaude.texto, h('div', { class: 'barrita' }, progresoClaude.barra)));
    }
    progresoClaude.barra.style.width = `${pct}%`;
    progresoClaude.texto.textContent = t('claude.exportando', { pct });
  }
  function alAvisoExterno(a) {
    if (a.origen === 'panel') return;
    const d = a.datos || {};
    if (a.tipo === 'progreso') {
      if (d.tarea === 'render') pintarProgresoClaude(d);
      else if (d.tarea === 'previsualizar') { velo.classList.add('si'); textoVelo.textContent = t('claude.actualizandoPct', { pct: Math.round(Number(d.pct) || 0) }); if (Number(d.pct) >= 100) velo.classList.remove('si'); }
      return;
    }
    if (a.tipo === 'plan') {
      const n = Number(d.ordenes) || 0;
      chat.push({ tipo: 'claude-cambio', texto: n > 1 ? t('claude.cambioPlan', { n }) : t('claude.cambioPlanUno') });
      pintarChat(); guardarChat();
      recargar();
    } else if (a.tipo === 'estilo' || a.tipo === 'proyecto') {
      recargar();
    } else if (a.tipo === 'previa') {
      velo.classList.remove('si');
      recargar();
    } else if (a.tipo === 'render') {
      progresoClaude = null;
      zonaExportar.replaceChildren(botonExportar);
      if (d.error) aviso(d.error, 'mal');
      else api.get(`/api/proyectos/${id}`).then((n) => mostrarExportado(n.exportado)).catch(() => {});
    }
  }
  const quitarGlobales = [
    escucharGlobal('claude', (r) => {
      if (r.proyecto && r.proyecto !== id) return;
      // Si Claude responde con el chat_id de un mensaje ya contestado (pasa), la respuesta es del más antiguo que espera.
      const espera = chat.find((m) => m.tipo === 'claude-espera' && m.id === r.chat_id)
        || chat.find((m) => m.tipo === 'claude-espera');
      const idEspera = espera ? espera.id : r.chat_id;
      clearTimeout(esperas.get(idEspera));
      esperas.delete(idEspera);
      // Una respuesta tardía sustituye a la pista de "no contesta".
      if (espera) chat.splice(chat.indexOf(espera), 1);
      const pista = chat.find((m) => m.tipo === 'pista' && m.motivo === 'sin-respuesta' && m.id === r.chat_id);
      if (pista) chat.splice(chat.indexOf(pista), 1);
      chat.push({ tipo: 'claude', texto: r.texto });
      pintarChat(); guardarChat();
    }),
    escucharGlobal('canal', (c) => { canalConectado = c.canal || 0; pintarCanal(); }),
  ];

  async function exportar() {
    video.pause();
    const barra = h('i');
    const texto = h('span', { class: 'num' }, t('editor.exportando', { pct: 0 }));
    zonaExportar.replaceChildren(h('div', { class: 'progreso-exp' }, texto, h('div', { class: 'barrita' }, barra)));
    const desde = Date.now() - 5000;
    let visto = false;
    alRender = (tr) => {
      if (tr.estado === 'en-curso') visto = true;
      else if (!visto && tr.inicio && tr.inicio < desde) return; // el final de un render viejo
      if (tr.estado === 'en-curso') {
        const pct = Math.round(tr.global || 0);
        barra.style.width = `${pct}%`;
        texto.textContent = t('editor.exportando', { pct });
      }
      if (tr.estado === 'hecho') { alRender = null; zonaExportar.replaceChildren(botonExportar); mostrarExportado(tr.resultado?.url); }
      if (tr.estado === 'error') { alRender = null; zonaExportar.replaceChildren(botonExportar); aviso(tr.mensaje || tr.error, 'mal'); }
    };
    try { await api.post(`/api/proyectos/${id}/render`); } catch (e) {
      if (e.codigo !== 'trabajo_en_curso') { alRender = null; zonaExportar.replaceChildren(botonExportar); aviso(e.message, 'mal'); }
    }
  }

  function mostrarExportado(url) {
    const cerrar = dialogo(h('div', {},
      h('h2', {}, t('editor.exportado')),
      h('p', { class: 'ayuda' }, t('editor.exportadoAyuda')),
      url ? h('div', { class: 'video-final' }, h('video', { src: `${url}#t=1`, controls: true, playsInline: true, preload: 'metadata' })) : null,
      h('div', { class: 'botones' },
        h('button', { class: 'btn fantasma', onclick: () => cerrar() }, t('app.cerrar')),
        h('a', { class: 'btn primario', href: `/api/proyectos/${id}/descargar`, download: '' }, icono('descargar'), t('editor.descargar')))));
  }

  // ── Atajos ──
  function teclas(e) {
    const escribiendo = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z' && !escribiendo) { e.preventDefault(); e.shiftKey ? rehacer() : deshacer(); return; }
    if (mod && e.key.toLowerCase() === 'y' && !escribiendo) { e.preventDefault(); rehacer(); return; }
    if (escribiendo) return;
    if (e.key === ' ' && !/^(BUTTON|A)$/.test(document.activeElement?.tagName)) { e.preventDefault(); video.paused ? video.play() : video.pause(); }
    if ((e.key === 'Delete' || e.key === 'Backspace') && linea.seleccion()) { e.preventDefault(); quitarEvento(linea.seleccion()); }
    if (e.key === 'Escape') linea.deseleccionar();
    if (e.key === 'ArrowLeft') { video.currentTime = Math.max(0, video.currentTime - (e.shiftKey ? 1 : 0.1)); linea.cabezal(video.currentTime); }
    if (e.key === 'ArrowRight') { video.currentTime = Math.min(video.duration || 0, video.currentTime + (e.shiftKey ? 1 : 0.1)); linea.cabezal(video.currentTime); }
  }
  document.addEventListener('keydown', teclas);

  // ── Montaje ──
  const nombreProyecto = datos.proyecto?.nombre || id;
  raiz.append(h('div', { class: 'editor pantalla' },
    h('div', { class: 'editor-cab' },
      h('button', { class: 'btn icono fantasma', title: t('app.volver'), 'aria-label': t('app.volver'), onclick: () => ir('/biblioteca') }, icono('izquierda')),
      h('h1', {}, nombreProyecto),
      datos.proyecto?.estilo ? h('span', { class: 'estilo-chip' }, t(`estilos.nombres.${datos.proyecto.estilo}`)) : null,
      h('div', { class: 'der' }, botonDeshacer, botonRehacer, zonaExportar)),
    h('div', { class: 'editor-cuerpo' },
      h('div', { class: 'escenario' }, h('div', { class: 'reproductor' }, video, velo), h('div', { class: 'controles' }, botonPlay, tiempo)),
      h('aside', { class: 'chat' },
        h('div', { class: 'chat-cab' },
          h('div', { class: 'fila-cab' }, h('h2', {}, t('editor.chatTitulo')), h('div', { class: 'destino-chat', role: 'group', 'aria-label': t('claude.destinoAyuda') }, ...botonesDestino)),
          h('p', {}, t('editor.chatAyuda')),
          estadoCanal,
          cajaAvisoProyecto(datos.proyecto, 'aviso-editor')),
        mensajes,
        ejemplos,
        h('form', { class: 'entrada', onsubmit: (e) => { e.preventDefault(); enviar(); } },
          botonTiempo,
          h('div', { class: 'caja-texto' }, campo, botonMicro, botonEnviar),
          estadoVoz))),
    linea.raiz));

  aplicarDatos(datos);
  // Lo que quedó esperando respuesta al cerrar la pestaña ya no la va a recibir aquí.
  chat = chat.filter((m) => m.tipo !== 'claude-espera');
  ponerDestino(destino);
  pintarChat();
  pintarBotonTiempo();
  pedirPrevia();
  // Si había un render a medias, seguimos mostrando su progreso
  if (datos.trabajo?.tipo === 'render' && datos.trabajo.estado === 'en-curso') exportar();

  return () => {
    document.removeEventListener('keydown', teclas);
    cancelAnimationFrame(raf);
    cerrarSse();
    quitarGlobales.forEach((f) => f());
    esperas.forEach((x) => clearTimeout(x));
    clearTimeout(recarga);
    micro.destruir();
    linea.destruir();
    video.pause();
    video.removeAttribute('src');
    video.load();
  };
}

export { nombreEvento };
