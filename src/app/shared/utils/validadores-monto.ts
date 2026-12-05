import { AbstractControl, ValidationErrors } from '@angular/forms';

/** Montos en pesos con 2 decimales como máximo (ESPECIFICACION_FRONT §6). Un monto con más decimales responde 400. */
export function dosDecimales(c: AbstractControl): ValidationErrors | null {
  const v = c.value;
  if (v === null || v === undefined || v === '') return null;
  return /^\d+(\.\d{1,2})?$/.test(String(v).trim()) ? null : { decimales: true };
}
