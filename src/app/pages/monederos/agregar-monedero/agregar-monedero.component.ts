import { PreviewSection } from 'src/app/shared/ui/form-preview/form-preview.component';
import { alertaTrasCargando, CargandoGlobal } from 'src/app/shared/utils/cargando-global';
import { mensajeError } from 'src/app/shared/utils/api-error';
import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { fadeInRightAnimation } from 'src/app/core/fade-in-right.animation';
import { MonederosServices } from 'src/app/shared/services/monederos.service';
import { forkJoin } from 'rxjs';
import Swal from 'sweetalert2';

type SelectItem = { id: number; text: string };

@Component({
  selector: 'app-agregar-monedero',
  templateUrl: './agregar-monedero.component.html',
  styleUrl: './agregar-monedero.component.scss',
  animations: [fadeInRightAnimation],
})
export class AgregarMonederoComponent implements OnInit {
  public submitButton: string = 'Guardar';
  public loading: boolean = false;
  public idMonedero: number;
  public title = 'Agregar Monedero';
  public listaAfiliados: any[] = [];
  public listaEstatusMonedero: SelectItem[] = [];
  public listaEsPrincipal: SelectItem[] = [
    { id: 0, text: 'No' },
    { id: 1, text: 'Sí' },
  ];
  public afiliadoTienePrincipal: boolean = false;
  /** Foco del PIN (cajas tipo código) */
  public pinFoco = false;
  /** Muestra u oculta los dígitos del PIN */
  public pinVisible = false;

  monederoForm: FormGroup;

  constructor(
    private fb: FormBuilder,
    private route: Router,
    private activatedRoute: ActivatedRoute,
    private monederosService: MonederosServices,
  ) { }

  ngOnInit(): void {
    this.initForm();

    this.activatedRoute.params.subscribe((params) => {
      this.idMonedero = params['idMonedero'];
      if (this.idMonedero) {
        this.title = 'Actualizar Monedero';
        this.submitButton = 'Actualizar';
        forkJoin({
          afiliados: this.monederosService.obtenerAfiliados(),
          estatusMonedero: this.monederosService.obtenerEstatusMonedero()
        }).subscribe({
          next: (responses) => {
            this.procesarListas(responses);
            this.obtenerMonedero();
          },
          error: (error) => {
            console.error('Error al cargar listas:', error);
            this.cargarListasIndividualmente();
            if (this.idMonedero) {
              this.obtenerMonedero();
            }
          }
        });
      } else {
        forkJoin({
          afiliados: this.monederosService.obtenerAfiliados(),
          estatusMonedero: this.monederosService.obtenerEstatusMonedero()
        }).subscribe({
          next: (responses) => this.procesarListas(responses),
          error: () => this.cargarListasIndividualmente()
        });
      }
    });
  }

  private procesarListas(responses: any) {
    this.listaAfiliados = (responses.afiliados.data || []).map((a: any) => {
      const text = `${a.nombre || ''} ${a.apellidoPaterno || ''} ${a.apellidoMaterno || ''}`.trim();
      return { ...a, id: Number(a.id), text: text || 'Sin nombre' };
    });

    this.listaEstatusMonedero = (responses.estatusMonedero.data || [])
      .filter((e: any) => Number(e.id) === 1 || Number(e.id) === 2)
      .map((e: any) => ({
        id: Number(e.id),
        text: e.nombre || ''
      } as SelectItem));
  }

  private cargarListasIndividualmente() {
    this.obtenerAfiliados();
    this.obtenerEstatusMonedero();
  }

  obtenerAfiliados(): void {
    this.monederosService.obtenerAfiliados().subscribe({
      next: (response: any) => {
        this.listaAfiliados = (response.data || []).map((a: any) => {
          const text = `${a.nombre || ''} ${a.apellidoPaterno || ''} ${a.apellidoMaterno || ''}`.trim();
          return { ...a, id: Number(a.id), text: text || 'Sin nombre' };
        });
      },
      error: (error) => {
        console.error('Error al obtener afiliados:', error);
      }
    });
  }

  obtenerEstatusMonedero(): void {
    this.monederosService.obtenerEstatusMonedero().subscribe({
      next: (response: any) => {
        this.listaEstatusMonedero = (response.data || [])
          .filter((e: any) => Number(e.id) === 1 || Number(e.id) === 2)
          .map((e: any) => ({
            id: Number(e.id),
            text: e.nombre || ''
          } as SelectItem));
      },
      error: (error) => {
        console.error('Error al obtener estatus de monedero:', error);
      }
    });
  }

  onAfiliadoChange(event: any): void {
    const idRaw = event?.value ?? this.monederoForm.get('idAfiliado')?.value;
    const idAfiliado = idRaw != null && idRaw !== '' ? Number(idRaw) : NaN;
    if (!Number.isFinite(idAfiliado) || idAfiliado <= 0) {
      this.habilitarEsPrincipal();
      return;
    }
    this.verificarMonederoPrincipalAfiliado(idAfiliado);
  }

