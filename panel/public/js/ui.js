// Utilidades de interfaz: creación de nodos, iconos, textos, avisos y formatos.

let TEXTOS = {};
let RESERVA = {}; // es: si a otro idioma le falta un texto, se usa el español
// Idiomas del panel: uno por cada i18n/<código>.json (el servidor manda la lista en /api/estado).
export let IDIOMAS = ['es', 'en'];
export let IDIOMA = 'es';
export function ponerIdiomas(lista) {
  if (Array.isArray(lista) && lista.includes('es')) IDIOMAS = lista.filter((c) => /^[a-z]{2}$/.test(c));
}
// Nombre de un idioma en ese mismo idioma ('de' → 'Deutsch'), sin tener que escribirlo en ningún sitio.
export function nombreIdioma(codigo) {
  try {
    const n = new Intl.DisplayNames([codigo], { type: 'language' }).of(codigo) || codigo;
    return n.charAt(0).toLocaleUpperCase(codigo) + n.slice(1);
  } catch { return codigo; }
}

// Nombres en inglés de escenas, sonidos y estilos de subtítulos (vienen de /api/estado). En español se enseña el id, que ya es una palabra.
export const NOMBRES_PIEZAS = { escenas: {}, sonidos: {}, subtitulos: {} };
export const nombrePieza = (tipo, id) => (IDIOMA === 'es' ? id : NOMBRES_PIEZAS[tipo]?.[id] || id) || '';

// Idioma de la interfaz: el elegido en Ajustes; si no, el del navegador; si no, español.
export function elegirIdioma(config) {
  if (IDIOMAS.includes(config?.idioma)) return config.idioma;
  for (const l of navigator.languages || [navigator.language]) {
    const c = String(l || '').slice(0, 2).toLowerCase();
    if (IDIOMAS.includes(c)) return c;
  }
  return 'es';
}

export async function cargarTextos(idioma = 'es') {
  const leer = async (i) => { const r = await fetch(`/i18n/${i}.json`); if (!r.ok) throw new Error(r.status); return r.json(); };
  RESERVA = await leer('es');
  try { TEXTOS = idioma === 'es' ? RESERVA : await leer(idioma); IDIOMA = idioma; } catch { TEXTOS = RESERVA; IDIOMA = 'es'; }
  document.documentElement.lang = IDIOMA;
}

const buscar = (obj, clave) => clave.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
// t('editor.exportando', { pct: 40 })
export function t(clave, vars = {}) {
  const v = buscar(TEXTOS, clave) ?? buscar(RESERVA, clave);
  if (typeof v !== 'string') return v ?? clave;
  return v.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
}

