// Hilo aparte (worker_threads) para la síntesis de sonido: es JavaScript puro y tarda; así no bloquea el panel.
// Es un archivo ESM de verdad (antes era código con `eval`, que según la versión de Node se trataba como módulo y
// fallaba con "require is not defined", y la música caía a la de reserva).
import { parentPort, workerData } from 'node:worker_threads';

try {
  const m = await import(workerData.url);
  parentPort.postMessage({ ok: await m[workerData.fn](workerData.arg) });
} catch (e) {
  parentPort.postMessage({ error: String((e && e.message) || e) });
}
