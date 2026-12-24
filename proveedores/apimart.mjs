// Imagen y vídeo con IA por APIMart (OPCIONAL: ReelKit funciona entero sin esto).
//
// API (revisada en docs.apimart.ai el 21/12/2026), base https://api.apimart.ai/v1 y "Authorization: Bearer <clave>":
//   POST /images/generations · POST /videos/generations   → { code: 200, data: [{ status: 'submitted', task_id }] }
//   GET  /tasks/{id}?language=es → data.status: pending | processing | completed | failed | cancelled,
//        data.progress (0-100), data.cost ($), data.result.{images|videos}[].url (texto o lista de textos), data.error.message
//   POST /uploads/images (multipart `file`) → { url, expires_at }       GET /user/balance → { remain_balance, remain_credits }
//   Errores: 400 parámetros (o nsfw_content_detected), 401 clave, 402 sin saldo, 429 límite, 5xx servidor.
//   Las tareas fallidas se reembolsan. Las URLs de resultado caducan (24 h las imágenes): se descargan enseguida.
//
// PROBADO con la API real el 22/12/2026 (GPT Image 2 1K y 2K, Seedance 2.5 borrador 480p de 4 s con primer fotograma):
//   - /tasks devuelve desde el principio `cost` y `credits_cost` (10 créditos = 1 $) con `billing_status: 'held'`; al
//     terminar pasa a 'settled' y añade `actual_time` (s), `completed` y `result.{images|videos}[{ url: [..], expires_at }]`.
//     El coste real cuadró con el catálogo: 0,0085 $ (1K), 0,015 $ (2K) y 0,38739 $ el vídeo (estimado 0,3843: cobra
//     los 4,04 s que salen de verdad).
//   - Las URLs de resultado y de subida son de otro dominio (no de api.apimart.ai) y caducan a los 3 días.
//   - Tiempos: imagen ~25 s en APIMart; vídeo de 4 s, 136 s (estimaba 300). Cada petición tarda 1-5 s en llegar.
//
// La cola guarda cada tarea en REELKIT_HOME/tareas.json. Si se cierra el panel a mitad, `reanudarTareas()`
// sigue sondeando y descarga lo que falte (no se vuelve a pagar: se reutiliza el task_id).
// Los archivos quedan en REELKIT_HOME/biblioteca/ia/.

import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import {
  ajustes, clave, ErrorProveedor, errorDeRespuesta, esperar, escribirAtomico, pedir, reelkitHome, redondear,
} from './comun.mjs';
import { baseApimart } from './base-apimart.mjs';
import * as catalogo from './catalogo.mjs';
import { subirArchivo, esURL } from './subidas.mjs';

export const ESTADOS_ACTIVOS = ['enviando', 'en_cola', 'procesando', 'descargando'];
const LIMITE_POR_TAREA = 3; // $; por encima hay que pasar aceptarCoste: true (o cambiarlo en config.json → proveedores.apimart.limitePorTarea)
const MAX_GUARDADAS = 500;
const DIAS_BORRADOR = 3;    // los borradores de Seedance caducan a los 3 días

// ---------- llamadas sueltas ----------

/** JSON de APIMart (lanza ErrorProveedor si algo va mal). */
async function llamar(metodo, ruta, cuerpo, opc = {}) {
  const r = await pedir(`${baseApimart()}${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${clave('apimart', opc.clave)}`, ...(cuerpo ? { 'content-type': 'application/json' } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    signal: opc.signal,
  }, opc);
  if (!r.ok) throw await errorDeRespuesta(r, 'apimart');
  const j = await r.json().catch(() => null);
  if (!j) throw new ErrorProveedor('servidor', 'APIMart ha respondido algo que no es JSON.', { proveedor: 'apimart' });
  if ((j.code && j.code !== 200) || j.error) {
    const msg = j.error?.message || j.message || 'error';
    throw new ErrorProveedor(j.error?.type === 'nsfw_content_detected' ? 'contenido' : 'servidor', `APIMart: ${msg}`, { proveedor: 'apimart', estado: j.code });
  }
  return j;
}

