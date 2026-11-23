import { mensajeError } from 'src/app/shared/utils/api-error';
import { alertaTrasCargando, CargandoGlobal } from 'src/app/shared/utils/cargando-global';
import { campoDeEtiqueta } from 'src/app/shared/utils/ir-a-campo';
import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { fadeInRightAnimation } from 'src/app/core/fade-in-right.animation';
import { RolesService } from 'src/app/shared/services/roles.service';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-alta-roles',
  templateUrl: './agregar-rol.component.html',
  styleUrl: './agregar-rol.component.scss',
  animations: [fadeInRightAnimation]
})
export class AgregarRolComponent implements OnInit {
  public submitButton: string = 'Guardar';
  public loading: boolean = false;
  public rolForm: FormGroup;
  public idRol: number;
  public title = 'Agregar Rol';
  public listaClientes: any[] = [];
  selectedFileName: string = '';
  previewUrl: string | ArrayBuffer | null = null;

  constructor(
    private fb: FormBuilder,
    private modalService: NgbModal,
    private rolService: RolesService,
    private activatedRouted: ActivatedRoute,
    private route: Router
  ) { }

  ngOnInit(): void {
    // this.obtenerClientes()
    this.initForm();
    this.activatedRouted.params.subscribe(
      (params) => {
        this.idRol = params['idRol'];
        if (this.idRol) {
          this.title = 'Actualizar Rol';
          this.obtenerRol();
        }
      }
    )
  }

  obtenerRol() {
    this.rolService.obtenerRole(this.idRol).subscribe(
      (response: any) => {
        this.rolForm.patchValue({
          nombre: response.data.nombre,
          descripcion: response.data.descripcion,
          idRol: response.data.idRol,
        });
      }
    );
  }

  initForm() {
    this.rolForm = this.fb.group({
      nombre: ['', Validators.required],
      descripcion: ['', Validators.required],
    });
  }

  submit() {
    this.submitButton = 'Cargando...';
    this.loading = true;
    if (this.idRol) {
      this.actualizar();
    } else {
      this.agregar();
    }
  }

  agregar() {
    this.submitButton = 'Cargando...';
    this.loading = true;
    if (this.rolForm.invalid) {
      this.submitButton = 'Guardar';
      this.loading = false;
      const etiquetas: any = {
        nombre: 'Nombre',
        descripcion: 'Descripción',
      };

      const camposFaltantes: string[] = [];
      Object.keys(this.rolForm.controls).forEach(key => {
        const control = this.rolForm.get(key);
        if (control?.invalid && control.errors?.['required']) {
          camposFaltantes.push(etiquetas[key] || key);
        }
      });

      const lista = camposFaltantes.map((campo, index) => `
          <div class="sw-falta" data-campo="${campoDeEtiqueta(etiquetas, campo)}" role="button" tabindex="0" style="--i:${index}"><span class="sw-falta-n">${index + 1}</span><span class="sw-falta-t">${campo}</span><i class="fas fa-exclamation-circle sw-falta-i"></i></div>
        `).join('');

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
          popup: 'swal2-padding swal2-border'
        }
      });
      return;
    }
    this.rolForm.removeControl('id');
    CargandoGlobal.mostrar('Guardando');
    this.rolService.agregarRole(this.rolForm.value).subscribe(
      (response) => {
        this.submitButton = 'Guardar';
        this.loading = false;
        alertaTrasCargando({
          title: '¡Operación Exitosa!',
          background: '#0d121d',
          text: `Se agregó un nuevo rol de manera exitosa.`,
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
    if (this.rolForm.invalid) {
      this.submitButton = 'Guardar';
      this.loading = false;
      const etiquetas: any = {
        nombre: 'Nombre',
        descripcion: 'Descripción',
      };

      const camposFaltantes: string[] = [];
      Object.keys(this.rolForm.controls).forEach(key => {
        const control = this.rolForm.get(key);
        if (control?.invalid && control.errors?.['required']) {
          camposFaltantes.push(etiquetas[key] || key);
        }
      });

      const lista = camposFaltantes.map((campo, index) => `
          <div class="sw-falta" data-campo="${campoDeEtiqueta(etiquetas, campo)}" role="button" tabindex="0" style="--i:${index}"><span class="sw-falta-n">${index + 1}</span><span class="sw-falta-t">${campo}</span><i class="fas fa-exclamation-circle sw-falta-i"></i></div>
        `).join('');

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
          popup: 'swal2-padding swal2-border'
        }
      });
    }
    CargandoGlobal.mostrar('Actualizando');
    this.rolService.actualizarRoles(this.idRol, this.rolForm.value).subscribe(
      (response) => {
        this.submitButton = 'Actualizar';
        this.loading = false;
        alertaTrasCargando({
          title: '¡Operación Exitosa!',
          background: '#0d121d',
          text: `Los datos del rol se actualizaron correctamente.`,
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
    this.route.navigateByUrl('/roles');
  }


}