  private verificarMonederoPrincipalAfiliado(idAfiliado: number): void {
    this.monederosService.obtenerMonederosPorAfiliado(idAfiliado).subscribe({
      next: (response: any) => {
        const monederos: any[] = Array.isArray(response?.data) ? response.data : [];
        const yaHayPrincipal = monederos.some((m: any) => {
          if (this.idMonedero != null && Number(m?.id) === Number(this.idMonedero)) {
            return false;
          }
          return m?.esPrincipal === true || m?.esPrincipal === 1;
        });
        if (yaHayPrincipal) {
          this.bloquearEsPrincipalEnNo();
        } else {
          this.habilitarEsPrincipal();
        }
      },
      error: (error) => {
        console.error('Error al consultar monederos del afiliado:', error);
        this.habilitarEsPrincipal();
      }
    });
  }

  private bloquearEsPrincipalEnNo(): void {
    this.afiliadoTienePrincipal = true;
    const ctrl = this.monederoForm.get('esPrincipal');
    if (!ctrl) return;
    ctrl.setValue(0, { emitEvent: false });
    if (!ctrl.disabled) {
      ctrl.disable({ emitEvent: false });
    }
  }

  private habilitarEsPrincipal(): void {
    this.afiliadoTienePrincipal = false;
    const ctrl = this.monederoForm.get('esPrincipal');
    if (ctrl && ctrl.disabled) {
      ctrl.enable({ emitEvent: false });
    }
  }

  private asegurarAfiliadoEnListaDesdeMonedero(data: any): void {
    const idAf = data.idAfiliado != null ? Number(data.idAfiliado) : null;
    if (idAf == null || isNaN(idAf)) return;
    if (this.listaAfiliados.some((a) => Number(a.id) === idAf)) return;

    const nombre = `${data.nombreAfiliado ?? data.nombre ?? ''} ${data.apellidoPaternoAfiliado ?? data.apellidoPaterno ?? ''} ${data.apellidoMaternoAfiliado ?? data.apellidoMaterno ?? ''}`.trim();
    this.listaAfiliados = [
      { id: idAf, text: nombre || `Afiliado ${idAf}` },
      ...this.listaAfiliados,
    ];
  }

