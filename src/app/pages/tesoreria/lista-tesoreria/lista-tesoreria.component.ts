import { dosDecimales } from 'src/app/shared/utils/validadores-monto';
import { animate, style, transition, trigger } from '@angular/animations';
import { Component, ElementRef, TemplateRef, ViewChild } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { NgbModal, NgbModalRef } from '@ng-bootstrap/ng-bootstrap';
import { DxDataGridComponent } from 'devextreme-angular';
import CustomStore from 'devextreme/data/custom_store';
import { lastValueFrom } from 'rxjs';
import { fadeInRightAnimation } from 'src/app/core/fade-in-right.animation';
import { RolAccesoService } from 'src/app/shared/services/rol-acceso.service';
import { TesoreriaService } from 'src/app/shared/services/tesoreria.service';
import { TurnosService } from 'src/app/shared/services/turnos.service';
import Swal from 'sweetalert2';
import {
  aplicarMontoBlurEnCampo,
  aplicarMontoInputEnCampo,
  textoMontoDesdeValorControl,
} from 'src/app/shared/utils/monto-input-formato.util';

/** Pestañas del panel Centro de Operaciones (mismo patrón que Promociones). */
export type TabAccionesBoveda = 'apertura' | 'efectivo';

/** Catálogo de estatus de bóveda (UI); alineado con `GET /catestatustesoreria/list`. */
const CATALOGO_ESTATUS_TESORERIA_UI: Record<
  string,
  { codigo: string; nombre: string; color: string; descripcion: string }
> = {
  '1': {
    codigo: 'ABIERTA',
    nombre: 'Abierta',
    color: '#22c55e',
    descripcion: 'Bóveda operativa',
  },
  '2': {
    codigo: 'CERRANDO',
    nombre: 'En cierre',
    color: '#f59e0b',
    descripcion: 'Bóveda en proceso de cierre',
  },
  '3': {
    codigo: 'CERRADA',
    nombre: 'Cerrada',
    color: '#6b7280',
    descripcion: 'Bóveda cerrada del día',
  },
};

const promoTabPanelAnimation = trigger('promoTabPanel', [
  transition('* => *', [
    style({ opacity: 0, transform: 'translateY(10px)' }),
    animate('260ms cubic-bezier(0.33, 1, 0.68, 1)', style({ opacity: 1, transform: 'translateY(0)' })),
  ]),
]);

@Component({
  selector: 'app-lista-tesoreria',
  templateUrl: './lista-tesoreria.component.html',
  styleUrl: './lista-tesoreria.component.scss',
  animations: [fadeInRightAnimation, promoTabPanelAnimation],
})
export class ListaTesoreriaComponent {
  public mensajeAgrupar: string = 'Arrastre un encabezado de columna aquí para agrupar por esa columna';
  public listaTesoreria: any;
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

  /** Pestaña visible del panel de acciones rápidas. */
  tabAcciones: TabAccionesBoveda = 'apertura';

  @ViewChild('modalResumen', { static: false }) modalResumen!: TemplateRef<any>;
  @ViewChild('modalBovedaAbiertaSala', { static: false }) modalBovedaAbiertaSala!: TemplateRef<any>;
  @ViewChild('modalHistorial', { static: false }) modalHistorial!: TemplateRef<any>;
  @ViewChild('modalCerrarTesoreria', { static: false }) modalCerrarTesoreria!: TemplateRef<any>;
  @ViewChild('modalReponerTesoreria', { static: false }) modalReponerTesoreria!: TemplateRef<any>;
  @ViewChild('modalRetirarTesoreria', { static: false }) modalRetirarTesoreria!: TemplateRef<any>;

  @ViewChild('inpFondoContadoCerrar', { static: false }) inpFondoContadoCerrar?: ElementRef<HTMLInputElement>;
  @ViewChild('inpMontoReponer', { static: false }) inpMontoReponer?: ElementRef<HTMLInputElement>;
  @ViewChild('inpMontoRetirar', { static: false }) inpMontoRetirar?: ElementRef<HTMLInputElement>;
  
  public resumenData: any = null;
  /** Respuesta de bóveda abierta por sala (`GET .../abierta/creada/sala/{id}`). */
  bovedaAbiertaSalaData: any = null;
  /** Sin bóveda abierta: mismo modal con mensaje claro. */
  bovedaAbiertaSalaVacio: { mensaje: string; nombreSala?: string } | null = null;
  public historialData: any[] = [];
  /** Historial listo para pantalla: signo, saldo después de cada movimiento y totales. */
  historialVista: { items: any[]; entro: number; salio: number; saldo: number } = { items: [], entro: 0, salio: 0, saldo: 0 };
  calcularHistorial(): void {
    const lista = [...(this.historialData || [])].sort((a: any, b: any) => String(a?.fecha).localeCompare(String(b?.fecha)) || (Number(a?.id) - Number(b?.id)));
    let saldo = 0, entro = 0, salio = 0;
    const items = lista.map((m: any) => {
      const tipo = this.txtBoveda(m?.tipo || m?.tipoMovimiento || 'Movimiento');
      const monto = Number(m?.monto) || 0;
      let k: 'base' | 'pos' | 'neg' = 'pos';
      if (/apertura/i.test(tipo)) k = 'base';
      else if (m?.entraBoveda != null) k = Number(m.entraBoveda) === 1 ? 'pos' : 'neg';
      // Sin dato del API: misma clave de tipo para bóveda y turno. Con referencia = operación de bóveda (reponer entra, retirar sale); sin referencia = operación de turno (reponer sale a la caja, retiro regresa de la caja).
      else if (/dotaci/i.test(tipo)) k = 'neg';
      else if (/devoluci/i.test(tipo)) k = 'pos';
      else if (/repos/i.test(tipo)) k = m?.referencia ? 'pos' : 'neg';
      else if (/retir/i.test(tipo)) k = m?.referencia ? 'neg' : 'pos';
      if (k === 'base') saldo = monto;
      else if (k === 'neg') { saldo -= monto; salio += monto; }
      else { saldo += monto; entro += monto; }
      const ico = k === 'base' ? 'fa-door-open' : /dotaci/i.test(tipo) ? 'fa-cash-register' : /devoluci/i.test(tipo) ? 'fa-undo' : (k === 'neg' ? 'fa-arrow-down' : 'fa-arrow-up');
      return { ...m, tipoTxt: tipo, conceptoTxt: this.txtBoveda(m?.concepto || ''), k, ico, saldoDespues: saldo };
    }).reverse();
    this.historialVista = { items, entro, salio, saldo };
  }

  txtBoveda(v: string): string {
    return String(v || '').replace(/Tesorer[ií]as/g, 'Bóvedas').replace(/tesorer[ií]as/g, 'bóvedas').replace(/Tesorer[ií]a/g, 'Bóveda').replace(/tesorer[ií]a/g, 'bóveda');
  }

  private modalRef?: NgbModalRef;

  // Formulario para cerrar bóveda
  cerrarTesoreriaForm: FormGroup;
  public listaTesoreriaAbierta: any[] = [];

