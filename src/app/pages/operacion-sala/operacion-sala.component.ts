import { aNumeroDesdeNormMonto, aplicarMontoBlurEnCampo, aplicarMontoInputEnCampo, extraerNumericaEditableMonto } from 'src/app/shared/utils/monto-input-formato.util';
import { Component, OnDestroy, OnInit } from '@angular/core';
import Swal from 'sweetalert2';
import { DashboardSala, OperacionSalaService } from 'src/app/shared/services/operacion-sala.service';
import { RolAccesoService } from 'src/app/shared/services/rol-acceso.service';
import { mensajeError } from 'src/app/shared/utils/api-error';

/** Dashboard de sala (GET /dashboard/sala) y cierre manual de sesiones (ESPECIFICACION_FRONT §10). */
@Component({
  selector: 'app-operacion-sala',
  templateUrl: './operacion-sala.component.html',
  styleUrls: ['../dashboards/default/default.component.scss', './operacion-sala.component.scss'],
})
export class OperacionSalaComponent implements OnInit, OnDestroy {
  data: DashboardSala | null = null;
  cargando = false;
  error: string | null = null;
  actualizado: Date | null = null;
  private timer: any;

  constructor(private api: OperacionSalaService, public rolAcceso: RolAccesoService) { }

  get puedeCerrar(): boolean { return this.rolAcceso.puede('cierreManualSesion'); }

  ngOnInit(): void {
    if (!this.rolAcceso.validar('verDashboardSala')) return;
    this.cargar();
    this.timer = setInterval(() => this.cargar(true), 60000);
  }

  ngOnDestroy(): void { clearInterval(this.timer); }

  cargar(silencioso = false): void {
    if (!silencioso) this.cargando = true;
    this.api.obtenerDashboardSala().subscribe({
      next: (r: any) => { this.data = r?.data ?? r; this.error = null; this.cargando = false; this.actualizado = new Date(); },
      error: (e) => { this.error = mensajeError(e, 'No se pudo cargar el tablero de sala.'); this.cargando = false; },
    });
  }

  /** Los montos vienen en centavos. */
  pesos(c: number | null | undefined): string {
    return ((Number(c) || 0) / 100).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
  }

  get totalOperando(): number {
    const d = this.data;
    return d ? (d.efectivoEnCajasCentavos || 0) + (d.efectivoEnTesoreriaCentavos || 0) + (d.retenidoEnMaquinasCentavos || 0) : 0;
  }

  /** Porcentaje de un monto sobre el total en operación. */
  pct(centavos: number | null | undefined): number {
    const tot = this.totalOperando;
    return tot > 0 ? Math.min(100, ((centavos || 0) / tot) * 100) : 0;
  }

  /** Dona con el reparto del dinero: cajas, bóveda y máquinas. */
  get dona(): string {
    const d: any = this.data;
    const tot = this.totalOperando;
    if (!d || tot <= 0) return 'conic-gradient(rgba(255,255,255,.1) 0 360deg)';
    const a = ((d.efectivoEnCajasCentavos || 0) / tot) * 360;
    const b = a + ((d.efectivoEnTesoreriaCentavos || 0) / tot) * 360;
    return 'conic-gradient(#ff1a5b 0 ' + a + 'deg, #f5b301 ' + a + 'deg ' + b + 'deg, #6a8cff ' + b + 'deg 360deg)';
  }

  get descuadres(): number {
    const d = this.data;
    if (!d) return 0;
    return (d.turnosAbiertos || []).filter((t) => !t.cuadra).length + (d.tesorerias || []).filter((t) => !t.cuadra).length;
  }

  cierreManual(s: any): void {
    if (!this.rolAcceso.validar('cierreManualSesion')) return;
    Swal.fire({
      title: `Cierre Manual · ${s.maquina || 'Máquina #' + s.idMaquina}`,
      html: `
        <p style="color:#ccc;font-size:14px">Sesión #${s.idSesion} · ${s.estado}. Captura el crédito que verificaste físicamente en la máquina.</p>
        <input id="cmMonto" class="swal2-input" type="text" inputmode="decimal" autocomplete="off" placeholder="Monto retirado ($0.00)">
        <textarea id="cmMotivo" class="swal2-textarea" maxlength="500" placeholder="Motivo del cierre"></textarea>`,
      background: '#0d121d', confirmButtonColor: '#e40041', showCancelButton: true,
      confirmButtonText: 'Cerrar Sesión', cancelButtonText: 'Cancelar', showLoaderOnConfirm: true,
      didOpen: () => {
        const cm = document.getElementById('cmMonto') as HTMLInputElement | null;
        cm?.addEventListener('input', () => aplicarMontoInputEnCampo(cm, null));
        cm?.addEventListener('blur', () => aplicarMontoBlurEnCampo(cm, null));
      },
      preConfirm: () => {
        const monto = aNumeroDesdeNormMonto(extraerNumericaEditableMonto((document.getElementById('cmMonto') as HTMLInputElement).value)) ?? NaN;
        const motivo = (document.getElementById('cmMotivo') as HTMLTextAreaElement).value.trim();
        if (!(monto >= 0) || !/^\d+(\.\d{1,2})?$/.test(String(monto)) || motivo.length < 5) {
          Swal.showValidationMessage('Captura un monto válido (2 decimales) y un motivo de al menos 5 caracteres.');
          return false;
        }
        return new Promise((resolve) => {
          this.api.cierreManualSesion(Number(s.idSesion), { motivo, montoRetiradoCentavos: Math.round(monto * 100) }).subscribe({
            next: () => resolve(true),
            error: (e) => { Swal.showValidationMessage(mensajeError(e, 'No se pudo cerrar la sesión.')); resolve(false); },
          });
        });
      },
    }).then((r) => {
      if (r.isConfirmed && r.value) {
        Swal.fire({ title: '¡Sesión Cerrada!', icon: 'success', background: '#0d121d', confirmButtonColor: '#3085d6' });
        this.cargar(true);
      }
    });
  }
}
