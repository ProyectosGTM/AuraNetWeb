import { dosDecimales } from 'src/app/shared/utils/validadores-monto';
import { animate, style, transition, trigger } from '@angular/animations';
import { Component, TemplateRef, ViewChild } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { NgbModal, NgbModalRef } from '@ng-bootstrap/ng-bootstrap';
import { DxDataGridComponent } from 'devextreme-angular';
import CustomStore from 'devextreme/data/custom_store';
import { forkJoin, lastValueFrom } from 'rxjs';
import { fadeInRightAnimation } from 'src/app/core/fade-in-right.animation';
import { CajasService } from 'src/app/shared/services/cajas.service';
import { TesoreriaService } from 'src/app/shared/services/tesoreria.service';
import { TransaccionesService } from 'src/app/shared/services/transacciones.service';
import { AccionConControlRol, RolAccesoService } from 'src/app/shared/services/rol-acceso.service';
import { TurnosService } from 'src/app/shared/services/turnos.service';
import { UsuariosService } from 'src/app/shared/services/usuario.service';
import { SalaService } from 'src/app/shared/services/salas.service';
import { aplicarMontoBlurEnCampo, aplicarMontoInputEnCampo } from 'src/app/shared/utils/monto-input-formato.util';
import Swal from 'sweetalert2';

type SelectItem = { id: number; text: string };

/** Pestañas del panel de acciones POS (misma UX que Promociones). */
export type TabTurnosPanel =  'apertura' | 'efectivo' | 'control' | 'corte' | 'consulta-turnos';

const turnoTabPanelAnimation = trigger('turnoTabPanel', [
  transition('* => *', [
    style({ opacity: 0, transform: 'translateY(10px)' }),
    animate('260ms cubic-bezier(0.33, 1, 0.68, 1)', style({ opacity: 1, transform: 'translateY(0)' })),
  ]),
]);

@Component({
  selector: 'app-lista-turnos',
  templateUrl: './lista-turnos.component.html',
  styleUrl: './lista-turnos.component.scss',
  animations: [fadeInRightAnimation, turnoTabPanelAnimation],
})
export class ListaTurnosComponent {
  public mensajeAgrupar: string = 'Arrastre un encabezado de columna aqu? para agrupar por esa columna';
  public listaTurnos: any;
  public showFilterRow: boolean;
  public showHeaderFilter: boolean;
  public loading: boolean;
  public loadingMessage: string = 'Cargando...';
  public showExportGrid: boolean;
  public paginaActual: number = 1;
  public totalRegistros: number = 0;
  public pageSize: number = 20;
  public totalPaginas: number = 0;
  @ViewChild(DxDataGridComponent, { static: false }) dataGrid: DxDataGridComponent;
  public autoExpandAllGroups: boolean = true;
  isGrouped: boolean = false;
  public paginaActualData: any[] = [];
  public filtroActivo: string = '';

  /** Pestaña visible del panel POS (por defecto: consulta mi turno y activos). */
  tabTurnos: TabTurnosPanel = 'consulta-turnos';

  @ViewChild('modalAbrirTurno', { static: false }) modalAbrirTurno!: TemplateRef<any>;
  @ViewChild('modalCerrarTurno', { static: false }) modalCerrarTurno!: TemplateRef<any>;
  @ViewChild('modalReponerTurno', { static: false }) modalReponerTurno!: TemplateRef<any>;
  @ViewChild('modalRetirarTurno', { static: false }) modalRetirarTurno!: TemplateRef<any>;
  @ViewChild('modalConsultarSaldoCaja', { static: false }) modalConsultarSaldoCaja!: TemplateRef<any>;
  @ViewChild('modalResumenTurno', { static: false }) modalResumenTurno!: TemplateRef<any>;
  @ViewChild('modalMovimientosTurno', { static: false }) modalMovimientosTurno!: TemplateRef<any>;
  @ViewChild('modalSuspenderTurno', { static: false }) modalSuspenderTurno!: TemplateRef<any>;
  @ViewChild('modalReactivarTurno', { static: false }) modalReactivarTurno!: TemplateRef<any>;
  @ViewChild('modalCorteParcial', { static: false }) modalCorteParcial!: TemplateRef<any>;
  @ViewChild('modalTurnosActivos', { static: false }) modalTurnosActivos!: TemplateRef<any>;
  @ViewChild('modalDetalleTurno', { static: false }) modalDetalleTurno!: TemplateRef<any>;
  @ViewChild('modalMiTurnoActivo', { static: false }) modalMiTurnoActivo!: TemplateRef<any>;
  private modalRef?: NgbModalRef;

  // Turnos activos (GET /pos/turnos/activos)
  turnosActivos: any[] = [];
  loadingTurnosActivos = false;

  /** Turno activo del usuario en sesión (GET mi-turno/activo). */
  miTurnoActivo: any = null;
  loadingMiTurnoActivo = false;

  /** Detalle de un turno por id (GET turno/{id}). */
  detalleTurnoData: any = null;
  loadingDetalleTurno = false;

  // Resumen turno (GET /pos/turnos/resumen/saldos/{id})
  resumenTurnoData: any = null;
  loadingResumenTurno = false;
  /** Sin datos para el turno (el backend puede responder 404 con HTML o JSON). No es fallo de red ni del listado. */
  resumenTurnoSinDatos = false;

  // Movimientos turno (GET /pos/turnos/movimientos/{id})
  movimientosTurnoData: any[] = [];
  loadingMovimientosTurno = false;

  // Consulta filtrada (GET /pos/turnos/consulta/filtrada)
  filterParams: { [key: string]: string | number | boolean } = {};
  filtrosForm: FormGroup;
  listaCajasParaFiltro: { id: number; text: string }[] = [];
  listaEstatusTurnoParaFiltro: { id: number; text: string }[] = [];
  listaSalasParaFiltro: { id: number; text: string }[] = [];
  listaUsuariosParaFiltro: { id: number; text: string }[] = [];
  listaResultadoArqueoParaFiltro: { id: number; text: string }[] = [
    { id: 1, text: 'Cuadrado' },
    { id: 2, text: 'Sobrante' },
    { id: 3, text: 'Faltante' }
  ];
  mostrarFiltrosAvanzados = false;

  // Formulario para abrir turno
  abrirTurnoForm: FormGroup;
  public listaCajas: any[] = [];
  public listaTesoreria: any[] = [];
  public listaEstatusTurno: SelectItem[] = [];

  // Formulario para cerrar turno (select de caja desde GET /cajas/list)
  cerrarTurnoForm: FormGroup;
  public listaCajasCerrarTurno: SelectItem[] = [];

  // Reponer efectivo (Tesorer?a -> Caja)
  reponerTurnoForm: FormGroup;
  listaCajasReponer: { id: number; text: string }[] = [];

  // Retirar efectivo (Caja -> Tesorer?a)
  retirarTurnoForm: FormGroup;
  listaCajasRetirar: { id: number; text: string }[] = [];

  // Suspender turno (POST /pos/turnos/suspender)
  suspenderTurnoForm: FormGroup;
  listaCajasSuspender: { id: number; text: string }[] = [];

  // Reactivar turno (POST /pos/turnos/reactivar)
  reactivarTurnoForm: FormGroup;
  listaCajasReactivar: { id: number; text: string }[] = [];

  // Corte parcial (POST /pos/turnos/corte-parcial)
  corteParcialForm: FormGroup;
  listaCajasCorteParcial: { id: number; text: string }[] = [];
  corteParcialData: any = null;
  procesandoCorteParcial = false;

  // Consultar saldo caja
  consultarSaldoCajaForm: FormGroup;
  listaCajasSaldo: { id: number; text: string }[] = [];
  saldoCajaData: any = null;
  consultandoSaldoCaja = false;

