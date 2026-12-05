import { campoDeEtiqueta } from 'src/app/shared/utils/ir-a-campo';
import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { fadeInRightAnimation } from 'src/app/core/fade-in-right.animation';
import { AfiliadosService } from 'src/app/shared/services/afiliados.service';
import { PromocionesService } from 'src/app/shared/services/promociones.service';
import { RolAccesoService } from 'src/app/shared/services/rol-acceso.service';
import { SalaService } from 'src/app/shared/services/salas.service';
import { mensajeError } from 'src/app/shared/utils/api-error';
import { alertaTrasCargando, CargandoGlobal } from 'src/app/shared/utils/cargando-global';
import Swal from 'sweetalert2';

type SelectItem = { id: number; text: string };

@Component({
  selector: 'app-agregar-promocion',
  templateUrl: './agregar-promocion.component.html',
  styleUrl: './agregar-promocion.component.scss',
  animations: [fadeInRightAnimation],
})
export class AgregarPromocionComponent implements OnInit {
  public title = 'Nueva Promoción';
  public submitButton = 'Guardar';
  public loading = false;
  public cargando = false;
  public idPromocion: number | null = null;
  public listaSalas: SelectItem[] = [];
  public listaNivelesVip: SelectItem[] = [];
  /** Objeto fijo: si se crea en la plantilla, DevExtreme reaplica la opción en cada ciclo y cierra la lista. */
  public readonly opcionesSalas = { wrapperAttr: { class: 'pf-tag-pop' }, hideOnParentScroll: false };
  public tiposSugeridos: string[] = ['Bienvenida', 'Recarga', 'Cumpleaños', 'Lealtad', 'Reactivación', 'Torneo', 'Especial'];

  promocionForm!: FormGroup;

  private readonly etiquetasObligatorios: Record<string, string> = {
    codigo: 'Código (3 A 30 Caracteres)',
    nombre: 'Nombre (3 A 100 Caracteres)',
    porcentajeBono: 'Porcentaje Del Bono (1% A 500%)',
    montoFijo: 'Monto Del Bono',
    multiplicadorRollover: 'Multiplicador Rollover (1 A 100)',
    diasParaCompletar: 'Días Para Completar (1 A 365)',
    codigoPromo: 'Código Promocional (3 A 50 Caracteres)',
  };

  constructor(
    private fb: FormBuilder,
    private router: Router,
    private route: ActivatedRoute,
    private promocionesService: PromocionesService,
    private salasService: SalaService,
    private afiliadosService: AfiliadosService,
    private rolAcceso: RolAccesoService,
  ) {}

  ngOnInit(): void {
    this.initForm();
    const id = Number(this.route.snapshot.paramMap.get('id'));
    if (Number.isFinite(id) && id > 0) {
      this.idPromocion = id;
      this.title = 'Editar Promoción';
      this.submitButton = 'Actualizar';
    }
    this.cargando = !!this.idPromocion;
    forkJoin({
      salas: this.salasService.obtenerSalas().pipe(catchError(() => of(null))),
      niveles: this.afiliadosService.obtenerNivelesVip().pipe(catchError(() => of(null))),
      promo: this.idPromocion ? this.promocionesService.obtenerPorId(this.idPromocion).pipe(catchError((e) => of({ __error: e }))) : of(null),
    }).subscribe(({ salas, niveles, promo }: any) => {
      const s: any[] = Array.isArray(salas?.data) ? salas.data : Array.isArray(salas) ? salas : [];
      this.listaSalas = s.map((x: any) => ({ id: Number(x.id), text: (x.nombreSala ?? x.nombre ?? 'Sin nombre').trim() }));
      const n: any[] = Array.isArray(niveles?.data) ? niveles.data : Array.isArray(niveles) ? niveles : [];
      this.listaNivelesVip = n.filter((x: any) => x?.id != null)
        .map((x: any) => ({ id: Number(x.id), text: String(x.nombre ?? x.nombreNivelVip ?? '').trim() || `Nivel ${x.id}` }));
      if (promo?.__error) {
        this.cargando = false;
        Swal.fire({ title: '¡Error!', text: mensajeError(promo.__error, 'No se pudo cargar la promoción.'), icon: 'error', background: '#0d121d', confirmButtonColor: '#3085d6', confirmButtonText: 'Cerrar' })
          .then(() => this.cancelar());
        return;
      }
      if (promo) this.llenar(promo?.data ?? promo);
      this.cargando = false;
    });
  }

