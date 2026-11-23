import { mensajeError } from 'src/app/shared/utils/api-error';
import { alertaTrasCargando, CargandoGlobal } from 'src/app/shared/utils/cargando-global';
import { aplicarFiltroLocal, celdaVacia, LOOKUP_ESTATUS } from 'src/app/shared/utils/grid-admin';
import { AccionesSeguridadService } from 'src/app/shared/services/acciones-seguridad.service';
import { Component, OnInit, ViewChild } from '@angular/core';
import { Router } from '@angular/router';
import { DxDataGridComponent } from 'devextreme-angular';
import CustomStore from 'devextreme/data/custom_store';
import { NgxPermissionsService } from 'ngx-permissions';
import { lastValueFrom } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { fadeInRightAnimation } from 'src/app/core/fade-in-right.animation';
import { AuthenticationService } from 'src/app/core/services/auth.service';
import { UsuariosService } from 'src/app/shared/services/usuario.service';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-lista-usuarios',
  templateUrl: './lista-usuarios.component.html',
  styleUrl: './lista-usuarios.component.scss',
  animations: [fadeInRightAnimation]
})
export class ListaUsuariosComponent implements OnInit {
  /** Administración: "--" en celdas vacías, filtros por columna y lista de Estatus. */
  celdaVacia = celdaVacia;
  lookupEstatus = LOOKUP_ESTATUS;


  isLoading: boolean = false;
  listaUsuarios: any;
  public grid: boolean = false;
  public showFilterRow: boolean;
  public showHeaderFilter: boolean;
  public loadingVisible: boolean = false;
  public mensajeAgrupar: string = "Arrastre un encabezado de columna aquí para agrupar por esa columna";
  public loading: boolean;
  public loadingMessage: string = 'Cargando...';
  @ViewChild(DxDataGridComponent, { static: false }) dataGrid: DxDataGridComponent;
  public autoExpandAllGroups: boolean = true;
  isGrouped: boolean = false;
  public paginaActualData: any[] = [];

  /** Registros activos en la página cargada (encabezado). */
  get activosPagina(): number {
    return (this.paginaActualData || []).filter((r: any) => Number(r?.estatus ?? r?.Estatus) === 1).length;
  }
  public filtroActivo: string = '';
  procesandoEstatusUsuarioId: number | null = null;
  public paginaActual: number = 1;
  public totalRegistros: number = 0;
  public pageSize: number = 20;
  public totalPaginas: number = 0;
  public registros: any[] = [];
  public showCliente: any

  constructor(public seg: AccionesSeguridadService, private usuService: UsuariosService, private route: Router,
    private users: AuthenticationService,
  ) {
    // const user = this.users.getUser();
    this.showFilterRow = true;
    this.showHeaderFilter = true;

    // true solo cuando el nombre del rol sea 'SA'
    // this.showCliente = user?.rol?.nombre === 'SA';
  }

  ngOnInit(): void {
    this.setupDataSource()
  }

  agregar() {
    this.route.navigateByUrl('/usuarios/agregar-usuario')
  }

  onPageIndexChanged(e: any) {
    const pageIndex = e.component.pageIndex();
    this.paginaActual = pageIndex + 1;
    e.component.refresh();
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
      grid?.option('dataSource', this.listaUsuarios);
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
    if (!columnas.length && grid?.getVisibleColumns) {
      columnas = grid.getVisibleColumns();
    }

    const dataFields: string[] = columnas
      .map((c: any) => c?.dataField)
      .filter((df: any) => typeof df === 'string' && df.trim().length > 0);

    const getByPath = (obj: any, path: string) =>
      !obj || !path ? undefined : path.split('.').reduce((acc, k) => acc?.[k], obj);

    let qStatusNum: number | null = null;
    if (q === '1' || q === 'Activo') qStatusNum = 1;
    else if (q === '0' || q === 'Inactivo') qStatusNum = 0;

    const dataFiltrada = (this.paginaActualData || []).filter((row: any) => {
      const hitCols = dataFields.some((df) => norm(getByPath(row, df)).includes(q));

      const estNum = Number(row?.Estatus ?? row?.estatus);
      const estHit =
        Number.isFinite(estNum) &&
        (qStatusNum !== null ? estNum === qStatusNum : String(estNum).toLowerCase().includes(q));

      const hitExtras = [
        norm(row?.Id),
        norm(row?.id),
        norm(row?.NombreCompleto),
        norm(row?.UserName),
        norm(row?.Telefono),
        norm(row?.RolNombre)
      ].some((s) => s.includes(q));

      return hitCols || estHit || hitExtras;
    });

    grid?.option('dataSource', dataFiltrada);
  }