  // Formulario para reponer bóveda
  reponerTesoreriaForm: FormGroup;
  public listaTesoreriaReponer: any[] = [];

  // Formulario para retirar bóveda
  retirarTesoreriaForm: FormGroup;
  public listaTesoreriaRetirar: any[] = [];

  loadingAcciones = false;

  constructor(
    private router: Router,
    private tesoreriaService: TesoreriaService,
    private modalService: NgbModal,
    private fb: FormBuilder,
    private rolAcceso: RolAccesoService,
    private turnosService: TurnosService,
  ) {
    this.showFilterRow = true;
    this.showHeaderFilter = true;
    this.cerrarTesoreriaForm = this.fb.group({
      idTesoreria: [null, Validators.required],
      fondoContado: [null as number | null, [Validators.required, Validators.min(0.01), dosDecimales]],
      observaciones: ['']
    });
    this.reponerTesoreriaForm = this.fb.group({
      idTesoreria: [null, Validators.required],
      monto: [null as number | null, [Validators.required, Validators.min(0.01), dosDecimales]],
      referencia: [''],
      observaciones: ['']
    });
    this.retirarTesoreriaForm = this.fb.group({
      idTesoreria: [null, Validators.required],
      monto: [null as number | null, [Validators.required, Validators.min(0.01), dosDecimales]],
      referencia: [''],
      observaciones: ['']
    });
  }

  /** Turnos abiertos por bóveda (para la lista de Cerrar Bóveda). null = consultando. */
  turnosAbiertosPorBoveda: Record<number, number | null> = {};

  private cargarTurnosDeBovedas(): void {
    this.turnosAbiertosPorBoveda = {};
    (this.listaTesoreriaAbierta || []).forEach((b: any) => {
      const id = Number(b.id);
      this.turnosAbiertosPorBoveda[id] = null;
      this.tesoreriaService.obtenerResumenCompletoTesoreria(id).subscribe({
        next: (r: any) => { const d = r?.data ?? r; this.turnosAbiertosPorBoveda[id] = this.num(d?.turnosAbiertos); },
        error: () => { this.turnosAbiertosPorBoveda[id] = 0; },
      });
    });
  }

  turnosDe(id: any): number | null {
    const v = this.turnosAbiertosPorBoveda[Number(id)];
    return v === undefined ? null : v;
  }

  /** La bóveda elegida ya no tiene turnos abiertos: se puede contar y cerrar. */
  get bovedaListaParaCerrar(): boolean {
    const id = this.cerrarTesoreriaForm?.get('idTesoreria')?.value;
    return !!id && this.turnosDe(id) === 0;
  }

  /** Turnos abiertos de la bóveda elegida, para cerrarlos aquí mismo. */
  turnosBoveda: any[] = [];
  cargandoTurnosBoveda = false;
  cierreTurnoForzado = false;

  private cargarTurnosBoveda(b: any): void {
    this.turnosBoveda = [];
    if (!b || this.turnosDe(b.id) === 0) return;
    this.cierreTurnoForzado = this.rolAcceso.puede('cerrarTurnoForzado');
    this.cargandoTurnosBoveda = true;
    this.turnosService.obtenerTurnosActivos().subscribe({
      next: (r: any) => {
        const lista: any[] = Array.isArray(r?.data) ? r.data : Array.isArray(r) ? r : [];
        const idSala = Number(b.idSala);
        const sala = String(b.nombreSala || '').trim().toLowerCase();
        this.turnosBoveda = lista
          .filter((x: any) => (idSala && Number(x?.sala?.id) === idSala) || (!idSala && String(x?.sala?.nombre || '').trim().toLowerCase() === sala))
          .map((x: any) => ({ ...x, contado: '', motivo: '', guardando: false }));
        this.cargandoTurnosBoveda = false;
      },
      error: () => { this.cargandoTurnosBoveda = false; },
    });
  }

  /** Monto del turno con el mismo formato de moneda del sistema (guarda el número en tu.contadoNum). */
  private ctrlTurno(tu: any): any {
    return { setValue: (v: number | null) => { tu.contadoNum = v; tu.contado = v == null ? '' : String(v); }, updateValueAndValidity: () => {} };
  }

  onMontoTurnoBoveda(ev: Event, tu: any): void {
    aplicarMontoInputEnCampo(ev.target as HTMLInputElement, this.ctrlTurno(tu));
  }

  onMontoTurnoBovedaBlur(ev: Event, tu: any): void {
    aplicarMontoBlurEnCampo(ev.target as HTMLInputElement, this.ctrlTurno(tu));
  }

  difTurno(tu: any): number | null {
    const raw = String(tu?.contado ?? '').replace(/[^\d.]/g, '');
    if (raw === '' || isNaN(Number(raw)) || tu?.saldoActual == null) return null;
    return Math.round((Number(raw) - Number(tu.saldoActual)) * 100) / 100;
  }

  puedeCerrarTurno(tu: any): boolean {
    const raw = String(tu?.contado ?? '').replace(/[^\d.]/g, '');
    if (raw === '' || isNaN(Number(raw)) || Number(raw) < 0 || tu?.guardando) return false;
    return !this.cierreTurnoForzado || String(tu?.motivo || '').trim().length >= 5;
  }

  cerrarTurnoDesdeBoveda(tu: any): void {
    if (!this.puedeCerrarTurno(tu)) return;
    const fondoContado = Math.round(Number(String(tu.contado).replace(/[^\d.]/g, '')) * 100) / 100;
    const idCaja = Number(tu?.caja?.id);
    tu.guardando = true;
    const peticion = this.cierreTurnoForzado
      ? this.turnosService.cerrarTurnoForzado({ idCaja, fondoContado, motivo: String(tu.motivo).trim() })
      : this.turnosService.cerrarTurno({ idCaja, fondoContado, observaciones: null });
    peticion.subscribe({
      next: () => {
        this.turnosBoveda = this.turnosBoveda.filter((x: any) => x !== tu);
        const id = Number(this.cerrarTesoreriaForm.get('idTesoreria')?.value);
        const b = (this.listaTesoreriaAbierta || []).find((x: any) => Number(x.id) === id);
        this.turnosAbiertosPorBoveda[id] = this.turnosBoveda.length;
        if (b) this.elegirBovedaCerrar(b);
        Swal.fire({
          title: '¡Turno Cerrado!',
          text: `La caja ${tu?.caja?.codigo || ''} quedó cerrada y su efectivo regresó a la bóveda.`,
          icon: 'success', background: '#0d121d', confirmButtonColor: '#3085d6', confirmButtonText: 'Confirmar',
          timer: 2200,
        });
      },
      error: (e: any) => {
        tu.guardando = false;
        Swal.fire({
          title: '¡Error!',
          text: e?.error?.message || 'No se pudo cerrar el turno.',
          icon: 'error', background: '#0d121d', confirmButtonColor: '#3085d6', confirmButtonText: 'Confirmar',
        });
      },
    });
  }

