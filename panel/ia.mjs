// Pestaña "Generar con IA": recetas de imagen y vídeo (APIMart) y efectos de sonido (ElevenLabs).
// Todo es opcional: si falta la carpeta proveedores/ o no hay claves, el panel lo dice y sigue funcionando.
// REELKIT_SIMULADO=1 → sin red ni gasto (lo imita proveedores/simulado.mjs).
import { existsSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join, resolve, sep } from 'node:path';

const TAREA_RE = /^[0-9a-f-]{8,64}$/i;
const ESTADOS_HTTP = { sin_clave: 400, clave_invalida: 400, parametros: 400, contenido: 400, subidas_desactivadas: 400, sin_saldo: 402, coste_alto: 409, limite: 429 };

export async function montarIa({ ruta, ErrorHttp, HOME, emitirGlobal, urlMedia, validarId, idiomaDe = () => 'es' }) {
  let P = null;
  let motivo = null;
  try { P = await import('../proveedores/index.mjs'); } catch (e) { motivo = e.message; }

  const rutaIndice = () => join(HOME, 'biblioteca', 'indice.json');
  const leerBiblioteca = () => { try { return JSON.parse(readFileSync(rutaIndice(), 'utf8')); } catch { return []; } };

  function sinProveedores() { if (!P) throw new ErrorHttp(501, 'ia_no_disponible', { detalle: motivo }); }

  // ErrorProveedor → ErrorHttp con su código, el mensaje del proveedor y los datos útiles (coste, límite).
  // Los mensajes de los proveedores van en español: en otro idioma el servidor pone el texto genérico de i18n,
  // salvo que el error ya venga en ese idioma (e.idioma, p. ej. los campos de las recetas): entonces va tal cual.
  function traducir(e, idioma) {
    if (e instanceof ErrorHttp) return e;
    const mensajeLocal = !!e?.idioma && e.idioma === idioma;
    if (e?.name === 'ErrorProveedor' || e?.codigo) {
      const datos = {};
      for (const k of ['coste', 'limite', 'proveedor', 'campo']) if (e[k] !== undefined) datos[k] = e[k];
      return new ErrorHttp(ESTADOS_HTTP[e.codigo] || 502, e.codigo || 'servidor', { mensajeProveedor: e.message, mensajeLocal, datos, campo: e.campo });
    }
    if (e?.campo) return new ErrorHttp(400, 'parametros', { mensajeProveedor: e.message, mensajeLocal, campo: e.campo, datos: { campo: e.campo } });
    return e;
  }
  // Recetas, avisos y costes existen en español e inglés: con el panel en otro idioma (de, fr…), en inglés.
  const idiomaProveedor = (req) => (idiomaDe(req) === 'es' ? 'es' : 'en');
  const seguro = (fn) => async (ctx) => { try { return await fn(ctx); } catch (e) { throw traducir(e, idiomaDe(ctx?.req)); } };

  function tareaPublica(t) {
    if (!t) return null;
    const archivos = (t.archivos || []).map((a) => ({ nombre: basename(a), url: urlMedia(a), tipo: /\.(mp4|mov|webm)$/i.test(a) ? 'video' : 'imagen' })).filter((a) => a.url);
    return {
      id: t.id, modelo: t.modelo, tipo: t.tipo, estado: t.estado, progreso: t.progreso ?? 0, prompt: String(t.prompt || '').slice(0, 2000),
      etiqueta: t.etiqueta, proyecto: t.proyecto, receta: t.receta, esBorrador: !!t.esBorrador, borradorDe: t.borradorDe || null,
      costeEstimado: t.costeEstimado ?? null, coste: t.coste ?? null, archivos, error: t.error || null, creada: t.creada, actualizada: t.actualizada,
    };
  }

  // Referencias de la biblioteca (ids) → rutas locales. Solo imágenes, y solo de REELKIT_HOME/biblioteca.
  function refsDeBiblioteca(ids = []) {
    if (!Array.isArray(ids)) return [];
    const lista = leerBiblioteca();
    const base = resolve(HOME, 'biblioteca') + sep;
    return ids.slice(0, 9).map((id) => {
      const r = lista.find((x) => x.id === id);
      if (!r || r.tipo !== 'imagen') throw new ErrorHttp(400, 'referencia_no_valida');
      const ruta = resolve(HOME, 'biblioteca', r.archivo);
      if (!ruta.startsWith(base) || !existsSync(ruta)) throw new ErrorHttp(400, 'referencia_no_valida');
      return ruta;
    });
  }

  // Lo que se va a pedir para una receta: una o varias tareas con su coste. No llama a nadie.
  async function preparar({ receta, valores = {}, referencias = [], paso = 1, desdeTarea = null }, idioma = 'es') {
    if (typeof receta !== 'string') throw new ErrorHttp(400, 'parametros');
    const r = await P.construirReceta(receta, valores && typeof valores === 'object' ? valores : {}, idioma);
    const imagenes = refsDeBiblioteca(referencias);
    let trabajos;
    if (Array.isArray(r.pasos) && r.pasos.length) {
      const p = r.pasos[Math.max(0, Math.min(r.pasos.length - 1, Number(paso) - 1))];
      const refs = {};
      if (p.referencias?.primerFotograma) {
        const origen = desdeTarea && TAREA_RE.test(desdeTarea) ? P.obtenerTarea(desdeTarea) : null;
        const archivo = origen?.archivos?.[0];
        if (!archivo) throw new ErrorHttp(400, 'falta_paso_anterior');
        refs.primerFotograma = archivo;
      }
      trabajos = [{ modelo: p.modelo, prompt: p.prompt, valores: p.parametros, referencias: refs, etiqueta: `${receta} · ${p.paso}` }];
    } else if (Array.isArray(r.variantes) && r.variantes.length) {
      trabajos = r.variantes.map((prompt, i) => ({ modelo: r.modeloRecomendado, prompt, valores: r.parametros, referencias: {}, etiqueta: `${receta} · ${i + 1}` }));
    } else {
      trabajos = [{ modelo: r.modeloRecomendado, prompt: r.prompt, valores: r.parametros, referencias: imagenes.length ? { imagenes } : {}, etiqueta: receta }];
    }
    let total = 0;
    let limite = null;
    for (const t of trabajos) {
      const pr = P.presupuesto({ modelo: t.modelo, valores: t.valores, referencias: t.referencias });
      t.coste = pr.coste;
      limite = pr.limite;
      total += pr.coste || 0;
    }
    total = Math.round(total * 10000) / 10000;
    return {
      receta, prompt: r.prompt, avisos: r.avisos || [], pasos: r.pasos ? r.pasos.map((p) => ({ paso: p.paso, tipo: p.tipo, modelo: p.modelo, costeAprox: p.costeAprox })) : null,
      paso: r.pasos ? Number(paso) || 1 : null, trabajos, coste: total, limite, superaLimite: limite != null && total > limite,
    };
  }

  if (P) {
    try { P.reanudarTareas(); } catch (e) { console.error('[ia] no se pudieron reanudar las tareas:', e.message); }
    P.alCambiar((t) => emitirGlobal('tarea', tareaPublica(t)));
  }

  ruta('GET', '/api/ia', seguro(async ({ req }) => {
    if (!P) return { disponible: false, motivo };
    const idioma = idiomaProveedor(req);
    const recetas = await P.listarRecetas(idioma);
    for (const r of recetas) {
      // Coste orientativo con los valores por defecto (algunas recetas piden un campo obligatorio: se rellena con "x").
      const ejemplo = Object.fromEntries(r.campos.filter((c) => c.obligatorio).map((c) => [c.k, c.tipo === 'lista' ? ['x'] : 'x']));
      try { r.costeAprox = (await P.construirReceta(r.id, ejemplo, idioma)).costeAprox ?? null; } catch { r.costeAprox = null; }
    }
    return {
      disponible: true,
      estado: P.estadoProveedores(idioma),
      recetas,
      sfx: { ...P.textosLicenciaElevenlabs(idioma), coste: P.estimarCosteSfx({ duracion: 3, idioma }) },
    };
  }));

  ruta('GET', '/api/ia/saldo', seguro(async () => { sinProveedores(); const s = await P.saldo(); return { dolares: s.dolares, creditos: s.creditos }; }));

  ruta('POST', '/api/ia/preparar', seguro(async ({ req, cuerpo }) => {
    sinProveedores();
    const plan = await preparar(cuerpo, idiomaProveedor(req));
    return { ...plan, trabajos: plan.trabajos.map(({ referencias, ...t }) => ({ ...t, referencias: Object.keys(referencias || {}).length })) };
  }));

  ruta('POST', '/api/ia/generar', seguro(async ({ req, cuerpo }) => {
    sinProveedores();
    const plan = await preparar(cuerpo, idiomaProveedor(req));
    if (plan.superaLimite && cuerpo.aceptarCoste !== true) {
      throw new ErrorHttp(409, 'coste_alto', { datos: { coste: plan.coste, limite: plan.limite } });
    }
    const proyecto = cuerpo.proyecto ? validarId(cuerpo.proyecto) : undefined;
    const tareas = [];
    for (const t of plan.trabajos) {
      // El límite ya se ha comprobado sobre el total: cada tarea va con aceptarCoste.
      tareas.push(tareaPublica(await P.encolar({ ...t, proyecto, receta: plan.receta, aceptarCoste: true })));
    }
    return { tareas, coste: plan.coste };
  }));

  ruta('GET', '/api/ia/tareas', seguro(async ({ url }) => {
    if (!P) return [];
    const proyecto = url.searchParams.get('proyecto') || undefined;
    return P.listarTareas(proyecto ? { proyecto } : {}).map(tareaPublica).sort((a, b) => (b.creada || 0) - (a.creada || 0));
  }));

  const idTarea = (id) => { if (!TAREA_RE.test(String(id))) throw new ErrorHttp(400, 'id_no_valido'); return id; };
  ruta('POST', '/api/ia/tareas/:id/reintentar', seguro(async ({ p }) => { sinProveedores(); return tareaPublica(await P.reintentarTarea(idTarea(p.id))); }));
  ruta('DELETE', '/api/ia/tareas/:id', seguro(async ({ p }) => { sinProveedores(); P.olvidarTarea(idTarea(p.id)); return { ok: true }; }));

  // Guarda el resultado de una tarea en la biblioteca de referencias (sin copiar si ya está dentro).
  ruta('POST', '/api/ia/tareas/:id/guardar', seguro(async ({ p, cuerpo }) => {
    sinProveedores();
    const t = P.obtenerTarea(idTarea(p.id));
    if (!t?.archivos?.length) throw new ErrorHttp(404, 'no_encontrado');
    const lista = leerBiblioteca();
    const nuevos = [];
    for (const a of t.archivos) {
      const ext = extname(a).toLowerCase();
      const tipo = ['.mp4', '.mov', '.webm'].includes(ext) ? 'video' : 'imagen';
      const id = `r${Date.now().toString(36)}${Math.random().toString(16).slice(2, 8)}`;
      const archivo = `${id}${ext}`;
      copyFileSync(a, join(HOME, 'biblioteca', archivo));
      const ref = { id, archivo, tipo, nombre: basename(a), nota: String(cuerpo.nota || t.etiqueta || '').slice(0, 500), creado: new Date().toISOString(), ia: { modelo: t.modelo, receta: t.receta } };
      lista.unshift(ref);
      nuevos.push(ref);
    }
    writeFileSync(rutaIndice(), JSON.stringify(lista, null, 2));
    return { guardadas: nuevos.length };
  }));

  // Efecto de sonido con ElevenLabs. Devuelve la URL del mp3 (en REELKIT_HOME/cache/elevenlabs).
  ruta('POST', '/api/ia/sfx', seguro(async ({ req, cuerpo }) => {
    sinProveedores();
    const descripcion = typeof cuerpo.descripcion === 'string' ? cuerpo.descripcion.trim().slice(0, 450) : '';
    if (!descripcion) throw new ErrorHttp(400, 'mensaje_vacio');
    const duracion = cuerpo.duracion == null || cuerpo.duracion === '' ? null : Math.max(0.5, Math.min(30, Number(cuerpo.duracion) || 3));
    const d = await P.generarSfxIADetalle({ descripcion, duracion });
    const textos = P.textosLicenciaElevenlabs(idiomaProveedor(req));
    return { url: urlMedia(d.ruta), deCache: d.deCache, coste: d.coste, aviso: textos.aviso, atribucion: textos.atribucion };
  }));
}
