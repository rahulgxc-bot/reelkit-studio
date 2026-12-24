// Pruebas de APIMart: cola, reanudación, borradores, subidas y errores. TODO simulado: sin red y sin gasto.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.REELKIT_SIMULADO = '1';
const HOME = mkdtempSync(join(tmpdir(), 'reelkit-am-'));
process.env.REELKIT_HOME = HOME;

const am = await import('./apimart.mjs');
const sim = await import('./simulado.mjs');
const catalogo = await import('./catalogo.mjs');

const creadas = [];
const nueva = (opc) => { const c = new am.ColaApimart(opc); creadas.push(c); return c; };
const rapida = (extra = {}) => nueva({ intervalos: { imagen: 5, video: 5 }, esperaBaseMs: 1, ...extra });
// Al acabar, se paran todos los sondeos (si un test falla a medias, el proceso no se queda colgado).
after(async () => { for (const c of creadas) await c.detener(); });
const config = (obj) => writeFileSync(join(HOME, 'config.json'), JSON.stringify(obj));
const png = (nombre = 'ref.png') => { const r = join(HOME, nombre); writeFileSync(r, sim.pngLiso(8, 8, [10, 20, 30])); return r; };
const envios = () => sim.llamadasSimuladas().filter((l) => l.metodo === 'POST' && /generations$/.test(l.ruta));

test('saldo (gratis)', async () => {
  sim.reiniciarSimulado();
  sim.configurarSimulado({ saldo: 7.25 });
  assert.deepEqual(await am.saldo(), { dolares: 7.25, creditos: 73, usado: 0 });
});

test('imagen: envía, sondea, descarga y guarda en tareas.json', async () => {
  sim.reiniciarSimulado();
  const c = rapida();
  const cambios = [];
  c.on('cambio', (t) => cambios.push(t.estado));
  const t = await c.encolar({ modelo: 'nano-banana-pro', prompt: 'a mug on a desk', valores: { size: '9:16' }, proyecto: 'p1' });
  assert.equal(t.estado, 'en_cola');
  assert.ok(t.taskId.startsWith('task_sim_'));
  const fin = await c.esperar(t.id);
  assert.equal(fin.estado, 'hecha');
  assert.equal(fin.coste, 0.03);
  assert.equal(fin.archivos.length, 1);
  assert.ok(fin.archivos[0].startsWith(join(HOME, 'biblioteca', 'ia')));
  assert.ok(fin.archivos[0].endsWith('.png'));
  assert.deepEqual([...readFileSync(fin.archivos[0]).subarray(1, 4)], [0x50, 0x4e, 0x47]);
  assert.ok(cambios.includes('procesando') && cambios.includes('descargando'));
  const [envio] = envios();
  assert.deepEqual(envio.cuerpo, { model: 'gemini-3-pro-image-preview', prompt: 'a mug on a desk', size: '9:16', resolution: '2K' });
  await c.guardado();
  const guardado = JSON.parse(readFileSync(join(HOME, 'tareas.json'), 'utf8'));
  assert.equal(guardado.tareas.find((x) => x.id === t.id).estado, 'hecha');
  assert.equal(c.listar({ proyecto: 'p1' }).length, 1);
  await c.detener();
});

test('generar(): atajo que devuelve los archivos o lanza', async () => {
  sim.reiniciarSimulado();
  const c = rapida();
  const { archivos } = await c.generar({ modelo: 'seedream-5.5', prompt: 'a red bike' });
  assert.equal(archivos.length, 1);
  await assert.rejects(c.generar({ modelo: 'seedream-5.5', prompt: 'a red bike [fallar]' }), (e) => e.codigo === 'fallida');
  await c.detener();
});

test('tarea failed → fallida (no se cobra) y no se puede "reintentar" como si nada', async () => {
  sim.reiniciarSimulado();
  const c = rapida();
  const t = await c.encolar({ modelo: 'gpt-image', prompt: 'logo [fallar]' });
  const fin = await c.esperar(t.id);
  assert.equal(fin.estado, 'fallida');
  assert.equal(fin.error.codigo, 'fallida');
  assert.equal(fin.coste, 0);
  assert.throws(() => c.reintentar(t.id), (e) => e.codigo === 'parametros');
  await c.detener();
});

