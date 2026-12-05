import { Component, OnInit, TemplateRef, ViewChild } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { NgbModal, NgbModalRef } from '@ng-bootstrap/ng-bootstrap';
import { DxDataGridComponent } from 'devextreme-angular';
import CustomStore from 'devextreme/data/custom_store';
import { lastValueFrom } from 'rxjs';
import { fadeInRightAnimation } from 'src/app/core/fade-in-right.animation';
import { MonederosServices } from 'src/app/shared/services/monederos.service';
import { PromocionesService } from 'src/app/shared/services/promociones.service';
import { mensajeError } from 'src/app/shared/utils/api-error';
import { alertaTrasCargando, CargandoGlobal } from 'src/app/shared/utils/cargando-global';
import Swal from 'sweetalert2';

export type TabPromo = 'catalogo' | 'otorgados' | 'vencer' | 'convertir' | 'reporte';
type EstadoPromo = 'ACTIVA' | 'PAUSADA' | 'VENCIDA' | 'PROGRAMADA';

interface Opcion { id: number; text: string; sub?: string; idAfiliado?: number | null; }

const COLOR_ESTADO: Record<EstadoPromo, string> = {
  ACTIVA: '#22c55e',
  PAUSADA: '#f59e0b',
  VENCIDA: '#6b7280',
  PROGRAMADA: '#06b6d4',
};

const COLOR_BONO: Record<number, string> = { 1: '#22c55e', 2: '#3b82f6', 3: '#6b7280', 4: '#ef4444', 5: '#f59e0b' };

@Component({
  selector: 'app-lista-promociones',
  templateUrl: './lista-promociones.component.html',
  styleUrl: './lista-promociones.component.scss',
  animations: [fadeInRightAnimation],
})
export class ListaPromocionesComponent implements OnInit {
  @ViewChild('gridCatalogo') gridCatalogo?: DxDataGridComponent;
  @ViewChild('gridBonos') gridBonos?: DxDataGridComponent;
  @ViewChild('modalDetalle') modalDetalle!: TemplateRef<any>;
  @ViewChild('modalOtorgar') modalOtorgar!: TemplateRef<any>;
  @ViewChild('modalCancelar') modalCancelar!: TemplateRef<any>;
  @ViewChild('modalRollover') modalRollover!: TemplateRef<any>;

  readonly mensajeAgrupar = 'Arrastre un encabezado de columna aquí para agrupar por esa columna';
  readonly pageSize = 20;

  tab: TabPromo = 'catalogo';
  grupo: 'catalogo' | 'bonos' = 'catalogo';
  /* catálogo */
  listaCatalogo: CustomStore;
  totalCatalogo = 0;
  activasPagina = 0;
  paginaActual = 1;
  totalPaginas = 0;
  filtroActiva: 'todas' | 'activas' | 'pausadas' = 'todas';
  catalogoCompleto: any[] = [];

  /* bonos otorgados */
  bonos: any[] = [];
  cargandoBonos = false;
  buscarPor: 'monedero' | 'afiliado' = 'monedero';
  idBusqueda: number | null = null;
  diasVencer = 7;
  monederos: Opcion[] = [];
  afiliados: Opcion[] = [];
  private estatusBono = new Map<number, { nombre: string; color: string }>();

  /* reporte */
  formReporte: FormGroup;
  reporte: { porEstatus: any[]; totales: any } | null = null;
  cargandoReporte = false;
  resumen = { otorgadas: 0, bonos: 0, convertido: 0 };

  /* modales */
  private modalRef?: NgbModalRef;
  detalle: any = null;
  cargandoDetalle = false;
  promoOtorgar: any = null;
  readonly opcionesMonederos = { wrapperAttr: { class: 'pf-tag-pop' }, hideOnParentScroll: false };
  formOtorgar: FormGroup;
  guardando = false;
  bonoCancelar: any = null;
  formCancelar: FormGroup;
  bonoRollover: any = null;
  rollover: any = null;
  historial: any[] = [];
  cargandoRollover = false;

