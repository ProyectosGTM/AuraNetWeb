import { descargarCodigosRespaldo } from 'src/app/shared/utils/descargar-codigos';
import { alertaTrasCargando, CargandoGlobal } from 'src/app/shared/utils/cargando-global';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import Swal from 'sweetalert2';
import { SegundoFactorService } from 'src/app/shared/services/segundo-factor.service';
import { codigoError, mensajeError } from 'src/app/shared/utils/api-error';
import { AuthenticationService } from 'src/app/core/services/auth.service';

/**
 * Alta obligatoria del segundo factor (ESPECIFICACION_FRONT §13.2).
 * 1) POST /segundo-factor/alta → QR de `uri` + `secreto` manual.
 * 2) POST /segundo-factor/activar { codigo } → 10 códigos de respaldo que se muestran UNA sola vez.
 */
@Component({
  selector: 'app-segundo-factor',
  templateUrl: './segundo-factor.component.html',
  styleUrls: ['./segundo-factor.component.scss'],
})
export class SegundoFactorComponent implements OnInit, OnDestroy {
  paso: 'cargando' | 'escanear' | 'respaldo' | 'error' | 'activo' = 'cargando';
  /** Asistente: primero escanear, luego confirmar con el código. */
  subpaso: 'qr' | 'codigo' = 'qr';
  /** Mostrar la clave manual solo si el usuario la pide. */
  verClave = false;
  /** Para resaltar la casilla activa del código. */
  otpFoco = false;
  uri = '';
  secreto = '';
  emisor = '';
  codigo = '';
  activando = false;
  error: string | null = null;
  codigosRespaldo: string[] = [];
  copiado = false;
  confirmoGuardado = false;
  descargado = false;

  constructor(private sf: SegundoFactorService, private router: Router, private auth: AuthenticationService) { }

  ngOnDestroy(): void {
    document.body.classList.remove('authentication-bg');
  }

  ngOnInit(): void {
    document.body.classList.add('authentication-bg');
    this.iniciar();
  }

  iniciar(): void {
    this.paso = 'cargando';
    this.sf.alta().subscribe({
      next: (r: any) => {
        const d = r?.data ?? r;
        this.uri = d?.uri ?? '';
        this.secreto = d?.secreto ?? '';
        this.emisor = d?.emisor ?? 'AuraNet';
        this.paso = 'escanear';
        this.subpaso = 'qr';
      },
      error: (e) => {
        this.error = mensajeError(e, 'No se pudo iniciar el alta del segundo factor.');
        // Si ya está activo, reintentar no sirve: se ofrece continuar
        this.paso = this.yaActivo(e, this.error) ? 'activo' : 'error';
      },
    });
  }

  /** La API responde que el segundo factor ya está activo (código o mensaje equivalente). */
  private yaActivo(e: any, mensaje: string | null): boolean {
    const cod = (codigoError(e) || '').toUpperCase();
    return cod.includes('ACTIVO') || cod.includes('YA_CONFIGURADO') || /ya est[aá] activ/i.test(mensaje || '');
  }

  irAlSistema(): void {
    this.router.navigate(['/dashboard']);
  }

  async volverAlLogin(): Promise<void> {
    await this.auth.logout();
    this.router.navigate(['/login']);
  }

  get secretoAgrupado(): string {
    return (this.secreto || '').replace(/(.{4})/g, '$1 ').trim();
  }

  get codigoValido(): boolean {
    return /^\d{6}$/.test((this.codigo || '').trim());
  }

  activar(): void {
    if (!this.codigoValido || this.activando) return;
    this.activando = true;
    this.error = null;
    CargandoGlobal.mostrar('Activando Segundo Factor');
    this.sf.activar(this.codigo.trim()).subscribe({
      next: async (r: any) => {
            await CargandoGlobal.terminar();
        this.activando = false;
        this.codigosRespaldo = (r?.data ?? r)?.codigosRespaldo ?? [];
        this.codigo = '';
        this.paso = 'respaldo';
      },
      error: async (e) => {
            await CargandoGlobal.terminar();
        this.activando = false;
        this.codigo = '';
        this.error = mensajeError(e, 'Código incorrecto. Revisa la hora de tu teléfono e intenta con el siguiente código.');
      },
    });
  }

  copiar(texto: string): void {
    navigator.clipboard?.writeText(texto).then(() => {
      this.copiado = true;
      setTimeout(() => (this.copiado = false), 1800);
    });
  }

  copiarCodigos(): void {
    this.copiar(this.codigosRespaldo.join('\n'));
  }

  descargarCodigos(): void {
    const u: any = this.auth.getUser?.();
    descargarCodigosRespaldo(this.codigosRespaldo, u?.userName ?? u?.correo ?? null);
    this.descargado = true;
    setTimeout(() => (this.descargado = false), 1800);
  }

  continuar(): void {
    this.codigosRespaldo = [];
    Swal.fire({ background: '#0d121d', icon: 'success', title: '¡Segundo Factor Activo!', text: 'Tu cuenta quedó protegida.', confirmButtonText: 'Entrar' });
    this.router.navigate(['/dashboard']);
  }
}