/**
 * Saldo de la cuenta (gratis: no genera nada).
 * @returns {Promise<{ dolares: number, creditos: number|null, usado: number|null }>}
 */
export async function saldo(opc = {}) {
  const j = await llamar('GET', '/user/balance', null, opc);
  const d = j.data && typeof j.data === 'object' ? { ...j, ...j.data } : j;
  return { dolares: Number(d.remain_balance ?? 0), creditos: d.remain_credits ?? null, usado: d.used_balance ?? null };
}

/** Estado crudo de una tarea de APIMart (gratis). */
export async function consultarTarea(taskId, opc = {}) {
  const j = await llamar('GET', `/tasks/${encodeURIComponent(taskId)}?language=es`, null, opc);
  return j.data || {};
}

/** Todas las URLs de resultado, sea cual sea la forma (url texto o lista). */
export function urlsDeResultado(result) {
  if (!result) return [];
  const urls = [];
  const meter = (u) => { if (typeof u === 'string' && /^https?:\/\//.test(u)) urls.push(u); else if (Array.isArray(u)) u.forEach(meter); };
  for (const k of ['images', 'videos', 'audios']) for (const x of result[k] || []) (typeof x === 'string' ? meter(x) : meter(x?.url));
  meter(result.url); meter(result.image_url); meter(result.video_url);
  return [...new Set(urls)];
}

const EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'audio/mpeg': '.mp3', 'audio/wav': '.wav' };

/**
 * Descarga con reintentos (5xx, 429, cortes de red). Escribe a .part y renombra: nunca deja un archivo a medias.
 * Si `destino` no tiene extensión, la pone según la URL o el content-type.
 * @returns {Promise<string>} ruta final
 */
export async function descargar(url, destino, opc = {}) {
  const reintentos = opc.reintentos ?? 4;
  const base = opc.esperaBaseMs ?? 1000;
  let ultimo;
  for (let i = 0; i <= reintentos; i++) {
    try {
      const r = await pedir(url, { signal: opc.signal }, opc);
      if (!r.ok) {
        const e = await errorDeRespuesta(r, 'apimart');
        if (r.status === 404 || r.status === 403 || r.status === 410) throw Object.assign(e, { definitivo: true, codigo: 'no_encontrado', message: 'El enlace del resultado ha caducado o no existe.' });
        throw e;
      }
      const buf = Buffer.from(await r.arrayBuffer());
      if (!buf.length) throw new ErrorProveedor('servidor', 'Descarga vacía.');
      let ruta = destino;
      if (!extname(destino)) ruta += extname(new URL(url).pathname).toLowerCase() || EXT[(r.headers.get('content-type') || '').split(';')[0]] || '.bin';
      await escribirAtomico(ruta, buf);
      return ruta;
    } catch (e) {
      ultimo = e;
      if (e.definitivo || e.codigo === 'cancelada' || i === reintentos) break;
      await esperar(base * 2 ** i, opc.signal);
    }
  }
  throw ultimo instanceof ErrorProveedor ? ultimo : new ErrorProveedor('red', `No se pudo descargar: ${ultimo?.message || ultimo}`);
}

// ---------- la cola ----------

/**
 * Cola de tareas de APIMart con sondeo, reanudación y descarga.
 * Eventos: 'cambio' (tarea) cada vez que cambia una tarea.
 */
export class ColaApimart extends EventEmitter {
  /**
   * @param {{ intervalos?: { imagen: number, video: number }, tiempoMax?: { imagen: number, video: number },
   *           esperaBaseMs?: number, reintentosDescarga?: number, fallosRedMax?: number, fetch?: Function }} [opc]
   */
  constructor(opc = {}) {
    super();
    this.home = reelkitHome();
    this.rutaTareas = join(this.home, 'tareas.json');
    this.carpeta = join(this.home, 'biblioteca', 'ia');
    this.intervalos = { imagen: 3500, video: 7000, ...(opc.intervalos || {}) };
    this.tiempoMax = { imagen: 15 * 60e3, video: 60 * 60e3, ...(opc.tiempoMax || {}) };
    this.esperaBaseMs = opc.esperaBaseMs ?? 1000;
    this.reintentosDescarga = opc.reintentosDescarga ?? 4;
    this.fallosRedMax = opc.fallosRedMax ?? 8;
    this.opcRed = opc.fetch ? { fetch: opc.fetch } : {};
    this.tareas = new Map();
    this.corriendo = new Map(); // id → promesa del trabajo en marcha
    this.parar = new AbortController();
    this.escritura = Promise.resolve();
    this._cargar();
  }

  _cargar() {
    if (!existsSync(this.rutaTareas)) return;
    try {
      const lista = JSON.parse(readFileSync(this.rutaTareas, 'utf8'));
      for (const t of Array.isArray(lista) ? lista : lista.tareas || []) if (t?.id) this.tareas.set(t.id, t);
    } catch { /* archivo roto: se empieza de cero y se sobrescribe al guardar */ }
  }

  _guardar() {
    const lista = [...this.tareas.values()].sort((a, b) => b.creada - a.creada);
    const activas = lista.filter((t) => ESTADOS_ACTIVOS.includes(t.estado));
    const resto = lista.filter((t) => !ESTADOS_ACTIVOS.includes(t.estado)).slice(0, Math.max(0, MAX_GUARDADAS - activas.length));
    const datos = JSON.stringify({ version: 1, tareas: [...activas, ...resto] }, null, 2);
    this.escritura = this.escritura.then(() => escribirAtomico(this.rutaTareas, datos)).catch(() => {});
    return this.escritura;
  }

  _cambio(t, parche = {}) {
    Object.assign(t, parche, { actualizada: Date.now() });
    this._guardar();
    this.emit('cambio', copia(t));
  }

  /** Espera a que terminen las escrituras pendientes de tareas.json. */
  guardado() { return this.escritura; }

  listar({ proyecto, tipo } = {}) {
    return [...this.tareas.values()].filter((t) => (!proyecto || t.proyecto === proyecto) && (!tipo || t.tipo === tipo))
      .sort((a, b) => b.creada - a.creada).map(copia);
  }

  obtener(id) { const t = this.tareas.get(id); return t ? copia(t) : null; }

  /** Presupuesto antes de enviar: { modelo, coste, limite, superaLimite }. No llama a nadie. */
  presupuesto({ modelo, valores = {}, referencias = {} }) {
    const m = catalogo.modelo(modelo);
    if (!m) throw new ErrorProveedor('parametros', `Modelo desconocido: ${modelo}`);
    let coste;
    try { coste = catalogo.estimarCoste(m.id, valores, contar(referencias)); } catch (e) { throw new ErrorProveedor('parametros', e.message, { campo: e.campo }); }
    const limite = Number(ajustes('apimart').limitePorTarea) || LIMITE_POR_TAREA;
    return { modelo: m.id, coste, limite, superaLimite: coste != null && coste > limite };
  }

  /**
   * Crea y envía una tarea. Devuelve enseguida (no espera al resultado): usa `esperar(id)` o el evento 'cambio'.
   * @param {{ modelo: string, prompt: string, valores?: object,
   *           referencias?: { imagenes?: string[], videos?: string[], audios?: string[], primerFotograma?: string, ultimoFotograma?: string },
   *           etiqueta?: string, proyecto?: string, receta?: string, aceptarCoste?: boolean }} opc
   *   Las referencias pueden ser rutas locales (se suben) o URLs.
   */
  async encolar(opc = {}) {
    const m = catalogo.modelo(opc.modelo);
    if (!m) throw new ErrorProveedor('parametros', `Modelo desconocido: ${opc.modelo}`);
    const p = this.presupuesto({ modelo: m.id, valores: opc.valores, referencias: opc.referencias });
    if (p.superaLimite && !opc.aceptarCoste) {
      throw new ErrorProveedor('coste_alto', `Esto costaría unos ${p.coste} $ y tu límite por tarea es ${p.limite} $. Confírmalo para seguir.`, { coste: p.coste, limite: p.limite });
    }
    clave('apimart'); // falla pronto si no hay clave, antes de subir nada
    const valores = catalogo.validarValores(m, opc.valores || {});
    const t = {
      id: randomUUID(), proveedor: 'apimart', modelo: m.id, modeloApi: m.modelo, tipo: m.tipo, estado: 'enviando', progreso: 0,
      prompt: String(opc.prompt ?? ''), valores, etiqueta: opc.etiqueta || null, proyecto: opc.proyecto || null, receta: opc.receta || null,
      esBorrador: !!(m.borrador && valores[m.borrador.campo]), borradorDe: null,
      referencias: resumenRefs(opc.referencias), costeEstimado: p.coste, coste: null, archivos: [], urls: [],
      creada: Date.now(), actualizada: Date.now(),
    };
    this.tareas.set(t.id, t); this._cambio(t);
    try {
      const refs = await this._subirRefs(opc.referencias || {});
      let cuerpo;
      try { cuerpo = catalogo.construirCuerpo(m.id, { prompt: opc.prompt, valores: opc.valores || {}, refs }); } catch (e) { throw new ErrorProveedor('parametros', e.message, { campo: e.campo }); }
      await this._enviar(t, m.tipo === 'video' ? '/videos/generations' : '/images/generations', cuerpo);
    } catch (e) {
      this._cambio(t, { estado: 'fallida', error: errorPublico(e) });
      throw e;
    }
    return copia(t);
  }

  /**
   * Seedance: el vídeo final (1080p) a partir de un borrador ya hecho (480p). Solo se manda model + draft_task_id + resolution.
   * @param {string} idBorrador id de ReelKit de la tarea borrador
   */
  async encolarDesdeBorrador(idBorrador, { resolution, aceptarCoste = false, etiqueta } = {}) {
    const b = this.tareas.get(idBorrador);
    if (!b) throw new ErrorProveedor('no_encontrado', 'No encuentro ese borrador.');
    if (!b.esBorrador || !b.taskId) throw new ErrorProveedor('parametros', 'Esa tarea no es un borrador.');
    if (b.estado !== 'hecha') throw new ErrorProveedor('parametros', 'El borrador todavía no está terminado.');
    if (Date.now() - b.creada > DIAS_BORRADOR * 86400e3) throw new ErrorProveedor('parametros', 'El borrador tiene más de 3 días y APIMart ya no lo guarda: genera otro.');
    let cuerpo;
    try { cuerpo = catalogo.cuerpoDesdeBorrador(b.modelo, b.taskId, { resolution }); } catch (e) { throw new ErrorProveedor('parametros', e.message, { campo: e.campo }); }
    const valores = { ...b.valores, draft: false, resolution: cuerpo.resolution };
    const p = this.presupuesto({ modelo: b.modelo, valores: { duration: valores.duration, resolution: valores.resolution } });
    if (p.superaLimite && !aceptarCoste) throw new ErrorProveedor('coste_alto', `El final costaría unos ${p.coste} $ (límite ${p.limite} $). Confírmalo para seguir.`, { coste: p.coste, limite: p.limite });
    const t = {
      ...copia(b), id: randomUUID(), estado: 'enviando', progreso: 0, valores, esBorrador: false, borradorDe: b.id, taskId: null,
      etiqueta: etiqueta || b.etiqueta, costeEstimado: p.coste, coste: null, archivos: [], urls: [], error: undefined,
      creada: Date.now(), actualizada: Date.now(),
    };
    this.tareas.set(t.id, t); this._cambio(t);
    try { await this._enviar(t, '/videos/generations', cuerpo); } catch (e) { this._cambio(t, { estado: 'fallida', error: errorPublico(e) }); throw e; }
    return copia(t);
  }

  async _subirRefs(r) {
    const subir = (x) => subirArchivo(x, this.opcRed);
    const lista = async (xs) => Promise.all((xs || []).map(subir));
    return {
      imagenes: await lista(r.imagenes), videos: await lista(r.videos), audios: await lista(r.audios),
      primerFotograma: r.primerFotograma ? await subir(r.primerFotograma) : undefined,
      ultimoFotograma: r.ultimoFotograma ? await subir(r.ultimoFotograma) : undefined,
    };
  }

  /** POST de la tarea. Solo reintenta el 429 (ahí seguro que no se ha creado nada ni cobrado). */
  async _enviar(t, ruta, cuerpo) {
    for (let i = 0; ; i++) {
      try {
        const j = await llamar('POST', ruta, cuerpo, this.opcRed);
        const taskId = j?.data?.[0]?.task_id || j?.data?.task_id || j?.task_id;
        if (!taskId) throw new ErrorProveedor('servidor', 'APIMart no ha devuelto un id de tarea.');
        this._cambio(t, { taskId, estado: 'en_cola', enviada: Date.now() });
        this._seguir(t);
        return;
      } catch (e) {
        if (e.codigo === 'limite' && i < 3) { await esperar(e.esperaSeg ? e.esperaSeg * 1000 : this.esperaBaseMs * 2 ** i, this.parar.signal); continue; }
        throw e;
      }
    }
  }

  /**
   * Un solo trabajo a la vez por tarea: si ya hay uno en marcha, el nuevo espera a que acabe
   * (así "reintentar" justo cuando la tarea acaba de fallar no se pierde).
   */
  _lanzar(t, fn) {
    const previo = this.corriendo.get(t.id) || Promise.resolve();
    const p = previo.catch(() => {}).then(fn).finally(() => { if (this.corriendo.get(t.id) === p) this.corriendo.delete(t.id); });
    this.corriendo.set(t.id, p);
    return p;
  }

  _seguir(t) { return this._lanzar(t, () => this._sondear(t)); }
  _seguirDescarga(t) { return this._lanzar(t, async () => { if (t.estado === 'descargando') await this._descargarTodo(t); }); }

  /** Sondeo hasta que termine. No lanza: deja la tarea en 'hecha' o 'fallida'. */
  async _sondear(t) {
    const inicio = Date.now();
    const base = this.intervalos[t.tipo] || this.intervalos.imagen;
    let espera = base;
    let fallosRed = 0;
    try {
      while (t.estado === 'en_cola' || t.estado === 'procesando') {
        await esperar(espera, this.parar.signal);
        if (Date.now() - inicio > (this.tiempoMax[t.tipo] || this.tiempoMax.imagen)) {
          this._cambio(t, { estado: 'fallida', error: { codigo: 'tiempo', mensaje: 'APIMart está tardando demasiado. Pulsa reintentar para seguir esperando (no se vuelve a cobrar).' } });
          return;
        }
        let d;
        try {
          d = await consultarTarea(t.taskId, this.opcRed);
          fallosRed = 0; espera = base;
        } catch (e) {
          if (e.codigo === 'cancelada') return;
          if (e.codigo === 'limite') { espera = Math.min(espera * 2, 60000); continue; }
          if (['clave_invalida', 'no_encontrado'].includes(e.codigo)) { this._cambio(t, { estado: 'fallida', error: errorPublico(e) }); return; }
          if (++fallosRed >= this.fallosRedMax) { this._cambio(t, { estado: 'fallida', error: errorPublico(e) }); return; }
          espera = Math.min(espera * 2, 60000);
          continue;
        }
        const estado = String(d.status || '').toLowerCase();
        if (['completed', 'success', 'succeeded'].includes(estado)) {
          const urls = urlsDeResultado(d.result);
          if (!urls.length) { this._cambio(t, { estado: 'fallida', error: { codigo: 'fallida', mensaje: 'La tarea terminó sin archivo.' } }); return; }
          this._cambio(t, { estado: 'descargando', progreso: 100, coste: d.cost ?? null, urls, ultimoFotograma: d.result?.last_frame_url || undefined });
          break;
        }
        if (['failed', 'cancelled', 'canceled', 'error'].includes(estado)) {
          this._cambio(t, { estado: 'fallida', coste: d.cost ?? 0, error: { codigo: 'fallida', mensaje: d.error?.message || 'APIMart no ha podido generarlo (no se cobra).' } });
          return;
        }
        const progreso = typeof d.progress === 'number' ? d.progress : t.progreso;
        if (estado === 'processing' || progreso !== t.progreso || t.estado !== 'procesando') {
          this._cambio(t, { estado: estado === 'pending' ? 'en_cola' : 'procesando', progreso, estimado: d.estimated_time ?? t.estimado });
        }
      }
      if (t.estado === 'descargando') await this._descargarTodo(t);
    } catch (e) {
      if (e.codigo !== 'cancelada') this._cambio(t, { estado: 'fallida', error: errorPublico(e) });
    }
  }

  async _descargarTodo(t) {
    const fecha = new Date(t.creada).toISOString().slice(0, 10);
    const archivos = [...(t.archivos || [])];
    try {
      for (let i = archivos.length; i < t.urls.length; i++) {
        const destino = join(this.carpeta, `${fecha}_${t.tipo}_${t.id.slice(0, 8)}_${i + 1}`);
        archivos.push(await descargar(t.urls[i], destino, { ...this.opcRed, reintentos: this.reintentosDescarga, esperaBaseMs: this.esperaBaseMs, signal: this.parar.signal }));
        this._cambio(t, { archivos: [...archivos] });
      }
      this._cambio(t, { estado: 'hecha', terminada: Date.now(), error: undefined });
    } catch (e) {
      if (e.codigo === 'cancelada') return;
      this._cambio(t, { estado: 'fallida', error: { ...errorPublico(e), descarga: true, mensaje: `No se pudo descargar el resultado (ya está pagado: pulsa reintentar). ${e.message}` } });
    }
  }

  /**
   * Retoma las tareas que quedaron a medias (al arrancar el panel). Devuelve las que se han retomado.
   * Las que estaban 'enviando' (se cerró justo al enviar) no se repiten solas: podrían haberse cobrado.
   */
  reanudar() {
    const retomadas = [];
    for (const t of this.tareas.values()) {
      if (t.estado === 'enviando') {
        this._cambio(t, { estado: 'fallida', error: { codigo: 'incierta', mensaje: 'Se cerró mientras se enviaba. Mira tu historial de APIMart antes de repetirla: puede haberse cobrado.' } });
      } else if (t.estado === 'en_cola' || t.estado === 'procesando') { this._seguir(t); retomadas.push(copia(t)); }
      else if (t.estado === 'descargando') { this._seguirDescarga(t); retomadas.push(copia(t)); }
    }
    return retomadas;
  }

  /** Vuelve a intentar una tarea fallida que ya tiene task_id (sondeo o descarga). Nunca la paga dos veces. */
  reintentar(id) {
    const t = this.tareas.get(id);
    if (!t) throw new ErrorProveedor('no_encontrado', 'No encuentro esa tarea.');
    if (ESTADOS_ACTIVOS.includes(t.estado)) return copia(t);
    if (!t.taskId) throw new ErrorProveedor('parametros', 'Esta tarea no llegó a enviarse: vuelve a generarla.');
    if (t.estado === 'fallida' && t.error?.codigo === 'fallida') throw new ErrorProveedor('parametros', 'APIMart dio esta tarea por fallida: genérala de nuevo (la fallida no se cobró).');
    if (t.urls?.length && (t.archivos || []).length < t.urls.length) { this._cambio(t, { estado: 'descargando', error: undefined }); this._seguirDescarga(t); }
    else { this._cambio(t, { estado: 'procesando', error: undefined }); this._seguir(t); }
    return copia(t);
  }

  /** Quita una tarea terminada de la lista (no borra los archivos). */
  olvidar(id) {
    const t = this.tareas.get(id);
    if (t && ESTADOS_ACTIVOS.includes(t.estado)) throw new ErrorProveedor('parametros', 'No se puede quitar una tarea en marcha.');
    this.tareas.delete(id); this._guardar();
    return true;
  }

  /** Espera a que la tarea termine. Devuelve la tarea (mira `estado`: 'hecha' o 'fallida'). */
  esperar(id, { signal, timeoutMs } = {}) {
    const t = this.tareas.get(id);
    if (!t) return Promise.reject(new ErrorProveedor('no_encontrado', 'No encuentro esa tarea.'));
    if (!ESTADOS_ACTIVOS.includes(t.estado)) return Promise.resolve(copia(t));
    return new Promise((ok, mal) => {
      let reloj;
      const fin = () => { this.off('cambio', oyente); clearTimeout(reloj); };
      const oyente = (x) => { if (x.id === id && !ESTADOS_ACTIVOS.includes(x.estado)) { fin(); ok(x); } };
      this.on('cambio', oyente);
      if (timeoutMs) reloj = setTimeout(() => { fin(); mal(new ErrorProveedor('tiempo', 'Se acabó el tiempo de espera.')); }, timeoutMs);
      signal?.addEventListener?.('abort', () => { fin(); mal(new ErrorProveedor('cancelada', 'Cancelado.')); }, { once: true });
    });
  }

  /** Atajo: encola, espera y devuelve { tarea, archivos }. Lanza ErrorProveedor si falla. */
  async generar(opc) {
    const t = await this.encolar(opc);
    const fin = await this.esperar(t.id, { signal: opc.signal });
    if (fin.estado !== 'hecha') throw new ErrorProveedor(fin.error?.codigo || 'fallida', fin.error?.mensaje || 'No se pudo generar.', { tarea: fin });
    return { tarea: fin, archivos: fin.archivos };
  }

  /** Para todos los sondeos (al cerrar el panel). Las tareas siguen en tareas.json para reanudarlas. */
  async detener() {
    this.parar.abort();
    await this.escritura;
    this.parar = new AbortController();
  }
}

function contar(r = {}) {
  return { imagenes: (r.imagenes || []).length, videos: (r.videos || []).length, audios: (r.audios || []).length };
}

/** Lo que se guarda de las referencias: nombre de archivo o URL, nunca datos. */
function resumenRefs(r = {}) {
  const nombre = (x) => (esURL(x) ? (String(x).startsWith('data:') ? 'data:…' : x) : String(x).split(/[\\/]/).pop());
  const out = {};
  for (const k of ['imagenes', 'videos', 'audios']) if (r[k]?.length) out[k] = r[k].map(nombre);
  if (r.primerFotograma) out.primerFotograma = nombre(r.primerFotograma);
  if (r.ultimoFotograma) out.ultimoFotograma = nombre(r.ultimoFotograma);
  return out;
}

const errorPublico = (e) => ({ codigo: e?.codigo || 'red', mensaje: e?.message || String(e) });
const copia = (t) => JSON.parse(JSON.stringify(t));

// ---------- cola por defecto (una por REELKIT_HOME) ----------

const colas = new Map();
/** La cola compartida del proceso (la que usan el panel y el motor). */
export function cola(opc) {
  const h = reelkitHome();
  if (!colas.has(h)) colas.set(h, new ColaApimart(opc));
  return colas.get(h);
}

export const encolar = (opc) => cola().encolar(opc);
export const generar = (opc) => cola().generar(opc);
export const encolarDesdeBorrador = (id, opc) => cola().encolarDesdeBorrador(id, opc);
export const esperarTarea = (id, opc) => cola().esperar(id, opc);
export const obtenerTarea = (id) => cola().obtener(id);
export const listarTareas = (filtro) => cola().listar(filtro);
export const reanudarTareas = () => cola().reanudar();
export const reintentarTarea = (id) => cola().reintentar(id);
export const olvidarTarea = (id) => cola().olvidar(id);
export const presupuesto = (opc) => cola().presupuesto(opc);
/** Suscribirse a cambios de tareas (para SSE del panel). Devuelve la función para darse de baja. */
export function alCambiar(fn) { const c = cola(); c.on('cambio', fn); return () => c.off('cambio', fn); }

export { redondear };
// Para tamaños de archivos (el panel puede enseñarlo):
export const tamano = (ruta) => { try { return statSync(ruta).size; } catch { return 0; } };