  constructor(
    private fb: FormBuilder,
    private router: Router,
    private modal: NgbModal,
    private promocionesService: PromocionesService,
    private monederosService: MonederosServices,
  ) {
    this.formReporte = this.fb.group({ fechaDesde: [null], fechaHasta: [null] });
    this.formOtorgar = this.fb.group({
      modo: ['uno'],
      idMonedero: [null],
      idMonederos: [[]],
      montoDeposito: [null],
      montoBono: [null],
      codigoPromo: [''],
    });
    this.formCancelar = this.fb.group({ motivo: ['', [Validators.required, Validators.maxLength(255)]] });
    this.listaCatalogo = new CustomStore({ key: 'id', load: (o) => this.cargarCatalogo(o) });
  }

  ngOnInit(): void {
    this.cargarMonederos();
    this.cargarEstatus();
    this.cargarResumen();
  }

  /* ═════════ utilidades de formato ═════════ */
  moneda(v: any): string {
    const n = Number(v);
    if (v === null || v === undefined || v === '' || !isFinite(n)) return 'Sin registro';
    return n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
  }

  /** Moneda sin centavos para los totalizadores del encabezado. */
  monedaCorta(v: any): string {
    const n = Number(v) || 0;
    return n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
  }

  fecha(f: any): string {
    if (!f) return 'Sin registro';
    const s = String(f);
    const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + 'T12:00:00') : new Date(s);
    if (isNaN(d.getTime())) return 'Sin registro';
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  }

  /** Texto blanco o negro según el fondo real de .estatus (22% del color sobre #0c1017). */
  contraste(hex: string): string {
    const h = (hex || '#000').replace('#', '');
    const f = h.length === 3 ? h.split('').map(x => x + x).join('') : h;
    const mez = (i: number, base: number) => parseInt(f.slice(i, i + 2), 16) * 0.22 + base * 0.78;
    const r = mez(0, 0x0c), g = mez(2, 0x10), b = mez(4, 0x17);
    return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#111827' : '#ffffff';
  }

  private nombreCompleto(...p: any[]): string {
    return p.filter(x => x && String(x).trim()).join(' ').trim();
  }

  private error(err: any, porDefecto: string): void {
    alertaTrasCargando({
      title: '¡Error!',
      text: mensajeError(err, porDefecto),
      icon: 'error',
      background: '#0d121d',
      confirmButtonColor: '#3085d6',
      confirmButtonText: 'Cerrar',
    });
  }

  private exito(titulo: string, texto: string): void {
    alertaTrasCargando({ title: titulo, text: texto, icon: 'success', background: '#0d121d', confirmButtonColor: '#3085d6', confirmButtonText: 'Confirmar' });
  }

  /* ═════════ pestañas ═════════ */
  setTab(t: TabPromo): void {
    if (this.tab === t) return;
    this.tab = t;
    this.bonos = [];
    if (t === 'vencer') this.cargarPorVencer();
    if (t === 'convertir') this.cargarPendientes();
    if (t === 'reporte' && !this.reporte) this.consultarReporte();
  }

  agregar(): void {
    void this.router.navigateByUrl('/promociones/agregar-promocion');
  }

  editar(row: any): void {
    void this.router.navigateByUrl(`/promociones/editar-promocion/${row.id}`);
  }

  /* ═════════ catálogo ═════════ */
  private estadoDe(p: any): EstadoPromo {
    if (!Number(p.activa)) return 'PAUSADA';
    const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
    const ini = p.fechaInicio ? new Date(String(p.fechaInicio).slice(0, 10) + 'T00:00:00') : null;
    const fin = p.fechaFin ? new Date(String(p.fechaFin).slice(0, 10) + 'T23:59:59') : null;
    if (fin && fin < hoy) return 'VENCIDA';
    if (ini && ini > new Date()) return 'PROGRAMADA';
    return 'ACTIVA';
  }

  private mapearPromo(p: any): any {
    const estado = this.estadoDe(p);
    const esPct = Number(p.esPorcentaje) === 1 || p.esPorcentaje === true;
    const limite = p.limiteUsosTotal != null ? Number(p.limiteUsosTotal) : null;
    return {
      ...p,
      id: Number(p.id),
      esPct,
      bonoTexto: esPct ? `${Number(p.porcentajeBono ?? 0)}%` : this.moneda(p.montoFijo),
      bonoSub: esPct ? 'Sobre La Carga' : 'Monto Fijo',
      topeTexto: p.montoMaxBono != null ? this.moneda(p.montoMaxBono) : 'Sin Tope',
      minimoTexto: p.montoMinDeposito != null ? this.moneda(p.montoMinDeposito) : 'Sin Mínimo',
      rolloverTexto: `${Number(p.multiplicadorRollover ?? 0)}x`,
      rolloverSub: `En ${Number(p.diasParaCompletar ?? 0)} Días`,
      vigenciaTexto: p.fechaInicio || p.fechaFin ? `${this.fecha(p.fechaInicio)} – ${this.fecha(p.fechaFin)}` : 'Sin Fechas',
      usoTexto: `${Number(p.vecesOtorgada ?? 0)}${limite ? ' / ' + limite : ''}`,
      totalTexto: this.moneda(p.montoTotalOtorgado ?? 0),
      tipoTexto: (p.tipoNombre || '').trim() || 'Sin Tipo',
      estado,
      estadoTexto: { ACTIVA: 'Activa', PAUSADA: 'Pausada', VENCIDA: 'Vencida', PROGRAMADA: 'Programada' }[estado],
      estadoColor: COLOR_ESTADO[estado],
      estadoTxt: this.contraste(COLOR_ESTADO[estado]),
    };
  }

  private async cargarCatalogo(o: any): Promise<{ data: any[]; totalCount: number }> {
    const take = Number(o?.take) || this.pageSize;
    const page = Math.floor((Number(o?.skip) || 0) / take) + 1;
    const filtros = this.filtroActiva === 'todas' ? {} : { activa: this.filtroActiva === 'activas' };
    try {
      const r: any = await lastValueFrom(this.promocionesService.paginado(page, take, filtros));
      const data = (Array.isArray(r?.data) ? r.data : []).map((p: any) => this.mapearPromo(p));
      this.totalCatalogo = Number(r?.paginated?.total ?? data.length);
      this.paginaActual = Number(r?.paginated?.page ?? page);
      this.totalPaginas = Number(r?.paginated?.lastPage ?? 1);
      this.activasPagina = data.filter((p: any) => p.estado === 'ACTIVA').length;
      return { data, totalCount: this.totalCatalogo };
    } catch (e) {
      this.error(e, 'No se pudo cargar el catálogo de promociones.');
      return { data: [], totalCount: 0 };
    }
  }

  setGrupo(g: 'catalogo' | 'bonos'): void {
    this.grupo = g;
    this.setTab(g === 'catalogo' ? 'catalogo' : 'otorgados');
  }

  setFiltroActiva(f: 'todas' | 'activas' | 'pausadas'): void {
    this.filtroActiva = f;
    if (this.tab !== 'catalogo') { this.tab = 'catalogo'; return; }
    this.gridCatalogo?.instance?.pageIndex(0);
    this.gridCatalogo?.instance?.refresh();
  }

  toggleExpandGroups(): void {
    const inst = (this.tab === 'catalogo' ? this.gridCatalogo : this.gridBonos)?.instance;
    if (!inst) return;
    inst.option('grouping.autoExpandAll', !inst.option('grouping.autoExpandAll'));
  }

  limpiarCampos(): void {
    const inst = (this.tab === 'catalogo' ? this.gridCatalogo : this.gridBonos)?.instance;
    inst?.clearGrouping();
    inst?.clearFilter();
    inst?.option('searchPanel.text', '');
    inst?.pageIndex(0);
    inst?.refresh();
  }

  verDetalle(row: any): void {
    this.detalle = null;
    this.cargandoDetalle = true;
    this.abrir(this.modalDetalle, 'lg');
    this.promocionesService.obtenerPorId(row.id).subscribe({
      next: (r) => { this.cargandoDetalle = false; this.detalle = this.mapearPromo(r?.data ?? r); },
      error: (e) => { this.cargandoDetalle = false; this.cerrarModal(); this.error(e, 'No se pudo cargar la promoción.'); },
    });
  }

  salasDetalle(): string {
    const a = this.detalle?.asignaciones;
    if (!Array.isArray(a) || !a.length) return 'Todas Las Salas';
    return a.map((x: any) => x?.sala?.nombre ?? `Sala ${x?.idSala}`).join(', ');
  }

  alternarEstado(row: any): void {
    const pausar = row.estado !== 'PAUSADA';
    Swal.fire({
      title: pausar ? '¡Pausar Promoción!' : '¡Activar Promoción!',
      html: `${pausar ? 'Mientras esté pausada no se podrá otorgar.' : 'Se podrá volver a otorgar.'}<br><strong>${row.codigo} · ${row.nombre}</strong>`,
      icon: 'question',
      background: '#0d121d',
      showCancelButton: true,
      confirmButtonColor: pausar ? '#f59e0b' : '#22c55e',
      cancelButtonColor: '#6b7280',
      confirmButtonText: pausar ? 'Pausar' : 'Activar',
      cancelButtonText: 'Cancelar',
    }).then((res) => {
      if (!res.isConfirmed) return;
      CargandoGlobal.mostrar(pausar ? 'Pausando' : 'Activando');
      const op = pausar ? this.promocionesService.pausar(row.id) : this.promocionesService.activar(row.id);
      op.subscribe({
        next: () => { this.exito(pausar ? '¡Promoción Pausada!' : '¡Promoción Activada!', `${row.nombre} quedó ${pausar ? 'pausada' : 'activa'}.`); this.gridCatalogo?.instance?.refresh(); },
        error: (e) => this.error(e, 'No se pudo cambiar el estado de la promoción.'),
      });
    });
  }

  eliminar(row: any): void {
    Swal.fire({
      title: '¡Eliminar Promoción!',
      html: `No se puede eliminar si tiene bonos activos.<br><strong>${row.codigo} · ${row.nombre}</strong>`,
      icon: 'warning',
      background: '#0d121d',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#6b7280',
      confirmButtonText: 'Eliminar',
      cancelButtonText: 'Cancelar',
    }).then((res) => {
      if (!res.isConfirmed) return;
      CargandoGlobal.mostrar('Eliminando');
      this.promocionesService.eliminar(row.id).subscribe({
        next: () => { this.exito('¡Promoción Eliminada!', `${row.nombre} se dio de baja.`); this.gridCatalogo?.instance?.refresh(); },
        error: (e) => this.error(e, 'No se pudo eliminar la promoción.'),
      });
    });
  }

  /* ═════════ otorgar ═════════ */
  abrirOtorgar(row: any): void {
    if (row.estado === 'PAUSADA') {
      Swal.fire({ title: '¡Promoción Pausada!', text: 'Actívala antes de otorgarla.', icon: 'warning', background: '#0d121d', confirmButtonColor: '#3085d6', confirmButtonText: 'Entendido' });
      return;
    }
    this.promoOtorgar = row;
    this.formOtorgar.reset({ modo: 'uno', idMonedero: null, idMonederos: [], montoDeposito: null, montoBono: null, codigoPromo: '' });
    this.abrir(this.modalOtorgar, 'lg');
  }

  /** Placeholder de Bono Manual: muestra lo que se otorgará si se deja vacío. */
  get bonoAutoTexto(): string {
    const e = this.bonoCalculado();
    return e && e.startsWith('$') ? 'Automático: ' + e : 'Automático';
  }

  get bonoEstimado(): string {
    const p = this.promoOtorgar;
    if (!p) return '';
    const v = this.formOtorgar.value;
    if (v.montoBono) return this.moneda(v.montoBono);
    return this.bonoCalculado();
  }

  private bonoCalculado(): string {
    const p = this.promoOtorgar;
    if (!p) return '';
    const v = this.formOtorgar.value;
    if (!p.esPct) return this.moneda(p.montoFijo);
    const dep = Number(v.montoDeposito);
    if (!dep) return 'Captura La Carga';
    let b = dep * Number(p.porcentajeBono ?? 0) / 100;
    if (p.montoMaxBono != null) b = Math.min(b, Number(p.montoMaxBono));
    return this.moneda(b);
  }

  get otorgarValido(): boolean {
    const v = this.formOtorgar.value;
    const p = this.promoOtorgar;
    if (!p) return false;
    const destino = v.modo === 'uno' ? !!v.idMonedero : (v.idMonederos?.length ?? 0) > 0;
    const monto = !p.esPct || !!v.montoDeposito || !!v.montoBono;
    return destino && monto && !this.guardando;
  }

  guardarOtorgar(): void {
    if (!this.otorgarValido) return;
    const v = this.formOtorgar.value;
    const p = this.promoOtorgar;
    this.guardando = true;
    CargandoGlobal.mostrar('Otorgando');
    const op = v.modo === 'uno'
      ? this.promocionesService.otorgar({
          idPromocion: p.id,
          idMonedero: Number(v.idMonedero),
          montoDeposito: v.montoDeposito ? Number(v.montoDeposito) : undefined,
          montoBonoOverride: v.montoBono ? Number(v.montoBono) : undefined,
          codigoPromo: Number(p.requiereCodigoPromo) ? (p.codigoPromo || undefined) : undefined,
        })
      : this.promocionesService.otorgarMasivo({
          idPromocion: p.id,
          idMonederos: (v.idMonederos || []).map((x: any) => Number(x)),
          montoBono: v.montoBono ? Number(v.montoBono) : undefined,
          montoDeposito: v.montoDeposito ? Number(v.montoDeposito) : undefined,
        });
    op.subscribe({
      next: (r: any) => {
        this.guardando = false;
        this.cerrarModal();
        const d = r?.data ?? r;
        const texto = d?.mensaje || (v.modo === 'uno' ? 'El bono se otorgó correctamente.' : 'Los bonos se otorgaron.');
        const errores = Array.isArray(d?.errores) && d.errores.length
          ? '<div class="pr-swal-err">' + d.errores.map((x: any) => `<div><b>Monedero ${x.idMonedero}</b> · ${x.error}</div>`).join('') + '</div>'
          : '';
        const ninguno = !!errores && !Number(d?.exitosos);
        const titulo = ninguno ? '¡Ops!' : errores ? '¡Algunos Bonos No Se Otorgaron!' : v.modo === 'uno' ? '¡Bono Otorgado!' : '¡Bonos Otorgados!';
        alertaTrasCargando({ title: titulo, html: `<p>${texto}</p>${errores}`, icon: ninguno ? 'error' : errores ? 'warning' : 'success', background: '#0d121d', confirmButtonColor: '#3085d6', confirmButtonText: 'Confirmar' });
        this.gridCatalogo?.instance?.refresh();
        this.cargarResumen();
      },
      error: (e) => { this.guardando = false; this.error(e, 'No se pudo otorgar el bono.'); },
    });
  }

  /* ═════════ bonos otorgados ═════════ */
  private cargarMonederos(): void {
    this.monederosService.obtenerMonederos().subscribe({
      next: (r: any) => {
        const raw: any[] = Array.isArray(r?.data) ? r.data : Array.isArray(r) ? r : [];
        this.monederos = raw.map(m => {
          const af = this.nombreCompleto(m.nombreAfiliado, m.apellidoPaternoAfiliado, m.apellidoMaternoAfiliado);
          return {
            id: Number(m.id),
            text: [m.numeroMonedero, af].filter(Boolean).join(' - ') || `Monedero ${m.id}`,
            sub: af,
            idAfiliado: m.idAfiliado != null ? Number(m.idAfiliado) : null,
          };
        });
        const vistos = new Set<number>();
        this.afiliados = this.monederos
          .filter(m => m.idAfiliado != null && !vistos.has(m.idAfiliado) && vistos.add(m.idAfiliado))
          .map(m => ({ id: m.idAfiliado as number, text: m.sub || `Afiliado ${m.idAfiliado}` }));
      },
      error: () => { this.monederos = []; this.afiliados = []; },
    });
  }

  private cargarEstatus(): void {
    this.promocionesService.estatusPromocion().subscribe({
      next: (r: any) => {
        const raw: any[] = Array.isArray(r?.data) ? r.data : Array.isArray(r) ? r : [];
        raw.forEach(e => this.estatusBono.set(Number(e.id), { nombre: e.nombre, color: e.color || COLOR_BONO[Number(e.id)] || '#6b7280' }));
      },
      error: () => {},
    });
  }

  private mapearBono(b: any, monederoId?: number): any {
    const idEst = Number(b.idEstatusPromocion ?? b.estatusPromocion?.id ?? 0);
    const cat = this.estatusBono.get(idEst);
    const color = b.estatusPromocion?.color || cat?.color || COLOR_BONO[idEst] || '#6b7280';
    const idMon = Number(b.idMonedero ?? b.monedero?.id ?? monederoId ?? 0);
    const mon = this.monederos.find(m => m.id === idMon);
    const af = b.monedero?.afiliado;
    const afiliado = af ? this.nombreCompleto(af.nombre, af.apellidoPaterno, af.apellidoMaterno) : (mon?.sub || '');
    const req = Number(b.rolloverRequerido ?? 0);
    const acu = Number(b.rolloverAcumulado ?? 0);
    const pct = req > 0 ? Math.min(100, Math.round((acu / req) * 100)) : 0;
    const dias = b.fechaVencimiento ? Math.ceil((new Date(b.fechaVencimiento).getTime() - Date.now()) / 86400000) : null;
    return {
      ...b,
      id: Number(b.id),
      promoNombre: b.promocion?.nombre ?? 'Promoción',
      promoCodigo: b.promocion?.codigo ?? '',
      monederoTexto: b.monedero?.numeroMonedero ?? (mon ? mon.text.split(' - ')[0] : `Monedero ${idMon}`),
      afiliado: afiliado || 'Sin Afiliado',
      bonoTexto: this.moneda(b.montoBono),
      depositoTexto: b.montoDeposito != null ? this.moneda(b.montoDeposito) : 'Sin Carga',
      saldoTexto: this.moneda(b.saldoPromocionalActual ?? 0),
      requeridoTexto: this.moneda(req),
      acumuladoTexto: this.moneda(acu),
      pct,
      otorgadoTexto: this.fecha(b.fechaOtorgamiento),
      venceTexto: this.fecha(b.fechaVencimiento),
      dias,
      diasTexto: dias === null ? '' : dias < 0 ? 'Vencido' : dias === 0 ? 'Vence Hoy' : `Faltan ${dias} Días`,
      estatusTexto: b.estatusPromocion?.nombre || cat?.nombre || 'Sin Estatus',
      estatusColor: color,
      estatusTxt: this.contraste(color),
      esActivo: idEst === 1,
      puedeConvertir: idEst === 1 && req > 0 && acu >= req,
    };
  }

  consultarBonos(): void {
    if (!this.idBusqueda) return;
    this.cargandoBonos = true;
    const id = Number(this.idBusqueda);
    const op = this.buscarPor === 'monedero' ? this.promocionesService.porMonedero(id) : this.promocionesService.porAfiliado(id);
    op.subscribe({
      next: (r: any) => {
        this.cargandoBonos = false;
        const raw: any[] = Array.isArray(r?.data) ? r.data : Array.isArray(r) ? r : [];
        this.bonos = raw.map(b => this.mapearBono(b, this.buscarPor === 'monedero' ? id : undefined));
      },
      error: (e) => { this.cargandoBonos = false; this.bonos = []; this.error(e, 'No se pudieron consultar los bonos.'); },
    });
  }

  setBuscarPor(v: 'monedero' | 'afiliado'): void {
    this.buscarPor = v;
    this.idBusqueda = null;
    this.bonos = [];
  }

  cargarPorVencer(): void {
    this.cargandoBonos = true;
    this.promocionesService.porVencer(this.diasVencer).subscribe({
      next: (r: any) => { this.cargandoBonos = false; this.bonos = (Array.isArray(r?.data) ? r.data : Array.isArray(r) ? r : []).map((b: any) => this.mapearBono(b)); },
      error: (e) => { this.cargandoBonos = false; this.bonos = []; this.error(e, 'No se pudieron cargar los bonos por vencer.'); },
    });
  }

  cargarPendientes(): void {
    this.cargandoBonos = true;
    this.promocionesService.pendientesConversion().subscribe({
      next: (r: any) => { this.cargandoBonos = false; this.bonos = (Array.isArray(r?.data) ? r.data : Array.isArray(r) ? r : []).map((b: any) => this.mapearBono(b)); },
      error: (e) => { this.cargandoBonos = false; this.bonos = []; this.error(e, 'No se pudieron cargar los bonos por convertir.'); },
    });
  }

  private recargarBonos(): void {
    if (this.tab === 'otorgados') this.consultarBonos();
    if (this.tab === 'vencer') this.cargarPorVencer();
    if (this.tab === 'convertir') this.cargarPendientes();
    this.cargarResumen();
  }

  get totalBonosTexto(): string {
    return this.moneda(this.bonos.reduce((s, b) => s + Number(b.montoBono || 0), 0));
  }

  get saldoBonosTexto(): string {
    return this.moneda(this.bonos.reduce((s, b) => s + Number(b.saldoPromocionalActual || 0), 0));
  }

  /* ═════════ rollover ═════════ */
  verRollover(b: any): void {
    this.bonoRollover = b;
    this.rollover = null;
    this.historial = [];
    this.cargandoRollover = true;
    this.abrir(this.modalRollover, 'lg');
    this.promocionesService.rollover(b.id).subscribe({
      next: (r: any) => { this.rollover = r?.data ?? r; this.cargandoRollover = false; },
      error: (e) => { this.cargandoRollover = false; this.cerrarModal(); this.error(e, 'No se pudo cargar el rollover.'); },
    });
    this.promocionesService.rolloverHistorial(b.id).subscribe({
      next: (r: any) => { const d = r?.data ?? r; this.historial = Array.isArray(d?.apuestas) ? d.apuestas : []; },
      error: () => { this.historial = []; },
    });
  }

  fechaHora(f: any): string {
    if (!f) return 'Sin registro';
    const d = new Date(f);
    if (isNaN(d.getTime())) return 'Sin registro';
    return `${this.fecha(f)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  convertir(b: any): void {
    Swal.fire({
      title: '¡Convertir Bono!',
      html: `El saldo promocional pasa a efectivo del monedero.<br><strong>${b.promoNombre} · ${b.saldoTexto}</strong>`,
      icon: 'question',
      background: '#0d121d',
      showCancelButton: true,
      confirmButtonColor: '#3b82f6',
      cancelButtonColor: '#6b7280',
      confirmButtonText: 'Convertir',
      cancelButtonText: 'Cancelar',
    }).then((res) => {
      if (!res.isConfirmed) return;
      CargandoGlobal.mostrar('Convirtiendo');
      this.promocionesService.convertir(b.id).subscribe({
        next: (r: any) => { this.cerrarModal(); this.exito('¡Bono Convertido!', (r?.data ?? r)?.mensaje || 'El bono se convirtió a efectivo.'); this.recargarBonos(); },
        error: (e) => this.error(e, 'No se pudo convertir el bono.'),
      });
    });
  }

  /* ═════════ cancelar ═════════ */
  abrirCancelar(b: any): void {
    this.bonoCancelar = b;
    this.formCancelar.reset({ motivo: '' });
    this.abrir(this.modalCancelar, 'md');
  }

  guardarCancelar(): void {
    if (this.formCancelar.invalid || !this.bonoCancelar) return;
    this.guardando = true;
    CargandoGlobal.mostrar('Cancelando');
    this.promocionesService.cancelar(this.bonoCancelar.id, String(this.formCancelar.value.motivo).trim()).subscribe({
      next: (r: any) => { this.guardando = false; this.cerrarModal(); this.exito('¡Bono Cancelado!', (r?.data ?? r)?.mensaje || 'El saldo promocional se revirtió.'); this.recargarBonos(); },
      error: (e) => { this.guardando = false; this.error(e, 'No se pudo cancelar el bono.'); },
    });
  }

  /* ═════════ reporte ═════════ */
  private cargarResumen(): void {
    this.promocionesService.reporte().subscribe({
      next: (r: any) => {
        const t = (r?.data ?? r)?.totales ?? {};
        this.resumen = { otorgadas: Number(t.totalOtorgadas ?? 0), bonos: Number(t.totalBonosOtorgados ?? 0), convertido: Number(t.totalConvertido ?? 0) };
      },
      error: () => {},
    });
  }

  consultarReporte(): void {
    const v = this.formReporte.value;
    const iso = (d: any) => (d ? new Date(d).toISOString().slice(0, 10) : undefined);
    this.cargandoReporte = true;
    this.promocionesService.reporte({ fechaDesde: iso(v.fechaDesde), fechaHasta: iso(v.fechaHasta) }).subscribe({
      next: (r: any) => {
        this.cargandoReporte = false;
        const d = r?.data ?? r ?? {};
        this.reporte = {
          totales: d.totales ?? {},
          porEstatus: (d.porEstatus ?? []).map((e: any) => {
            const cat = this.estatusBono.get(Number(e.idEstatusPromocion));
            const color = cat?.color || COLOR_BONO[Number(e.idEstatusPromocion)] || '#6b7280';
            return { ...e, nombre: cat?.nombre || `Estatus ${e.idEstatusPromocion}`, color, txt: this.contraste(color) };
          }),
        };
      },
      error: (e) => { this.cargandoReporte = false; this.error(e, 'No se pudo generar el reporte.'); },
    });
  }

  limpiarReporte(): void {
    this.formReporte.reset({ fechaDesde: null, fechaHasta: null });
    this.consultarReporte();
  }

  /** Rueda del reporte: cada estatus ocupa su parte del total. */
  get ruedaEstatus(): string {
    const filas = this.reporte?.porEstatus ?? [];
    const tot = filas.reduce((s, x) => s + Number(x.cantidad || 0), 0);
    if (!tot) return '#262a3d';
    let acu = 0;
    const partes = filas.map(x => {
      const ini = acu;
      acu += Number(x.cantidad || 0) / tot * 100;
      return `${x.color} ${ini}% ${acu}%`;
    });
    return `conic-gradient(${partes.join(', ')})`;
  }

  pctEstatus(e: any): number {
    const tot = (this.reporte?.porEstatus ?? []).reduce((s, x) => s + Number(x.cantidad || 0), 0);
    return tot ? Math.round((Number(e.cantidad) / tot) * 100) : 0;
  }

  /* ═════════ modales ═════════ */
  private abrir(tpl: TemplateRef<any>, size: 'md' | 'lg'): void {
    this.modalRef?.close();
    this.modalRef = this.modal.open(tpl, {
      size: size === 'md' ? undefined : size,
      windowClass: 'modal-holder am-win',
      centered: true,
      backdrop: 'static',
      keyboard: true,
    });
  }

  cerrarModal(): void {
    this.modalRef?.close();
    this.modalRef = undefined;
  }
}
