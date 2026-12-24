// Proveedores de IA OPCIONALES de ReelKit. Todo funciona sin ellos.
// Importa desde aquí: import { generarSfxIA, encolar, listarRecetas } from '../proveedores/index.mjs'

export { esSimulado, hayClave, ErrorProveedor } from './comun.mjs';
export {
  generarSfxIA, generarSfxIADetalle, estimarCoste as estimarCosteSfx, AVISO_LICENCIA as AVISO_LICENCIA_ELEVENLABS,
  ATRIBUCION as ATRIBUCION_ELEVENLABS, textosLicencia as textosLicenciaElevenlabs, MODELOS_SFX, carpetaCache as carpetaCacheSfx,
} from './elevenlabs.mjs';
export {
  saldo, encolar, generar, encolarDesdeBorrador, esperarTarea, obtenerTarea, listarTareas, reanudarTareas, reintentarTarea,
  olvidarTarea, presupuesto, alCambiar, descargar, consultarTarea, cola, ColaApimart, ESTADOS_ACTIVOS,
} from './apimart.mjs';
export { listarModelos, modelo as modeloDelCatalogo, estimarCoste as estimarCosteModelo } from './catalogo.mjs';
export { subirArchivo, estadoSubidas } from './subidas.mjs';
export { listarRecetas, obtenerReceta, construirReceta } from './recetas/index.mjs';
export { revisarACiegas, compararRasgos } from './revision.mjs';

import { hayClave, esSimulado } from './comun.mjs';
import { estadoSubidas } from './subidas.mjs';

/** Resumen para el panel y el doctor: qué hay disponible (sin llamar a nadie ni enseñar claves). idioma: 'es' | 'en'. */
export function estadoProveedores(idioma = 'es') {
  return {
    simulado: esSimulado(),
    elevenlabs: { configurado: hayClave('elevenlabs') },
    apimart: { configurado: hayClave('apimart') },
    subidas: estadoSubidas(idioma),
  };
}
