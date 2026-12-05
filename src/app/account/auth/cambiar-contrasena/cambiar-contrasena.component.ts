import { borrarContrasenaTemporal, tomarContrasenaTemporal } from 'src/app/shared/utils/contrasena-temporal';
import { alertaTrasCargando, CargandoGlobal } from 'src/app/shared/utils/cargando-global';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import Swal from 'sweetalert2';
import { AuthenticationService } from 'src/app/core/services/auth.service';
import { UsuariosService } from 'src/app/shared/services/usuario.service';
import { mensajeError } from 'src/app/shared/utils/api-error';

/**
 * Cambio de contraseña con la sesión normal (ESPECIFICACION_FRONT §7).
 * Se usa cuando el login responde `debeCambiarPassword: true` (contraseña temporal) y desde el perfil.
 * `passwordActual` es obligatorio; la nueva tiene al menos 6 caracteres.
 */
@Component({
  selector: 'app-cambiar-contrasena',
  templateUrl: './cambiar-contrasena.component.html',
  styleUrls: ['../segundo-factor/segundo-factor.component.scss', './cambiar-contrasena.component.scss'],
})
export class CambiarContrasenaComponent implements OnInit, OnDestroy {
  passwordActual = '';
  password = '';
  confirmar = '';
  verA = false;
  focoNueva = false;
  /** true: la actual viene del login y no se pide en pantalla. */
  actualDeLogin = false;
  verN = false;
  verC = false;

  guardando = false;
  error: string | null = null;

  constructor(private usuarios: UsuariosService, private auth: AuthenticationService, private router: Router) { }

  ngOnDestroy(): void {
    document.body.classList.remove('authentication-bg');
  }

  ngOnInit(): void {
    document.body.classList.add('authentication-bg');
    const temporal = tomarContrasenaTemporal();
    if (temporal) { this.passwordActual = temporal; this.actualDeLogin = true; }
  }

  /** Mismas reglas que en Usuarios. */
  pwdReglas = [
    { texto: 'Mayúscula y minúscula', icono: 'fa-font', ok: false },
    { texto: 'Un caracter especial (#?!&)', icono: 'fa-hashtag', ok: false },
    { texto: 'Un número', icono: 'fa-sort-numeric-down', ok: false },
    { texto: 'Más de 6 y menos de 16 caracteres', icono: 'fa-ruler-horizontal', ok: false },
  ];
  trackRegla = (i: number) => i;

  get pwdNivel(): number {
    const v = String(this.password || '');
    const oks = [/[A-Z]/.test(v) && /[a-z]/.test(v), /[^a-zA-Z0-9]/.test(v), /\d/.test(v), v.length > 6 && v.length < 16];
    oks.forEach((ok, i) => (this.pwdReglas[i].ok = ok));
    return oks.filter(Boolean).length;
  }

  get pwdAllOk(): boolean {
    return this.pwdNivel === this.pwdReglas.length;
  }

  get pwdHintText(): string {
    return this.pwdAllOk ? '¡Contraseña segura!' : 'Tu contraseña debe tener:';
  }

  get valido(): boolean {
    return !!this.passwordActual && this.pwdAllOk && this.password === this.confirmar && this.password !== this.passwordActual;
  }

  guardar(): void {
    if (!this.valido || this.guardando) return;
    const user: any = this.auth.getUser();
    const userName = user?.userName ?? user?.correo ?? user?.email ?? '';
    this.guardando = true;
    this.error = null;
    CargandoGlobal.mostrar('Guardando Contraseña');
    this.usuarios.cambiarContrasenaSesion({ userName, password: this.password, passwordActual: this.passwordActual }).subscribe({
      next: async () => {
            await CargandoGlobal.terminar();
        this.guardando = false;
        this.passwordActual = this.password = this.confirmar = '';
        this.actualDeLogin = false;
        borrarContrasenaTemporal();
        const u: any = this.auth.getUser();
        if (u) { u.debeCambiarPassword = false; sessionStorage.setItem('user', JSON.stringify(u)); }
        alertaTrasCargando({ background: '#0d121d', icon: 'success', title: '¡Contraseña Actualizada!', text: 'Ya puedes usar el sistema.', confirmButtonText: 'Continuar' });
        this.router.navigate([u?.debeConfigurarSegundoFactor ? '/account/segundo-factor' : '/dashboard']);
      },
      error: async (e) => {
            await CargandoGlobal.terminar();
        this.guardando = false;
        this.error = mensajeError(e, 'No se pudo cambiar la contraseña.');
        await alertaTrasCargando({ background: '#0d121d', icon: 'error', title: '¡Ops!', text: this.error, confirmButtonText: 'Confirmar' });
      },
    });
  }

  salir(): void {
    borrarContrasenaTemporal();
    this.auth.cleanSession();
    this.router.navigate(['/account/login']);
  }
}
