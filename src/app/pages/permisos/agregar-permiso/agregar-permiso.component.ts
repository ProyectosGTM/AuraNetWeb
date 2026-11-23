import { mensajeError } from 'src/app/shared/utils/api-error';
import { alertaTrasCargando, CargandoGlobal } from 'src/app/shared/utils/cargando-global';
import { campoDeEtiqueta } from 'src/app/shared/utils/ir-a-campo';
import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { fadeInRightAnimation } from 'src/app/core/fade-in-right.animation';
import { ModulosService } from 'src/app/shared/services/modulos.service';
import { PermisosService } from 'src/app/shared/services/permisos.service';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-agregar-permiso',
  templateUrl: './agregar-permiso.component.html',
  styleUrl: './agregar-permiso.component.scss',
  animations: [fadeInRightAnimation],
})
export class AgregarPermisoComponent implements OnInit {
  public submitButton: string = 'Guardar';
  public loading: boolean = false;
  public listaModulos: any[] = [];
  public permisoForm: FormGroup;
  public idPermiso: number;
  public title = 'Agregar Permiso';
  public listaClientes: any[] = [];
  selectedFileName: string = '';
  previewUrl: string | ArrayBuffer | null = null;

  isTipoOpen = false;
  tipoLabel = '';

  toggleTipo(ev: MouseEvent) {
    ev.preventDefault();
    ev.stopPropagation();
    this.isTipoOpen = !this.isTipoOpen;
  }

  setTipo(value: string, label: string, ev: MouseEvent) {
    ev.preventDefault();
    ev.stopPropagation();

    this.permisoForm.get('tipo')?.setValue(value);
    this.tipoLabel = label;
    this.isTipoOpen = false;

    (ev.currentTarget as HTMLElement)?.blur();
    (document.activeElement as HTMLElement)?.blur();
  }

  constructor(
    private fb: FormBuilder,
    private modalService: NgbModal,
    private permiService: PermisosService,
    private activatedRouted: ActivatedRoute,
    private route: Router,
    private moduSer: ModulosService
  ) { }

  ngOnInit(): void {
    this.obtenerModulo();
    this.initForm();
    this.activatedRouted.params.subscribe((params) => {
      this.idPermiso = params['idPermiso'];
      if (this.idPermiso) {
        this.title = 'Actualizar Permiso';
        this.obtenerPermiso();
      }
    });
  }

  public info: any;
  obtenerModulo() {
    this.moduSer.obtenerModulos().subscribe((response) => {
      this.listaModulos = (response?.data || []).map((m: any) => ({
        ...m,
        id: Number(m.id),
        text: (m.nombre ?? m.Nombre ?? m.name ?? 'Sin nombre').trim(),
      }));
    });
  }



  obtenerPermiso() {
    this.permiService.obtenerPermiso(this.idPermiso).subscribe((response: any) => {
      const idModuloNum =
        response.data?.idModulo != null
          ? Number(response.data.idModulo)
          : response.data?.idModulo2?.id != null
            ? Number(response.data.idModulo2.id)
            : null;

      this.permisoForm.patchValue({
        nombre: response.data.nombre,
        descripcion: response.data.descripcion,
        idModulo: idModuloNum,
      });
    });
  }



  initForm() {
    this.permisoForm = this.fb.group({
      idModulo: [null, Validators.required],
      nombre: ['', Validators.required],
      descripcion: ['', Validators.required],
    });
  }

  submit() {
    this.submitButton = 'Cargando...';
    this.loading = true;
    if (this.idPermiso) {
      this.actualizar();
    } else {
      this.agregar();
    }
  }