  constructor(
    private router: Router,
    private turnosService: TurnosService,
    private modalService: NgbModal,
    private fb: FormBuilder,
    private cajasService: CajasService,
    private tesoreriaService: TesoreriaService,
    private transaccionesService: TransaccionesService,
    private usuariosService: UsuariosService,
    private salasService: SalaService,
    private rolAcceso: RolAccesoService,
  ) {
    this.showFilterRow = true;
    this.showHeaderFilter = true;
    this.abrirTurnoForm = this.fb.group({
      idCaja: [null, Validators.required],
      idTesoreria: [null, Validators.required],
      idEstatusTurno: [null, Validators.required],
      fondoInicial: ['', [Validators.required, Validators.min(0), dosDecimales]]
    });

    this.cerrarTurnoForm = this.fb.group({
      idCaja: [null, Validators.required],
      fondoContado: ['', [Validators.required, Validators.min(0), dosDecimales]],
      observaciones: ['']
    });

    this.reponerTurnoForm = this.fb.group({
      idCaja: [null, Validators.required],
      monto: ['', [Validators.required, Validators.min(0.01), dosDecimales]],
      motivo: ['', Validators.required]
    });

    this.retirarTurnoForm = this.fb.group({
      idCaja: [null, Validators.required],
      monto: ['', [Validators.required, Validators.min(0.01), dosDecimales]],
      motivo: ['', Validators.required]
    });

    this.suspenderTurnoForm = this.fb.group({
      idCaja: [null, Validators.required],
      motivo: ['', [Validators.required, Validators.minLength(1)]],
      efectivoContado: ['', [Validators.required, Validators.min(0), dosDecimales]]
    });

    this.reactivarTurnoForm = this.fb.group({
      idCaja: [null, Validators.required],
      observaciones: ['']
    });

    this.corteParcialForm = this.fb.group({
      idCaja: [null, Validators.required],
      efectivoContado: ['', [Validators.required, Validators.min(0), dosDecimales]],
      observaciones: ['']
    });

    this.consultarSaldoCajaForm = this.fb.group({
      idCaja: [null, Validators.required]
    });

    this.filtrosForm = this.fb.group({
      idCaja: [null],
      idEstatusTurno: [null],
      idSala: [null],
      idUsuario: [null],
      idResultadoArqueo: [null],
      fechaDesde: [null],
      fechaHasta: [null],
      soloDiferencias: [false]
    });
  }

  ngOnInit() {
    this.setupDataSource();
    this.cargarTurnosActivos();
    this.cargarMiTurnoActivo();
    this.cargarListasParaFiltros();
  }

  setTabTurnos(tab: TabTurnosPanel): void {
    this.tabTurnos = tab;
  }

  taSaldoTotal(): number {
    return (this.turnosActivos || []).reduce((acc: number, x: any) => acc + (Number(x?.saldoActual) || 0), 0);
  }

  tfIniciales(txt: string): string {
    const p = (txt || '').trim().split(/\s+/).filter(Boolean);
    return ((p[0]?.[0] || '') + (p[1]?.[0] || '')).toUpperCase() || '?';
  }

  /** Suma de movimientos del turno: 1 = entradas, -1 = salidas (en positivo). */
  Math = Math;

  tfTotalMov(signo: 1 | -1): number {
    return (this.movimientosTurnoData || []).reduce((acc: number, m: any) => {
      const v = Math.abs(Number(m?.monto) || 0);
      return this.movSale(m) === (signo === -1) ? acc + v : acc;
    }, 0);
  }

  /** El API manda montos positivos: la dirección se deduce del tipo (retiros y devoluciones salen de la caja). */
  /** ok = cuadrado, mal = faltante, mas = sobrante (por el resultado o por la diferencia). */
  corteTono(): 'ok' | 'mal' | 'mas' {
    const r = String(this.corteParcialData?.corte?.resultado || '').toUpperCase();
    if (r.includes('FALTA')) return 'mal';
    if (r.includes('SOBRA')) return 'mas';
    if (r.includes('CUADR')) return 'ok';
    const d = Number(this.corteParcialData?.corte?.diferencia) || 0;
    return d < -0.01 ? 'mal' : d > 0.01 ? 'mas' : 'ok';
  }

  corteTextoResultado(): string {
    return { ok: 'Cuadrado', mal: 'Faltante', mas: 'Sobrante' }[this.corteTono()];
  }

  /** Saldo que el sistema espera en la caja elegida para el corte parcial. */
  get saldoEsperadoCorte(): number | null {
    const id = Number(this.corteParcialForm?.get('idCaja')?.value);
    const c: any = (this.listaCajasCorteParcial || []).find((x: any) => Number(x.id) === id);
    return c?.saldo ?? null;
  }

  /** Saldo que el sistema espera en la caja elegida para suspender. */
  get saldoEsperadoSuspender(): number | null {
    const id = Number(this.suspenderTurnoForm?.get('idCaja')?.value);
    const c: any = (this.listaCajasSuspender || []).find((x: any) => Number(x.id) === id);
    return c?.saldo ?? null;
  }

  /** Líneas de observaciones marcadas [SUSPENDIDO], sin la marca. */
  turnoSuspendido(t: any): boolean {
    return /suspend/i.test(String(t?.nombreEstatusTurno || t?.codigoEstatusTurno || t?.estatusTurnoTexto || ''));
  }

  motivosSuspension(obs: any): string[] {
    return String(this.limpiarTextoTurno(obs) || '').split(/\r?\n/).filter((l) => /^\s*\[SUSPENDID[OA]\]/i.test(l)).map((l) => l.replace(/^\s*\[SUSPENDID[OA]\]\s*/i, '').trim()).filter(Boolean);
  }

  tipoLinea(l: string): number {
    return /repos|reactiv/i.test(l) ? 1 : /retir|suspend/i.test(l) ? -1 : 0;
  }

  lineasObs(obs: any, conSuspension = false): string[] {
    return (conSuspension ? String(this.limpiarTextoTurno(obs) || '') : this.obsSinSuspension(obs)).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  }

  obsSinSuspension(obs: any): string {
    return String(this.limpiarTextoTurno(obs) || '').split(/\r?\n/).filter((l) => !/^\s*\[SUSPENDID[OA]\]/i.test(l)).join('\n').trim();
  }

  movSale(m: any): boolean {
    if ((Number(m?.monto) || 0) < 0) return true;
    const tipo = String(m?.tipo || m?.tipoMovimiento?.nombre || m?.tipoMovimiento || '');
    return /retir|devoluci|cierre|salida|descarga|pago/i.test(tipo);
  }

  get indiceTabTurnos(): number {
    return ['consulta-turnos', 'efectivo', 'control', 'corte'].indexOf(this.tabTurnos);
  }

  esTabTurnos(tab: TabTurnosPanel): boolean {
    return this.tabTurnos === tab;
  }

  cargarListasParaFiltros() {
    forkJoin({
      cajas: this.cajasService.obtenerCajas(),
      estatus: this.turnosService.obtenerEstatusTurno(),
      salas: this.salasService.obtenerSalas(),
      usuarios: this.usuariosService.obtenerUsuarios()
    }).subscribe({
      next: (r) => {
        const cajasData = r.cajas?.data || [];
        this.listaCajasParaFiltro = cajasData.map((c: any) => ({
          id: Number(c.id),
          text: `${c.codigo || ''} - ${c.nombre || ''}`.trim() || 'Sin nombre'
        }));
        const estatusData = r.estatus?.data || [];
        this.listaEstatusTurnoParaFiltro = estatusData.map((e: any) => ({
          id: Number(e.id),
          text: e.nombre || e.nombreEstatusTurno || ''
        }));
        const salasData = r.salas?.data || [];
        this.listaSalasParaFiltro = salasData.map((s: any) => ({
          id: Number(s.id),
          text: s.nombre || s.nombreComercial || 'Sin nombre'
        }));
        const usuariosData = r.usuarios?.data || [];
        this.listaUsuariosParaFiltro = usuariosData.map((u: any) => ({
          id: Number(u.id || u.Id),
          text: u.nombreCompleto || `${u.nombre || u.Nombre || ''} ${u.apellidoPaterno || u.ApellidoPaterno || ''}`.trim() || 'Sin nombre'
        }));
      }
    });
  }

  cargarTurnosActivos() {
    this.loadingTurnosActivos = true;
    this.turnosService.obtenerTurnosActivos().subscribe({
      next: (resp) => {
        this.loadingTurnosActivos = false;
        const data = resp?.data ?? resp;
        this.turnosActivos = Array.isArray(data) ? data : (data ? [data] : []);
      },
      error: () => {
        this.loadingTurnosActivos = false;
        this.turnosActivos = [];
      }
    });
  }

  cargarMiTurnoActivo(): void {
    this.loadingMiTurnoActivo = true;
    this.turnosService.obtenerMiTurnoActivo().subscribe({
      next: (resp) => {
        this.loadingMiTurnoActivo = false;
        this.miTurnoActivo = this.normalizarRespuestaMiTurnoActivo(resp);
      },
      error: (err) => {
        this.loadingMiTurnoActivo = false;
        const status = err?.status;
        if (status === 404 || status === 204) {
          this.miTurnoActivo = null;
          return;
        }
        this.miTurnoActivo = null;
      },
    });
  }

  private normalizarRespuestaMiTurnoActivo(resp: any): any | null {
    if (resp == null) {
      return null;
    }
    if (resp.success === false) {
      return null;
    }
    let raw = resp.data !== undefined ? resp.data : resp;
    if (raw == null || raw === '') {
      return null;
    }
    const t = Array.isArray(raw) ? raw[0] : raw;
    if (t == null || typeof t !== 'object') {
      return null;
    }
    const id = t.id ?? t.idTurno ?? t.idTurnoCaja;
    if (id == null && t.idCaja == null) {
      return null;
    }
    return t;
  }

