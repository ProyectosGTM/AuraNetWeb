import { textoMonedaMx, textoPorcentaje } from 'src/app/shared/utils/formato-grid';
import { alertaTrasCargando, CargandoGlobal } from 'src/app/shared/utils/cargando-global';
import { aplicarFiltroLocal, celdaVacia, LOOKUP_ESTATUS } from 'src/app/shared/utils/grid-admin';
import { mensajeError } from 'src/app/shared/utils/api-error';
import { AccionesSeguridadService } from 'src/app/shared/services/acciones-seguridad.service';
import { Component, ViewChild } from '@angular/core';
import { Router } from '@angular/router';
import { DxDataGridComponent } from 'devextreme-angular';
import CustomStore from 'devextreme/data/custom_store';
import { lastValueFrom } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { fadeInRightAnimation } from 'src/app/core/fade-in-right.animation';
import { MaquinasService } from 'src/app/shared/services/maquinas.service';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-lista-maquinas',
  templateUrl: './lista-maquinas.component.html',
  styleUrl: './lista-maquinas.component.scss',
  animations: [fadeInRightAnimation],
})
export class ListaMaquinasComponent {
  txtMoneda = textoMonedaMx;
  txtPorcentaje = textoPorcentaje;

  /** Homologado con Administración: "--" en celdas vacías, filtros por columna y lista de Estatus. */
  celdaVacia = celdaVacia;
  lookupEstatus = LOOKUP_ESTATUS;

  /** Registros activos en la página cargada (encabezado). */
  get activosPagina(): number {
    return (this.paginaActualData || []).filter((r: any) => Number(r?.estatusMaquina ?? r?.estatus) === 1).length;
  }
  public mensajeAgrupar: string = 'Arrastre un encabezado de columna aquí para agrupar por esa columna';
  public listaMaquinas: any;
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
  procesandoEstatusMaquinaId: number | null = null;

  constructor(public seg: AccionesSeguridadService, 
    private router: Router,
    private maquinasService: MaquinasService,
  ) {
    this.showFilterRow = true;
    this.showHeaderFilter = true;
  }

  ngOnInit() {
    this.setupDataSource();
  }

  agregar() {
    this.router.navigateByUrl('/maquinas/agregar-maquina');
  }

  actualizarMaquina(id: Number) {
    this.router.navigateByUrl('/maquinas/editar-maquina/' + id);
  }

  activar(rowData: any) {
    Swal.fire({
      title: '¡Activar!',
      html: `¿Está seguro que requiere activar la máquina: <strong>${rowData.nombreMaquina || rowData.nombre}</strong>?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Confirmar',
      cancelButtonText: 'Cancelar',
      background: '#0d121d'
    }).then((result) => {
      if (result.value) {
        const id = rowData.id;
        this.procesandoEstatusMaquinaId = id;
        CargandoGlobal.mostrar('Activando');
        this.maquinasService
          .updateEstatus(id, 1)
          .pipe(finalize(() => (this.procesandoEstatusMaquinaId = null)))
          .subscribe({
            next: () => {
              alertaTrasCargando({
                title: '¡Confirmación Realizada!',
                html: `La máquina ha sido activada.`,
                icon: 'success',
                background: '#0d121d',
                confirmButtonColor: '#3085d6',
                confirmButtonText: 'Confirmar',
              });

              this.setupDataSource();
              this.dataGrid.instance.refresh();
            },
            error: (error) => {
              alertaTrasCargando({
                title: '¡Ops!',
                html: mensajeError(error),
                icon: 'error',
                background: '#0d121d',
                confirmButtonColor: '#3085d6',
                confirmButtonText: 'Confirmar',
              });
            },
          });
      }
    });
  }

  desactivar(rowData: any) {
    Swal.fire({
      title: '¡Desactivar!',
      html: `¿Está seguro que requiere desactivar la máquina: <strong>${rowData.nombreMaquina || rowData.nombre}</strong>?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Confirmar',
      cancelButtonText: 'Cancelar',
      background: '#0d121d'
    }).then((result) => {
      if (result.value) {
        const id = rowData.id;
        this.procesandoEstatusMaquinaId = id;
        CargandoGlobal.mostrar('Desactivando');
        this.maquinasService
          .updateEstatus(id, 0)
          .pipe(finalize(() => (this.procesandoEstatusMaquinaId = null)))
          .subscribe({
            next: () => {
              alertaTrasCargando({
                title: '¡Confirmación Realizada!',
                html: `La máquina ha sido desactivada.`,
                icon: 'success',
                background: '#0d121d',
                confirmButtonColor: '#3085d6',
                confirmButtonText: 'Confirmar',
              });
              this.setupDataSource();
              this.dataGrid.instance.refresh();
            },
            error: (error) => {
              alertaTrasCargando({
                title: '¡Ops!',
                html: mensajeError(error),
                icon: 'error',
                background: '#0d121d',
                confirmButtonColor: '#3085d6',
                confirmButtonText: 'Confirmar',
              });
            },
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

    this.listaMaquinas = new CustomStore({
      key: 'id',
      load: async (loadOptions: any) => {
        const take = Number(loadOptions?.take) || this.pageSize || 20;
        const skip = Number(loadOptions?.skip) || 0;
        const page = Math.floor(skip / take) + 1;

        try {
          const resp: any = await lastValueFrom(
            this.maquinasService.obtenerMaquinasData(page, take)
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

          const dataTransformada = rows.map((item: any) => ({
            ...item,
            estatusTexto:
              item?.estatusMaquina === 1 || item?.estatus === 1 ? 'Activo' :
                item?.estatusMaquina === 0 || item?.estatus === 0 ? 'Inactivo' : null
          }));

          this.totalRegistros = totalRegistros;
          this.paginaActual = paginaActual;
          this.totalPaginas = totalPaginas;
          this.paginaActualData = dataTransformada;

          return {
            data: aplicarFiltroLocal(dataTransformada, loadOptions),
            totalCount: loadOptions?.filter ? aplicarFiltroLocal(dataTransformada, loadOptions).length : totalRegistros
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
      grid?.option('dataSource', this.listaMaquinas);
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
        normalizar(row?.estatusTexto)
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
      alertaTrasCargando({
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
}