test('429 al enviar: reintenta (sin duplicar la tarea)', async () => {
  sim.reiniciarSimulado();
  sim.forzarRespuesta('/v1/images/generations', { status: 429, veces: 2 });
  const c = rapida();
  const fin = await c.esperar((await c.encolar({ modelo: 'nano-banana-pro', prompt: 'x' })).id);
  assert.equal(fin.estado, 'hecha');
  assert.equal(envios().length, 3);
  await c.detener();
});

test('500 al enviar: NO se reintenta (podría cobrarse dos veces)', async () => {
  sim.reiniciarSimulado();
  sim.forzarRespuesta('/v1/images/generations', { status: 500 });
  const c = rapida();
  await assert.rejects(c.encolar({ modelo: 'nano-banana-pro', prompt: 'x' }), (e) => e.codigo === 'servidor');
  assert.equal(envios().length, 1);
  assert.equal(c.listar()[0].estado, 'fallida');
  await c.detener();
});

test('429 y caídas de red mientras se sondea: sigue esperando y termina', async () => {
  sim.reiniciarSimulado();
  sim.forzarRespuesta('/v1/tasks/', { status: 429, veces: 2 });
  sim.forzarRespuesta('/v1/tasks/', { status: 502, veces: 1 });
  const c = rapida();
  const fin = await c.esperar((await c.encolar({ modelo: 'nano-banana-pro', prompt: 'x' })).id);
  assert.equal(fin.estado, 'hecha');
  await c.detener();
});

test('timeout: si tarda demasiado queda fallida con código "tiempo" (y conserva el task_id)', async () => {
  sim.reiniciarSimulado();
  const c = rapida({ tiempoMax: { imagen: 40, video: 40 } });
  const t = await c.encolar({ modelo: 'nano-banana-pro', prompt: 'x [colgar]' });
  const fin = await c.esperar(t.id);
  assert.equal(fin.estado, 'fallida');
  assert.equal(fin.error.codigo, 'tiempo');
  assert.ok(fin.taskId);
  const r = c.reintentar(t.id);
  assert.equal(r.estado, 'procesando');
  await c.detener();
});

test('moderación: código "contenido" y no se crea tarea en el proveedor', async () => {
  sim.reiniciarSimulado();
  const c = rapida();
  await assert.rejects(c.encolar({ modelo: 'nano-banana-pro', prompt: 'x [moderar]' }), (e) => e.codigo === 'contenido');
  await c.detener();
});

test('reanudación: se cierra el panel a mitad y otra cola retoma la tarea sin volver a enviarla', async () => {
  sim.reiniciarSimulado();
  sim.configurarSimulado({ pasos: 4 });
  const a = nueva({ intervalos: { imagen: 30, video: 30 }, esperaBaseMs: 1 });
  const t = await a.encolar({ modelo: 'seedance-2.5', prompt: 'a dog runs across a beach and jumps into the water', valores: { duration: 5, draft: true } });
  await a.detener(); // "se cierra el panel"
  assert.equal(a.obtener(t.id).estado, 'en_cola');

  const b = rapida();
  assert.equal(b.obtener(t.id).taskId, t.taskId, 'la cola nueva lee tareas.json');
  const retomadas = b.reanudar();
  assert.ok(retomadas.some((x) => x.id === t.id));
  const fin = await b.esperar(t.id);
  assert.equal(fin.estado, 'hecha');
  assert.ok(fin.archivos[0].endsWith('.mp4') && existsSync(fin.archivos[0]));
  assert.equal(envios().length, 1, 'no se ha vuelto a enviar (ni a pagar)');
  await b.detener();
});

test('reanudación: una tarea que se quedó "enviando" no se repite sola (podría estar cobrada)', async () => {
  sim.reiniciarSimulado();
  const ruta = join(HOME, 'tareas.json');
  const datos = JSON.parse(readFileSync(ruta, 'utf8'));
  datos.tareas.push({ id: 'x-enviando', estado: 'enviando', tipo: 'imagen', creada: Date.now(), archivos: [], urls: [] });
  writeFileSync(ruta, JSON.stringify(datos));
  const c = rapida();
  c.reanudar();
  assert.equal(c.obtener('x-enviando').error.codigo, 'incierta');
  assert.equal(envios().length, 0);
  await c.detener();
});

