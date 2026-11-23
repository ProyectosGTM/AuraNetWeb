import { alertaTrasCargando, CargandoGlobal } from 'src/app/shared/utils/cargando-global';
import { AccionesSeguridadService } from 'src/app/shared/services/acciones-seguridad.service';
import { Component, OnInit, HostListener } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { fadeInRightAnimation } from 'src/app/core/fade-in-right.animation';
import { slideDownFadeAnimation } from 'src/app/core/slide-down-fade.animation';
import { animate, group, query, style, transition, trigger } from '@angular/animations';
import { AuthenticationService } from 'src/app/core/services/auth.service';
import { UsuariosService } from 'src/app/shared/services/usuario.service';
import Swal from 'sweetalert2';
import { RolAccesoService } from 'src/app/shared/services/rol-acceso.service';
import { EstadoSegundoFactor, SegundoFactorService } from 'src/app/shared/services/segundo-factor.service';

@Component({
  selector: 'app-profile',
  templateUrl: './profile.component.html',
  styleUrls: ['./profile.component.scss'],
  animations: [
    fadeInRightAnimation,
    slideDownFadeAnimation,
    // Modal de contraseña: fondo que se desvanece y tarjeta con resorte suave (solo opacity/transform)
    trigger('cpModal', [
      transition(':enter', [
        style({ opacity: 0 }),
        query('.cp', style({ opacity: 0, transform: 'translateY(24px) scale(.94)' })),
        query('.cp-lado > :not(.cp-palo), .cp-form > *', style({ opacity: 0, transform: 'translateY(10px)' })),
        group([
          animate('260ms ease-out', style({ opacity: 1 })),
          query('.cp', animate('520ms 40ms cubic-bezier(.16, 1, .3, 1)', style({ opacity: 1, transform: 'none' }))),
          query('.cp-lado > :not(.cp-palo), .cp-form > *', [
            animate('420ms 160ms cubic-bezier(.16, 1, .3, 1)', style({ opacity: 1, transform: 'none' })),
          ]),
        ]),
      ]),
      transition(':leave', [
        group([
          query('.cp', animate('240ms cubic-bezier(.4, 0, 1, 1)', style({ opacity: 0, transform: 'translateY(14px) scale(.96)' }))),
          animate('280ms 60ms ease-in', style({ opacity: 0 })),
        ]),
      ]),
    ]),
  ],
})
export class ProfileComponent implements OnInit {

  user: any = null;
  nombreCompleto = '';
  nombreClienteCompleto = '';
  ultimoLoginFormateado = '';
  fechaCreacionFormateada = '';

  mostrarPanelContrasena = false;
  passwordForm: FormGroup;
  cambiandoContrasena = false;
  showCurrentPassword = false;
  showNewPassword = false;
  showConfirmPassword = false;

  /** Lleva a la pantalla de alta del segundo factor (§13.2). */
  irAltaSegundoFactor = () => this.router.navigate(['/account/segundo-factor']);

  constructor(public seg: AccionesSeguridadService, 
    private authService: AuthenticationService,
    private usuarioService: UsuariosService,
    private router: Router,
    private fb: FormBuilder,
    private rolAcceso: RolAccesoService,
    private segundoFactor: SegundoFactorService
  ) {
    this.passwordForm = this.fb.group({
      contraseñaActual: ['', [Validators.required, Validators.minLength(6)]],
      nuevaContrasena: ['', [Validators.required, Validators.minLength(6)]],
      confirmarContrasena: ['', [Validators.required]]
    }, { validators: this.passwordsMatchValidator });
  }

  passwordsMatchValidator(formGroup: FormGroup) {
    const nueva = formGroup.get('nuevaContrasena')?.value;
    const confirmar = formGroup.get('confirmarContrasena')?.value;
    return nueva === confirmar ? null : { passwordMismatch: true };
  }

  fotoError = false;
  /** null = consultando. */
  sf: EstadoSegundoFactor | null = null;

  ngOnInit(): void {
    this.cargarPerfil();
    this.segundoFactor.estado().subscribe({
      next: (r: any) => (this.sf = r?.data ?? r),
      error: () => (this.sf = { activo: false, obligatorio: false, debeConfigurar: false, codigosRespaldoRestantes: 0, desde: null }),
    });
  }

  get rolNombre(): string {
    return this.rolAcceso.obtenerEtiquetaRol(this.user?.rol) || 'Usuario';
  }

  get iniciales(): string {
    return (this.nombreCompleto || 'U').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  }

  /** Contraseña (50) + segundo factor (40) + códigos de respaldo suficientes (10). */
  get nivelSeguridad(): number {
    let n = 50;
    if (this.sf?.activo) n += 40;
    if (this.sf?.activo && (this.sf.codigosRespaldoRestantes ?? 0) > 2) n += 10;
    return n;
  }

