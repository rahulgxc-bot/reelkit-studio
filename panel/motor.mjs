// Elige el motor: el real (motor/index.mjs) o el stub si REELKIT_STUB=1,
// si el motor no existe o si le falta alguna función del contrato.
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');

export const FUNCIONES = [
  'doctor', 'crearProyecto', 'procesar', 'elegirEstilo', 'aplicarOrden', 'deshacer', 'rehacer',
  'previsualizar', 'render', 'transcribirFragmento', 'listarProyectos', 'leerProyecto',
];

export async function cargarMotor() {
  const ruta = join(RAIZ, 'motor', 'index.mjs');
  let faltan = [];
  let motivo = null;
  if (process.env.REELKIT_STUB === '1') motivo = 'REELKIT_STUB=1';
  else if (!existsSync(ruta)) motivo = 'motor/index.mjs no existe todavía';
  else {
    try {
      const real = await import(pathToFileURL(ruta).href);
      faltan = FUNCIONES.filter((f) => typeof real[f] !== 'function');
      if (!faltan.length) return { motor: real, stub: false, faltan: [], motivo: null };
      motivo = `al motor le faltan: ${faltan.join(', ')}`;
    } catch (e) {
      motivo = `no se pudo cargar motor/index.mjs: ${e.message}`;
    }
  }
  const stub = await import('./stub-motor.mjs');
  return { motor: stub, stub: true, faltan, motivo };
}

// Lista de escenas para el intérprete, si el módulo de escenas ya existe.
export async function cargarEscenas() {
  const ruta = join(RAIZ, 'escenas', 'registro.mjs');
  if (!existsSync(ruta)) return null;
  try {
    const m = await import(pathToFileURL(ruta).href);
    const lista = await m.listarEscenas?.();
    return Array.isArray(lista) ? lista.map((e) => e.id).filter(Boolean) : null;
  } catch { return null; }
}