  agregar() {
    this.submitButton = 'Cargando...';
    this.loading = true;
    if (this.permisoForm.invalid) {
      this.submitButton = 'Guardar';
      this.loading = false;
      const etiquetas: any = {
        nombre: 'Nombre',
        descripcion: 'Descripción',
        idModulo: 'Módulo',
      };

      const camposFaltantes: string[] = [];
      Object.keys(this.permisoForm.controls).forEach((key) => {
        const control = this.permisoForm.get(key);
        if (control?.invalid && control.errors?.['required']) {
          camposFaltantes.push(etiquetas[key] || key);
        }
      });

      const lista = camposFaltantes
        .map(
          (campo, index) => `
        <div class="sw-falta" data-campo="${campoDeEtiqueta(etiquetas, campo)}" role="button" tabindex="0" style="--i:${index}"><span class="sw-falta-n">${index + 1}</span><span class="sw-falta-t">${campo}</span><i class="fas fa-exclamation-circle sw-falta-i"></i></div>
      `
        )
        .join('');

      Swal.fire({
        title: '¡Faltan Campos Obligatorios!',
        background: '#0d121d',
        html: `
          <p style="text-align: center; font-size: 15px; margin-bottom: 16px; color: white">
            Los siguientes <strong>campos obligatorios</strong> están vacíos.<br>
            Por favor complétalos antes de continuar:
          </p>
          <div style="max-height: 350px; overflow-y: auto;">${lista}</div>
        `,
        icon: 'error',
        confirmButtonText: 'Entendido',
        customClass: {
          popup: 'swal2-padding swal2-border',
        },
      });
      return;
    }
    const payload = {
      ...this.permisoForm.value,
      idModulo: Number(this.permisoForm.value.idModulo)
    };
    this.permisoForm.removeControl('id');
    CargandoGlobal.mostrar('Guardando');
    this.permiService.agregarPermiso(payload).subscribe(
      (response) => {
        this.submitButton = 'Guardar';
        this.loading = false;
        alertaTrasCargando({
          title: '¡Operación Exitosa!',
          background: '#0d121d',
          text: `Se agregó un nuevo permiso de manera exitosa.`,
          icon: 'success',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
        this.regresar();
      },
      (error) => {
        this.submitButton = 'Guardar';
        this.loading = false;
        alertaTrasCargando({
          title: '¡Ops!',
          background: '#0d121d',
          text: mensajeError(error),
          icon: 'error',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    );
  }

  actualizar() {
    this.submitButton = 'Cargando...';
    this.loading = true;
    if (this.permisoForm.invalid) {
      this.submitButton = 'Guardar';
      this.loading = false;
      const etiquetas: any = {
        nombre: 'Nombre',
        descripcion: 'Descripción',
        idModulo: 'Módulo',
      };

      const camposFaltantes: string[] = [];
      Object.keys(this.permisoForm.controls).forEach((key) => {
        const control = this.permisoForm.get(key);
        if (control?.invalid && control.errors?.['required']) {
          camposFaltantes.push(etiquetas[key] || key);
        }
      });

      const lista = camposFaltantes
        .map(
          (campo, index) => `
        <div class="sw-falta" data-campo="${campoDeEtiqueta(etiquetas, campo)}" role="button" tabindex="0" style="--i:${index}"><span class="sw-falta-n">${index + 1}</span><span class="sw-falta-t">${campo}</span><i class="fas fa-exclamation-circle sw-falta-i"></i></div>
      `
        )
        .join('');

      Swal.fire({
        title: '¡Faltan Campos Obligatorios!',
        background: '#0d121d',
        html: `
          <p style="text-align: center; font-size: 15px; margin-bottom: 16px; color: white">
            Los siguientes <strong>campos obligatorios</strong> están vacíos.<br>
            Por favor complétalos antes de continuar:
          </p>
          <div style="max-height: 350px; overflow-y: auto;">${lista}</div>
        `,
        icon: 'error',
        confirmButtonText: 'Entendido',
        customClass: {
          popup: 'swal2-padding swal2-border',
        },
      });
    }
    const payload = {
      ...this.permisoForm.value,
      idModulo: Number(this.permisoForm.value.idModulo)
    };
    CargandoGlobal.mostrar('Actualizando');
    this.permiService
      .actualizarPermiso(this.idPermiso, payload)
      .subscribe(
        (response) => {
          this.submitButton = 'Actualizar';
          this.loading = false;
          alertaTrasCargando({
            title: '¡Operación Exitosa!',
            background: '#0d121d',
            text: `Los datos del permiso se actualizaron correctamente.`,
            icon: 'success',
            confirmButtonColor: '#3085d6',
            confirmButtonText: 'Confirmar',
          });
          this.regresar();
        },
        (error) => {
          this.submitButton = 'Actualizar';
          this.loading = false;
          alertaTrasCargando({
            title: '¡Ops!',
            background: '#0d121d',
            text: mensajeError(error),
            icon: 'error',
            confirmButtonColor: '#3085d6',
            confirmButtonText: 'Confirmar',
          });
        }
      );
  }

  regresar() {
    this.route.navigateByUrl('/permisos');
  }

}