test('descarga: reintenta los 5xx; si el enlace caduca (404) queda fallida y "reintentar" la termina', async () => {
  sim.reiniciarSimulado();
  sim.forzarRespuesta('simulado.reelkit.invalid/archivo', { status: 503, veces: 2 });
  const c = rapida();
  let fin = await c.esperar((await c.encolar({ modelo: 'nano-banana-pro', prompt: 'x' })).id);
  assert.equal(fin.estado, 'hecha');

  sim.forzarRespuesta('simulado.reelkit.invalid/archivo', { status: 404 });
  const t = await c.encolar({ modelo: 'nano-banana-pro', prompt: 'y' });
  fin = await c.esperar(t.id);
  assert.equal(fin.estado, 'fallida');
  assert.equal(fin.error.codigo, 'no_encontrado');
  assert.ok(fin.urls.length && !fin.archivos.length);
  c.reintentar(t.id);
  fin = await c.esperar(t.id);
  assert.equal(fin.estado, 'hecha');
  assert.equal(envios().length, 2, 'reintentar solo descarga, no vuelve a generar');
  await c.detener();
});

test('descargar() suelto: reintentos y error final', async () => {
  sim.reiniciarSimulado();
  const destino = join(HOME, 'suelto');
  sim.forzarRespuesta('/archivo/a/0.png', { status: 500, veces: 1 });
  const ruta = await am.descargar('https://simulado.reelkit.invalid/archivo/a/0.png', destino, { esperaBaseMs: 1 });
  assert.equal(ruta, `${destino}.png`);
  sim.forzarRespuesta('/archivo/b/0.png', { status: 500, veces: 10 });
  await assert.rejects(am.descargar('https://simulado.reelkit.invalid/archivo/b/0.png', destino, { esperaBaseMs: 1, reintentos: 2 }), (e) => e.codigo === 'servidor');
});

test('límite de gasto: pide confirmación por encima del límite', async () => {
  sim.reiniciarSimulado();
  const c = rapida();
  const caro = { modelo: 'seedance-2.5', prompt: 'x', valores: { duration: 30, resolution: '1080p' } };
  assert.equal(c.presupuesto(caro).superaLimite, true);
  await assert.rejects(c.encolar(caro), (e) => e.codigo === 'coste_alto' && e.coste > 3);
  assert.equal(envios().length, 0);
  const t = await c.encolar({ ...caro, aceptarCoste: true });
  assert.equal((await c.esperar(t.id)).estado, 'hecha');
  await c.detener();
});

test('Seedance: borrador a 480p y final a 1080p desde el borrador (solo model + draft_task_id + resolution)', async () => {
  sim.reiniciarSimulado();
  const c = rapida();
  const b = await c.encolar({ modelo: 'seedance-2.5', prompt: 'a cat jumps', valores: { duration: 6, draft: true, resolution: '1080p' } });
  assert.equal(b.esBorrador, true);
  assert.equal(b.costeEstimado, catalogo.estimarCoste('seedance-2.5', { duration: 6, resolution: '480p' }));
  await assert.rejects(c.encolarDesdeBorrador(b.id), (e) => e.codigo === 'parametros', 'sin terminar no vale');
  await c.esperar(b.id);
  await assert.rejects(c.encolarDesdeBorrador(b.id, { resolution: '1080p' }), (e) => e.codigo === 'coste_alto', '6 s a 1080p ≈ 3,2 $: pide confirmación');
  const f = await c.encolarDesdeBorrador(b.id, { resolution: '1080p', aceptarCoste: true });
  assert.equal(f.borradorDe, b.id);
  const fin = await c.esperar(f.id);
  assert.equal(fin.estado, 'hecha');
  const [envioBorrador, envioFinal] = envios();
  assert.equal(envioBorrador.cuerpo.draft, true);
  assert.equal(envioBorrador.cuerpo.resolution, '480p');
  assert.deepEqual(envioFinal.cuerpo, { model: 'seedance-2.5', draft_task_id: b.taskId, resolution: '1080p' });
  await assert.rejects(c.encolarDesdeBorrador(f.id), (e) => e.codigo === 'parametros', 'un final no es un borrador');
  await c.detener();
});

