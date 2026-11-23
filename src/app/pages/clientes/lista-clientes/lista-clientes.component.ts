import { mensajeError } from 'src/app/shared/utils/api-error';
import { alertaTrasCargando, CargandoGlobal } from 'src/app/shared/utils/cargando-global';
import { aplicarFiltroLocal, celdaVacia, LOOKUP_ESTATUS } from 'src/app/shared/utils/grid-admin';
import { DocumentoCelda } from 'src/app/shared/ui/documentos-celda/documentos-celda.component';
import { Component, HostListener, OnInit, ViewChild } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { DxDataGridComponent } from 'devextreme-angular';
import CustomStore from 'devextreme/data/custom_store';
import { NgxPermissionsService } from 'ngx-permissions';
import { lastValueFrom } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { fadeInRightAnimation } from 'src/app/core/fade-in-right.animation';
import { previewModalAnimation } from 'src/app/core/modal-animation';
import { ClientesService } from 'src/app/shared/services/clientes.service';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-lista-clientes',
  templateUrl: './lista-clientes.component.html',
  styleUrl: './lista-clientes.component.scss',
  animations: [fadeInRightAnimation, previewModalAnimation],
})
export class ListaClientesComponent implements OnInit {
  /** Administración: "--" en celdas vacías, filtros por columna y lista de Estatus. */
  celdaVacia = celdaVacia;
  lookupEstatus = LOOKUP_ESTATUS;


  isLoading: boolean = false;
  listaClientes: any;
  public grid: boolean = false;
  public showFilterRow: boolean;
  public showHeaderFilter: boolean;
  public loadingVisible: boolean = false;
  public mensajeAgrupar: string = "Arrastre un encabezado de columna aquí para agrupar por esa columna";
  public loading: boolean;
  public loadingMessage: string = 'Cargando...';
  public paginaActual: number = 1;
  public totalRegistros: number = 0;
  public pageSize: number = 20;
  public totalPaginas: number = 0;
  @ViewChild(DxDataGridComponent, { static: false }) dataGrid: DxDataGridComponent;
  public autoExpandAllGroups: boolean = true;
  isGrouped: boolean = false;
  public paginaActualData: any[] = [];

  /** Registros activos en la página cargada (encabezado). */
  get activosPagina(): number {
    return (this.paginaActualData || []).filter((r: any) => Number(r?.estatus ?? r?.Estatus) === 1).length;
  }
  public filtroActivo: string = '';
  procesandoEstatusClienteId: number | null = null;

  constructor(private cliService: ClientesService,
    private route: Router, private sanitizer: DomSanitizer,
    ) {
    this.showFilterRow = true;
    this.showHeaderFilter = true;
  }

  ngOnInit(): void {
    this.setupDataSource()
  }

  agregar() {
    this.route.navigateByUrl('/clientes/agregar-cliente')
  }

  // hasPermission(permission: string): boolean {
  //   return this.permissionsService.getPermission(permission) !== undefined;
  // }