  setupDataSource() {
    this.loading = true;
    this.listaUsuarios = new CustomStore({
      key: "id",
      load: async (loadOptions: any) => {
        const skipValue = Number(loadOptions?.skip) || 0;
        const takeValue = Number(loadOptions?.take) || this.pageSize;
        const page = Math.floor(skipValue / takeValue) + 1;
        try {
          const response: any = await lastValueFrom(
            this.usuService.obtenerUsuariosData(page, takeValue)
          );
          this.loading = false;
          const totalPaginas = Number(response?.paginated?.limit) || 0;
          const totalRegistros = Number(response?.paginated?.total) || 0;
          const paginaActual = Number(response?.paginated?.page) || page;

          this.totalRegistros = totalRegistros;
          this.paginaActual = paginaActual;
          this.totalPaginas = totalPaginas;

          let dataTransformada = (Array.isArray(response?.data) ? response.data : []).map((item: any) => {
            const nombre = item?.Nombre || '';
            const paterno = item?.ApellidoPaterno || '';
            const materno = item?.ApellidoMaterno || '';

            return {
              ...item,
              id: Number(item?.Id),
              idRol: Number(item?.IdRol),
              idCliente: Number(item?.IdCliente),


              NombreCompleto: [nombre, paterno, materno].filter(Boolean).join(' '),
              clienteNombreCompleto: [item?.clienteNombre, item?.clienteApellidoPaterno, item?.clienteApellidoMaterno].filter((x: any) => x && String(x).trim()).join(' '),
              tieneImagen: item?.FotoPerfil && !/user_default/i.test(String(item.FotoPerfil)) ? 'Con Imagen' : 'Sin Imagen'
            };
          });
          dataTransformada.sort((a, b) => b.id - a.id);
          this.paginaActualData = dataTransformada;
          return {
            data: aplicarFiltroLocal(dataTransformada, loadOptions),
            totalCount: loadOptions?.filter ? aplicarFiltroLocal(dataTransformada, loadOptions).length : totalRegistros
          };
        } catch (error) {
          this.loading = false;
          return { data: [], totalCount: 0 };
        }
      }
    });
  }

  toNum(v: any): number {
    const n = Number((v ?? '').toString().trim());
    return Number.isFinite(n) ? n : 0;
  }

  actualizarUsuario(idUsuario: number) {
    this.route.navigateByUrl('/usuarios/editar-usuario/' + idUsuario);
  };

  eliminarUsuario(usuario: any) {
    Swal.fire({
      title: '¡Eliminar Usuario!',
      background: '#0d121d',
      html: `¿Está seguro que requiere eliminar el usuario: <br> ${usuario.NombreCompleto}?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Confirmar',
      cancelButtonText: 'Cancelar',
    }).then((result) => {
      if (result.value) {
        this.usuService.eliminarUsuario(usuario.Id).subscribe(
          (response) => {
            Swal.fire({
              title: '¡Eliminado!',
              background: '#0d121d',
              html: `El usuario ha sido eliminado de forma exitosa.`,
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
              html: `Error al intentar eliminar el usuario.`,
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
      html: `¿Está seguro que requiere activar el usuario: <br> <strong>${rowData.NombreCompleto}</strong>?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Confirmar',
      cancelButtonText: 'Cancelar',
      background: '#0d121d',
    }).then((result) => {
      if (result.value) {
        this.procesandoEstatusUsuarioId = rowData.id;
        CargandoGlobal.mostrar('Activando');
        this.usuService
          .updateEstatus(rowData.id, 1)
          .pipe(finalize(() => (this.procesandoEstatusUsuarioId = null)))
          .subscribe({
            next: () => {
              alertaTrasCargando({
                title: '¡Confirmación Realizada!',
                html: `El usuario ha sido activado.`,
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
      html: `¿Está seguro que requiere desactivar el usuario:<br> <strong>${rowData.NombreCompleto}</strong>?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Confirmar',
      cancelButtonText: 'Cancelar',
      background: '#0d121d',
    }).then((result) => {
      if (result.value) {
        this.procesandoEstatusUsuarioId = rowData.id;
        CargandoGlobal.mostrar('Desactivando');
        this.usuService
          .updateEstatus(rowData.id, 0)
          .pipe(finalize(() => (this.procesandoEstatusUsuarioId = null)))
          .subscribe({
            next: () => {
              alertaTrasCargando({
                title: '¡Confirmación Realizada!',
                html: `El usuario ha sido desactivado.`,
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

  // hasPermission(permission: string): boolean {
  //   return this.permissionsService.getPermission(permission) !== undefined;
  // }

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
}