  private initForm(): void {
    this.promocionForm = this.fb.group({
      codigo: ['', [Validators.required, Validators.maxLength(30)]],
      nombre: ['', [Validators.required, Validators.maxLength(100)]],
      descripcion: [''],
      tipoNombre: [null],
      idSalas: [[]],
      esPorcentaje: [1],
      porcentajeBono: [null],
      montoFijo: [null],
      montoMinDeposito: [null],
      montoMaxBono: [null],
      multiplicadorRollover: [null, [Validators.required, Validators.min(1), Validators.max(100)]],
      diasParaCompletar: [null, [Validators.required, Validators.min(1), Validators.max(365)]],
      fechaInicio: [null],
      fechaFin: [null],
      soloNuevosAfiliados: [0],
      limiteUsosPorAfiliado: [null],
      limiteUsosTotal: [null],
      idNivelVIPMinimo: [null],
      visible: [1],
      requiereCodigoPromo: [0],
      codigoPromo: [''],
      terminosCondiciones: [''],
      activa: [1],
    });
  }

  private llenar(p: any): void {
    const bool = (v: any) => (v === true || v === 1 || v === '1' ? 1 : 0);
    const num = (v: any) => (v === null || v === undefined || v === '' ? null : Number(v));
    const fecha = (v: any) => (v ? String(v).slice(0, 10) : null);
    if (p?.tipoNombre && !this.tiposSugeridos.includes(p.tipoNombre)) this.tiposSugeridos = [...this.tiposSugeridos, p.tipoNombre];
    this.promocionForm.patchValue({
      codigo: p.codigo ?? '',
      nombre: p.nombre ?? '',
      descripcion: p.descripcion ?? '',
      tipoNombre: p.tipoNombre ?? null,
      idSalas: Array.isArray(p.asignaciones) ? p.asignaciones.map((a: any) => Number(a.idSala ?? a.sala?.id)).filter((x: number) => x > 0) : [],
      esPorcentaje: bool(p.esPorcentaje),
      porcentajeBono: num(p.porcentajeBono),
      montoFijo: num(p.montoFijo),
      montoMinDeposito: num(p.montoMinDeposito),
      montoMaxBono: num(p.montoMaxBono),
      multiplicadorRollover: num(p.multiplicadorRollover),
      diasParaCompletar: num(p.diasParaCompletar),
      fechaInicio: fecha(p.fechaInicio),
      fechaFin: fecha(p.fechaFin),
      soloNuevosAfiliados: bool(p.soloNuevosAfiliados),
      limiteUsosPorAfiliado: num(p.limiteUsosPorAfiliado),
      limiteUsosTotal: num(p.limiteUsosTotal),
      idNivelVIPMinimo: num(p.idNivelVIPMinimo),
      visible: bool(p.visible),
      requiereCodigoPromo: bool(p.requiereCodigoPromo),
      codigoPromo: p.codigoPromo ?? '',
      terminosCondiciones: p.terminosCondiciones ?? '',
      activa: bool(p.activa),
    });
  }

  get esPct(): boolean {
    return !!this.promocionForm?.value?.esPorcentaje;
  }

  setEsPorcentaje(v: 0 | 1): void {
    this.promocionForm.patchValue({ esPorcentaje: v });
  }

  alternar(campo: 'soloNuevosAfiliados' | 'visible' | 'requiereCodigoPromo' | 'activa'): void {
    const c = this.promocionForm.get(campo);
    c?.setValue(c.value ? 0 : 1);
  }

  crearTipo(e: any): void {
    const t = String(e.text ?? '').trim();
    if (t && !this.tiposSugeridos.includes(t)) this.tiposSugeridos = [...this.tiposSugeridos, t];
    e.customItem = t;
  }

  /** Ejemplo con los valores capturados (carga de $1,000). */
  get ej(): { carga: string; bono: string; apostar: string; dias: string } | null {
    const v = this.promocionForm.value;
    const mx = (n: number) => n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
    const carga = 1000;
    let bono = this.esPct ? carga * Number(v.porcentajeBono || 0) / 100 : Number(v.montoFijo || 0);
    if (v.montoMaxBono) bono = Math.min(bono, Number(v.montoMaxBono));
    const mult = Number(v.multiplicadorRollover || 0);
    const dias = Math.trunc(Number(v.diasParaCompletar || 0));
    if (!bono || !mult) return null;
    return { carga: mx(carga), bono: mx(bono), apostar: mx(bono * mult), dias: dias ? (dias === 1 ? '1 día' : dias + ' días') : '' };
  }