  setupDataSource() {
    this.loading = true;
    this.listaClientes = new CustomStore({
      key: 'id',
      load: async (loadOptions: any) => {
        const skip = Number(loadOptions?.skip) || 0;
        const take = Number(loadOptions?.take) || this.pageSize;
        const page = Math.floor(skip / take) + 1;

        try {
          const response: any = await lastValueFrom(
            this.cliService.obtenerClientesData(page, take)
          );

          this.loading = false;

          const totalRegistros = Number(response?.paginated?.total) || 0;
          const paginaActual = Number(response?.paginated?.page) || page;
          const totalPaginas = Number(response?.paginated?.limit) ||
            (take > 0 ? Math.ceil(totalRegistros / take) : 0);

          this.totalRegistros = totalRegistros;
          this.paginaActual = paginaActual;
          this.totalPaginas = totalPaginas;

          const dataTransformada = (Array.isArray(response?.data) ? response.data : []).map((item: any) => {
            const nombre = item?.nombre || '';
            const paterno = item?.apellidoPaterno || '';
            const materno = item?.apellidoMaterno || '';
            const direccionCompleta = [
              item?.calle ? `Calle ${item.calle}` : '',
              item?.numeroExterior ? `#${item.numeroExterior}` : '',
              item?.numeroInterior ? `Int. ${item.numeroInterior}` : '',
              item?.colonia || '',
              item?.municipio || '',
              item?.estado || '',
              item?.cp ? `CP ${item.cp}` : '',
              item?.entreCalles ? `(Entre calles: ${item.entreCalles})` : ''
            ].filter(Boolean).join(', ');

            return {
              ...item,
              id: Number(item?.id),
              tipoPersona: item?.tipoPersona == 1 ? 'Físico' : item?.tipoPersona == 2 ? 'Moral' : 'Desconocido',
              idRol: item?.idRol != null ? Number(item.idRol) : null,
              idCliente: item?.idCliente != null ? Number(item.idCliente) : null,
              NombreCompleto: [nombre, paterno, materno].filter(Boolean).join(' '),
              direccionCompleta,
              tieneLogo: item?.logotipo && String(item.logotipo).trim() ? 'Con Logotipo' : 'Sin Logotipo',
              estadoDocumentos: ((n: number) => (n === 3 ? 'Completo' : n ? 'Parcial' : 'Sin Documentos'))(
                [item?.constanciaSituacionFiscal, item?.comprobanteDomicilio, item?.actaConstitutiva].filter((u: any) => u && String(u).trim()).length)
            };
          }).sort((a: any, b: any) => Number(b.id) - Number(a.id));

          this.paginaActualData = dataTransformada;

          return {
            data: aplicarFiltroLocal(dataTransformada, loadOptions),
            totalCount: loadOptions?.filter ? aplicarFiltroLocal(dataTransformada, loadOptions).length : totalRegistros
          };

        } catch (error) {
          this.loading = false;
          console.error('Error en la solicitud de datos:', error);
          return { data: [], totalCount: 0 };
        }
      }
    });
  }

  onGridOptionChanged(e: any) {
    // Al cambiar de página, regresar al inicio de la vista
    if (e.fullName === 'paging.pageIndex') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (e.fullName !== 'searchPanel.text') return;

    const grid = this.dataGrid?.instance;
    const qRaw = (e.value ?? '').toString().trim();
    if (!qRaw) {
      this.filtroActivo = '';
      grid?.option('dataSource', this.listaClientes);
      return;
    }
    this.filtroActivo = qRaw;

    const norm = (v: any) =>
      (v == null ? '' : String(v))
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .toLowerCase();

    const q = norm(qRaw);

    let columnas: any[] = [];
    try {
      const colsOpt = grid?.option('columns');
      if (Array.isArray(colsOpt) && colsOpt.length) columnas = colsOpt;
    } catch { }
    if (!columnas.length && grid?.getVisibleColumns) columnas = grid.getVisibleColumns();

    const dataFields: string[] = columnas
      .map((c: any) => c?.dataField)
      .filter((df: any) => typeof df === 'string' && df.trim().length > 0);

    const getByPath = (obj: any, path: string) =>
      !obj || !path ? undefined : path.split('.').reduce((acc, k) => acc?.[k], obj);

    let qStatusNum: number | null = null;
    if (q === '1' || q === 'activo') qStatusNum = 1;
    else if (q === '0' || q === 'inactivo') qStatusNum = 0;

    const dataFiltrada = (this.paginaActualData || []).filter((row: any) => {
      const hitCols = dataFields.some((df) => norm(getByPath(row, df)).includes(q));

      const estNum = Number(row?.estatus);
      const estHit =
        Number.isFinite(estNum) &&
        (qStatusNum !== null ? estNum === qStatusNum : String(estNum).toLowerCase().includes(q));

      const hitExtras = [
        norm(row?.id),
        norm(row?.NombreCompleto),
        norm(row?.telefono),
        norm(row?.rfc),
        norm(row?.correo),
        norm(row?.tipoPersona),
        norm(row?.nombreEncargado),
        norm(row?.telefonoEncargado),
        norm(row?.correoEncargado),
        norm(row?.direccionCompleta)
      ].some((s) => s.includes(q));

      return hitCols || estHit || hitExtras;
    });

    grid?.option('dataSource', dataFiltrada);
  }


