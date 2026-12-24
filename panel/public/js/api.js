// Llamadas al servidor del panel.
import { t } from './ui.js';

export class ErrorApi extends Error {
  constructor(datos, estado) {
    super(datos?.mensaje || datos?.error || `HTTP ${estado}`);
    this.codigo = datos?.error;
    this.estado = estado;
    this.datos = datos;
  }
}

async function pedir(metodo, ruta, cuerpo) {
  let r;
  try {
    r = await fetch(ruta, {
      method: metodo,
      headers: metodo === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-ReelKit': '1' },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
  } catch {
    throw new ErrorApi({ error: 'red', mensaje: t('app.errorRed') }, 0);
  }
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErrorApi(datos, r.status);
  return datos;
}

export const api = {
  get: (ruta) => pedir('GET', ruta),
  post: (ruta, cuerpo = {}) => pedir('POST', ruta, cuerpo),
  patch: (ruta, cuerpo = {}) => pedir('PATCH', ruta, cuerpo),
  borrar: (ruta) => pedir('DELETE', ruta),
};

// Sube un archivo por streaming (el cuerpo es el archivo). Devuelve { promesa, cancelar }.
export function subirArchivo(ruta, archivo, { onProgreso } = {}) {
  const xhr = new XMLHttpRequest();
  const promesa = new Promise((resolver, rechazar) => {
    xhr.open('POST', ruta);
    xhr.setRequestHeader('X-ReelKit', '1');
    xhr.setRequestHeader('Content-Type', archivo.type || 'application/octet-stream');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgreso?.(e.loaded / e.total); };
    xhr.onload = () => {
      let datos = {};
      try { datos = JSON.parse(xhr.responseText); } catch { /* */ }
      if (xhr.status >= 200 && xhr.status < 300) resolver(datos);
      else rechazar(new ErrorApi(datos, xhr.status));
    };
    xhr.onerror = () => rechazar(new ErrorApi({ error: 'red', mensaje: t('app.errorRed') }, 0));
    xhr.onabort = () => rechazar(new ErrorApi({ error: 'cancelada' }, 0));
    xhr.send(archivo);
  });
  return { promesa, cancelar: () => xhr.abort() };
}

// Escucha el progreso de un proyecto por SSE.
export function escuchar(id, alDato) {
  const fuente = new EventSource(`/api/proyectos/${encodeURIComponent(id)}/eventos`);
  fuente.onmessage = (e) => {
    try { alDato(JSON.parse(e.data)); } catch { /* */ }
  };
  return () => fuente.close();
}

// Canal general del panel (un solo EventSource para toda la app): avisos de Claude Code ("aviso"),
// respuestas del canal ("claude"), estado del canal ("canal") y tareas de IA ("tarea").
let fuenteGlobal = null;
const oyentesGlobales = new Map(); // evento → Set(fn)
function abrirGlobal() {
  if (fuenteGlobal) return;
  fuenteGlobal = new EventSource('/api/eventos');
  for (const ev of ['aviso', 'claude', 'canal', 'tarea']) {
    fuenteGlobal.addEventListener(ev, (e) => {
      let d; try { d = JSON.parse(e.data); } catch { return; }
      for (const fn of oyentesGlobales.get(ev) || []) { try { fn(d); } catch (err) { console.error(err); } }
    });
  }
}
export function escucharGlobal(evento, fn) {
  abrirGlobal();
  if (!oyentesGlobales.has(evento)) oyentesGlobales.set(evento, new Set());
  oyentesGlobales.get(evento).add(fn);
  return () => oyentesGlobales.get(evento)?.delete(fn);
}
