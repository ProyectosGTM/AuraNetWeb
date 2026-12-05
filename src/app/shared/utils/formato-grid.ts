/**
 * Textos para columnas de DevExtreme (`customizeText`). Solo cambian lo que se ve:
 * el dato de la fila, el orden y los filtros siguen trabajando con el número original.
 */
type Celda = { value?: unknown };

const SIN_DATO = 'Sin registro';

function vacio(v: unknown): boolean {
  return v === null || v === undefined || v === '' || !Number.isFinite(Number(v));
}

function numero(v: unknown, decimales = 2): string {
  return Number(v).toLocaleString('es-MX', { maximumFractionDigits: decimales });
}

/** "1 nivel", "3 niveles". */
export function textoConUnidad(singular: string, plural: string) {
  return (c: Celda): string => (vacio(c.value) ? SIN_DATO : `${numero(c.value)} ${Number(c.value) === 1 ? singular : plural}`);
}

/** "120 m²". */
export function textoUnidadFija(unidad: string) {
  return (c: Celda): string => (vacio(c.value) ? SIN_DATO : `${numero(c.value)} ${unidad}`);
}

/** "$11,450.00" en pesos mexicanos. */
export const textoMonedaMx = (c: Celda): string =>
  vacio(c.value) ? SIN_DATO : Number(c.value).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });

/** "92.5%". */
export const textoPorcentaje = (c: Celda): string => (vacio(c.value) ? SIN_DATO : `${numero(c.value)}%`);