  onPageIndexChanged(e: any) {
    const pageIndex = e.component.pageIndex();
    this.paginaActual = pageIndex + 1;
    e.component.refresh();
  }

  actualizarCliente(idCliente: number) {
    this.route.navigateByUrl('/clientes/editar-cliente/' + idCliente);
  };

  eliminarCliente(cliente: any) {
    Swal.fire({
      title: '¡Eliminar Cliente!',
      background: '#0d121d',
      html: `Está seguro que requiere eliminar el cliente: <br> ${cliente.NombreCompleto}?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Confirmar',
      cancelButtonText: 'Cancelar',
    }).then((result) => {
      if (result.value) {
        this.cliService.eliminarCliente(cliente.Id).subscribe(
          (response) => {
            Swal.fire({
              title: '¡Eliminado!',
              background: '#0d121d',
              html: `El cliente ha sido eliminado de forma exitosa.`,
              icon: 'success',
              showCancelButton: false,
              confirmButtonColor: '#3085d6',
              confirmButtonText: 'Confirmar',
            })
            this.setupDataSource();
          },
          (error) => {
            alertaTrasCargando({
              title: '¡Ops!',
              background: '#0d121d',
              html: `Error al intentar eliminar el cliente.`,
              icon: 'error',
              showCancelButton: false,
            })
          }
        );
      }
    });
  }

  activar(rowData: any) {
    Swal.fire({
      title: '¡Activar!',
      html: `¿Está seguro que requiere activar el cliente: <strong>${rowData.nombre}</strong>?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Confirmar',
      cancelButtonText: 'Cancelar',
      background: '#0d121d',
    }).then((result) => {
      if (result.value) {
        this.procesandoEstatusClienteId = rowData.id;
        CargandoGlobal.mostrar('Activando');
        this.cliService
          .updateEstatus(rowData.id, 1)
          .pipe(finalize(() => (this.procesandoEstatusClienteId = null)))
          .subscribe({
            next: () => {
              alertaTrasCargando({
                title: '¡Confirmación Realizada!',
                html: `El cliente ha sido activado.`,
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
      html: `¿Está seguro que requiere desactivar el cliente: <strong>${rowData.nombre}</strong>?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Confirmar',
      cancelButtonText: 'Cancelar',
      background: '#0d121d',
    }).then((result) => {
      if (result.value) {
        this.procesandoEstatusClienteId = rowData.id;
        CargandoGlobal.mostrar('Desactivando');
        this.cliService
          .updateEstatus(rowData.id, 0)
          .pipe(finalize(() => (this.procesandoEstatusClienteId = null)))
          .subscribe({
            next: () => {
              alertaTrasCargando({
                title: '¡Confirmación Realizada!',
                html: `El cliente ha sido desactivado.`,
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
    // console.log('Desactivar:', rowData);
  }

  pdfPopupVisible = false;
  pdfTitle = 'Documento';
  pdfPopupWidth = 500;
  pdfUrlSafe: SafeResourceUrl | null = null;
  pdfRawUrl: string | null = null;
  pdfLoading = false;
  pdfLoaded = false;
  pdfError = false;
  pdfErrorMsg = '';

  onPdfLoaded() {
    this.pdfLoaded = true;
    this.pdfLoading = false;
  }

  abrirEnNuevaPestana() {
    if (this.pdfRawUrl) window.open(this.pdfRawUrl, '_blank');
  }

  async descargarPdfForzada() {
    if (!this.pdfRawUrl) return;
    try {
      const resp = await fetch(this.pdfRawUrl, { mode: 'cors' });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const base = (this.pdfTitle || 'documento')
        .toLowerCase().replace(/\s+/g, '_').replace(/[^\w\-]+/g, '');
      a.href = url;
      a.download = base.endsWith('.pdf') ? base : base + '.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      try {
        const u = new URL(this.pdfRawUrl!);
        u.searchParams.set('response-content-disposition', `attachment; filename="${(this.pdfTitle || 'documento').replace(/\s+/g, '_')}.pdf"`);
        window.open(u.toString(), '_self');
      } catch {
        window.open(this.pdfRawUrl!, '_blank');
      }
    }
  }

    toggleExpandGroups() {
      const groupedColumns = this.dataGrid.instance
        .getVisibleColumns()
        .filter((col) => col.groupIndex >= 0);
      if (groupedColumns.length === 0) {
        alertaTrasCargando({
          title: '¡Ops!',
          text: 'Debes arrastar un encabezado de una columna para expandir o contraer grupos.',
          icon: 'warning',
          showCancelButton: false,
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Entendido',
          allowOutsideClick: false,
          background: '#0d121d',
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

    previewModalOpen = false;
previewTitle = '';
previewUrl: string | null = null;
previewType: 'pdf' | 'image' | 'unknown' = 'unknown';
previewSafeUrl: SafeResourceUrl | null = null;

/** Nombre del archivo que se está viendo (para el encabezado del visor). */
get nombreArchivoPreview(): string {
  const u = String(this.previewUrl || '').split(/[?#]/)[0];
  return decodeURIComponent(u.split('/').pop() || '') || 'Documento';
}

/** Los tres documentos del cliente para la celda única del grid. */
documentosDe(row: any): DocumentoCelda[] {
  if (!row) return [];
  if (row.__docs) return row.__docs;
  row.__docs = [
    { titulo: 'Constancia Situación Fiscal', corto: 'Constancia', url: row.constanciaSituacionFiscal, icono: 'fas fa-file-invoice-dollar', color: '#fbbf24' },
    { titulo: 'Comprobante de Domicilio', corto: 'Domicilio', url: row.comprobanteDomicilio, icono: 'fas fa-home', color: '#34d399' },
    { titulo: 'Acta Constitutiva', corto: 'Acta', url: row.actaConstitutiva, icono: 'fas fa-file-signature', color: '#60a5fa' },
  ];
  return row.__docs;
}

previsualizar(url: string, titulo: string, row?: any) {
  if (!url) {
    this.previewType = 'unknown';
    this.previewTitle = titulo || 'Previsualización';
    this.previewUrl = null;
    this.previewSafeUrl = null;
    this.previewModalOpen = true;
    return;
  }

  this.previewTitle = titulo || 'Previsualización';
  this.previewUrl = url;

  const cleanUrl = String(url).split('?')[0].toLowerCase();

  if (cleanUrl.endsWith('.pdf')) {
    this.previewType = 'pdf';
    this.previewSafeUrl = this.sanitizer.bypassSecurityTrustResourceUrl(url);
  } else if (
    cleanUrl.endsWith('.png') ||
    cleanUrl.endsWith('.jpg') ||
    cleanUrl.endsWith('.jpeg') ||
    cleanUrl.endsWith('.webp') ||
    cleanUrl.endsWith('.gif')
  ) {
    this.previewType = 'image';
    this.previewSafeUrl = null;
  } else {
    this.previewType = 'unknown';
    this.previewSafeUrl = null;
  }

  this.previewModalOpen = true;
}

closePreview() {
  this.previewModalOpen = false;
  this.previewTitle = '';
  this.previewUrl = null;
  this.previewType = 'unknown';
  this.previewSafeUrl = null;
}

@HostListener('document:keydown.escape')
onEsc() {
  if (this.previewModalOpen) this.closePreview();
}

}