// h('button', { class: 'btn', onclick }, 'Texto', otroNodo)
export function h(tag, attrs = {}, ...hijos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  agregar(el, hijos);
  return el;
}
function agregar(el, hijos) {
  for (const c of hijos.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

// Iconos de trazo (24x24), dibujados a mano en el estilo de Lucide (ISC).
const TRAZOS = {
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  alerta: '<path d="M12 8.5v4.5M12 16.5h.01"/><path d="M10.3 3.9L2.6 17.6A2 2 0 0 0 4.3 20.6h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  copiar: '<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V6a2.5 2.5 0 0 0-2.5-2.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5"/>',
  micro: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  enviar: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  deshacer: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  rehacer: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  play: '<path d="M7 4.8v14.4a1 1 0 0 0 1.5.86l12-7.2a1 1 0 0 0 0-1.72l-12-7.2A1 1 0 0 0 7 4.8z" fill="currentColor" stroke="none"/>',
  pausa: '<rect x="6" y="4.5" width="4" height="15" rx="1.2" fill="currentColor" stroke="none"/><rect x="14" y="4.5" width="4" height="15" rx="1.2" fill="currentColor" stroke="none"/>',
  volumen: '<path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
  silencio: '<path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M22 9l-6 6M16 9l6 6"/>',
  subir: '<path d="M12 15V4M7 9l5-5 5 5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  asa: '<circle cx="9" cy="6" r="1.2" fill="currentColor"/><circle cx="15" cy="6" r="1.2" fill="currentColor"/><circle cx="9" cy="12" r="1.2" fill="currentColor"/><circle cx="15" cy="12" r="1.2" fill="currentColor"/><circle cx="9" cy="18" r="1.2" fill="currentColor"/><circle cx="15" cy="18" r="1.2" fill="currentColor"/>',
  papelera: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4.5h6V7"/>',
  tijeras: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12"/>',
  zoom: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4M11 8v6M8 11h6"/>',
  rayo: '<path d="M13 2.5L4.5 13.5H12l-1 8 8.5-11H12l1-8z"/>',
  onda: '<path d="M2 12h2M6 8v8M10 5v14M14 8v8M18 10v4M22 12h0"/>',
  escena: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 15l5-5 4 4 3-3 6 6"/><circle cx="15.5" cy="8.5" r="1.5"/>',
  texto: '<path d="M5 6V4.5h14V6M12 4.5v15M9 19.5h6"/>',
  sub: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M7 15h4M13 15h4M7 11h10"/>',
  musica: '<path d="M9 18V5.5l11-2V16"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  quitar: '<path d="M5 12h14"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  carpeta: '<path d="M3.5 7.5A2 2 0 0 1 5.5 5.5h4l2 2h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  ajustes: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  derecha: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  izquierda: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  descargar: '<path d="M12 4v11M7 10l5 5 5-5"/><path d="M4 17v1.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V17"/>',
  recargar: '<path d="M20 11.5A8 8 0 0 0 6.3 6.3L4 8.5"/><path d="M4 4v4.5h4.5"/><path d="M4 12.5a8 8 0 0 0 13.7 5.2L20 15.5"/><path d="M20 20v-4.5h-4.5"/>',
  reloj: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  externo: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>',
  ojo: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  ojoNo: '<path d="M3 3l18 18M10.6 5.6A9.8 9.8 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.7M6.6 6.6C4 8.3 2.5 12 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.3-1.1M9.9 9.9a2.8 2.8 0 0 0 4.2 4.2"/>',
  cargando: '<path d="M12 3a9 9 0 1 0 9 9" />',
  pelicula: '<rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M7 3v18M17 3v18M3 8h4M3 12h4M3 16h4M17 8h4M17 12h4M17 16h4"/>',
  varita: '<path d="M15 4V2M15 10V8M11 6h2M17 6h2M3 21l12-12"/><path d="M19.5 13.5l.5-1.5.5 1.5 1.5.5-1.5.5-.5 1.5-.5-1.5-1.5-.5z" fill="currentColor"/>',
};

export function icono(nombre, clase = '') {
  const span = document.createElement('span');
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="${clase}">${TRAZOS[nombre] || ''}</svg>`;
  return span.firstChild;
}

// Aviso del motor sobre un proyecto (vídeo sin voz, sin Whisper). Se traduce por su código; si no, el texto del motor.
export function textoAvisoProyecto(p) {
  if (!p) return null;
  const clave = /^[a-z_]{1,40}$/.test(p.avisoCodigo || '') ? `avisos.${p.avisoCodigo}` : null;
  const traducido = clave ? t(clave) : null;
  return typeof traducido === 'string' && traducido !== clave ? traducido : (p.aviso || null);
}
// Caja fija (no se va sola) con el aviso del proyecto, o null si no hay.
export function cajaAvisoProyecto(p, clase = '') {
  const texto = textoAvisoProyecto(p);
  if (!texto) return null;
  return h('div', { class: `aviso-caja aviso-proyecto ${clase}`.trim(), role: 'status' }, icono('alerta'),
    h('span', {}, h('strong', {}, t('avisos.titulo')), h('br'), texto));
}

export function aviso(texto, tipo = 'info', ms = 3200) {
  const caja = document.getElementById('avisos');
  const el = h('div', { class: `aviso ${tipo}` }, icono(tipo === 'ok' ? 'check' : tipo === 'mal' ? 'alerta' : 'reloj'), texto);
  caja.append(el);
  setTimeout(() => { el.classList.add('sale'); setTimeout(() => el.remove(), 220); }, ms);
}

// 12.34 → "12,3" (en inglés, "12.3")
const decimal = (s) => (IDIOMA === 'es' ? s.replace('.', ',') : s);
export function seg(n, dec = 1) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '–';
  return decimal(Number(n).toFixed(dec));
}
// 75.2 → "1:15"
export function reloj(n) {
  n = Math.max(0, Number(n) || 0);
  const m = Math.floor(n / 60);
  const s = Math.floor(n % 60);
  const d = Math.floor((n % 1) * 10);
  return `${m}:${String(s).padStart(2, '0')}.${d}`;
}
export function duracionLegible(segundos) {
  if (segundos == null) return '';
  if (segundos < 60) return `${Math.max(1, Math.round(segundos))} s`;
  const m = Math.round(segundos / 60);
  return `${m} min`;
}
export function tamano(bytes) {
  if (bytes < 1024 ** 2) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 ** 3) return `${decimal((bytes / 1024 ** 2).toFixed(bytes < 10 * 1024 ** 2 ? 1 : 0))} MB`;
  return `${decimal((bytes / 1024 ** 3).toFixed(2))} GB`;
}
export function fecha(iso) {
  try {
    return new Intl.DateTimeFormat(IDIOMA, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  } catch { return ''; }
}

export async function copiar(texto, boton) {
  try {
    await navigator.clipboard.writeText(texto);
  } catch {
    const ta = h('textarea', { style: { position: 'fixed', opacity: 0 } }, texto);
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  if (boton) {
    const antes = boton.innerHTML;
    boton.replaceChildren(icono('check'), t('app.copiado'));
    setTimeout(() => { boton.innerHTML = antes; }, 1400);
  }
}

export function dialogo(contenido, { alCerrar } = {}) {
  const fondo = h('div', { class: 'fondo-dialogo' });
  const caja = h('div', { class: 'dialogo', role: 'dialog', 'aria-modal': 'true' }, contenido);
  fondo.append(caja);
  const cerrar = () => { fondo.remove(); document.removeEventListener('keydown', tecla); alCerrar?.(); };
  const tecla = (e) => { if (e.key === 'Escape') cerrar(); };
  fondo.addEventListener('mousedown', (e) => { if (e.target === fondo) cerrar(); });
  document.addEventListener('keydown', tecla);
  document.body.append(fondo);
  return cerrar;
}