  /** Requisitos que se iluminan al escribir la nueva contraseña. */
  get reglasContrasena(): { texto: string; ok: boolean }[] {
    const v: string = this.passwordForm.get('nuevaContrasena')?.value || '';
    const c: string = this.passwordForm.get('confirmarContrasena')?.value || '';
    return [
      { texto: 'Al menos 6 caracteres', ok: v.length >= 6 },
      { texto: 'Al menos una letra', ok: /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(v) },
      { texto: 'Al menos un número', ok: /\d/.test(v) },
      { texto: 'Un símbolo: @ $ ! % * ? & .', ok: /[@$!%*?&.]/.test(v) },
      { texto: 'Confirmación igual', ok: !!v && v === c },
    ];
  }

  @HostListener('document:keydown.escape')
  cerrarConEsc(): void {
    if (this.mostrarPanelContrasena && !this.cambiandoContrasena) this.togglePanelContrasena();
  }

  /** 0 a 4 según largo, mayúsculas, números y símbolos. */
  get fuerza(): number {
    const v: string = this.passwordForm.get('nuevaContrasena')?.value || '';
    if (!v) return 0;
    return [v.length >= 8, /[A-Z]/.test(v) && /[a-z]/.test(v), /\d/.test(v), /[^A-Za-z0-9]/.test(v)].filter(Boolean).length || 1;
  }

  private cargarPerfil(): void {
    try {
      this.user = this.authService.getUser();
      if (!this.user) {
        this.router.navigate(['/login']);
        return;
      }

      const partes = [
        this.user.nombre,
        this.user.apellidoPaterno,
        this.user.apellidoMaterno && this.user.apellidoMaterno !== 'null' ? this.user.apellidoMaterno : null
      ].filter(Boolean);
      this.nombreCompleto = partes.join(' ') || 'Usuario';

      const partesCliente = [
        this.user.nombreCliente,
        this.user.apellidoPaternoCliente,
        this.user.apellidoMaternoCliente && this.user.apellidoMaternoCliente !== 'null' ? this.user.apellidoMaternoCliente : null
      ].filter(Boolean);
      this.nombreClienteCompleto = partesCliente.join(' ') || '—';

      this.ultimoLoginFormateado = this.formatearFecha(this.user.ultimoLogin);
      this.fechaCreacionFormateada = this.formatearFecha(this.user.fechaCreacion);
    } catch {
      this.router.navigate(['/login']);
    }
  }

  private formatearFecha(fecha: any): string {
    if (!fecha) return '—';
    try {
      const d = new Date(fecha);
      return isNaN(d.getTime()) ? '—' : d.toLocaleString('es-MX', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return '—';
    }
  }

  get fotoPerfilUrl(): string {
    return this.user?.fotoPerfil || this.user?.imagenPerfil || null;
  }

  togglePanelContrasena(): void {
    this.mostrarPanelContrasena = !this.mostrarPanelContrasena;
    if (!this.mostrarPanelContrasena) {
      this.passwordForm.reset();
    }
  }

  guardarContrasena(): void {
    if (this.passwordForm.invalid || this.reglasContrasena.some((x) => !x.ok)) {
      this.passwordForm.markAllAsTouched();
      const msg = this.passwordForm.hasError('passwordMismatch')
        ? 'La nueva contraseña y la confirmación no coinciden.'
        : 'La nueva contraseña debe cumplir todos los requisitos de la lista.';
      Swal.fire({
        title: 'Revisa los Datos',
        text: msg,
        icon: 'warning',
        background: '#0d121d',
        confirmButtonColor: '#e40041'
      });
      return;
    }

    this.cambiandoContrasena = true;
    CargandoGlobal.mostrar('Actualizando Contraseña');
    const payload = {
      // Nombres que espera la API (usuarios/actualizar/contrasena)
      passwordActual: this.passwordForm.get('contraseñaActual')?.value,
      passwordNueva: this.passwordForm.get('nuevaContrasena')?.value,
      passwordNuevaConfirmacion: this.passwordForm.get('confirmarContrasena')?.value
    };

    this.usuarioService.actualizarContrasena(Number(this.user.id), payload).subscribe({
      next: () => {
        alertaTrasCargando({
          title: '¡Contraseña Actualizada!',
          text: 'Tu contraseña ha sido cambiada correctamente.',
          icon: 'success',
          background: '#0d121d',
          confirmButtonColor: '#e40041',
          confirmButtonText: 'Confirmar'
        });
        this.passwordForm.reset();
        this.mostrarPanelContrasena = false;
      },
      error: (err) => {
        const mensaje = err?.error?.message || err?.error || 'No se pudo actualizar la contraseña. Verifica que la contraseña actual sea correcta.';
        alertaTrasCargando({
          title: '¡Ops!',
          text: mensaje,
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#e40041',
          confirmButtonText: 'Confirmar'
        });
        this.cambiandoContrasena = false;
      },
      complete: () => {
        this.cambiandoContrasena = false;
      }
    });
  }

}
