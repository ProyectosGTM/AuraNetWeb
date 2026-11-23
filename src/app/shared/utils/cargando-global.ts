import Swal, { SweetAlertOptions, SweetAlertResult } from 'sweetalert2';

/**
 * Cargando global para guardar, activar o desactivar.
 * Flujo homologado: se muestra el cargando, se espera al menos 1 segundo,
 * se oculta (con su animación) y después aparece la alerta.
 * El <app-cargando> que lo dibuja vive en app.component.
 */
export class CargandoGlobal {
  static visible = false;
  static texto = 'Guardando';
  private static desde = 0;
  /** La app registra aquí cómo redibujarse (no depende de la detección automática). */
  static alCambiar: (() => void) | null = null;

  static mostrar(texto = 'Guardando'): void {
    CargandoGlobal.texto = texto;
    CargandoGlobal.visible = true;
    CargandoGlobal.desde = Date.now();
    CargandoGlobal.alCambiar?.();
  }

  /** Espera a que el cargando cumpla 1 segundo, lo oculta y espera su salida. */
  static async terminar(minimo = 1000): Promise<void> {
    if (!CargandoGlobal.visible) return;
    const falta = minimo - (Date.now() - CargandoGlobal.desde);
    if (falta > 0) await new Promise(r => setTimeout(r, falta));
    CargandoGlobal.visible = false;
    CargandoGlobal.alCambiar?.();
    await new Promise(r => setTimeout(r, 550));
  }
}

/** Muestra una alerta después de cerrar el cargando global (si estaba visible). */
export async function alertaTrasCargando(opciones: SweetAlertOptions): Promise<SweetAlertResult> {
  await CargandoGlobal.terminar();
  return Swal.fire(opciones);
}