  /** Pone en el campo de conteo de la bóveda lo que debe haber (el usuario solo confirma o corrige). */
  private prellenarConteoBoveda(): void {
    if (this.saldoEsperadoBoveda == null) return;
    const v = Math.round(this.saldoEsperadoBoveda * 100) / 100;
    this.cerrarTesoreriaForm.get('fondoContado')?.setValue(v);
    setTimeout(() => {
      const el = this.inpFondoContadoCerrar?.nativeElement;
      if (el) el.value = v.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    });
  }

  irATurnos(): void {
    this.cerrarModal();
    this.router.navigate(['/turnos']);
  }

  /** Saldo que según el sistema debe haber en la bóveda elegida para cerrar. */
  Math = Math;
  saldoEsperadoBoveda: number | null = null;
  resumenBoveda: any = null;
  /** AAAA-MM-DD a DD/MM/AAAA sin pasar por zona horaria. */
  fechaYmd(v: any): string { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : this.formatearFecha(v); }
  num(v: any): number { const n = Number(v); return Number.isFinite(n) ? n : 0; }
  cargandoSaldoBoveda = false;

  elegirBovedaCerrar(t: any): void {
    this.cerrarTesoreriaForm.get('idTesoreria')?.setValue(t.id);
    this.cargarTurnosBoveda(t);
    this.saldoEsperadoBoveda = null;
    this.cargandoSaldoBoveda = true;
    this.resumenBoveda = null;
    this.tesoreriaService.obtenerResumenCompletoTesoreria(Number(t.id)).subscribe({
      next: (r: any) => { this.resumenBoveda = r?.data ?? r ?? null; if (this.resumenBoveda) this.turnosAbiertosPorBoveda[Number(t.id)] = this.num(this.resumenBoveda.turnosAbiertos); },
      error: () => { this.resumenBoveda = null; },
    });
    this.tesoreriaService.obtenerSaldoTesoreria(Number(t.id)).subscribe({
      next: (r: any) => {
        const d = r?.data ?? r;
        const v = d?.saldo ?? d?.saldoActual ?? d?.monto ?? d;
        this.saldoEsperadoBoveda = v == null || isNaN(Number(v)) ? null : Number(v);
        this.cargandoSaldoBoveda = false;
      },
      error: () => {
        const v = t?.saldoActual;
        this.saldoEsperadoBoveda = v == null || isNaN(Number(v)) ? null : Number(v);
        this.cargandoSaldoBoveda = false;
      },
    });
  }

  get diferenciaBoveda(): number | null {
    const esperado = this.saldoEsperadoBoveda;
    const raw = String(this.cerrarTesoreriaForm?.get('fondoContado')?.value ?? '').replace(/[^\d.-]/g, '');
    if (esperado == null || raw === '' || isNaN(Number(raw))) return null;
    return Math.round((Number(raw) - esperado) * 100) / 100;
  }

  onMontoCerrarInput(ev: Event): void {
    aplicarMontoInputEnCampo(ev.target as HTMLInputElement, this.cerrarTesoreriaForm.get('fondoContado'));
  }

  onMontoCerrarBlur(ev: Event): void {
    aplicarMontoBlurEnCampo(ev.target as HTMLInputElement, this.cerrarTesoreriaForm.get('fondoContado'));
  }

  onMontoReponerInput(ev: Event): void {
    aplicarMontoInputEnCampo(ev.target as HTMLInputElement, this.reponerTesoreriaForm.get('monto'));
  }

  onMontoReponerBlur(ev: Event): void {
    aplicarMontoBlurEnCampo(ev.target as HTMLInputElement, this.reponerTesoreriaForm.get('monto'));
  }

  onMontoRetirarInput(ev: Event): void {
    aplicarMontoInputEnCampo(ev.target as HTMLInputElement, this.retirarTesoreriaForm.get('monto'));
  }

  onMontoRetirarBlur(ev: Event): void {
    aplicarMontoBlurEnCampo(ev.target as HTMLInputElement, this.retirarTesoreriaForm.get('monto'));
  }

  private refrescarVistasMontosModalesBoveda(): void {
    const sync = (ref: ElementRef<HTMLInputElement> | undefined, form: FormGroup, key: string) => {
      const el = ref?.nativeElement;
      if (!el) {
        return;
      }
      el.value = textoMontoDesdeValorControl(form.get(key)?.value);
    };
    sync(this.inpFondoContadoCerrar, this.cerrarTesoreriaForm, 'fondoContado');
    sync(this.inpMontoReponer, this.reponerTesoreriaForm, 'monto');
    sync(this.inpMontoRetirar, this.retirarTesoreriaForm, 'monto');
  }

  private despuesDeAbrirModalBoveda(): void {
    setTimeout(() => this.refrescarVistasMontosModalesBoveda(), 50);
  }

  ngOnInit() {
    this.setupDataSource();
  }

  setTabAcciones(tab: TabAccionesBoveda): void {
    this.tabAcciones = tab;
  }

  esTabAcciones(tab: TabAccionesBoveda): boolean {
    return this.tabAcciones === tab;
  }

  /** Bóvedas abiertas (sin fecha de cierre) en la página actual del grid */
  get abiertasPagina(): number {
    return (this.paginaActualData || []).filter((r: any) => !r?.fechaCierre && !r?.fechaCierreFormateada?.trim?.()).length;
  }

  agregar() {
    this.router.navigateByUrl('/tesoreria/agregar-tesoreria');
  }

  actualizarTesoreria(id: Number) {
    this.router.navigateByUrl('/tesoreria/editar-tesoreria/' + id);
  }

  formatearFecha(fecha: string | null): string {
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
  }

  /**
   * Fecha contable `YYYY-MM-DD` sin pasar por medianoche UTC (evita cambio de día en zona local).
   */
  formatearFechaContable(fecha: string | null | undefined): string {
    if (fecha == null || String(fecha).trim() === '') {
      return 'Sin registro';
    }
    const s = String(fecha).trim();
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (m) {
      return `${m[3]}/${m[2]}/${m[1]}`;
    }
    return this.formatearFecha(s);
  }

  formatearFechaHora(fecha: string | null): string {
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
  }

  /**
   * ISO con `Z` (UTC): componentes UTC para alinear la hora con el JSON del servicio (mismo criterio que historial de monederos).
   */
  formatearFechaHoraUtc(fecha: string | null | undefined): string {
    if (fecha == null || String(fecha).trim() === '') {
      return 'Sin registro';
    }
    try {
      const d = new Date(fecha);
      if (isNaN(d.getTime())) {
        return 'Sin registro';
      }
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const yyyy = d.getFullYear();
      const hh = String(d.getHours()).padStart(2, '0');
      const min = String(d.getMinutes()).padStart(2, '0');
      return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
    } catch {
      return 'Sin registro';
    }
  }