test('MAGI-2: imágenes locales se suben y van todas como reference_image', async () => {
  sim.reiniciarSimulado();
  const c = rapida();
  const t = await c.encolar({ modelo: 'magi-2', prompt: 'she walks into the bar', valores: { duration: 4 }, referencias: { imagenes: [png('a.png'), png('b.png')] } });
  assert.deepEqual(t.referencias, { imagenes: ['a.png', 'b.png'] }, 'en tareas.json solo el nombre, no la ruta ni los datos');
  await c.esperar(t.id);
  const subidas = sim.llamadasSimuladas().filter((l) => l.ruta === '/v1/uploads/images');
  assert.equal(subidas.length, 1, 'mismo archivo (misma huella) → una sola subida');
  const [envio] = envios();
  assert.equal(envio.cuerpo.model, 'magi-2');
  assert.equal(envio.cuerpo.resolution, '1080p');
  assert.equal(envio.cuerpo.image_with_roles.length, 2);
  assert.ok(envio.cuerpo.image_with_roles.every((r) => r.role === 'reference_image'));
  assert.equal(envio.cuerpo.image_urls, undefined);
  await c.detener();
});

test('vídeos de referencia: con subidas desactivadas → error claro; con modo apimart → /uploads/videos', async () => {
  sim.reiniciarSimulado();
  const video = join(HOME, 'ref.mp4');
  writeFileSync(video, sim.mp4Simulado());
  const c = rapida();
  await assert.rejects(c.encolar({ modelo: 'seedance-2.5', prompt: 'x', referencias: { videos: [video] } }), (e) => e.codigo === 'subidas_desactivadas');
  assert.equal(envios().length, 0);
  config({ proveedores: { subidas: { modo: 'apimart' } } });
  const t = await c.encolar({ modelo: 'seedance-2.5', prompt: 'x', referencias: { videos: [video] } });
  assert.equal(sim.llamadasSimuladas().filter((l) => l.ruta === '/v1/uploads/videos').length, 1);
  assert.match(sim.llamadasSimuladas().find((l) => l.ruta === '/v1/uploads/videos').consulta, /retention_days=3/);
  assert.equal(envios()[0].cuerpo.video_urls.length, 1);
  await c.esperar(t.id);
  config({});
  await c.detener();
});

test('parámetros que el modelo no admite: error "parametros" sin llamar al proveedor', async () => {
  sim.reiniciarSimulado();
  const c = rapida();
  await assert.rejects(c.encolar({ modelo: 'magi-2', prompt: 'x', valores: { resolution: '720p' } }), (e) => e.codigo === 'parametros');
  await assert.rejects(c.encolar({ modelo: 'seedance-2.5', prompt: 'x', valores: { duration: 31 } }), (e) => e.codigo === 'parametros');
  await assert.rejects(c.encolar({ modelo: 'no-existe', prompt: 'x' }), (e) => e.codigo === 'parametros');
  await assert.rejects(c.encolar({ modelo: 'nano-banana-pro', prompt: '' }), (e) => e.codigo === 'parametros');
  assert.equal(envios().length, 0);
  await c.detener();
});

test('urlsDeResultado: url como texto o como lista', () => {
  assert.deepEqual(am.urlsDeResultado({ images: [{ url: ['https://a/1.png', 'https://a/2.png'] }, { url: 'https://a/3.png' }] }), ['https://a/1.png', 'https://a/2.png', 'https://a/3.png']);
  assert.deepEqual(am.urlsDeResultado({ videos: ['https://a/v.mp4'] }), ['https://a/v.mp4']);
  assert.deepEqual(am.urlsDeResultado(null), []);
});

