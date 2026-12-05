/**
 * Contraseña temporal recién usada en el login, solo en memoria (nunca en storage).
 * La pantalla "Cambia tu Contraseña" la lee para no volver a pedirla y la borra al guardar o salir.
 * Si la página se recarga se pierde y la pantalla vuelve a pedirla.
 */
let temporal: string | null = null;

export function guardarContrasenaTemporal(valor: string | null | undefined): void {
  temporal = valor ? String(valor) : null;
}

export function tomarContrasenaTemporal(): string | null {
  return temporal;
}

export function borrarContrasenaTemporal(): void {
  temporal = null;
}