  formatearMoneda(valor: number | null | undefined): string {
    if (valor === null || valor === undefined) return 'Sin registro';
    return `$${Number(valor).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  /** Bóveda abierta con fecha de un día anterior: ya caducó y hay que cerrarla. */
  bovedaCaducada(row: any): boolean {
    const codigo = String(row?.codigoEstatusTesoreria ?? '').toUpperCase().trim();
    const abierta = Number(row?.idEstatusTesoreria) === 1 || codigo === 'ABIERTA';
    const f = String(row?.fecha || '').slice(0, 10);
    return abierta && /^\d{4}-\d{2}-\d{2}$/.test(f) && f < this.hoyYmd();
  }

  /** Fecha de hoy (hora local) como AAAA-MM-DD. */
  private hoyYmd(): string {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  /**
   * Metadatos de estatus de bóveda para chips (color del catálogo).
   */
  metaEstatusTesoreriaParaVista(d: any): { codigo: string; nombre: string; color: string; descripcion: string } {
    const idRaw = d?.idEstatusTesoreria;
    const id = idRaw != null ? String(idRaw).trim() : '';
    if (id && CATALOGO_ESTATUS_TESORERIA_UI[id]) {
      return CATALOGO_ESTATUS_TESORERIA_UI[id];
    }
    const cod = String(
      d?.codigoEstatusTesoreria ?? d?.codigo ?? (typeof d?.estatus === 'string' ? d.estatus : '') ?? ''
    )
      .trim()
      .toUpperCase();
    const porCodigo = Object.values(CATALOGO_ESTATUS_TESORERIA_UI).find((e) => e.codigo === cod);
    if (porCodigo) {
      return porCodigo;
    }
    const nombreBusq = String(d?.nombreEstatusTesoreria ?? d?.nombre ?? '').trim();
    if (nombreBusq) {
      const porNombreLbl = Object.values(CATALOGO_ESTATUS_TESORERIA_UI).find(
        (e) => e.nombre.toLowerCase() === nombreBusq.toLowerCase()
      );
      if (porNombreLbl) {
        return porNombreLbl;
      }
    }
    return {
      codigo: cod || '—',
      nombre: String(d?.nombreEstatusTesoreria ?? d?.nombre ?? d?.estatus ?? 'Sin dato'),
      color: '#64748b',
      descripcion: '',
    };
  }

  /** Estatus bóveda para el modal «Resumen» (misma pill que bóveda abierta por sala). */
  metaEstatusDesdeResumen(r: any): { codigo: string; nombre: string; color: string; descripcion: string } {
    return this.metaEstatusTesoreriaParaVista({
      idEstatusTesoreria: r?.idEstatusTesoreria,
      codigoEstatusTesoreria: r?.codigoEstatusTesoreria,
      nombreEstatusTesoreria: r?.nombreEstatusTesoreria,
      estatus: typeof r?.estatus === 'string' ? r.estatus : undefined,
    });
  }

  /** Nombre completo + cuenta de quien abrió (concatenado). */
  basPct(d: any): number {
    const f = Number(d?.fondoInicial) || 0, s = Number(d?.saldoActual) || 0;
    return f > 0 ? Math.max(0, Math.min(100, Math.round((s / f) * 100))) : 0;
  }

  basSalio(d: any): number {
    return Math.max(0, (Number(d?.fondoInicial) || 0) - (Number(d?.saldoActual) || 0));
  }

  partesBoveda(txt: string): string[] {
    return (txt || '').split(' - ').map((p) => p.replace(/^Fondo:\s*/i, '').trim());
  }

  basTitulo(txt: string): string {
    return (txt || '').toLowerCase().replace(/(^|\s)(\S)/g, (m, a, c) => a + c.toUpperCase());
  }

  basIniciales(txt: string): string {
    const p = (txt || '').split('·')[0].trim().split(/\s+/).filter(Boolean);
    return ((p[0]?.[0] || '') + (p[1]?.[0] || '')).toUpperCase() || '?';
  }

  textoUsuarioAperturaBoveda(u: any): string {
    if (u == null || typeof u !== 'object') {
      return 'Sin registro';
    }
    const partes = [
      u.nombre,
      u.apellidoPaterno,
      u.apellidoMaterno,
    ]
      .map((p: unknown) => (p == null ? '' : String(p).trim()))
      .filter((s: string) => s.length > 0);
    const nombreCompleto = partes.join(' ').trim();
    const userName = u.userName != null ? String(u.userName).trim() : '';
    if (nombreCompleto && userName) {
      return `${nombreCompleto} · ${userName}`;
    }
    if (nombreCompleto) {
      return nombreCompleto;
    }
    if (userName) {
      return userName;
    }
    return 'Sin registro';
  }

  nombreSalaDesdeBovedaAbierta(d: any): string {
    const desdeApi = d?.sala?.nombre ?? d?.nombreSala ?? d?.nombreComercialSala;
    if (desdeApi != null && String(desdeApi).trim()) {
      return String(desdeApi).trim();
    }
    return 'Sala';
  }

  observacionesBovedaNoVacias(texto: unknown): boolean {
    return texto != null && String(texto).trim().length > 0;
  }

  cerrarModalBovedaAbiertaSala(): void {
    this.bovedaAbiertaSalaData = null;
    this.bovedaAbiertaSalaVacio = null;
    if (this.modalRef) {
      this.modalRef.close();
    }
  }

  private abrirModalBovedaAbiertaSala(): void {
    this.modalRef = this.modalService.open(this.modalBovedaAbiertaSala, {
      size: 'lg',
      windowClass: 'modal-holder modal-boveda-abierta-sala am-win',
      centered: true,
      backdrop: 'static',
      keyboard: true,
    });
  }

  /** Texto seguro para usar dentro de `html` en SweetAlert2. */
  private escapeHtml(texto: string): string {
    return String(texto ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  verResumen(id: number) {
    this.tesoreriaService.obtenerResumenCompletoTesoreria(id).subscribe({
      next: (response: any) => {
        this.resumenData = response.data || response;
        this.modalRef = this.modalService.open(this.modalResumen, {
          size: 'lg',
          windowClass: 'modal-holder modal-resumen am-win',
          centered: true,
          backdrop: 'static',
          keyboard: true
        });
      },
      error: (error) => {
        Swal.fire({
          title: '¡Error!',
          text: error.error || 'No se pudo obtener el resumen.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  cerrarResumen() {
    if (this.modalRef) {
      this.modalRef.close();
    }
  }

  verHistorial(id: number) {
    this.tesoreriaService.obtenerHistorialMovimientosTesoreria(id).subscribe({
      next: (response: any) => {
        this.historialData = response.data || response || [];
        this.calcularHistorial();
        this.modalRef = this.modalService.open(this.modalHistorial, {
          size: 'lg',
          windowClass: 'modal-holder modal-historial am-win',
          centered: true,
          backdrop: 'static',
          keyboard: true
        });
      },
      error: (error) => {
        Swal.fire({
          title: '¡Error!',
          text: error.error || 'No se pudo obtener el historial.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  cerrarHistorial() {
    if (this.modalRef) {
      this.modalRef.close();
    }
  }

  verSaldo(id: number) {
    this.tesoreriaService.obtenerSaldoTesoreria(id).subscribe({
      next: (response: any) => {
        const data = response?.data ?? response;
        const saldo = data?.saldo ?? data?.monto ?? data;
        const saldoNum = typeof saldo === 'number' ? saldo : Number(saldo);
        const saldoFormateado = isNaN(saldoNum) ? (typeof saldo === 'string' ? saldo : 'N/A') : this.formatearMoneda(saldoNum);
        Swal.fire({
          title: '¡Saldo De Bóveda!',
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
          text: error?.error?.message || error?.error || 'No se pudo obtener el saldo de bóveda.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Cerrar',
        });
      }
    });
  }

  getIconoMovimiento(tipo: string): { class: string, icon: string } {
    const tipoLower = (tipo || '').toLowerCase();
    if (tipoLower.includes('retir')) {
      return { class: 'icon-retiro', icon: 'fa-arrow-down' };
    } else if (tipoLower.includes('repon')) {
      return { class: 'icon-reposicion', icon: 'fa-arrow-up' };
    } else if (tipoLower.includes('apertura') || tipoLower.includes('abrir')) {
      return { class: 'icon-apertura', icon: 'fa-door-open' };
    } else if (tipoLower.includes('dotación') || tipoLower.includes('dotacion')) {
      return { class: 'icon-dotacion', icon: 'fa-hand-holding-usd' };
    } else if (tipoLower.includes('devolucion')) {
      return { class: 'icon-devolucion', icon: 'fa-undo' };
    } else if (tipoLower.includes('cierre') || tipoLower.includes('cerrar')) {
      return { class: 'icon-cierre', icon: 'fa-door-closed' };
    }
    return { class: 'icon-otro', icon: 'fa-exchange-alt' };
  }

  activar(rowData: any) {
    Swal.fire({
      title: '¡Activar!',
      html: `¿Está seguro que requiere activar este registro de bóveda?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Confirmar',
      cancelButtonText: 'Cancelar',
      background: '#0d121d'
    }).then((result) => {
      if (result.value) {
        this.tesoreriaService.updateEstatus(rowData.id, 1).subscribe({
          next: (response) => {
            Swal.fire({
              title: '¡Confirmación Realizada!',
              html: `El registro ha sido activado.`,
              icon: 'success',
              background: '#0d121d',
              confirmButtonColor: '#3085d6',
              confirmButtonText: 'Confirmar',
            });
            this.setupDataSource();
            if (this.dataGrid && this.dataGrid.instance) {
              this.dataGrid.instance.refresh();
            }
          },
          error: (error) => {
            Swal.fire({
              title: '¡Error!',
              text: error.error || 'No se pudo activar el registro de bóveda.',
              icon: 'error',
              background: '#0d121d',
              confirmButtonColor: '#3085d6',
              confirmButtonText: 'Confirmar',
            });
          }
        });
      }
    });
  }

  desactivar(rowData: any) {
    Swal.fire({
      title: '¡Desactivar!',
      html: `¿Está seguro que requiere desactivar este registro de bóveda?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Confirmar',
      cancelButtonText: 'Cancelar',
      background: '#0d121d'
    }).then((result) => {
      if (result.value) {
        this.tesoreriaService.updateEstatus(rowData.id, 0).subscribe({
          next: (response) => {
            Swal.fire({
              title: '¡Confirmación Realizada!',
              html: `El registro ha sido desactivado.`,
              icon: 'success',
              background: '#0d121d',
              confirmButtonColor: '#3085d6',
              confirmButtonText: 'Confirmar',
            });
            this.setupDataSource();
            if (this.dataGrid && this.dataGrid.instance) {
              this.dataGrid.instance.refresh();
            }
          },
          error: (error) => {
            Swal.fire({
              title: '¡Error!',
              text: error.error || 'No se pudo desactivar el registro de bóveda.',
              icon: 'error',
              background: '#0d121d',
              confirmButtonColor: '#3085d6',
              confirmButtonText: 'Confirmar',
            });
          }
        });
      }
    });
  }

  /** GET tesorerias/abierta/creada/sala/{idSala} — modal de detalle (no SweetAlert). */
  verBovedaAbiertaSala(rowData: any) {
    const idSala = rowData.idSala ?? rowData.id_sala ?? rowData.sala?.id;
    if (!idSala) {
      Swal.fire({
        title: '¡Atención!',
        text: 'No se encontró el identificador de la sala para consultar.',
        icon: 'warning',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Confirmar',
      });
      return;
    }
    this.bovedaAbiertaSalaData = null;
    this.bovedaAbiertaSalaVacio = null;
    this.tesoreriaService.obtenerTesoreriaAbiertaPorSala(Number(idSala)).subscribe({
      next: (response: any) => {
        const rawData =
          response != null && Object.prototype.hasOwnProperty.call(response, 'data')
            ? response.data
            : response;
        const tieneListaVacia = Array.isArray(rawData) && rawData.length === 0;
        const sinRegistro =
          rawData === null || rawData === undefined || tieneListaVacia;

        if (sinRegistro) {
          const mensajeApi =
            typeof response?.message === 'string' && response.message.trim()
              ? response.message.trim()
              : 'No hay bóveda abierta para esta sala.';
          const nombreSala =
            rowData?.nombreSala ??
            rowData?.nombreComercialSala ??
            rowData?.nombreComercial ??
            undefined;
          this.bovedaAbiertaSalaVacio = {
            mensaje: mensajeApi,
            nombreSala: nombreSala != null && String(nombreSala).trim() ? String(nombreSala).trim() : undefined,
          };
          this.abrirModalBovedaAbiertaSala();
          return;
        }

        const t = Array.isArray(rawData) ? rawData[0] : rawData;
        this.bovedaAbiertaSalaData = t;
        this.abrirModalBovedaAbiertaSala();
      },
      error: (error) => {
        Swal.fire({
          title: '¡Error!',
          text: error?.error?.message || error?.error || 'No se pudo obtener la bóveda abierta de la sala.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      },
    });
  }

  /** DELETE /tesorerias/{id} — identificador de la bóveda (Swagger). */
  eliminarTesoreria(idTesoreriaRaw: number | string | null | undefined) {
    const idTesoreria = Math.trunc(Number(idTesoreriaRaw));
    if (!Number.isFinite(idTesoreria) || idTesoreria <= 0) {
      Swal.fire({
        title: '¡Atención!',
        text: 'No se pudo obtener el identificador de la bóveda para eliminar.',
        icon: 'warning',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Entendido',
      });
      return;
    }
    Swal.fire({
      title: '¡Eliminar Bóveda!',
      html: `¿Está seguro que desea eliminar este registro de bóveda? Esta acción no se puede deshacer.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#d33',
      cancelButtonColor: '#6c757d',
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar',
      background: '#0d121d'
    }).then((result) => {
      if (result.value) {
        this.tesoreriaService.eliminarTesoreria(idTesoreria).subscribe({
          next: () => {
            Swal.fire({
              title: '¡Eliminado!',
              text: 'El registro de bóveda ha sido eliminado.',
              icon: 'success',
              background: '#0d121d',
              confirmButtonColor: '#3085d6',
              confirmButtonText: 'Confirmar',
            });
            this.setupDataSource();
            if (this.dataGrid && this.dataGrid.instance) {
              this.dataGrid.instance.refresh();
            }
          },
          error: (error) => {
            Swal.fire({
              title: '¡Error!',
              text: error?.error?.message || error?.error || 'No se pudo eliminar el registro de bóveda.',
              icon: 'error',
              background: '#0d121d',
              confirmButtonColor: '#3085d6',
              confirmButtonText: 'Confirmar',
            });
          }
        });
      }
    });
  }

  onPageIndexChanged(e: any) {
    const pageIndex = e.component.pageIndex();
    this.paginaActual = pageIndex + 1;
    e.component.refresh();
  }

  setupDataSource() {
    this.loading = true;

    this.listaTesoreria = new CustomStore({
      key: 'id',
      load: async (loadOptions: any) => {
        const take = Number(loadOptions?.take) || this.pageSize || 20;
        const skip = Number(loadOptions?.skip) || 0;
        const page = Math.floor(skip / take) + 1;

        try {
          const resp: any = await lastValueFrom(
            this.tesoreriaService.obtenerTesoreriaData(page, take)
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
            // Función auxiliar para mostrar "Sin registro" si es null
            const sinRegistro = (value: any): string => {
              return value !== null && value !== undefined && value !== '' ? value : 'Sin registro';
            };

            // Concatenar nombre completo del cliente
            const nombreCompletoCliente = [
              item?.nombreCliente,
              item?.apellidoPaternoCliente,
              item?.apellidoMaternoCliente
            ].filter(Boolean).join(' ').trim() || 'Sin registro';

            // Concatenar nombre completo del usuario de apertura
            const nombreCompletoUsuarioApertura = [
              item?.nombreUsuarioApertura,
              item?.apellidoPaternoUsuarioApertura,
              item?.apellidoMaternoUsuarioApertura
            ].filter(Boolean).join(' ').trim() || 'Sin registro';

            // Concatenar nombre completo del usuario de cierre
            const nombreCompletoUsuarioCierre = [
              item?.nombreUsuarioCierre,
              item?.apellidoPaternoUsuarioCierre,
              item?.apellidoMaternoUsuarioCierre
            ].filter(Boolean).join(' ').trim() || 'Sin registro';

            // Formatear estatus con badge
            const estatusTexto = item?.estatus === 1 ? 'Activo' : item?.estatus === 0 ? 'Inactivo' : 'Sin registro';
            const estatusBadge = item?.estatus === 1 
              ? '<span class="badge bg-success">Activo</span>' 
              : item?.estatus === 0 
                ? '<span class="badge bg-danger">Inactivo</span>' 
                : '<span class="badge bg-secondary">Sin registro</span>';

            // Badge para estatus bóveda - usando el estilo de estatus de administración
            const estatusTesoreriaTexto = item?.nombreEstatusTesoreria || 'Sin registro';
            const contraste = (hex: string): string => { const h = String(hex || '').replace('#', ''); if (h.length < 6) return '#fff'; const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); const m = (c: number, d: number) => c * 0.22 + d * 0.78; return (m(r, 12) * 299 + m(g, 16) * 587 + m(b, 23) * 114) / 1000 > 150 ? '#0b0f17' : '#fff'; };
            const estatusTesoreriaColor = /cerrad/i.test(estatusTesoreriaTexto) ? '#6b7280' : (item?.colorEstatusTesoreria || '#6c757d');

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

            const idFila =
              item?.id != null
                ? Number(item.id)
                : item?.Id != null
                  ? Number(item.Id)
                  : NaN;
            const idNormalizado =
              Number.isFinite(idFila) && idFila > 0 ? Math.trunc(idFila) : undefined;

            return {
              ...item,
              ...(idNormalizado !== undefined ? { id: idNormalizado } : {}),
              estatusTexto,
              estatusBadge,
              estatusTesoreriaTexto,
              estatusTesoreriaColor, estatusTesoreriaTxtColor: contraste(estatusTesoreriaColor),
              nombreCompletoCliente,
              nombreCompletoUsuarioApertura,
              nombreCompletoUsuarioCierre,
              fechaFormateada: formatearFecha(item?.fecha),
              fechaAperturaFormateada: formatearFechaHora(item?.fechaApertura),
              fechaCierreFormateada: formatearFechaHora(item?.fechaCierre),
              fondoInicialFormateado: item?.fondoInicial !== null && item?.fondoInicial !== undefined 
                ? `$${Number(item.fondoInicial).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` 
                : 'Sin registro',
              fondoContadoFormateado: item?.fondoContado !== null && item?.fondoContado !== undefined 
                ? `$${Number(item.fondoContado).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` 
                : 'Sin registro',
              nombreSala: sinRegistro(item?.nombreSala),
              nombreComercialSala: sinRegistro(item?.nombreComercialSala),
              rfcCliente: sinRegistro(item?.rfcCliente),
              codigoEstatusTesoreria: sinRegistro(item?.codigoEstatusTesoreria),
              observaciones: sinRegistro(item?.observaciones)
            };
          });

          // Saldo actual (desde el Ledger) de las bóvedas abiertas: refleja reposiciones y retiros
          await Promise.all(dataTransformada.map(async (r: any) => {
            const c = String(r?.codigoEstatusTesoreria || '').toUpperCase();
            const abierta = Number(r?.idEstatusTesoreria) === 1 || c === 'ABIERTA';
            if (!abierta || !r?.id) return;
            try {
              const sr: any = await lastValueFrom(this.tesoreriaService.obtenerSaldoTesoreria(Number(r.id)));
              const d = sr?.data ?? sr;
              const v = Number(d?.saldo ?? d?.saldoActual ?? d?.monto ?? d);
              if (Number.isFinite(v)) r.saldoActualBoveda = v;
            } catch { /* sin saldo: se muestra "Sin registro" */ }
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
      grid?.option('dataSource', this.listaTesoreria);
      return;
    }
    this.filtroActivo = texto;
    let columnas: any[] = [];
    try {
      const colsOpt = grid?.option('columns');
      if (Array.isArray(colsOpt) && colsOpt.length) columnas = colsOpt;
    } catch { }
    if (!columnas.length && grid?.getVisibleColumns) {
      columnas = grid.getVisibleColumns();
    }
    const dataFields: string[] = columnas
      .map((c: any) => c?.dataField)
      .filter((df: any) => typeof df === 'string' && df.trim().length > 0);
    const normalizar = (val: any): string => {
      if (val === null || val === undefined) return '';
      if (val instanceof Date) {
        const dd = String(val.getDate()).padStart(2, '0');
        const mm = String(val.getMonth() + 1).padStart(2, '0');
        const yyyy = val.getFullYear();
        return `${dd}/${mm}/${yyyy}`.toLowerCase();
      }
      return String(val).toLowerCase();
    };
    const dataFiltrada = (this.paginaActualData || []).filter((row: any) => {
      const hitEnColumnas = dataFields.some((df) => normalizar(row?.[df]).includes(texto));
      const extras = [
        normalizar(row?.id),
        normalizar(row?.estatusTexto),
        normalizar(row?.nombreCompletoCliente),
        normalizar(row?.nombreCompletoUsuarioApertura),
        normalizar(row?.nombreCompletoUsuarioCierre)
      ];

      return hitEnColumnas || extras.some((s) => s.includes(texto));
    });
    grid?.option('dataSource', dataFiltrada);
  }

  toggleExpandGroups() {
    const groupedColumns = this.dataGrid.instance
      .getVisibleColumns()
      .filter((col) => col.groupIndex >= 0);
    if (groupedColumns.length === 0) {
      Swal.fire({
        title: '¡Ops!',
        text: 'Debes arrastrar un encabezado de una columna para expandir o contraer grupos.',
        icon: 'warning',
        showCancelButton: false,
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Entendido',
        allowOutsideClick: false,
        background: '#0d121d'
      });
    } else {
      this.autoExpandAllGroups = !this.autoExpandAllGroups;
      this.dataGrid.instance.refresh();
    }
  }

  limpiarCampos() {
    this.dataGrid.instance.clearGrouping();
    this.dataGrid.instance.pageIndex(0);
    this.dataGrid.instance.refresh();
    this.isGrouped = false;
  }

  abrirTesoreria() {
    const rol = this.rolAcceso.obtenerRolUsuarioLogueado();
    if (!this.rolAcceso.puedeRealizarAccion('abrirTesoreriaDelDia', rol)) {
      this.rolAcceso.mostrarAccesoDenegado('abrirTesoreriaDelDia');
      return;
    }
    this.router.navigate(['/tesoreria/abrir-boveda']);
  }

  private soloBovedasAbiertas(data: any[]): any[] {
    return (data || []).filter((t: any) => {
      const c = (t.codigoEstatusTesoreria || '').toString().toUpperCase();
      return c === 'ABIERTA' || c === 'ABIERTO';
    });
  }

  /** En Reponer/Retirar la opción muestra lo que hay ahora en la bóveda, no el fondo con el que abrió. */
  private ponerSaldoEnOpciones(lista: 'listaTesoreriaReponer' | 'listaTesoreriaRetirar'): void {
    const base = (o: any) => `${o.nombreSala || ''} - ${this.formatearFecha(o.fecha)}`;
    (this as any)[lista] = ((this as any)[lista] || []).map((o: any) => ({ ...o, text: `${base(o)} - Hay Ahora: calculando…` }));
    ((this as any)[lista] || []).forEach((o: any) => {
      this.tesoreriaService.obtenerSaldoTesoreria(Number(o.id)).subscribe({
        next: (r: any) => {
          const d = r?.data ?? r;
          const v = Number(d?.saldo ?? d?.saldoActual ?? d?.monto ?? d);
          const txt = Number.isFinite(v) ? `${base(o)} - Hay Ahora: ${this.formatearMoneda(v)}` : base(o);
          (this as any)[lista] = (this as any)[lista].map((x: any) => (x.id === o.id ? { ...x, text: txt, saldoActualBoveda: v } : x));
        },
        error: () => {
          (this as any)[lista] = (this as any)[lista].map((x: any) => (x.id === o.id ? { ...x, text: base(o) } : x));
        },
      });
    });
  }

  private mapTesoreriaOption(t: any): any {
    return {
      ...t,
      id: Number(t.id),
      text: `${t.nombreSala || ''} - ${this.formatearFecha(t.fecha)}${t.fondoInicial != null ? ' - Fondo: ' + this.formatearMoneda(t.fondoInicial) : ''}`.trim()
    };
  }

  cerrarTesoreria() {
    const rol = this.rolAcceso.obtenerRolUsuarioLogueado();
    if (!this.rolAcceso.puedeRealizarAccion('cerrarTesoreriaDelDia', rol)) {
      this.rolAcceso.mostrarAccesoDenegado('cerrarTesoreriaDelDia');
      return;
    }
    this.loadingAcciones = true;
    this.tesoreriaService.obtenerTesoreriaData(1, 100).subscribe({
      next: (response) => {
        this.loadingAcciones = false;
        const abiertas = this.soloBovedasAbiertas(response.data || []);
        this.listaTesoreriaAbierta = abiertas.map((t: any) => this.mapTesoreriaOption(t));

        if (this.listaTesoreriaAbierta.length === 0) {
          Swal.fire({
            title: '¡Atención!',
            text: 'No hay bovedas abiertas disponibles para cerrar.',
            icon: 'warning',
            background: '#0d121d',
            confirmButtonColor: '#3085d6',
            confirmButtonText: 'Confirmar',
          });
          return;
        }

        this.cerrarTesoreriaForm.reset({ idTesoreria: null, fondoContado: null, observaciones: '' }); this.saldoEsperadoBoveda = null;

        this.modalRef = this.modalService.open(this.modalCerrarTesoreria, {
          size: 'lg',
          windowClass: 'modal-holder modal-accion am-win',
          centered: true,
          backdrop: 'static',
          keyboard: true
        });
        this.despuesDeAbrirModalBoveda();
        this.cargarTurnosDeBovedas();
      },
      error: (error) => {
        this.loadingAcciones = false;
        Swal.fire({
          title: '¡Error!',
          text: 'No se pudieron cargar las bóvedas disponibles.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  guardarCerrarTesoreria() {
    if (this.cerrarTesoreriaForm.invalid) {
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

    const rol = this.rolAcceso.obtenerRolUsuarioLogueado();
    if (!this.rolAcceso.puedeRealizarAccion('cerrarTesoreriaDelDia', rol)) {
      this.rolAcceso.mostrarAccesoDenegado('cerrarTesoreriaDelDia');
      return;
    }

    const payload = {
      idTesoreria: Number(this.cerrarTesoreriaForm.value.idTesoreria),
      fondoContado: Number(this.cerrarTesoreriaForm.value.fondoContado ?? 0),
      observaciones: (this.cerrarTesoreriaForm.value.observaciones || '').trim() || null
    };

    this.tesoreriaService.cerrarTesoreria(payload).subscribe({
      next: (response) => {
        Swal.fire({
          title: '¡Operación Exitosa!',
          text: 'Se ha cerrado la bóveda de manera exitosa.',
          icon: 'success',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
        this.cerrarModal();
        this.setupDataSource();
      },
      error: (error) => {
        const errBody = error?.error;
        const texto =
          typeof errBody === 'string'
            ? errBody
            : (errBody?.message ?? errBody?.Message ?? error?.message ?? 'No se pudo cerrar la bóveda.');
        Swal.fire({
          title: '¡Error!',
          text: texto,
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  reponerTesoreria() {
    const rol = this.rolAcceso.obtenerRolUsuarioLogueado();
    if (!this.rolAcceso.puedeRealizarAccion('cerrarTesoreriaDelDia', rol)) {
      this.rolAcceso.mostrarAccesoDenegado('cerrarTesoreriaDelDia');
      return;
    }
    this.loadingAcciones = true;
    this.tesoreriaService.obtenerTesoreriaData(1, 100).subscribe({
      next: (response) => {
        this.loadingAcciones = false;
        const abiertas = this.soloBovedasAbiertas(response.data || []);
        // Una bóveda caducada (de un día anterior) solo se cierra: no admite reposiciones ni retiros
        const caducadasReponer = abiertas.filter((x: any) => this.bovedaCaducada(x));
        this.listaTesoreriaReponer = abiertas.filter((x: any) => !this.bovedaCaducada(x)).map((t: any) => this.mapTesoreriaOption(t));
        if (!this.listaTesoreriaReponer.length && caducadasReponer.length) {
          this.loadingAcciones = false;
          Swal.fire({
            title: '¡Bóveda Caducada!',
            text: 'La bóveda abierta es de un día anterior. No se puede reponer ni retirar efectivo en ella: cierra sus turnos y la bóveda, y abre la de hoy.',
            icon: 'warning',
            background: '#0d121d',
            confirmButtonColor: '#3085d6',
            confirmButtonText: 'Confirmar',
          });
          return;
        }
        this.ponerSaldoEnOpciones('listaTesoreriaReponer');

        if (this.listaTesoreriaReponer.length === 0) {
          Swal.fire({
            title: '¡Atención!',
            text: 'No hay bovedas abiertas disponibles para reponer.',
            icon: 'warning',
            background: '#0d121d',
            confirmButtonColor: '#3085d6',
            confirmButtonText: 'Confirmar',
          });
          return;
        }

        this.reponerTesoreriaForm.reset({ idTesoreria: null, monto: null, referencia: '', observaciones: '' });

        this.modalRef = this.modalService.open(this.modalReponerTesoreria, {
          size: 'lg',
          windowClass: 'modal-holder modal-accion am-win',
          centered: true,
          backdrop: 'static',
          keyboard: true
        });
        this.despuesDeAbrirModalBoveda();
      },
      error: (error) => {
        this.loadingAcciones = false;
        Swal.fire({
          title: '¡Error!',
          text: 'No se pudieron cargar las bóvedas disponibles.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  guardarReponerTesoreria() {
    if (this.reponerTesoreriaForm.invalid) {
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

    const rol = this.rolAcceso.obtenerRolUsuarioLogueado();
    if (!this.rolAcceso.puedeRealizarAccion('cerrarTesoreriaDelDia', rol)) {
      this.rolAcceso.mostrarAccesoDenegado('cerrarTesoreriaDelDia');
      return;
    }

    const payload = {
      idTesoreria: Number(this.reponerTesoreriaForm.value.idTesoreria),
      monto: Number(this.reponerTesoreriaForm.value.monto ?? 0),
      referencia: (this.reponerTesoreriaForm.value.referencia || '').trim() || null,
      observaciones: (this.reponerTesoreriaForm.value.observaciones || '').trim() || null
    };

    this.tesoreriaService.reponerTesoreria(payload).subscribe({
      next: (response) => {
        Swal.fire({
          title: '¡Operación Exitosa!',
          text: 'Se ha repuesto efectivo a la bóveda de manera exitosa.',
          icon: 'success',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
        this.cerrarModal();
        this.setupDataSource();
      },
      error: (error) => {
        const errBody = error?.error;
        const texto =
          typeof errBody === 'string'
            ? errBody
            : (errBody?.message ?? errBody?.Message ?? error?.message ?? 'No se pudo reponer el efectivo a la bóveda.');
        Swal.fire({
          title: '¡Error!',
          text: texto,
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  retirarTesoreria() {
    const rol = this.rolAcceso.obtenerRolUsuarioLogueado();
    if (!this.rolAcceso.puedeRealizarAccion('cerrarTesoreriaDelDia', rol)) {
      this.rolAcceso.mostrarAccesoDenegado('cerrarTesoreriaDelDia');
      return;
    }
    this.loadingAcciones = true;
    this.tesoreriaService.obtenerTesoreriaData(1, 100).subscribe({
      next: (response) => {
        this.loadingAcciones = false;
        const abiertas = this.soloBovedasAbiertas(response.data || []);
        // Una bóveda caducada (de un día anterior) solo se cierra: no admite reposiciones ni retiros
        const caducadasRetirar = abiertas.filter((x: any) => this.bovedaCaducada(x));
        this.listaTesoreriaRetirar = abiertas.filter((x: any) => !this.bovedaCaducada(x)).map((t: any) => this.mapTesoreriaOption(t));
        if (!this.listaTesoreriaRetirar.length && caducadasRetirar.length) {
          this.loadingAcciones = false;
          Swal.fire({
            title: '¡Bóveda Caducada!',
            text: 'La bóveda abierta es de un día anterior. No se puede reponer ni retirar efectivo en ella: cierra sus turnos y la bóveda, y abre la de hoy.',
            icon: 'warning',
            background: '#0d121d',
            confirmButtonColor: '#3085d6',
            confirmButtonText: 'Confirmar',
          });
          return;
        }
        this.ponerSaldoEnOpciones('listaTesoreriaRetirar');

        if (this.listaTesoreriaRetirar.length === 0) {
          Swal.fire({
            title: '¡Atención!',
            text: 'No hay bovedas abiertas disponibles para retirar.',
            icon: 'warning',
            background: '#0d121d',
            confirmButtonColor: '#3085d6',
            confirmButtonText: 'Confirmar',
          });
          return;
        }

        this.retirarTesoreriaForm.reset({ idTesoreria: null, monto: null, referencia: '', observaciones: '' });

        this.modalRef = this.modalService.open(this.modalRetirarTesoreria, {
          size: 'lg',
          windowClass: 'modal-holder modal-accion am-win',
          centered: true,
          backdrop: 'static',
          keyboard: true
        });
        this.despuesDeAbrirModalBoveda();
      },
      error: (error) => {
        this.loadingAcciones = false;
        Swal.fire({
          title: '¡Error!',
          text: 'No se pudieron cargar las bóvedas disponibles.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  guardarRetirarTesoreria() {
    if (this.retirarTesoreriaForm.invalid) {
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

    const rol = this.rolAcceso.obtenerRolUsuarioLogueado();
    if (!this.rolAcceso.puedeRealizarAccion('cerrarTesoreriaDelDia', rol)) {
      this.rolAcceso.mostrarAccesoDenegado('cerrarTesoreriaDelDia');
      return;
    }

    const payload = {
      idTesoreria: Number(this.retirarTesoreriaForm.value.idTesoreria),
      monto: Number(this.retirarTesoreriaForm.value.monto ?? 0),
      referencia: (this.retirarTesoreriaForm.value.referencia || '').trim() || null,
      observaciones: (this.retirarTesoreriaForm.value.observaciones || '').trim() || null
    };

    this.tesoreriaService.retirarTesoreria(payload).subscribe({
      next: (response) => {
        Swal.fire({
          title: '¡Operación Exitosa!',
          text: 'Se ha retirado efectivo de la bóveda de manera exitosa.',
          icon: 'success',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
        this.cerrarModal();
        this.setupDataSource();
      },
      error: (error) => {
        const errBody = error?.error;
        const texto =
          typeof errBody === 'string'
            ? errBody
            : (errBody?.message ?? errBody?.Message ?? error?.message ?? 'No se pudo retirar el efectivo de la bóveda.');
        Swal.fire({
          title: '¡Error!',
          text: texto,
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
      this.cerrarTesoreriaForm.reset();
      this.reponerTesoreriaForm.reset();
      this.retirarTesoreriaForm.reset();
    }
  }
}