  getIdTurnoMiActivo(): number | null {
    const t = this.miTurnoActivo;
    if (!t) {
      return null;
    }
    const id = t.id ?? t.idTurno ?? t.idTurnoCaja;
    if (id == null || id === '') {
      return null;
    }
    const n = Number(id);
    return Number.isFinite(n) ? n : null;
  }

  verDetalleTurno(idTurno: number): void {
    if (idTurno == null || Number.isNaN(Number(idTurno))) {
      return;
    }
    this.detalleTurnoData = null;
    this.loadingDetalleTurno = true;
    this.modalRef = this.modalService.open(this.modalDetalleTurno, {
      size: 'lg',
      windowClass: 'modal-holder modal-detalle-turno am-win',
      centered: true,
      backdrop: 'static',
      keyboard: true,
    });
    this.turnosService.obtenerTurnoPorId(Number(idTurno)).subscribe({
      next: (resp) => {
        this.loadingDetalleTurno = false;
        this.detalleTurnoData = resp?.data ?? resp ?? null;
      },
      error: (err) => {
        this.loadingDetalleTurno = false;
        this.detalleTurnoData = null;
        Swal.fire({
          title: '¡Error!',
          text: err?.error?.message || err?.error || 'No se pudo cargar el detalle del turno.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Cerrar',
        });
        if (this.modalRef) {
          this.modalRef.close();
        }
      },
    });
  }

  cerrarModalDetalleTurno(): void {
    if (this.modalRef) {
      this.modalRef.close();
    }
    this.detalleTurnoData = null;
    this.loadingDetalleTurno = false;
  }

  abrirModalMiTurno(): void {
    this.modalRef = this.modalService.open(this.modalMiTurnoActivo, {
      size: 'lg',
      windowClass: 'modal-holder modal-mi-turno-activo am-win',
      centered: true,
      backdrop: 'static',
      keyboard: true,
    });
    this.cargarMiTurnoActivo();
  }

  cerrarModalMiTurno(): void {
    if (this.modalRef) {
      this.modalRef.close();
    }
  }

  /** Limpia textos nulos o la cadena literal "null" que a veces envía el API. */
  limpiarTextoTurno(v: unknown): string {
    if (v == null) {
      return '';
    }
    const s = String(v).trim();
    if (!s || s.toLowerCase() === 'null') {
      return '';
    }
    return s;
  }

  textoNombreClienteTurno(t: any): string {
    if (!t) {
      return '—';
    }
    const parts = [t.nombreCliente, t.apellidoPaternoCliente, t.apellidoMaternoCliente].map((p) => this.limpiarTextoTurno(p)).filter(Boolean);
    return parts.length ? parts.join(' ') : '—';
  }

  textoNombreUsuarioTurno(t: any): string {
    if (!t) {
      return '—';
    }
    const parts = [t.nombreUsuario, t.apellidoPaternoUsuario, t.apellidoMaternoUsuario].map((p) => this.limpiarTextoTurno(p)).filter(Boolean);
    return parts.length ? parts.join(' ') : '—';
  }

  fechaTurnoIsoMostrar(iso: string | null | undefined, vacio: string): string {
    if (!iso) {
      return vacio;
    }
    const txt = this.formatearFechaHora(iso);
    return txt || vacio;
  }

  fechaTurnoSoloFecha(iso: string | null | undefined, vacio: string): string {
    if (!iso) {
      return vacio;
    }
    const txt = this.formatearFecha(iso);
    return txt || vacio;
  }

  /** Id numérico del turno (para acciones; no se muestra en la ficha). */
  idTurnoEnObjeto(t: any): number | null {
    if (!t) {
      return null;
    }
    const id = t.id ?? t.idTurno;
    if (id == null || id === '') {
      return null;
    }
    const n = Number(id);
    return Number.isFinite(n) ? n : null;
  }

  abrirModalTurnosActivos(): void {
    this.cargarTurnosActivos();
    this.modalRef = this.modalService.open(this.modalTurnosActivos, {
      size: 'lg',
      windowClass: 'modal-holder modal-turnos-activos am-win',
      centered: true,
      backdrop: 'static',
      keyboard: true,
    });
  }

  toggleExpandGroups() {
    this.autoExpandAllGroups = !this.autoExpandAllGroups;
    if (this.dataGrid && this.dataGrid.instance) {
      this.dataGrid.instance.option('grouping.autoExpandAll', this.autoExpandAllGroups);
    }
  }

  limpiarCampos() {
    this.filterParams = {};
    this.filtrosForm?.reset({ idCaja: null, idEstatusTurno: null });
    this.cargarMiTurnoActivo();
    if (this.dataGrid && this.dataGrid.instance) {
      this.dataGrid.instance.clearFilter();
      this.dataGrid.instance.clearGrouping();
      this.dataGrid.instance.clearSorting();
      this.filtroActivo = '';
      this.setupDataSource();
      this.dataGrid.instance.refresh();
    }
  }

  aplicarFiltros() {
    const v = this.filtrosForm.value;
    this.filterParams = {};
    
    if (v.idCaja != null && v.idCaja !== '') this.filterParams['idCaja'] = Number(v.idCaja);
    if (v.idEstatusTurno != null && v.idEstatusTurno !== '') this.filterParams['idEstatusTurno'] = Number(v.idEstatusTurno);
    if (v.idSala != null && v.idSala !== '') this.filterParams['idSala'] = Number(v.idSala);
    if (v.idUsuario != null && v.idUsuario !== '') this.filterParams['idUsuario'] = Number(v.idUsuario);
    if (v.idResultadoArqueo != null && v.idResultadoArqueo !== '') this.filterParams['idResultadoArqueo'] = Number(v.idResultadoArqueo);
    if (v.fechaDesde) this.filterParams['fechaDesde'] = v.fechaDesde;
    if (v.fechaHasta) this.filterParams['fechaHasta'] = v.fechaHasta;
    if (v.soloDiferencias === true) this.filterParams['soloDiferencias'] = true;
    
    this.setupDataSource();
    if (this.dataGrid?.instance) this.dataGrid.instance.refresh();
  }

  limpiarFiltros() {
    this.filterParams = {};
    this.filtrosForm.reset({
      idCaja: null,
      idEstatusTurno: null,
      idSala: null,
      idUsuario: null,
      idResultadoArqueo: null,
      fechaDesde: null,
      fechaHasta: null,
      soloDiferencias: false
    });
    this.setupDataSource();
    if (this.dataGrid?.instance) this.dataGrid.instance.refresh();
  }

  verResumenTurno(idTurno: number) {
    if (idTurno == null || idTurno === undefined) return;
    this.resumenTurnoData = null;
    this.resumenTurnoSinDatos = false;
    this.loadingResumenTurno = true;
    this.modalRef = this.modalService.open(this.modalResumenTurno, {
      size: 'lg',
      windowClass: 'modal-holder modal-resumen-turno am-win',
      centered: true,
      backdrop: 'static',
      keyboard: true
    });
    this.turnosService.obtenerResumenTurno(Number(idTurno)).subscribe({
      next: (resp) => {
        this.loadingResumenTurno = false;
        this.resumenTurnoSinDatos = false;
        this.resumenTurnoData = resp?.data ?? resp ?? null;
      },
      error: (err) => {
        this.loadingResumenTurno = false;
        this.resumenTurnoData = null;
        // Algunos backends usan 404 cuando no hay resumen para el turno; no es un fallo del servicio en sí.
        if (err?.status === 404) {
          this.resumenTurnoSinDatos = true;
          return;
        }
        this.resumenTurnoSinDatos = false;
        const texto =
          typeof err?.error?.message === 'string'
            ? err.error.message
            : typeof err?.message === 'string'
              ? err.message
              : 'No se pudo cargar el resumen del turno.';
        Swal.fire({
          title: '¡Error!',
          text: texto,
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Cerrar',
        });
      }
    });
  }

  verMovimientosTurno(idTurno: number) {
    if (idTurno == null || idTurno === undefined) return;
    this.movimientosTurnoData = [];
    this.loadingMovimientosTurno = true;
    this.modalRef = this.modalService.open(this.modalMovimientosTurno, {
      size: 'lg',
      windowClass: 'modal-holder modal-movimientos-turno am-win',
      centered: true,
      backdrop: 'static',
      keyboard: true
    });
    this.turnosService.obtenerMovimientosTurno(Number(idTurno)).subscribe({
      next: (resp) => {
        this.loadingMovimientosTurno = false;
        const list = resp?.data ?? resp;
        this.movimientosTurnoData = Array.isArray(list) ? list : list?.movimientos ? list.movimientos : [];
      },
      error: (err) => {
        this.loadingMovimientosTurno = false;
        this.movimientosTurnoData = [];
        Swal.fire({
          title: '¡Error!',
          text: err?.error?.message || err?.error || 'No se pudieron cargar los movimientos.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Cerrar',
        });
      }
    });
  }