  private buildPayload(): Record<string, unknown> {
    const v = this.promocionForm.getRawValue();
    const n = (x: unknown): number | undefined => {
      if (x === null || x === undefined || x === '') return undefined;
      const num = Number(x);
      return Number.isFinite(num) ? num : undefined;
    };
    const txt = (s: unknown): string | undefined => {
      const t = (s ?? '').toString().trim();
      return t === '' ? undefined : t;
    };
    const fecha = (d: unknown): string | undefined => {
      if (!d) return undefined;
      const s = d instanceof Date ? d.toISOString() : String(d);
      return s.slice(0, 10);
    };
    const esPct = !!v.esPorcentaje;
    const payload: Record<string, unknown> = {
      codigo: String(v.codigo || '').trim(),
      nombre: String(v.nombre || '').trim(),
      descripcion: txt(v.descripcion),
      tipoNombre: txt(v.tipoNombre),
      idSalas: Array.isArray(v.idSalas) ? v.idSalas.map((x: any) => Number(x)) : [],
      esPorcentaje: esPct,
      porcentajeBono: esPct ? n(v.porcentajeBono) : undefined,
      montoFijo: esPct ? undefined : n(v.montoFijo),
      montoMinDeposito: n(v.montoMinDeposito),
      montoMaxBono: n(v.montoMaxBono),
      multiplicadorRollover: Number(v.multiplicadorRollover),
      diasParaCompletar: Math.trunc(Number(v.diasParaCompletar)),
      fechaInicio: fecha(v.fechaInicio),
      fechaFin: fecha(v.fechaFin),
      soloNuevosAfiliados: !!v.soloNuevosAfiliados,
      limiteUsosPorAfiliado: n(v.limiteUsosPorAfiliado),
      limiteUsosTotal: n(v.limiteUsosTotal),
      idNivelVIPMinimo: n(v.idNivelVIPMinimo),
      visible: !!v.visible,
      requiereCodigoPromo: !!v.requiereCodigoPromo,
      codigoPromo: v.requiereCodigoPromo ? txt(v.codigoPromo) : undefined,
      terminosCondiciones: txt(v.terminosCondiciones),
      activa: !!v.activa,
    };
    Object.keys(payload).forEach((k) => payload[k] === undefined && delete payload[k]);
    return payload;
  }

  private faltantes(): string[] {
    const v = this.promocionForm.value;
    const f: string[] = [];
    const chk = (k: string, mal: boolean) => mal && f.push(this.etiquetasObligatorios[k]);
    const largo = (x: unknown, min: number, max: number) => { const n = String(x ?? '').trim().length; return n < min || n > max; };
    chk('codigo', largo(v.codigo, 3, 30));
    chk('nombre', largo(v.nombre, 3, 100));
    chk('porcentajeBono', this.esPct && !(Number(v.porcentajeBono) >= 1 && Number(v.porcentajeBono) <= 500));
    chk('montoFijo', !this.esPct && !(Number(v.montoFijo) > 0));
    chk('multiplicadorRollover', this.promocionForm.get('multiplicadorRollover')!.invalid);
    chk('diasParaCompletar', this.promocionForm.get('diasParaCompletar')!.invalid);
    chk('codigoPromo', !!v.requiereCodigoPromo && largo(v.codigoPromo, 3, 50));
    return f;
  }

  submit(): void {
    const rol = this.rolAcceso.obtenerRolUsuarioLogueado();
    if (!this.rolAcceso.puedeRealizarAccion('registrarPromocion', rol)) {
      this.rolAcceso.mostrarAccesoDenegado('registrarPromocion');
      return;
    }

    const faltantes = this.faltantes();
    if (faltantes.length) {
      this.promocionForm.markAllAsTouched();
      const lista = faltantes
        .map((campo, index) => `<div class="sw-falta" data-campo="${campoDeEtiqueta(this.etiquetasObligatorios, campo)}" role="button" tabindex="0" style="--i:${index}"><span class="sw-falta-n">${index + 1}</span><span class="sw-falta-t">${campo}</span><i class="fas fa-exclamation-circle sw-falta-i"></i></div>`)
        .join('');
      Swal.fire({
        title: '¡Faltan Campos Obligatorios!',
        background: '#0d121d',
        html: `<p style="text-align: center; font-size: 15px; margin-bottom: 16px; color: white">Completa los campos marcados con <strong>*</strong> antes de continuar:</p><div style="max-height: 350px; overflow-y: auto;">${lista}</div>`,
        icon: 'warning',
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Entendido',
      });
      return;
    }

    const payload = this.buildPayload();
    this.loading = true;
    const editando = !!this.idPromocion;
    CargandoGlobal.mostrar(editando ? 'Actualizando' : 'Guardando');
    const op = editando ? this.promocionesService.actualizar(this.idPromocion!, payload) : this.promocionesService.crear(payload);
    op.subscribe({
      next: () => {
        this.loading = false;
        alertaTrasCargando({
          title: '¡Operación Exitosa!',
          text: editando ? 'Se ha actualizado la promoción de manera exitosa.' : 'Se ha agregado la promoción de manera exitosa.',
          icon: 'success',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
        this.router.navigateByUrl('/promociones');
      },
      error: (error) => {
        this.loading = false;
        alertaTrasCargando({
          title: '¡Ops!',
          text: mensajeError(error, editando ? 'No se pudo actualizar la promoción.' : 'No se pudo registrar la promoción.'),
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      },
    });
  }

  cancelar(): void {
    this.router.navigateByUrl('/promociones');
  }
}
