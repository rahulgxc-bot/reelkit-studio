// URL base de APIMart. Se puede cambiar en config.json → proveedores.apimart.base (p. ej. un endpoint compatible).
// En modo simulado se usa siempre la oficial (el simulador la intercepta).
import { ajustes, esSimulado } from './comun.mjs';

export const BASE_APIMART = 'https://api.apimart.ai/v1';

export function baseApimart() {
  if (esSimulado()) return BASE_APIMART;
  const b = ajustes('apimart').base;
  return typeof b === 'string' && /^https:\/\//.test(b) ? b.replace(/\/+$/, '') : BASE_APIMART;
}
