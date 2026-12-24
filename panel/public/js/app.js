// Arranque y enrutado por hash: #/bienvenida, #/nuevo, #/procesando/<id>, #/estilos/<id>, #/editor/<id>, #/biblioteca
import { cargarTextos, elegirIdioma, ponerIdiomas, h, t, aviso, NOMBRES_PIEZAS } from './ui.js';
import { api, escucharGlobal } from './api.js';

const PANTALLAS = {
  bienvenida: () => import('./pantallas/bienvenida.js'),
  nuevo: () => import('./pantallas/nuevo.js'),
  procesando: () => import('./pantallas/procesando.js'),
  estilos: () => import('./pantallas/estilos.js'),
  editor: () => import('./pantallas/editor.js'),
  biblioteca: () => import('./pantallas/biblioteca.js'),
  ia: () => import('./pantallas/ia.js'),
};

export const estado = { config: null, servidor: null };

let desmontar = null;
let turno = 0;

export function ir(ruta) {
  if (location.hash === `#${ruta}`) enrutar();
  else location.hash = ruta;
}

function pintarNav(actual) {
  const nav = document.getElementById('nav');
  const enlaces = [['nuevo', '#/nuevo'], ['biblioteca', '#/biblioteca'], ['ia', '#/ia'], ['ajustes', '#/bienvenida']];
  // El editor no es ninguna pestaña: se llega desde "Nuevo vídeo" o desde la Biblioteca.
  const marcado = { nuevo: 'nuevo', procesando: 'nuevo', estilos: 'nuevo', biblioteca: 'biblioteca', ia: 'ia', bienvenida: 'ajustes' }[actual];
  // La primera vez (asistente sin terminar) no se enseña el menú: solo hay un camino.
  const primeraVez = !estado.config?.bienvenidaHecha;
  nav.classList.toggle('oculto', primeraVez);
  nav.replaceChildren(...enlaces.map(([k, href]) => h('a', { href, 'aria-current': marcado === k ? 'page' : null }, t(`app.nav.${k}`))));
}

async function enrutar() {
  const [nombre = 'nuevo', ...params] = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const cargador = PANTALLAS[nombre];
  if (!cargador) return ir('/nuevo');
  if (!estado.config?.bienvenidaHecha && nombre !== 'bienvenida') return ir('/bienvenida');
  const mio = ++turno;
  pintarNav(nombre);
  const modulo = await cargador();
  if (mio !== turno) return;
  try { desmontar?.(); } catch { /* */ }
  const app = document.getElementById('app');
  app.replaceChildren();
  app.scrollTop = 0;
  window.scrollTo(0, 0);
  desmontar = await modulo.montar(app, params.map(decodeURIComponent), { ir, estado });
}

async function arrancar() {
  try {
    [estado.config, estado.servidor] = await Promise.all([api.get('/api/config'), api.get('/api/estado')]);
  } catch (e) {
    await cargarTextos(elegirIdioma(null)).catch(() => {});
    document.getElementById('app').replaceChildren(h('div', { class: 'contenedor estrecho' }, h('h1', {}, t('app.errorRed'))));
    return;
  }
  ponerIdiomas(estado.servidor?.idiomas);
  await cargarTextos(elegirIdioma(estado.config));
  Object.assign(NOMBRES_PIEZAS, estado.servidor?.nombresPiezas || {});
  document.title = `${t('app.nombre')} · ${t('app.lema')}`;
  avisosDeClaude();
  if (estado.servidor.stub) {
    document.getElementById('barra-der').append(h('span', { class: 'chip-estado', title: t('app.modoPruebaAyuda') }, t('app.modoPrueba')));
  }
  window.addEventListener('hashchange', enrutar);
  enrutar();
}

// Claude Code ha creado o abierto otro proyecto: lo ofrecemos (sin movernos solos de pantalla).
function avisosDeClaude() {
  escucharGlobal('aviso', (a) => {
    if (a.origen !== 'claude' || !a.proyecto) return;
    const abierto = location.hash.split('/')[2];
    if (abierto === a.proyecto) return;
    if (a.tipo === 'activo' || (a.tipo === 'proyecto' && a.datos?.creado)) {
      const caja = document.getElementById('avisos');
      const el = h('div', { class: 'aviso info con-accion' },
        h('span', {}, t('claude.abrioProyecto', { id: a.proyecto })),
        h('button', { class: 'btn peq', onclick: () => { el.remove(); ir(`/procesando/${a.proyecto}`); } }, t('claude.abrir')));
      caja.append(el);
      setTimeout(() => { el.classList.add('sale'); setTimeout(() => el.remove(), 220); }, 12000);
    }
  });
}

window.addEventListener('unhandledrejection', (e) => {
  if (e.reason?.message) aviso(e.reason.message, 'mal');
});

arrancar();