  cerrarModalResumen() {
    if (this.modalRef) this.modalRef.close();
    this.resumenTurnoData = null;
    this.resumenTurnoSinDatos = false;
  }

  cerrarModalMovimientos() {
    if (this.modalRef) this.modalRef.close();
    this.movimientosTurnoData = [];
  }

  onPageIndexChanged(e: any) {
    const pageIndex = e.component.pageIndex();
    this.paginaActual = pageIndex + 1;
    e.component.refresh();
  }

  setupDataSource() {
    this.loading = true;

    this.listaTurnos = new CustomStore({
      key: 'id',
      load: async (loadOptions: any) => {
        const take = Number(loadOptions?.take) || this.pageSize || 20;
        const skip = Number(loadOptions?.skip) || 0;
        const page = Math.floor(skip / take) + 1;

        try {
          const hasFiltros = this.filterParams && Object.keys(this.filterParams).length > 0;
          const resp: any = hasFiltros
            ? await lastValueFrom(
                this.turnosService.obtenerTurnosConsultaFiltrada({
                  ...this.filterParams,
                  limit: take,
                  offset: skip
                })
              )
            : await lastValueFrom(
                this.turnosService.obtenerTurnosData(page, take)
              );
          this.loading = false;
          const rows: any[] = Array.isArray(resp?.data) ? resp.data : [];
          const meta = resp?.paginated || {};
          const totalRegistros =
            toNum(meta.total) ??
            toNum(resp?.total) ??
            rows.length;

          const paginaActual =
            toNum(meta.page) ??
            toNum(resp?.page) ??
            page;

          const totalPaginas =
            toNum(meta.lastPage) ??
            toNum(resp?.pages) ??
            Math.max(1, Math.ceil(totalRegistros / take));

          const dataTransformada = rows.map((item: any) => {
            const sinRegistro = (value: any): string => {
              return value !== null && value !== undefined && value !== '' ? value : 'Sin registro';
            };

            // Concatenar nombre completo del cliente
            const nombreCompletoCliente = [
              item?.nombreCliente,
              item?.apellidoPaternoCliente,
              item?.apellidoMaternoCliente
            ].filter(Boolean).join(' ').trim() || 'Sin registro';

            // Concatenar nombre completo del usuario
            const nombreCompletoUsuario = [
              item?.nombreUsuario,
              item?.apellidoPaternoUsuario,
              item?.apellidoMaternoUsuario
            ].filter(Boolean).join(' ').trim() || 'Sin registro';

            // Formatear estatus con badge
            const estatusTexto = item?.estatus === 1 ? 'Activo' : item?.estatus === 0 ? 'Inactivo' : 'Sin registro';

            // Badge para estatus turno
            const estatusTurnoTexto = item?.nombreEstatusTurno || 'Sin registro';
            const coloresTurno: Record<string, string> = { ABIERTO: '#22c55e', CERRANDO: '#f59e0b', CUADRADO: '#3b82f6', DESCUADRADO: '#ef4444', CANCELADO: '#6b7280', SUSPENDIDO: '#a855f7', PROGRAMADO: '#06b6d4' };
            const codTurno = String(item?.codigoEstatusTurno || '').toUpperCase() || (/descuadr/i.test(estatusTurnoTexto) ? 'DESCUADRADO' : /cuadrad/i.test(estatusTurnoTexto) ? 'CUADRADO' : /suspend/i.test(estatusTurnoTexto) ? 'SUSPENDIDO' : /abiert/i.test(estatusTurnoTexto) ? 'ABIERTO' : /cierre/i.test(estatusTurnoTexto) ? 'CERRANDO' : /cancel/i.test(estatusTurnoTexto) ? 'CANCELADO' : /program/i.test(estatusTurnoTexto) ? 'PROGRAMADO' : '');
            const contraste = (hex: string): string => { const h = String(hex || '').replace('#', ''); if (h.length < 6) return '#fff'; const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); const m = (c: number, d: number) => c * 0.22 + d * 0.78; return (m(r, 12) * 299 + m(g, 16) * 587 + m(b, 23) * 114) / 1000 > 150 ? '#0b0f17' : '#fff'; };
            const estatusTurnoColor = coloresTurno[codTurno] || item?.colorEstatusTurno || '#6c757d';

            // Formatear fechas
            const formatearFecha = (fecha: string | null): string => {
              if (!fecha) return 'Sin registro';
              try {
                const d = new Date(fecha);
                if (isNaN(d.getTime())) return 'Sin registro';
                const dd = String(d.getDate()).padStart(2, '0');
                const mm = String(d.getMonth() + 1).padStart(2, '0');
                const yyyy = d.getFullYear();
                return `${dd}/${mm}/${yyyy}`;
              } catch {
                return 'Sin registro';
              }
            };

            const formatearFechaHora = (fecha: string | null): string => {
              if (!fecha) return 'Sin registro';
              try {
                const d = new Date(fecha);
                if (isNaN(d.getTime())) return 'Sin registro';
                const dd = String(d.getDate()).padStart(2, '0');
                const mm = String(d.getMonth() + 1).padStart(2, '0');
                const yyyy = d.getFullYear();
                const hh = String(d.getHours()).padStart(2, '0');
                const min = String(d.getMinutes()).padStart(2, '0');
                return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
              } catch {
                return 'Sin registro';
              }
            };

            return {
              ...item,
              estatusTexto,
              estatusTurnoTexto,
              estatusTurnoColor, estatusTurnoTxtColor: contraste(estatusTurnoColor),
              nombreCompletoCliente,
              nombreCompletoUsuario,
              fechaAperturaFormateada: formatearFechaHora(item?.fechaApertura),
              fechaCierreFormateada: formatearFechaHora(item?.fechaCierre),
              fechaTesoreriaFormateada: formatearFecha(item?.fechaTesoreria),
              fondoInicialFormateado: item?.fondoInicial !== null && item?.fondoInicial !== undefined 
                ? `$${Number(item.fondoInicial).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` 
                : 'Sin registro',
              fondoContadoFormateado: item?.fondoContado !== null && item?.fondoContado !== undefined 
                ? `$${Number(item.fondoContado).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` 
                : 'Sin registro',
              fondoCierreFormateado: (item?.fondoCierre ?? item?.fondoContado) != null
                ? `$${Number(item.fondoCierre ?? item.fondoContado).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                : 'Sin registro',
              diferencia: item?.diferencia !== null && item?.diferencia !== undefined ? Number(item.diferencia) : 0,
              diferenciaFormateada: item?.diferencia !== null && item?.diferencia !== undefined 
                ? `$${Number(item.diferencia).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` 
                : 'Sin registro',
              numeroOperaciones: item?.numeroOperaciones !== null && item?.numeroOperaciones !== undefined 
                ? item.numeroOperaciones 
                : 0,
              codigoCaja: sinRegistro(item?.codigoCaja),
              nombreCaja: sinRegistro(item?.nombreCaja),
              descripcionCaja: sinRegistro(item?.descripcionCaja),
              rfcCliente: sinRegistro(item?.rfcCliente),
              codigoEstatusTurno: sinRegistro(item?.codigoEstatusTurno),
              observaciones: sinRegistro(item?.observaciones)
            };
          });

          const saldosActivos = new Map<number, number>();
          try {
            const ra: any = await lastValueFrom(this.turnosService.obtenerTurnosActivos());
            const la = ra?.data ?? ra ?? [];
            (Array.isArray(la) ? la : [la]).forEach((x: any) => { if (x?.id != null && x?.saldoActual != null) saldosActivos.set(Number(x.id), Number(x.saldoActual)); });
          } catch { /* sin activos */ }
          dataTransformada.forEach((row: any) => {
            const v = saldosActivos.get(Number(row?.id));
            row.fondoActualFormateado = v != null ? this.formatearMoneda(v) : 'Sin registro';
          });

          await Promise.all(dataTransformada.map(async (row: any) => {
            row.ultimoMov = null;
            if (row?.id == null) return;
            try {
              const r: any = await lastValueFrom(this.turnosService.obtenerMovimientosTurno(Number(row.id)));
              const raw = r?.data ?? r;
              const list: any[] = Array.isArray(raw) ? raw : raw?.movimientos ?? [];
              const ops = list.filter((m: any) => /repos|retir/i.test(String(m?.tipo || m?.tipoMovimiento?.nombre || m?.tipoMovimiento || '')));
              if (!ops.length) return;
              const u = ops.reduce((x: any, y: any) => (new Date(y?.fecha || y?.fechaMovimiento || 0).getTime() >= new Date(x?.fecha || x?.fechaMovimiento || 0).getTime() ? y : x));
              const sale = this.movSale(u);
              row.ultimoMov = { sale, texto: sale ? 'Retiró' : 'Repuso', monto: this.formatearMoneda(Math.abs(Number(u?.monto) || 0)) };
            } catch { /* sin movimientos */ }
          }));

          this.totalRegistros = totalRegistros;
          this.paginaActual = paginaActual;
          this.totalPaginas = totalPaginas;
          this.paginaActualData = dataTransformada;

          return {
            data: dataTransformada,
            totalCount: totalRegistros
          };
        } catch (err) {
          this.loading = false;
          console.error('Error en la solicitud de datos:', err);
          Swal.fire({
            title: '¡Error!',
            text: 'No se pudo obtener la informaci?n de turnos.',
            icon: 'error',
            background: '#0d121d',
            confirmButtonColor: '#3085d6',
            confirmButtonText: 'Confirmar',
          });
          return { data: [], totalCount: 0 };
        }
      }
    });

    function toNum(v: any): number | null {
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    }
  }

  onGridOptionChanged(e: any) {
    if (e.fullName !== 'searchPanel.text') return;

    const grid = this.dataGrid?.instance;
    const texto = (e.value ?? '').toString().trim().toLowerCase();
    if (!texto) {
      this.filtroActivo = '';
      grid?.option('dataSource', this.listaTurnos);
      return;
    }
    this.filtroActivo = texto;

    const filtered = this.paginaActualData.filter((row: any) => {
      const searchFields = [
        row.nombreCompletoCliente,
        row.nombreCompletoUsuario,
        row.codigoCaja,
        row.nombreCaja,
        row.estatusTurnoTexto,
        row.observaciones,
        row.rfcCliente
      ].map(f => (f || '').toString().toLowerCase());
      return searchFields.some(field => field.includes(texto));
    });

    grid?.option('dataSource', filtered);
  }

  abrirTurno() {
    // Cargar listas necesarias
    forkJoin({
      cajas: this.cajasService.obtenerCajas(),
      tesoreria: this.tesoreriaService.obtenerTesoreriaData(1, 100),
      estatusTurno: this.turnosService.obtenerEstatusTurno()
    }).subscribe({
      next: (responses) => {
        const cajasData = responses.cajas.data || [];
        this.listaCajas = cajasData
          .filter((c: any) => {
            const estatus = Number(c.idEstatusCaja);
            return estatus === 1 || estatus === 2;
          })
          .map((c: any) => ({
            ...c,
            id: Number(c.id),
            text: `${c.codigo || ''} - ${c.nombre || ''}`.trim() || `Caja ${c.id}`,
          }));

        this.listaTesoreria = (responses.tesoreria.data || []).map((t: any) => ({
          ...t,
          id: Number(t.id),
          text: `${t.nombreComercialSala || ''} - ${this.formatearFecha(t.fecha) || ''} - ${this.formatearMoneda(t.fondoInicial) || ''}`.trim()
        }));

        this.listaEstatusTurno = (responses.estatusTurno.data || []).map((e: any) => ({
          id: Number(e.id),
          text: e.nombre || e.nombreEstatusTurno || ''
        }));

        this.modalRef = this.modalService.open(this.modalAbrirTurno, {
          size: 'lg',
          windowClass: 'modal-holder modal-abrir-turno am-win',
          centered: true,
          backdrop: 'static',
          keyboard: true
        });
      },
      error: (error) => {
        Swal.fire({
          title: '¡Error!',
          text: 'No se pudieron cargar las listas necesarias.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  formatearFecha(fecha: string | null): string {
    if (!fecha) return '';
    try {
      const d = new Date(fecha);
      if (isNaN(d.getTime())) return '';
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const yyyy = d.getFullYear();
      return `${dd}/${mm}/${yyyy}`;
    } catch {
      return '';
    }
  }

  formatearMoneda(valor: number | null | undefined): string {
    if (valor === null || valor === undefined || isNaN(valor)) return '';
    return new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: 'MXN',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(valor);
  }

  private controlMontoTurnos(
    formKey: 'abrir' | 'cerrar' | 'reponer' | 'retirar' | 'suspender' | 'corte',
    controlName: 'fondoInicial' | 'fondoContado' | 'monto' | 'efectivoContado',
  ) {
    switch (formKey) {
      case 'abrir':
        return this.abrirTurnoForm.get(controlName);
      case 'cerrar':
        return this.cerrarTurnoForm.get(controlName);
      case 'reponer':
        return this.reponerTurnoForm.get(controlName);
      case 'retirar':
        return this.retirarTurnoForm.get(controlName);
      case 'suspender':
        return this.suspenderTurnoForm.get(controlName);
      case 'corte':
        return this.corteParcialForm.get(controlName);
      default:
        return null;
    }
  }

  onMontoTurnosInput(
    ev: Event,
    formKey: 'abrir' | 'cerrar' | 'reponer' | 'retirar' | 'suspender' | 'corte',
    controlName: 'fondoInicial' | 'fondoContado' | 'monto' | 'efectivoContado',
  ): void {
    aplicarMontoInputEnCampo(ev.target as HTMLInputElement, this.controlMontoTurnos(formKey, controlName));
  }

  onMontoTurnosBlur(
    ev: Event,
    formKey: 'abrir' | 'cerrar' | 'reponer' | 'retirar' | 'suspender' | 'corte',
    controlName: 'fondoInicial' | 'fondoContado' | 'monto' | 'efectivoContado',
  ): void {
    aplicarMontoBlurEnCampo(ev.target as HTMLInputElement, this.controlMontoTurnos(formKey, controlName));
  }

  guardarAbrirTurno() {
    if (this.abrirTurnoForm.invalid) {
      Swal.fire({
        title: '¡Atención!',
        text: 'Por favor complete todos los campos requeridos.',
        icon: 'warning',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Confirmar',
      });
      return;
    }

    const payload = {
      idCaja: this.abrirTurnoForm.value.idCaja,
      idTesoreria: this.abrirTurnoForm.value.idTesoreria,
      idEstatusTurno: this.abrirTurnoForm.value.idEstatusTurno,
      fondoInicial: Number(this.abrirTurnoForm.value.fondoInicial)
    };

    this.turnosService.abrirTurno(payload).subscribe({
      next: (response) => {
        Swal.fire({
          title: '¡Operación Exitosa!',
          text: 'Se ha abierto el turno de manera exitosa.',
          icon: 'success',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
        this.cerrarModal();
        this.abrirTurnoForm.reset();
        this.cargarMiTurnoActivo();
        this.setupDataSource();
        if (this.dataGrid) {
          this.dataGrid.instance.refresh();
        }
      },
      error: (error) => {
        Swal.fire({
          title: '¡Error!',
          text: error.error || 'No se pudo abrir el turno.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  /** Saldo que el sistema calcula por caja (de los turnos activos), para guiar el cierre. */
  saldoEsperadoPorCaja: Record<number, number> = {};

  get saldoEsperadoCerrar(): number | null {
    const id = Number(this.cerrarTurnoForm?.get('idCaja')?.value);
    return id && this.saldoEsperadoPorCaja[id] != null ? this.saldoEsperadoPorCaja[id] : null;
  }

  /** Contado − esperado; null si aún no hay ambos datos. */
  get diferenciaCerrar(): number | null {
    const esperado = this.saldoEsperadoCerrar;
    const raw = String(this.cerrarTurnoForm?.get('fondoContado')?.value ?? '').replace(/[^\d.-]/g, '');
    if (esperado == null || raw === '' || isNaN(Number(raw))) return null;
    return Math.round((Number(raw) - esperado) * 100) / 100;
  }

  /** Gerente/admin: cierra el turno de otro cajero (cierre forzado, requiere motivo). */
  cierreForzado = false;

  cerrarTurno() {
    this.cierreForzado = this.rolAcceso.puede('cerrarTurnoForzado');
    this.cerrarTurnoForm.reset({ idCaja: null, fondoContado: '', observaciones: '' });
    const obs = this.cerrarTurnoForm.get('observaciones');
    if (obs) {
      obs.setValidators(this.cierreForzado ? [Validators.required, Validators.minLength(5), Validators.maxLength(500)] : null);
      obs.updateValueAndValidity({ emitEvent: false });
    }
    this.listaCajasCerrarTurno = [];
    // Solo cajas con turno abierto: son las únicas que se pueden cerrar
    this.turnosService.obtenerTurnosActivos().subscribe({
      next: (resp) => {
        const data = resp?.data ?? resp;
        const turnos = Array.isArray(data) ? data : (data ? [data] : []);
        const vistos = new Set<number>();
        this.saldoEsperadoPorCaja = {};
        turnos.forEach((t: any) => {
          if (t?.caja?.id != null && t?.saldoActual != null) this.saldoEsperadoPorCaja[Number(t.caja.id)] = Number(t.saldoActual);
        });
        this.listaCajasCerrarTurno = turnos
          .filter((t: any) => t?.caja?.id != null && !vistos.has(Number(t.caja.id)) && vistos.add(Number(t.caja.id)))
          .map((t: any) => ({
            id: Number(t.caja.id),
            text: `${t.caja.codigo || ''} - ${t.caja.nombre || ''}`.replace(/^ - | - $/g, '').trim() || `Caja ${t.caja.id}`,
          }));
        this.modalRef = this.modalService.open(this.modalCerrarTurno, {
          size: 'lg',
          windowClass: 'modal-holder modal-cerrar-turno am-win',
          centered: true,
          backdrop: 'static',
          keyboard: true
        });
      },
      error: () => {
        Swal.fire({
          title: '¡Error!',
          text: 'No se pudieron cargar las cajas.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  formatearFechaHora(fecha: string | null): string {
    if (!fecha) return '';
    try {
      const d = new Date(fecha);
      if (isNaN(d.getTime())) return '';
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const yyyy = d.getFullYear();
      const hh = String(d.getHours()).padStart(2, '0');
      const min = String(d.getMinutes()).padStart(2, '0');
      return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
    } catch {
      return '';
    }
  }

  /** Turno abierto cuya bóveda es de un día anterior: ya caducó y hay que cerrarlo. */
  turnoCaducado(row: any): boolean {
    const f = String(row?.fechaTesoreria || '').slice(0, 10);
    return this.esTurnoAbierto(row) && /^\d{4}-\d{2}-\d{2}$/.test(f) && f < this.hoyYmd();
  }

  /** Fecha de hoy (hora local) como AAAA-MM-DD. */
  private hoyYmd(): string {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  esTurnoAbierto(row: any): boolean {
    const codigo = (row?.codigoEstatusTurno || '').toString().toUpperCase().trim();
    return codigo === 'ABIERTO';
  }

  esTurnoSuspendido(row: any): boolean {
    const codigo = (row?.codigoEstatusTurno || '').toString().toUpperCase().trim();
    return codigo === 'SUSPENDIDO';
  }

  private asegurarRolOperacionTurno(accion: AccionConControlRol): boolean {
    const rol = this.rolAcceso.obtenerRolUsuarioLogueado();
    if (!this.rolAcceso.puedeRealizarAccion(accion, rol)) {
      this.rolAcceso.mostrarAccesoDenegado(accion);
      return false;
    }
    return true;
  }

  abrirModalReponerDesdeFila(row: any) {
    if (!this.asegurarRolOperacionTurno('reponerEfectivoTurno')) {
      return;
    }
    if (!row?.idCaja) {
      Swal.fire({
        title: '¡Atención!',
        text: 'No hay caja asociada a este turno.',
        icon: 'warning',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Cerrar',
      });
      return;
    }
    const idPre = Number(row.idCaja);
    this.reponerTurnoForm.reset({ idCaja: null, monto: '', motivo: '' });
    this.listaCajasReponer = [];
    this.modalRef = this.modalService.open(this.modalReponerTurno, {
      size: 'lg',
      windowClass: 'modal-holder modal-reponer-turno am-win',
      centered: true,
      backdrop: 'static',
      keyboard: true
    });
    this.turnosService.obtenerTurnosActivos().subscribe({
      next: (response) => {
        this.listaCajasReponer = this.cajasConTurnoAbierto(response);
        if (this.listaCajasReponer.some((c) => c.id === idPre)) {
          this.reponerTurnoForm.patchValue({ idCaja: idPre });
        }
      },
      error: () => {
        Swal.fire({
          title: '¡Error!',
          text: 'No se pudieron cargar las cajas.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  abrirModalRetirarDesdeFila(row: any) {
    if (!this.asegurarRolOperacionTurno('retirarEfectivoTurno')) {
      return;
    }
    if (!row?.idCaja) {
      Swal.fire({
        title: '¡Atención!',
        text: 'No hay caja asociada a este turno.',
        icon: 'warning',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Cerrar',
      });
      return;
    }
    const idPre = Number(row.idCaja);
    this.retirarTurnoForm.reset({ idCaja: null, monto: '', motivo: '' });
    this.listaCajasRetirar = [];
    this.modalRef = this.modalService.open(this.modalRetirarTurno, {
      size: 'lg',
      windowClass: 'modal-holder modal-retirar-turno am-win',
      centered: true,
      backdrop: 'static',
      keyboard: true
    });
    this.turnosService.obtenerTurnosActivos().subscribe({
      next: (response) => {
        this.listaCajasRetirar = this.cajasConTurnoAbierto(response);
        if (this.listaCajasRetirar.some((c) => c.id === idPre)) {
          this.retirarTurnoForm.patchValue({ idCaja: idPre });
        }
      },
      error: () => {
        Swal.fire({
          title: '¡Error!',
          text: 'No se pudieron cargar las cajas.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  verSaldoCaja(idCaja: number) {
    if (idCaja == null || idCaja === undefined) {
      Swal.fire({
        title: '¡Atención!',
        text: 'No hay caja asociada a este turno.',
        icon: 'warning',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Cerrar',
      });
      return;
    }
    this.transaccionesService.obtenerSaldoCaja(Number(idCaja)).subscribe({
      next: (response: any) => {
        const data = response?.data ?? response;
        const saldo = data?.saldo ?? data?.monto ?? data;
        const saldoNum = typeof saldo === 'number' ? saldo : Number(saldo);
        const saldoFormateado = isNaN(saldoNum) ? (typeof saldo === 'string' ? saldo : 'N/A') : this.formatearMoneda(saldoNum);
        Swal.fire({
          title: '¡Saldo De Caja!',
          html: `<p class="mb-0">Saldo: <strong>${saldoFormateado}</strong></p>`,
          icon: 'info',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Cerrar',
        });
      },
      error: (error) => {
        Swal.fire({
          title: '¡Error!',
          text: error?.error?.message || error?.error || 'No se pudo obtener el saldo de la caja.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Cerrar',
        });
      }
    });
  }

  reponerTurno() {
    if (!this.asegurarRolOperacionTurno('reponerEfectivoTurno')) {
      return;
    }
    this.reponerTurnoForm.reset({ idCaja: null, monto: '', motivo: '' });
    this.listaCajasReponer = [];
    this.modalRef = this.modalService.open(this.modalReponerTurno, {
      size: 'lg',
      windowClass: 'modal-holder modal-reponer-turno am-win',
      centered: true,
      backdrop: 'static',
      keyboard: true
    });

    this.turnosService.obtenerTurnosActivos().subscribe({
      next: (response) => {
        this.listaCajasReponer = this.cajasConTurnoAbierto(response);
      },
      error: () => {
        Swal.fire({
          title: '¡Error!',
          text: 'No se pudieron cargar las cajas.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  /** Cajas con turno suspendido, tomadas de los turnos del grid. */
  private cajasConTurnoSuspendido(): { id: number; text: string }[] {
    const vistos = new Set<number>();
    return (this.paginaActualData || [])
      .filter((t: any) => /suspend/i.test(String(t?.nombreEstatusTurno || t?.estatusTurnoTexto || t?.codigoEstatusTurno || '')) && t?.idCaja != null && !vistos.has(Number(t.idCaja)) && vistos.add(Number(t.idCaja)))
      .map((t: any) => ({ id: Number(t.idCaja), text: [t.codigoCaja, t.nombreCaja].filter((x: any) => x && x !== 'Sin registro').join(' - ') || 'Caja ' + t.idCaja }));
  }

  /** Cajas que tienen turno abierto (GET /pos/turnos/activos), sin repetir. */
  private cajasConTurnoAbierto(response: any, soloMios = false): { id: number; text: string; saldo: number | null }[] {
    const raw = response?.data ?? response ?? [];
    let arr = Array.isArray(raw) ? raw : [raw];
    if (soloMios) {
      let u: any = null;
      try { u = JSON.parse(sessionStorage.getItem('user') || 'null'); } catch { u = null; }
      const yo = Number(u?.id ?? u?.idUsuario ?? u?.userId);
      arr = arr.filter((x: any) => Number(x?.cajero?.id) === yo);
    }
    const vistos = new Set<number>();
    return arr
      .filter((x: any) => x?.caja?.id != null && !vistos.has(Number(x.caja.id)) && vistos.add(Number(x.caja.id)))
      .map((x: any) => ({
        id: Number(x.caja.id),
        saldo: x?.saldoActual != null ? Number(x.saldoActual) : null,
        text: `${x.caja.codigo || ''} - ${x.caja.nombre || ''}`.replace(/^ - | - $/g, '').trim() || `Caja ${x.caja.id}`,
      }));
  }

  /**
   * GET /cajas/list: cajas operativas (idEstatusCaja 1 o 2). Reponer y corte parcial.
   */
  private mapearCajasDisponiblesReponer(response: any): { id: number; text: string }[] {
    const raw = response?.data ?? response ?? [];
    const arr = Array.isArray(raw) ? raw : [];
    return arr
      .filter((c: any) => {
        const estatus = Number(c.idEstatusCaja);
        return estatus === 1 || estatus === 2;
      })
      .map((c: any) => ({
        id: Number(c.id),
        text: `${c.codigo || ''} - ${c.nombre || ''}`.trim() || `Caja ${c.id}`,
      }));
  }

  suspenderTurno() {
    if (!this.asegurarRolOperacionTurno('suspenderTurno')) {
      return;
    }
    this.suspenderTurnoForm.reset({ idCaja: null, motivo: '', efectivoContado: '' });
    this.listaCajasSuspender = [];
    this.modalRef = this.modalService.open(this.modalSuspenderTurno, {
      size: 'lg',
      windowClass: 'modal-holder modal-suspender-turno am-win',
      centered: true,
      backdrop: 'static',
      keyboard: true
    });
    this.turnosService.obtenerTurnosActivos().subscribe({
      next: (response) => {
        this.listaCajasSuspender = this.cajasConTurnoAbierto(response);
      },
      error: (error) => {
        Swal.fire({
          title: '¡Error!',
          text: error?.error?.message || 'No se pudieron cargar las cajas.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  abrirModalSuspenderDesdeFila(row: any) {
    if (!this.asegurarRolOperacionTurno('suspenderTurno')) {
      return;
    }
    if (!row?.idCaja) {
      Swal.fire({
        title: '¡Atención!',
        text: 'No hay caja asociada a este turno.',
        icon: 'warning',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Cerrar',
      });
      return;
    }
    const idPre = Number(row.idCaja);
    this.suspenderTurnoForm.reset({ idCaja: null, motivo: '', efectivoContado: '' });
    this.listaCajasSuspender = [];
    this.modalRef = this.modalService.open(this.modalSuspenderTurno, {
      size: 'lg',
      windowClass: 'modal-holder modal-suspender-turno am-win',
      centered: true,
      backdrop: 'static',
      keyboard: true
    });
    this.turnosService.obtenerTurnosActivos().subscribe({
      next: (response) => {
        this.listaCajasSuspender = this.cajasConTurnoAbierto(response);
        if (this.listaCajasSuspender.some((c) => c.id === idPre)) {
          this.suspenderTurnoForm.patchValue({ idCaja: idPre });
        }
      },
      error: () => {
        Swal.fire({
          title: '¡Error!',
          text: 'No se pudieron cargar las cajas.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  guardarSuspenderTurno() {
    if (!this.asegurarRolOperacionTurno('suspenderTurno')) {
      return;
    }
    if (this.suspenderTurnoForm.invalid) {
      Swal.fire({
        title: '¡Atención!',
        text: 'Complete todos los campos requeridos (caja, motivo y efectivo contado).',
        icon: 'warning',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Confirmar',
      });
      return;
    }
    const payload = {
      idCaja: Number(this.suspenderTurnoForm.value.idCaja),
      motivo: (this.suspenderTurnoForm.value.motivo || '').trim(),
      efectivoContado: Number(this.suspenderTurnoForm.value.efectivoContado)
    };
    this.turnosService.suspenderTurno(payload).subscribe({
      next: () => {
        Swal.fire({
          title: '¡Operación Exitosa!',
          text: 'El turno se ha suspendido correctamente.',
          icon: 'success',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
        this.cerrarModal();
        this.suspenderTurnoForm.reset();
        this.cargarTurnosActivos();
        this.cargarMiTurnoActivo();
        this.setupDataSource();
        if (this.dataGrid?.instance) this.dataGrid.instance.refresh();
      },
      error: (error) => {
        Swal.fire({
          title: '¡Error!',
          text: error?.error?.message || error?.error || 'No se pudo suspender el turno.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  reactivarTurno() {
    if (!this.asegurarRolOperacionTurno('reactivarTurno')) {
      return;
    }
    this.reactivarTurnoForm.reset({ idCaja: null, observaciones: '' });
    this.listaCajasReactivar = [];
    this.modalRef = this.modalService.open(this.modalReactivarTurno, {
      size: 'lg',
      windowClass: 'modal-holder modal-reactivar-turno am-win',
      centered: true,
      backdrop: 'static',
      keyboard: true
    });
    this.cajasService.obtenerCajas().subscribe({
      next: (response) => {
        this.listaCajasReactivar = this.cajasConTurnoSuspendido();
      },
      error: () => {
        this.listaCajasReactivar = [];
        Swal.fire({
          title: '¡Error!',
          text: 'No se pudieron cargar las cajas.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  abrirModalReactivarDesdeFila(row: any) {
    if (!this.asegurarRolOperacionTurno('reactivarTurno')) {
      return;
    }
    if (!row?.idCaja) {
      Swal.fire({
        title: '¡Atención!',
        text: 'No hay caja asociada a este turno.',
        icon: 'warning',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Cerrar',
      });
      return;
    }
    const idPre = Number(row.idCaja);
    this.reactivarTurnoForm.reset({ idCaja: null, observaciones: '' });
    this.listaCajasReactivar = [];
    this.modalRef = this.modalService.open(this.modalReactivarTurno, {
      size: 'lg',
      windowClass: 'modal-holder modal-reactivar-turno am-win',
      centered: true,
      backdrop: 'static',
      keyboard: true
    });
    this.cajasService.obtenerCajas().subscribe({
      next: (response) => {
        this.listaCajasReactivar = this.cajasConTurnoSuspendido();
        if (this.listaCajasReactivar.some((c) => c.id === idPre)) {
          this.reactivarTurnoForm.patchValue({ idCaja: idPre });
        }
      },
      error: () => {
        Swal.fire({
          title: '¡Error!',
          text: 'No se pudieron cargar las cajas.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  guardarReactivarTurno() {
    if (!this.asegurarRolOperacionTurno('reactivarTurno')) {
      return;
    }
    if (this.reactivarTurnoForm.invalid) {
      Swal.fire({
        title: '¡Atención!',
        text: 'Seleccione la caja.',
        icon: 'warning',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Confirmar',
      });
      return;
    }
    const payload = {
      idCaja: Number(this.reactivarTurnoForm.value.idCaja),
      observaciones: (this.reactivarTurnoForm.value.observaciones || '').trim() || undefined
    };
    this.turnosService.reactivarTurno(payload).subscribe({
      next: () => {
        Swal.fire({
          title: '¡Operación Exitosa!',
          text: 'El turno se ha reactivado correctamente.',
          icon: 'success',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
        this.cerrarModal();
        this.reactivarTurnoForm.reset();
        this.cargarTurnosActivos();
        this.cargarMiTurnoActivo();
        this.setupDataSource();
        if (this.dataGrid?.instance) this.dataGrid.instance.refresh();
      },
      error: (error) => {
        Swal.fire({
          title: '¡Error!',
          text: error?.error?.message || error?.error || 'No se pudo reactivar el turno.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  corteParcial() {
    if (!this.asegurarRolOperacionTurno('corteParcialTurno')) {
      return;
    }
    this.corteParcialForm.reset({ idCaja: null, efectivoContado: '', observaciones: '' });
    this.listaCajasCorteParcial = [];
    this.corteParcialData = null;
    this.procesandoCorteParcial = false;
    this.modalRef = this.modalService.open(this.modalCorteParcial, {
      size: 'lg',
      windowClass: 'modal-holder modal-corte-parcial am-win',
      centered: true,
      backdrop: 'static',
      keyboard: true
    });
    this.turnosService.obtenerTurnosActivos().subscribe({
      next: (response) => {
        this.listaCajasCorteParcial = this.cajasConTurnoAbierto(response, true);
      },
      error: () => {
        this.listaCajasCorteParcial = [];
        Swal.fire({
          title: '¡Error!',
          text: 'No se pudieron cargar las cajas.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  abrirModalCorteParcialDesdeFila(row: any) {
    if (!this.asegurarRolOperacionTurno('corteParcialTurno')) {
      return;
    }
    if (!row?.idCaja) {
      Swal.fire({
        title: '¡Atención!',
        text: 'No hay caja asociada a este turno.',
        icon: 'warning',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Cerrar',
      });
      return;
    }
    const idPre = Number(row.idCaja);
    this.corteParcialForm.reset({ idCaja: null, efectivoContado: '', observaciones: '' });
    this.listaCajasCorteParcial = [];
    this.corteParcialData = null;
    this.procesandoCorteParcial = false;
    this.modalRef = this.modalService.open(this.modalCorteParcial, {
      size: 'lg',
      windowClass: 'modal-holder modal-corte-parcial am-win',
      centered: true,
      backdrop: 'static',
      keyboard: true
    });
    this.turnosService.obtenerTurnosActivos().subscribe({
      next: (response) => {
        this.listaCajasCorteParcial = this.cajasConTurnoAbierto(response, true);
        if (this.listaCajasCorteParcial.some((c) => c.id === idPre)) {
          this.corteParcialForm.patchValue({ idCaja: idPre });
        }
      },
      error: () => {
        Swal.fire({
          title: '¡Error!',
          text: 'No se pudieron cargar las cajas.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  /** Otro corte en el mismo modal (antes abría un modal encima del anterior). */
  nuevoCorteParcial() {
    this.corteParcialData = null;
    this.corteParcialForm.reset({ idCaja: null, efectivoContado: '', observaciones: '' });
  }

  guardarCorteParcial() {
    if (!this.asegurarRolOperacionTurno('corteParcialTurno')) {
      return;
    }
    if (this.corteParcialForm.invalid) {
      Swal.fire({
        title: '¡Atención!',
        text: 'Complete todos los campos requeridos (caja y efectivo contado).',
        icon: 'warning',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Confirmar',
      });
      return;
    }
    const payload = {
      idCaja: Number(this.corteParcialForm.value.idCaja),
      efectivoContado: Number(this.corteParcialForm.value.efectivoContado),
      observaciones: (this.corteParcialForm.value.observaciones || '').trim() || undefined
    };
    this.procesandoCorteParcial = true;
    this.turnosService.corteParcial(payload).subscribe({
      next: (response) => {
        this.procesandoCorteParcial = false;
        this.corteParcialData = response?.data ?? response ?? null;
        this.cargarTurnosActivos();
        this.cargarMiTurnoActivo();
        this.setupDataSource();
        if (this.dataGrid?.instance) this.dataGrid.instance.refresh();
      },
      error: (error) => {
        this.procesandoCorteParcial = false;
        Swal.fire({
          title: '¡Error!',
          text: error?.error?.message || error?.error || 'No se pudo realizar el corte parcial.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  retirarTurno() {
    if (!this.asegurarRolOperacionTurno('retirarEfectivoTurno')) {
      return;
    }
    this.retirarTurnoForm.reset({ idCaja: null, monto: '', motivo: '' });
    this.listaCajasRetirar = [];
    this.modalRef = this.modalService.open(this.modalRetirarTurno, {
      size: 'lg',
      windowClass: 'modal-holder modal-retirar-turno am-win',
      centered: true,
      backdrop: 'static',
      keyboard: true
    });

    this.turnosService.obtenerTurnosActivos().subscribe({
      next: (response) => {
        this.listaCajasRetirar = this.cajasConTurnoAbierto(response);
      },
      error: (error) => {
        Swal.fire({
          title: '¡Error!',
          text: error?.error?.message || 'No se pudieron cargar las cajas.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  guardarRetirarTurno() {
    if (!this.asegurarRolOperacionTurno('retirarEfectivoTurno')) {
      return;
    }
    if (this.retirarTurnoForm.invalid) {
      Swal.fire({
        title: '¡Atención!',
        text: 'Por favor complete todos los campos requeridos.',
        icon: 'warning',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Confirmar',
      });
      return;
    }

    const payload = {
      idCaja: Number(this.retirarTurnoForm.value.idCaja),
      monto: Number(this.retirarTurnoForm.value.monto),
      motivo: (this.retirarTurnoForm.value.motivo || '').trim()
    };

    this.turnosService.retirarTurno(payload).subscribe({
      next: () => {
        Swal.fire({
          title: '¡Operación Exitosa!',
          text: 'Se ha retirado efectivo de la caja correctamente.',
          icon: 'success',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
        this.cerrarModal();
        this.retirarTurnoForm.reset();
        this.cargarMiTurnoActivo();
        this.setupDataSource();
        if (this.dataGrid) {
          this.dataGrid.instance.refresh();
        }
      },
      error: (error) => {
        Swal.fire({
          title: '¡Error!',
          text: error?.error?.message || error?.error || 'No se pudo retirar el efectivo.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  guardarReponerTurno() {
    if (!this.asegurarRolOperacionTurno('reponerEfectivoTurno')) {
      return;
    }
    if (this.reponerTurnoForm.invalid) {
      Swal.fire({
        title: '¡Atención!',
        text: 'Por favor complete todos los campos requeridos.',
        icon: 'warning',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Confirmar',
      });
      return;
    }

    const motivo = (this.reponerTurnoForm.value.motivo || '').trim();
    const payload = {
      idCaja: Number(this.reponerTurnoForm.value.idCaja),
      monto: Number(this.reponerTurnoForm.value.monto),
      motivo
    };

    this.turnosService.reponerTurno(payload).subscribe({
      next: () => {
        Swal.fire({
          title: '¡Operación Exitosa!',
          text: 'Se ha repuesto efectivo a la caja correctamente.',
          icon: 'success',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
        this.cerrarModal();
        this.reponerTurnoForm.reset();
        this.cargarMiTurnoActivo();
        this.setupDataSource();
        if (this.dataGrid) {
          this.dataGrid.instance.refresh();
        }
      },
      error: (error) => {
        Swal.fire({
          title: '¡Error!',
          text: error?.error?.message || error?.error || 'No se pudo reponer el efectivo.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  guardarCerrarTurno() {
    if (this.cerrarTurnoForm.invalid) {
      Swal.fire({
        title: '¡Atención!',
        text: 'Por favor complete todos los campos requeridos.',
        icon: 'warning',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Confirmar',
      });
      return;
    }

    const idCaja = Number(this.cerrarTurnoForm.value.idCaja);
    if (idCaja == null || Number.isNaN(idCaja)) {
      Swal.fire({
        title: '¡Error!',
        text: 'Seleccione una caja v?lida.',
        icon: 'error',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Confirmar',
      });
      return;
    }

    const payload = {
      idCaja,
      fondoContado: Number(this.cerrarTurnoForm.value.fondoContado),
      observaciones: this.cerrarTurnoForm.value.observaciones || null
    };

    const peticion = this.cierreForzado
      ? this.turnosService.cerrarTurnoForzado({ idCaja, fondoContado: payload.fondoContado, motivo: String(payload.observaciones || '').trim() })
      : this.turnosService.cerrarTurno(payload);
    peticion.subscribe({
      next: (response) => {
        Swal.fire({
          title: '¡Operación Exitosa!',
          text: 'Se ha cerrado el turno de manera exitosa.',
          icon: 'success',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
        this.cerrarModal();
        this.cerrarTurnoForm.reset();
        this.cargarMiTurnoActivo();
        this.setupDataSource();
        if (this.dataGrid) {
          this.dataGrid.instance.refresh();
        }
      },
      error: (error) => {
        Swal.fire({
          title: '¡Error!',
          text: error.error || 'No se pudo cerrar el turno.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  consultarSaldoCaja() {
    this.saldoCajaData = null;
    this.consultarSaldoCajaForm.reset();
    this.cajasService.obtenerCajas().subscribe({
      next: (resp) => {
        this.listaCajasSaldo = this.mapearCajasDisponiblesReponer(resp);
        this.modalRef = this.modalService.open(this.modalConsultarSaldoCaja, {
          size: 'lg',
          windowClass: 'modal-holder modal-consultar-saldo-caja am-win',
          centered: true,
          backdrop: 'static',
          keyboard: true
        });
      },
      error: () => {
        Swal.fire({
          title: '¡Error!',
          text: 'No se pudieron cargar las cajas.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  nuevaConsultaSaldoCaja() {
    this.saldoCajaData = null;
  }

  buscarSaldoCaja() {
    if (this.consultarSaldoCajaForm.invalid) {
      Swal.fire({
        title: '¡Atención!',
        text: 'Seleccione una caja.',
        icon: 'warning',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Confirmar',
      });
      return;
    }
    const id = Number(this.consultarSaldoCajaForm.value.idCaja);
    this.consultandoSaldoCaja = true;
    this.transaccionesService.obtenerSaldoCaja(id).subscribe({
      next: (response) => {
        this.consultandoSaldoCaja = false;
        this.saldoCajaData = response?.data ?? response;
      },
      error: (err) => {
        this.consultandoSaldoCaja = false;
        Swal.fire({
          title: '¡Error!',
          text: err?.error?.message || err?.error || 'No se pudo obtener el saldo de la caja.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  cerrarModal() {
    if (this.modalRef) {
      this.modalRef.close();
      this.abrirTurnoForm.reset();
      this.cerrarTurnoForm.reset();
      this.reponerTurnoForm.reset();
      this.retirarTurnoForm.reset();
      this.suspenderTurnoForm.reset();
      this.reactivarTurnoForm.reset();
      this.corteParcialForm.reset();
      this.corteParcialData = null;
      this.procesandoCorteParcial = false;
      this.consultarSaldoCajaForm.reset();
      this.saldoCajaData = null;
      this.detalleTurnoData = null;
      this.loadingDetalleTurno = false;
    }
  }
}