  obtenerMonedero(): void {
    this.monederosService.obtenerMonedero(this.idMonedero).subscribe({
      next: (response: any) => {
        const data = response.data || response;

        this.asegurarAfiliadoEnListaDesdeMonedero(data);

        this.monederoForm.patchValue({
          idAfiliado: data.idAfiliado ? Number(data.idAfiliado) : null,
          numeroMonedero: data.numeroMonedero || '',
          codigoRFID: data.codigoRFID || '',
          esPrincipal: data.esPrincipal === 1 || data.esPrincipal === true ? 1 : 0,
          alias: data.alias || '',
          idEstatusMonedero: data.idEstatusMonedero ? Number(data.idEstatusMonedero) : null,
        });

        const idAfiliado = data.idAfiliado != null ? Number(data.idAfiliado) : NaN;
        if (Number.isFinite(idAfiliado) && idAfiliado > 0) {
          this.verificarMonederoPrincipalAfiliado(idAfiliado);
        }
      },
      error: (error) => {
        console.error('Error al obtener monedero:', error);
        alertaTrasCargando({
          title: '¡Ops!',
          text: 'No se pudo cargar la información del registro.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  initForm(): void {
    this.monederoForm = this.fb.group({
      idAfiliado: [null, Validators.required],
      numeroMonedero: ['', Validators.required],
      codigoRFID: [''],
      esPrincipal: [0],
      alias: [''],
      // Por defecto Activo (1); el campo ya no se muestra en el formulario
      idEstatusMonedero: [1, Validators.required],
      pin: ['', Validators.pattern(/^\d{4,6}$/)],
    });
  }

  private mensajeError(error: any): string {
    if (error?.codigo || typeof error?.message === 'string' && error?.status) return error.error || error.message;
    const e = error?.error;
    if (typeof e === 'string') return e;
    if (e?.message) return String(e.message);
    if (Array.isArray(e?.errors)) return e.errors.map((x: any) => String(x)).join(', ');
    return 'Ocurrió un error al procesar la solicitud.';
  }

  /** Cuerpo de la EDICIÓN: solo campos editables (§5). idEstatusMonedero, idAfiliado e idMonederoReemplazo responden 400. */
  buildPayloadEdicionMonedero(): any {
    const formValue = this.monederoForm.value;
    const rawValue = this.monederoForm.getRawValue();
    const payload: any = {
      numeroMonedero: formValue.numeroMonedero || '',
      esPrincipal: Number(rawValue.esPrincipal ?? 0),
    };
    const codigo = String(formValue.codigoRFID ?? '').trim();
    if (codigo) payload.codigoRFID = codigo;
    const alias = String(formValue.alias ?? '').trim();
    payload.alias = alias || null;
    const pin = String(formValue.pin ?? '').trim();
    if (pin) payload.pin = pin;
    return payload;
  }

  /** Cuerpo del ALTA. El PIN (4 a 6 dígitos) se manda en claro y el servidor lo guarda con hash (§3). */
  buildPayloadMonedero(): any {
    const formValue = this.monederoForm.value;
    const rawValue = this.monederoForm.getRawValue();
    const payload: any = {
      idAfiliado: Number(formValue.idAfiliado ?? 0),
      numeroMonedero: formValue.numeroMonedero || '',
      idEstatusMonedero: Number(formValue.idEstatusMonedero ?? 0),
      esPrincipal: Number(rawValue.esPrincipal ?? 0),
    };

    const codigo = String(formValue.codigoRFID ?? '').trim();
    if (codigo) payload.codigoRFID = codigo;

    const alias = String(formValue.alias ?? '').trim();
    payload.alias = alias || null;

    const pin = String(formValue.pin ?? '').trim();
    if (pin) payload.pin = pin;

    return payload;
  }

  agregarMonedero(): void {
    const payload = this.buildPayloadMonedero();
    this.monederoForm.patchValue({ pin: '' });
    this.loading = true;
    CargandoGlobal.mostrar('Guardando');
    this.monederosService.agregarMonedero(payload).subscribe({
      next: (response) => {
        this.loading = false;
        alertaTrasCargando({
          title: '¡Operación Exitosa!',
          text: 'Se ha agregado el monedero de manera exitosa.',
          icon: 'success',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        })
        this.route.navigateByUrl('/monederos');
      },
      error: (error) => {
        this.loading = false;
        alertaTrasCargando({
          title: '¡Ops!',
          text: this.mensajeError(error),
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  actualizarMonedero(): void {
    const payload = this.buildPayloadEdicionMonedero();
    this.monederoForm.patchValue({ pin: '' });
    this.loading = true;
    CargandoGlobal.mostrar('Actualizando');
    this.monederosService.actualizarMonedero(this.idMonedero, payload).subscribe({
      next: (response) => {
        this.loading = false;
        alertaTrasCargando({
          title: '¡Operación Exitosa!',
          text: 'Se ha actualizado el monedero de manera exitosa.',
          icon: 'success',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        })
        this.route.navigateByUrl('/monederos');
      },
      error: (error) => {
        this.loading = false;
        alertaTrasCargando({
          title: '¡Ops!',
          text: this.mensajeError(error),
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  submit(): void {
    if (this.monederoForm.invalid) {
      Swal.fire({
        title: '¡Atención!',
        text: 'Por favor, completa todos los campos requeridos.',
        icon: 'warning',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Confirmar',
      });
      return;
    }

// Vista previa antes de guardar
if (!this.previewConfirmado) {
  this.abrirVistaPrevia();
  return;
}
this.previewConfirmado = false;

    if (this.idMonedero) {
      this.actualizarMonedero();
    } else {
      this.agregarMonedero();
    }
  }

  cancelar(): void {
    this.route.navigateByUrl('/monederos');
  }

  /* ===== Vista previa antes de guardar ===== */
  public previewOpen = false;
  public previewSections: PreviewSection[] = [];
  private previewConfirmado = false;

  private textoDe(lista: any[], id: any): string {
    if (id === null || id === undefined || id === '') return '';
    return (lista || []).find((x: any) => String(x.id) === String(id))?.text ?? '';
  }

  private fechaTexto(f: any): string {
    if (!f) return '';
    const d = new Date(f);
    return isNaN(d.getTime()) ? String(f) : d.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  cerrarVistaPrevia(): void {
    this.previewOpen = false;
  }

  confirmarVistaPrevia(): void {
    this.previewOpen = false;
    this.previewConfirmado = true;
    this.submit();
  }

  get previewAfiliado(): string {
    return this.textoDe(this.listaAfiliados, this.monederoForm?.value?.idAfiliado);
  }

  get previewBadges(): string[] {
    const v = this.monederoForm?.value || {};
    return [this.textoDe(this.listaEsPrincipal, v.esPrincipal), this.textoDe(this.listaEstatusMonedero, v.idEstatusMonedero)].filter(Boolean);
  }

  abrirVistaPrevia(): void {
    const v = this.monederoForm.getRawValue ? this.monederoForm.getRawValue() : this.monederoForm.value;
    this.previewSections = [
      {
        title: 'Afiliado y Monedero', icon: 'fas fa-id-card',
        items: [
          { label: 'Afiliado', value: this.textoDe(this.listaAfiliados, v.idAfiliado), icon: 'fas fa-user' },
          { label: 'Número de Monedero', value: v.numeroMonedero, icon: 'fas fa-hashtag' },
          { label: 'Código RFID', value: v.codigoRFID, icon: 'fas fa-wifi' },
        ],
      },
      {
        title: 'Configuración', icon: 'fas fa-sliders-h',
        items: [
          { label: 'Monedero Principal', value: this.textoDe(this.listaEsPrincipal, v.esPrincipal), icon: 'fas fa-star' },
          { label: 'Alias', value: v.alias, icon: 'fas fa-tag' },
          { label: 'PIN', value: v.pin ? '••••' : '', icon: 'fas fa-lock' },
          { label: 'Estatus del Monedero', value: this.textoDe(this.listaEstatusMonedero, v.idEstatusMonedero), icon: 'fas fa-toggle-on' },
        ],
      },
    ];
    this.previewOpen = true;
  }
}