test('respuesta REAL de /tasks (22/12/2026): url en lista, held → settled, coste real guardado', async () => {
  // Forma exacta vista con la API real (ids y URL cambiados).
  const real = { actual_time: 136, billing_status: 'settled', completed: 1797961850, cost: 0.38739, created: 1797961714, credits_cost: 3.8739, estimated_time: 300, id: 'task_X', progress: 100, result: { videos: [{ expires_at: 1798221050, url: ['https://cdn.example/video/abc-video_task_X.mp4'] }] }, status: 'completed', usage: { completion_tokens: 38739 } };
  assert.deepEqual(am.urlsDeResultado(real.result), ['https://cdn.example/video/abc-video_task_X.mp4']);
  // La cola guarda el coste real que devuelve APIMart, no el estimado.
  sim.reiniciarSimulado();
  const c = rapida();
  const t = await c.encolar({ modelo: 'seedance-2.5', prompt: 'steam rises', valores: { duration: 4, draft: true, generate_audio: false } });
  const fin = await c.esperar(t.id);
  assert.equal(fin.estado, 'hecha');
  assert.equal(fin.costeEstimado, 0.3843, 'precio de la página: 0,09608 $/s a 480p');
  assert.equal(typeof fin.coste, 'number');
  const consultas = sim.llamadasSimuladas().filter((l) => l.ruta.startsWith('/v1/tasks/'));
  assert.ok(consultas.length >= 2);
  await c.detener();
});

test('b-roll real: primer fotograma local → se sube, va como first_frame y size "adaptive" (cuerpo igual al de la prueba real)', async () => {
  sim.reiniciarSimulado();
  const c = rapida();
  const img = png('primer-fotograma.png');
  const t = await c.encolar({ modelo: 'seedance-2.5', prompt: 'Make a NEW shot', valores: { duration: 4, resolution: '720p', generate_audio: false, draft: true }, referencias: { primerFotograma: img } });
  await c.esperar(t.id);
  const [envio] = envios();
  assert.deepEqual(Object.keys(envio.cuerpo).sort(), ['draft', 'duration', 'generate_audio', 'image_with_roles', 'model', 'prompt', 'resolution', 'size', 'watermark']);
  assert.equal(envio.cuerpo.resolution, '480p', 'el borrador siempre va a 480p');
  assert.equal(envio.cuerpo.size, 'adaptive');
  assert.equal(envio.cuerpo.image_with_roles.length, 1);
  assert.equal(envio.cuerpo.image_with_roles[0].role, 'first_frame');
  assert.match(envio.cuerpo.image_with_roles[0].url, /^https:\/\//);
  await c.detener();
});

test('catálogo: los 5 modelos pedidos y sus precios aproximados', () => {
  const ids = catalogo.listarModelos().map((m) => m.id);
  for (const id of ['nano-banana-pro', 'seedream-5.5', 'gpt-image', 'seedance-2.5', 'magi-2']) assert.ok(ids.includes(id), id);
  assert.equal(catalogo.modelo('gemini-3-pro-image-preview').id, 'nano-banana-pro');
  assert.equal(catalogo.estimarCoste('magi-2', { duration: 10 }), 0.8);
  assert.equal(catalogo.estimarCoste('seedance-2.5', { duration: 10, resolution: '1080p' }), 5.346);
  assert.equal(catalogo.estimarCoste('gpt-image', { resolution: '2k' }), 0.015);
  assert.equal(catalogo.estimarCoste('seedream-5.5', { resolution: '2K' }), 0.028);
  assert.equal(catalogo.estimarCoste('nano-banana-pro', { resolution: '4K' }), 0.03);
  assert.equal(catalogo.estimarCoste('seedance-2.5', { duration: 10, resolution: '1080p', draft: true }), 0.9608, 'el borrador se cobra a 480p');
  assert.throws(() => catalogo.cuerpoDesdeBorrador('magi-2', 't'), /borrador/);
  const cuerpo = catalogo.construirCuerpo('seedance-2.5', { prompt: 'x', refs: { primerFotograma: 'https://a/f.png', imagenes: ['https://a/r.png'] } });
  assert.equal(cuerpo.size, 'adaptive');
  assert.deepEqual(cuerpo.image_with_roles.map((r) => r.role), ['first_frame', 'reference_image']);
});

test('la cola nunca guarda la clave en tareas.json', async () => {
  const secreta = ['sk', 'NO', 'REAL', 'abcdef123456'].join('-'); // falsa, montada por partes
  config({ claves: { apimart: secreta } });
  sim.reiniciarSimulado();
  const c = rapida();
  await c.esperar((await c.encolar({ modelo: 'nano-banana-pro', prompt: 'x' })).id);
  await c.guardado();
  assert.ok(!readFileSync(join(HOME, 'tareas.json'), 'utf8').includes(secreta));
  config({});
  await c.detener();
});
