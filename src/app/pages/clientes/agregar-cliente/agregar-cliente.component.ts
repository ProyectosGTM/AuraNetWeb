import { mensajeError } from 'src/app/shared/utils/api-error';
import { alertaTrasCargando, CargandoGlobal } from 'src/app/shared/utils/cargando-global';
import { campoDeEtiqueta } from 'src/app/shared/utils/ir-a-campo';
import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { FormBuilder, FormGroup, ValidationErrors, Validators } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { catchError, finalize, forkJoin, map, of } from 'rxjs';
import { fadeInRightAnimation } from 'src/app/core/fade-in-right.animation';
import { AuthenticationService } from 'src/app/core/services/auth.service';
import { ClientesService } from 'src/app/shared/services/clientes.service';
import { UsuariosService } from 'src/app/shared/services/usuario.service';
import Swal from 'sweetalert2';
import { PreviewSection } from 'src/app/shared/ui/form-preview/form-preview.component';

type DocClave = 'logo' | 'csf' | 'compDom' | 'acta';
type DocTipo = 'image' | 'pdf' | 'file';

@Component({
  selector: 'app-alta-clientes',
  templateUrl: './agregar-cliente.component.html',
  styleUrl: './agregar-cliente.component.scss',
  animations: [fadeInRightAnimation],
})
export class AgregarClienteComponent implements OnInit, OnDestroy {
  public submitButton: string = 'Guardar';
  public loading: boolean = false;
  public clienteForm: FormGroup;
  public idCliente: number;
  public title = 'Agregar Cliente';
  public listaClientes: any[] = [];
  selectedFileName: string = '';
  previewUrl: string | ArrayBuffer | null = null;
  tipoPersonaItems = [{ id: 1, text: 'Física' }, { id: 2, text: 'Moral' }];

  /** RFC normalizado al cargar edición; si no cambia, no se envía en PATCH. */
  private rfcAlCargarEdicion = '';

  constructor(
    private fb: FormBuilder,
    private modalService: NgbModal,
    private clieService: ClientesService,
    private activatedRouted: ActivatedRoute,
    private route: Router,
    private usuaService: UsuariosService,
    private users: AuthenticationService,
    private sanitizer: DomSanitizer,
  ) {
    // const user = this.users.getUser();
    // if(user.rol.nombre == 'SA' ){
    //   this.showRol = true;
    // } else {
    //   this.showRol = false;
    // }
  }

  ngOnInit(): void {
    this.obtenerClientes();
    this.initForm();
    this.activatedRouted.params.subscribe((params) => {
      this.idCliente = params['idCliente'];
      if (this.idCliente) {
        this.title = 'Actualizar Cliente';
        this.obtenerClienteID();
      } else {
        this.title = 'Agregar Cliente';
        this.submitButton = 'Guardar';
        this.rfcAlCargarEdicion = '';
      }
    });
  }

  obtenerClientes() {
    this.clieService.obtenerClientes().subscribe((response) => {
      this.listaClientes = (response.data || []).map((c: any) => {
        const text = `${c.nombre || ''} ${c.apellidoPaterno || ''} ${c.apellidoMaterno || ''}`.trim();
        return { ...c, id: Number(c.id), text: text || 'Sin nombre' };
      });
    });
  }

  obtenerClienteID() {
    this.clieService.obtenerCliente(this.idCliente).subscribe((response: any) => {
      console.log('[Cliente] GET cliente — respuesta API', response);

      const d = response?.data ?? {};

      this.rfcAlCargarEdicion = this.normalizeRfc(d.rfc);

      this.clienteForm.patchValue({
        idPadre: Number(d.idPadre ?? 0),
        rfc: d.rfc ?? '',
        tipoPersona: d.tipoPersona ?? null,
        estatus: d.estatus ?? 1,
        logotipo: d.logotipo ?? null,
        nombre: d.nombre ?? '',
        apellidoPaterno: d.apellidoPaterno ?? '',
        apellidoMaterno: d.apellidoMaterno ?? '',
        telefono: d.telefono ?? '',
        correo: d.correo ?? '',
        estado: d.estado ?? '',
        municipio: d.municipio ?? '',
        colonia: d.colonia ?? '',
        calle: d.calle ?? '',
        entreCalles: d.entreCalles ?? '',
        numeroExterior: d.numeroExterior ?? '',
        numeroInterior: d.numeroInterior ?? '',
        cp: d.cp ?? '',
        nombreEncargado: d.nombreEncargado ?? '',
        telefonoEncargado: d.telefonoEncargado ?? '',
        correoEncargado: d.correoEncargado ?? '',
        sitioWeb: d.sitioWeb ?? '',
        constanciaSituacionFiscal: d.constanciaSituacionFiscal ?? null,
        comprobanteDomicilio: d.comprobanteDomicilio ?? null,
        actaConstitutiva: d.actaConstitutiva ?? null,
      });
      this.originalDocs = {
        logotipo: (d.logotipo && String(d.logotipo).trim()) ? d.logotipo : '',
        constanciaSituacionFiscal: d.constanciaSituacionFiscal ?? '',
        comprobanteDomicilio: d.comprobanteDomicilio ?? '',
        actaConstitutiva: d.actaConstitutiva ?? '',
      };

      // Cargar previews de imágenes si existen
      if (d.logotipo && this.isImageUrl(String(d.logotipo))) {
        this.logoPreviewUrl = d.logotipo;
      }
      if (d.constanciaSituacionFiscal && this.isImageUrl(String(d.constanciaSituacionFiscal))) {
        this.csfPreviewUrl = d.constanciaSituacionFiscal;
      }
      if (d.comprobanteDomicilio && this.isImageUrl(String(d.comprobanteDomicilio))) {
        this.compDomPreviewUrl = d.comprobanteDomicilio;
      }
      if (d.actaConstitutiva && this.isImageUrl(String(d.actaConstitutiva))) {
        this.actaPreviewUrl = d.actaConstitutiva;
      }

      this.onTipoPersonaChange(null);
      this.clienteForm.get('rfc')?.updateValueAndValidity({ emitEvent: false });
    });
  }

  /** Mensajes para controles inválidos (no solo `required`; p. ej. email, maxlength en RFC). */
  private collectInvalidFieldMessages(etiquetas: Record<string, string>): string[] {
    const lines: string[] = [];
    Object.keys(this.clienteForm.controls).forEach((key) => {
      const c = this.clienteForm.get(key);
      if (!c?.invalid || !c.errors) return;
      const label = etiquetas[key] || key;
      lines.push(...this.formatControlErrors(label, c.errors));
    });
    return lines;
  }

  private formatControlErrors(label: string, errors: ValidationErrors): string[] {
    const out: string[] = [];
    if (errors['required']) {
      out.push(`${label}: Obligatorio`);
    }
    if (errors['email']) {
      out.push(`${label}: formato de correo no válido`);
    }
    if (errors['minlength']) {
      const m = errors['minlength'];
      out.push(`${label}: mínimo ${m.requiredLength} caracteres`);
    }
    if (errors['maxlength']) {
      const m = errors['maxlength'];
      out.push(`${label}: máximo ${m.requiredLength} caracteres (tiene ${m.actualLength})`);
    }
    if (errors['invalidDimensions']) {
      out.push(`${label}: dimensiones de imagen inválidas`);
    }
    if (errors['maxSize']) {
      out.push(`${label}: archivo demasiado grande`);
    }
    if (errors['invalid']) {
      out.push(`${label}: archivo o valor no válido`);
    }
    if (errors['uploadFailed']) {
      out.push(`${label}: error al subir el archivo`);
    }
    const known = ['required', 'email', 'minlength', 'maxlength', 'invalidDimensions', 'maxSize', 'invalid', 'uploadFailed'];
    const extra = Object.keys(errors).filter((k) => !known.includes(k));
    for (const k of extra) {
      out.push(`${label}: ${k} → ${JSON.stringify(errors[k])}`);
    }
    return out.length ? out : [`${label}: revisar validación`];
  }

  onFileSelected(event: any) {
    const file = event.target.files[0];
    if (file) {
      this.selectedFileName = file.name;
      this.clienteForm.patchValue({ logotipo: file });
      this.clienteForm.get('logotipo')?.markAsTouched();
      this.clienteForm.get('logotipo')?.updateValueAndValidity();

      const reader = new FileReader();
      reader.onload = () => {
        this.previewUrl = reader.result;
      };
      reader.readAsDataURL(file);
    }
  }

  centerModal(centerDataModal: any) {
    this.modalService.open(centerDataModal, {
      centered: true,
      windowClass: 'modal-holder',
      backdrop: 'static',
      keyboard: false,
    });
  }

  onTipoPersonaChange(_event: any) {
    const raw = this.clienteForm.get('tipoPersona')?.value;
    const value = raw != null && raw !== '' ? Number(raw) : null;

    if (value === 1) {
      this.clienteForm.get('apellidoPaterno')?.setValidators([Validators.required]);
      this.clienteForm.get('apellidoMaterno')?.clearValidators();
    } else if (value === 2) {
      this.clienteForm.get('apellidoPaterno')?.clearValidators();
      this.clienteForm.get('apellidoMaterno')?.clearValidators();
      this.clienteForm.patchValue({
        apellidoPaterno: null,
        apellidoMaterno: null,
      });
    } else {
      this.clienteForm.get('apellidoPaterno')?.clearValidators();
      this.clienteForm.get('apellidoMaterno')?.clearValidators();
    }

    this.clienteForm.get('apellidoPaterno')?.updateValueAndValidity();
    this.clienteForm.get('apellidoMaterno')?.updateValueAndValidity();
  }

  private normalizeRfc(v: unknown): string {
    return String(v ?? '')
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase();
  }

  private buildSwaggerEditarClientePayload(input: Record<string, any>): Record<string, unknown> {
    // Solo las llaves que el Swagger muestra para PUT /clientes/{id}
    const keys = [
      'idPadre',
      'rfc',
      'tipoPersona',
      'nombre',
      'apellidoPaterno',
      'apellidoMaterno',
      'telefono',
      'correo',
      'sitioWeb',
      'estado',
      'municipio',
      'colonia',
      'calle',
      'entreCalles',
      'numeroExterior',
      'numeroInterior',
      'cp',
      'nombreEncargado',
      'telefonoEncargado',
      'correoEncargado',
      'constanciaSituacionFiscal',
      'comprobanteDomicilio',
      'actaConstitutiva',
      'logotipo',
    ] as const;

    const out: Record<string, unknown> = {};
    for (const k of keys) out[k] = input[k];

    // Normalizaciones mínimas para alinearse al ejemplo de Swagger / API
    out['idPadre'] = input.idPadre != null && input.idPadre !== '' ? Number(input.idPadre) : null;
    out['tipoPersona'] = input.tipoPersona != null && input.tipoPersona !== '' ? Number(input.tipoPersona) : null;

    return out;
  }

  sanitizeInput(event: any): void {
    const inputElement = event.target as HTMLInputElement;
    const sanitizedValue = inputElement.value.replace(/[^A-Za-z0-9]/g, '');
    inputElement.value = sanitizedValue.slice(0, 20);
    this.clienteForm
      .get('rfc')
      ?.setValue(inputElement.value, { emitEvent: false });
  }

  allowOnlyNumbers(event: KeyboardEvent): void {
    const charCode = event.keyCode ? event.keyCode : event.which;
    if (charCode < 48 || charCode > 57) {
      event.preventDefault();
    }
  }

  private readonly DEFAULT_AVATAR_URL =
    'https://wallpapercat.com/w/full/9/5/a/945731-3840x2160-desktop-4k-matte-black-wallpaper-image.jpg';

  initForm() {
    this.clienteForm = this.fb.group({
      idPadre: [null],
      rfc: ['', Validators.required],
      tipoPersona: [null, Validators.required],
      estatus: [1, Validators.required],
      logotipo: [this.DEFAULT_LOGO_URL],
      constanciaSituacionFiscal: [null, Validators.required],
      comprobanteDomicilio: [null, Validators.required],
      actaConstitutiva: [null, Validators.required],
      nombre: ['', Validators.required],
      apellidoPaterno: ['', Validators.required],
      apellidoMaterno: [null],
      telefono: ['', Validators.required],
      correo: ['', [Validators.required, Validators.email]],
      estado: ['', Validators.required],
      municipio: ['', Validators.required],
      colonia: ['', Validators.required],
      calle: ['', Validators.required],
      entreCalles: [null],
      numeroExterior: ['', Validators.required],
      numeroInterior: [null],
      cp: ['', Validators.required],
      nombreEncargado: ['', Validators.required],
      telefonoEncargado: ['', Validators.required],
      correoEncargado: ['', [Validators.required, Validators.email]],
      sitioWeb: [null],
    });
  }

  submit() {
    this.submitButton = 'Cargando...';
    this.loading = true;
    if (this.idCliente) {
      this.actualizar();
    } else {
      this.agregar();
    }
  }

  agregar() {
    this.submitButton = 'Cargando...';
    this.loading = true;

    const tipo = Number(this.clienteForm.get('tipoPersona')?.value ?? null);
    if (tipo === 1) {
      this.clienteForm.get('apellidoPaterno')?.setValidators([Validators.required]);
      this.clienteForm.get('apellidoMaterno')?.clearValidators();
    } else if (tipo === 2) {
      this.clienteForm.get('apellidoPaterno')?.clearValidators();
      this.clienteForm.get('apellidoMaterno')?.clearValidators();
      this.clienteForm.patchValue({ apellidoPaterno: null, apellidoMaterno: null });
    }
    this.clienteForm.get('apellidoPaterno')?.updateValueAndValidity({ emitEvent: false });
    this.clienteForm.get('apellidoMaterno')?.updateValueAndValidity({ emitEvent: false });

    if (this.clienteForm.invalid) {
      this.submitButton = 'Guardar';
      this.loading = false;

      const etiquetas: any = {
        rfc: 'RFC',
        tipoPersona: 'Tipo de Persona',
        estatus: 'Estatus',
        constanciaSituacionFiscal: 'Constancia de Situación Fiscal',
        comprobanteDomicilio: 'Comprobante de Domicilio',
        actaConstitutiva: 'Acta Constitutiva',
        nombre: 'Nombre / Razón Social',
        apellidoPaterno: 'Apellido Paterno',
        apellidoMaterno: 'Apellido Materno',
        telefono: 'Teléfono',
        correo: 'Correo Electrónico',
        estado: 'Estado',
        municipio: 'Municipio',
        colonia: 'Colonia',
        calle: 'Calle',
        entreCalles: 'Entre Calles',
        numeroExterior: 'Número Exterior',
        cp: 'Código Postal',
        nombreEncargado: 'Nombre del Encargado',
        telefonoEncargado: 'Teléfono del Encargado',
        correoEncargado: 'Email del Encargado',
      };

      const camposFaltantes = this.collectInvalidFieldMessages(etiquetas);
      console.warn('[Cliente] Formulario inválido (agregar)', {
        errors: camposFaltantes,
        raw: this.clienteForm.getRawValue(),
      });

      const lista = camposFaltantes
        .map(
          (campo, index) => `
      <div class="sw-falta" data-campo="${campoDeEtiqueta(etiquetas, campo)}" role="button" tabindex="0" style="--i:${index}"><span class="sw-falta-n">${index + 1}</span><span class="sw-falta-t">${campo}</span><i class="fas fa-exclamation-circle sw-falta-i"></i></div>
    `
        )
        .join('');

      Swal.fire({
        title: 'Revisa el Formulario',
        background: '#0d121d',
        html: `
        <p style="text-align:center;font-size:15px;margin-bottom:16px;color:white">
          Hay campos con errores de validación. Corrígelos antes de continuar:
        </p>
        <div style="max-height:350px;overflow-y:auto;">${lista || '<p style="color:#fff">Sin detalle (revisa la consola).</p>'}</div>
      `,
        icon: 'error',
        confirmButtonText: 'Entendido',
        customClass: { popup: 'swal2-padding swal2-border' },
      });
      return;
    }

    if (!this.previewConfirmado) {
      this.submitButton = 'Guardar';
      this.loading = false;
      this.abrirVistaPrevia();
      return;
    }
    this.previewConfirmado = false;

    if (this.clienteForm.contains('id')) this.clienteForm.removeControl('id');
    const v = this.clienteForm.value;
    const logoFormRaw = typeof v.logotipo === 'string' ? v.logotipo.trim() : '';
    const logoForm = logoFormRaw && logoFormRaw !== this.DEFAULT_LOGO_URL ? logoFormRaw : '';
    const logoPadre = this.getLogotipoPadre();

    const { estatus, ...vSinEstatus } = v;
    const payload: Record<string, unknown> = {
      ...vSinEstatus,
      tipoPersona: v.tipoPersona != null ? Number(v.tipoPersona) : null,
      logotipo: logoForm || logoPadre || null,
    };

    CargandoGlobal.mostrar('Guardando');
    this.clieService.agregarCliente(payload).subscribe(
      () => {
        this.submitButton = 'Guardar';
        this.loading = false;
        alertaTrasCargando({
          title: '¡Operación Exitosa!',
          background: '#0d121d',
          text: 'Se agregó un nuevo cliente de manera exitosa.',
          icon: 'success',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
        this.regresar();
      },
      (error: any) => {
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

  private getLogotipoPadre(): string | null {
    const id = this.clienteForm.get('idPadre')?.value;
    if (!id) return null;
    const padre = this.listaClientes.find(c => c.id === Number(id));
    return padre?.logotipo || null;
  }


  actualizar() {
    this.submitButton = 'Cargando...';
    this.loading = true;

    const tipo = Number(this.clienteForm.get('tipoPersona')?.value ?? null);
    if (tipo === 1) {
      this.clienteForm.get('apellidoPaterno')?.setValidators([Validators.required]);
      this.clienteForm.get('apellidoMaterno')?.clearValidators();
    } else if (tipo === 2) {
      this.clienteForm.get('apellidoPaterno')?.clearValidators();
      this.clienteForm.get('apellidoMaterno')?.clearValidators();
      this.clienteForm.patchValue({ apellidoPaterno: null, apellidoMaterno: null });
    }
    this.clienteForm.get('apellidoPaterno')?.updateValueAndValidity({ emitEvent: false });
    this.clienteForm.get('apellidoMaterno')?.updateValueAndValidity({ emitEvent: false });

    if (this.clienteForm.invalid) {
      this.submitButton = 'Actualizar';
      this.loading = false;

      const etiquetas: any = {
        rfc: 'RFC',
        tipoPersona: 'Tipo de Persona',
        estatus: 'Estatus',
        constanciaSituacionFiscal: 'Constancia de Situación Fiscal',
        comprobanteDomicilio: 'Comprobante de Domicilio',
        actaConstitutiva: 'Acta Constitutiva',
        nombre: 'Nombre / Razón Social',
        apellidoPaterno: 'Apellido Paterno',
        apellidoMaterno: 'Apellido Materno',
        telefono: 'Teléfono',
        correo: 'Correo Electrónico',
        estado: 'Estado',
        municipio: 'Municipio',
        colonia: 'Colonia',
        calle: 'Calle',
        entreCalles: 'Entre Calles',
        numeroExterior: 'Número Exterior',
        cp: 'Código Postal',
        nombreEncargado: 'Nombre del Encargado',
        telefonoEncargado: 'Teléfono del Encargado',
        correoEncargado: 'Email del Encargado',
      };

      const camposFaltantes = this.collectInvalidFieldMessages(etiquetas);
      console.warn('[Cliente] Formulario inválido (actualizar)', {
        errors: camposFaltantes,
        raw: this.clienteForm.getRawValue(),
      });

      const lista = camposFaltantes
        .map(
          (campo, index) => `
        <div class="sw-falta" data-campo="${campoDeEtiqueta(etiquetas, campo)}" role="button" tabindex="0" style="--i:${index}"><span class="sw-falta-n">${index + 1}</span><span class="sw-falta-t">${campo}</span><i class="fas fa-exclamation-circle sw-falta-i"></i></div>`
        )
        .join('');

      Swal.fire({
        title: 'Revisa el Formulario',
        background: '#0d121d',
        html: `
        <p style="text-align:center;font-size:15px;margin-bottom:16px;color:white">
          Hay campos con errores de validación. Corrígelos antes de continuar:
        </p>
        <div style="max-height:350px;overflow-y:auto;">${lista || '<p style="color:#fff">Sin detalle (revisa la consola).</p>'}</div>
      `,
        icon: 'error',
        confirmButtonText: 'Entendido',
        customClass: { popup: 'swal2-padding swal2-border' },
      });
      return;
    }

    const v = this.clienteForm.getRawValue();

    if (!this.previewConfirmado) {
      this.submitButton = 'Actualizar';
      this.loading = false;
      this.abrirVistaPrevia();
      return;
    }
    this.previewConfirmado = false;

    const urls$ = forkJoin({
      logotipo: this.resolveUrlForField('logotipo', v.logotipo),
      constanciaSituacionFiscal: this.resolveUrlForField('constanciaSituacionFiscal', v.constanciaSituacionFiscal),
      comprobanteDomicilio: this.resolveUrlForField('comprobanteDomicilio', v.comprobanteDomicilio),
      actaConstitutiva: this.resolveUrlForField('actaConstitutiva', v.actaConstitutiva),
    });

    CargandoGlobal.mostrar('Actualizando');
    urls$
      .pipe(finalize(() => { }))
      .subscribe({
        next: (u) => {
          const logoUploadRaw = u.logotipo && String(u.logotipo).trim() ? String(u.logotipo).trim() : '';
          const logoUpload = logoUploadRaw && logoUploadRaw !== this.DEFAULT_LOGO_URL ? logoUploadRaw : '';
          const logoPadre = this.getLogotipoPadre();

          const payloadBase: Record<string, any> = {
            ...v,
            logotipo: logoUpload || logoPadre || null,
            constanciaSituacionFiscal: u.constanciaSituacionFiscal,
            comprobanteDomicilio: u.comprobanteDomicilio,
            actaConstitutiva: u.actaConstitutiva,
          };

          // Swagger: enviar solo las llaves mostradas (sin estatus y sin “extras” del form)
          const payload: Record<string, any> = this.buildSwaggerEditarClientePayload(payloadBase);

          // RFC: si no cambió vs lo cargado en edición, no lo envíes
          const rfcIgualAlCargado =
            this.normalizeRfc(payload['rfc']) === this.normalizeRfc(this.rfcAlCargarEdicion);
          if (rfcIgualAlCargado) {
            delete payload['rfc'];
          }

          this.clieService.actualizarCliente(this.idCliente, payload).subscribe(
            () => {
              this.submitButton = 'Actualizar';
              this.loading = false;
              alertaTrasCargando({
                title: '¡Operación Exitosa!',
                background: '#0d121d',
                text: 'Los datos del cliente se actualizaron correctamente.',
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
        },
        error: () => {
          this.submitButton = 'Actualizar';
          this.loading = false;
          alertaTrasCargando({
            title: '¡Ops!',
            background: '#0d121d',
            text: 'No fue posible preparar los documentos para actualizar.',
            icon: 'error',
            confirmButtonColor: '#3085d6',
            confirmButtonText: 'Confirmar',
          });
        },
      });
  }


  /* ===== Vista previa antes de guardar ===== */
  public previewOpen = false;
  public previewSections: PreviewSection[] = [];
  private previewConfirmado = false;

  private txt(lista: any[], id: any): string {
    if (id === null || id === undefined || id === '') return '';
    return lista.find((x: any) => Number(x.id) === Number(id))?.text ?? '';
  }

  cerrarVistaPrevia(): void {
    this.previewOpen = false;
  }

  confirmarVistaPrevia(): void {
    this.previewOpen = false;
    this.previewConfirmado = true;
    this.submit();
  }

  get previewNombre(): string {
    const v = this.clienteForm?.value || {};
    return [v.nombre, v.apellidoPaterno, v.apellidoMaterno].filter(Boolean).join(' ');
  }

  get previewBadges(): string[] {
    const v = this.clienteForm?.value || {};
    const tipo = this.txt(this.tipoPersonaItems, v.tipoPersona);
    return [tipo ? 'Persona ' + tipo : '', v.rfc].filter(Boolean);
  }

  get previewLogo(): string | null {
    const u = this.logoPreviewUrl;
    return typeof u === 'string' && u ? u : null;
  }

  abrirVistaPrevia(): void {
    const v = this.clienteForm.value;
    const doc = (k: DocClave) => (this.docTiene(k) ? this.docNombre(k) : '');
    this.previewSections = [
      {
        title: 'Información General', icon: 'fas fa-info-circle',
        items: [
          { label: 'Cuenta Padre', value: this.txt(this.listaClientes, v.idPadre), icon: 'fas fa-sitemap' },
          { label: 'RFC', value: v.rfc, icon: 'fas fa-id-card' },
          { label: 'Tipo Persona', value: this.txt(this.tipoPersonaItems, v.tipoPersona), icon: 'fas fa-user-tie' },
          { label: 'Teléfono', value: v.telefono, icon: 'fas fa-phone' },
          { label: 'Correo Electrónico', value: v.correo, icon: 'fas fa-envelope' },
          { label: 'Sitio Web', value: v.sitioWeb, icon: 'fas fa-globe' },
        ],
      },
      {
        title: 'Domicilio', icon: 'fas fa-map-marker-alt',
        items: [
          { label: 'Calle', value: v.calle, icon: 'fas fa-road' },
          { label: 'Número Exterior', value: v.numeroExterior, icon: 'fas fa-hashtag' },
          { label: 'Número Interior', value: v.numeroInterior, icon: 'fas fa-hashtag' },
          { label: 'Colonia', value: v.colonia, icon: 'fas fa-map' },
          { label: 'Municipio', value: v.municipio, icon: 'fas fa-city' },
          { label: 'Estado', value: v.estado, icon: 'fas fa-flag' },
          { label: 'Código Postal', value: v.cp, icon: 'fas fa-mail-bulk' },
          { label: 'Entre Calles', value: v.entreCalles, icon: 'fas fa-directions', full: true },
        ],
      },
      {
        title: 'Datos del Encargado', icon: 'fas fa-user-check',
        items: [
          { label: 'Nombre del Encargado', value: v.nombreEncargado, icon: 'fas fa-user' },
          { label: 'Teléfono del Encargado', value: v.telefonoEncargado, icon: 'fas fa-phone' },
          { label: 'Correo del Encargado', value: v.correoEncargado, icon: 'fas fa-envelope' },
        ],
      },
      {
        title: 'Documentos', icon: 'fas fa-folder-open',
        items: [
          { label: 'Constancia Situación Fiscal', value: doc('csf'), icon: 'fas fa-file-invoice', action: { label: 'Ver Documento', icon: 'fas fa-eye', run: () => this.verDoc('csf', 'Constancia Situación Fiscal', new Event('click')) } },
          { label: 'Comprobante de Domicilio', value: doc('compDom'), icon: 'fas fa-file-alt', action: { label: 'Ver Documento', icon: 'fas fa-eye', run: () => this.verDoc('compDom', 'Comprobante de Domicilio', new Event('click')) } },
          { label: 'Acta Constitutiva', value: doc('acta'), icon: 'fas fa-file-signature', action: { label: 'Ver Documento', icon: 'fas fa-eye', run: () => this.verDoc('acta', 'Acta Constitutiva', new Event('click')) } },
        ],
      },
    ];
    this.previewOpen = true;
  }

  regresar() {
    this.route.navigateByUrl('/clientes');
  }

  private originalDocs = {
    logotipo: '' as string,
    constanciaSituacionFiscal: '' as string,
    comprobanteDomicilio: '' as string,
    actaConstitutiva: '' as string,
  };

  private isFileLike(v: any): v is File {
    return v instanceof File;
  }

  private readonly MAX_LOGO_MB = 5;

  private readonly DEFAULT_LOGO_URL =
    'https://transmovi.s3.us-east-2.amazonaws.com/logos/Logo_QMT_final.png';

  /* ================= Vista previa de documentos ================= */
  private readonly docCampos: Record<DocClave, string> = {
    logo: 'logotipo',
    csf: 'constanciaSituacionFiscal',
    compDom: 'comprobanteDomicilio',
    acta: 'actaConstitutiva',
  };
  private docBlobs = new Map<File, string>();
  private docSeguros = new Map<string, SafeResourceUrl>();
  docModal: { titulo: string; nombre: string; tipo: DocTipo; src: string | null; seguro: SafeResourceUrl | null } | null = null;

  private docValor(k: DocClave): any {
    return this.clienteForm?.get(this.docCampos[k])?.value;
  }

  private docPrevia(k: DocClave): string | null {
    const v = (this as any)[`${k}PreviewUrl`];
    return typeof v === 'string' && v ? v : null;
  }

  private docSeguro(url: string): SafeResourceUrl {
    // se reutiliza el mismo objeto para que el iframe no se recargue en cada ciclo
    let s = this.docSeguros.get(url);
    if (!s) {
      s = this.sanitizer.bypassSecurityTrustResourceUrl(url);
      this.docSeguros.set(url, s);
    }
    return s;
  }

  docTiene(k: DocClave): boolean {
    return !!(this.docPrevia(k) || (this as any)[`${k}FileName`] || this.docValor(k));
  }

  docFuente(k: DocClave): string | null {
    const previa = this.docPrevia(k);
    if (previa) return previa;
    const v = this.docValor(k);
    if (this.isFileLike(v)) {
      let url = this.docBlobs.get(v);
      if (!url) {
        url = URL.createObjectURL(v);
        this.docBlobs.set(v, url);
      }
      return url;
    }
    return typeof v === 'string' && /^(https?:|blob:)/i.test(v.trim()) ? v.trim() : null;
  }

  docTipo(k: DocClave): DocTipo {
    if (this.docPrevia(k)) return 'image';
    const v = this.docValor(k);
    if (this.isFileLike(v)) return this.isImage(v) ? 'image' : this.isPdf(v) ? 'pdf' : 'file';
    if (typeof v === 'string' && v) {
      if (this.isImageUrl(v)) return 'image';
      if (/\.pdf([?#].*)?$/i.test(v)) return 'pdf';
    }
    return 'file';
  }

  docMiniatura(k: DocClave): SafeResourceUrl | null {
    const src = this.docFuente(k);
    return src ? this.docSeguro(`${src}#toolbar=0&navpanes=0&scrollbar=0&view=FitH`) : null;
  }

  docNombre(k: DocClave): string {
    const nombre = (this as any)[`${k}FileName`];
    if (nombre) return nombre;
    const v = this.docValor(k);
    if (typeof v === 'string' && v) {
      const ultimo = v.split(/[?#]/)[0].split('/').pop() || '';
      try {
        return decodeURIComponent(ultimo) || 'Archivo cargado';
      } catch {
        return ultimo || 'Archivo cargado';
      }
    }
    return 'Archivo cargado';
  }

  docSeleccionar(k: DocClave) {
    if (k === 'logo') this.openLogoFilePicker();
    else if (k === 'csf') this.openCsfFilePicker();
    else if (k === 'compDom') this.openCompDomFilePicker();
    else this.openActaFilePicker();
  }

  docQuitar(k: DocClave, e: Event) {
    if (k === 'logo') this.clearLogoImage(e);
    else if (k === 'csf') this.clearCsfFile(e);
    else if (k === 'compDom') this.clearCompDomFile(e);
    else this.clearActaFile(e);
  }

  verDoc(k: DocClave, titulo: string, e: Event) {
    e.stopPropagation();
    const src = this.docFuente(k);
    const tipo = this.docTipo(k);
    this.docModal = {
      titulo,
      nombre: this.docNombre(k),
      tipo,
      src,
      seguro: src && tipo === 'pdf' ? this.docSeguro(src) : null,
    };
  }

  @HostListener('document:keydown.escape')
  cerrarDoc() {
    this.docModal = null;
  }

  ngOnDestroy(): void {
    this.docBlobs.forEach((url) => URL.revokeObjectURL(url));
    this.docBlobs.clear();
  }

  @ViewChild('logoFileInput') logoFileInput!: ElementRef<HTMLInputElement>;
  @ViewChild('csfFileInput') csfFileInput!: ElementRef<HTMLInputElement>;
  @ViewChild('compDomFileInput') compDomFileInput!: ElementRef<HTMLInputElement>;
  @ViewChild('actaFileInput') actaFileInput!: ElementRef<HTMLInputElement>;

  logoPreviewUrl: string | ArrayBuffer | null = null;
  csfPreviewUrl: string | ArrayBuffer | null = null;
  compDomPreviewUrl: string | ArrayBuffer | null = null;
  actaPreviewUrl: string | ArrayBuffer | null = null;

  logoDragging = false;
  csfDragging = false;
  compDomDragging = false;
  actaDragging = false;

  logoFileName: string | null = null;
  csfFileName: string | null = null;
  compDomFileName: string | null = null;
  actaFileName: string | null = null;

  private readonly MAX_MB = 3;

  private readonly LOGO_WIDTH = 707;
  private readonly LOGO_HEIGHT = 353;

  private validateLogoDimensions(file: File, onValid: () => void) {
    if (!this.isImage(file)) {
      onValid();
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const okWidth = img.width === this.LOGO_WIDTH;
        const okHeight = img.height === this.LOGO_HEIGHT;

        if (!okWidth || !okHeight) {
          this.clienteForm.get('logotipo')?.setErrors({ invalidDimensions: true });
          Swal.fire({
            title: '¡Dimensiones Inválidas!',
            html: `El logotipo debe medir exactamente ${this.LOGO_WIDTH} x ${this.LOGO_HEIGHT} píxeles.`,
            icon: 'warning',
            confirmButtonText: 'Entendido',
            background: '#0d121d',
          });
          return;
        }

        onValid();
      };
      img.src = e.target?.result as string;
    };
    reader.readAsDataURL(file);
  }

  private isImage(file: File): boolean {
    if (!file?.type) return /\.(png|jpe?g|webp)$/i.test(file.name);
    return /^image\/(png|jpe?g|webp)$/i.test(file.type);
  }
  private isPdf(file: File): boolean {
    if (!file?.type) return /\.pdf$/i.test(file.name);
    return file.type === 'application/pdf';
  }
  private isOffice(file: File): boolean {
    const t = file?.type;
    if (!t) return /\.(docx?|xlsx?)$/i.test(file.name);
    return [
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ].includes(t);
  }
  private isImageUrl(u: string): boolean {
    return /\.(png|jpe?g|webp|gif|bmp|svg|avif)(\?.*)?$/i.test(u);
  }

  private isAllowedLogo(file: File): boolean {
    const okType = this.isImage(file) || this.isPdf(file);
    const okSize = file.size <= this.MAX_LOGO_MB * 1024 * 1024;
    return okType && okSize;
  }

  private isAllowedDoc(file: File): boolean {
    const okType = this.isImage(file) || this.isPdf(file);
    const okSize = file.size <= this.MAX_MB * 1024 * 1024;
    return okType && okSize;
  }

  private loadPreview(file: File, setter: (url: string | ArrayBuffer | null) => void) {
    if (!this.isImage(file)) {
      setter(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setter(reader.result);
    reader.readAsDataURL(file);
  }

  openLogoFilePicker() {
    this.logoFileInput.nativeElement.click();
  }
  onLogoDragOver(e: DragEvent) {
    e.preventDefault();
    this.logoDragging = true;
  }
  onLogoDragLeave(e: DragEvent) {
    e.preventDefault();
    this.logoDragging = false;
  }
  onLogoDrop(e: DragEvent) {
    e.preventDefault();
    this.logoDragging = false;
    const f = e.dataTransfer?.files?.[0] || null;
    if (f) this.handleLogoFile(f);
  }
  onLogoFileSelected(e: Event) {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0] || null;
    if (f) this.handleLogoFile(f);
    if (input) input.value = '';
  }
  clearLogoImage(e: Event) {
    e.stopPropagation();
    this.logoPreviewUrl = null;
    this.logoFileName = null;
    this.logoFileInput.nativeElement.value = '';
    this.clienteForm.patchValue({
      logotipo: this.originalDocs.logotipo || null
    });
    this.clienteForm.get('logotipo')?.setErrors(null);
  }

  private handleLogoFile(file: File) {
    if (!this.isAllowedLogo(file)) {
      const tooLarge = file.size > this.MAX_LOGO_MB * 1024 * 1024;
      if (tooLarge) {
        this.clienteForm.get('logotipo')?.setErrors({ maxSize: true });
        Swal.fire({
          title: 'Archivo Demasiado Grande',
          text: `El logotipo no debe exceder ${this.MAX_LOGO_MB} MB.`,
          icon: 'warning',
          confirmButtonText: 'Entendido',
          background: '#0d121d',
        });
      } else {
        this.clienteForm.get('logotipo')?.setErrors({ invalid: true });
      }
      return;
    }

    this.validateLogoDimensions(file, () => {
      this.logoFileName = file.name;
      this.loadPreview(file, (url) => (this.logoPreviewUrl = url));
      this.clienteForm.patchValue({ logotipo: file });
      this.clienteForm.get('logotipo')?.setErrors(null);
      this.uploadLogo(file);
    });
  }

  private uploadingLogo = false;
  private uploadLogo(file: File): void {
    if (this.uploadingLogo) return;
    this.uploadingLogo = true;

    const fd = new FormData();
    fd.append('file', file, file.name);
    fd.append('folder', 'clientes');
    fd.append('idModule', '1');

    this.usuaService.uploadFile(fd)
      .pipe(finalize(() => { this.uploadingLogo = false; }))
      .subscribe({
        next: (res: any) => {
          const url = this.extractFileUrl(res);
          if (url) {
            this.clienteForm.patchValue({ logotipo: url });
            this.logoPreviewUrl = this.isImageUrl(url) ? url : null;
          } else {
            this.clienteForm.get('logotipo')?.setErrors({ uploadFailed: true });
          }
        },
        error: () => {
          this.clienteForm.get('logotipo')?.setErrors({ uploadFailed: true });
        },
      });
  }

  openCsfFilePicker() {
    this.csfFileInput.nativeElement.click();
  }
  onCsfDragOver(e: DragEvent) {
    e.preventDefault();
    this.csfDragging = true;
  }
  onCsfDragLeave(e: DragEvent) {
    e.preventDefault();
    this.csfDragging = false;
  }
  onCsfDrop(e: DragEvent) {
    e.preventDefault();
    this.csfDragging = false;
    const f = e.dataTransfer?.files?.[0] || null;
    if (f) this.handleCsfFile(f);
  }
  onCsfFileSelected(e: Event) {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0] || null;
    if (f) this.handleCsfFile(f);
    if (input) input.value = '';
  }
  clearCsfFile(e: Event) {
    e.stopPropagation();
    this.csfPreviewUrl = null;
    this.csfFileName = null;
    this.csfFileInput.nativeElement.value = '';
    this.clienteForm.patchValue({ constanciaSituacionFiscal: this.originalDocs.constanciaSituacionFiscal || null });
    this.clienteForm.get('constanciaSituacionFiscal')?.setErrors(null);
  }
  private handleCsfFile(file: File) {
    if (!this.isAllowedDoc(file)) {
      this.clienteForm.get('constanciaSituacionFiscal')?.setErrors({ invalid: true });
      return;
    }
    this.csfFileName = file.name;
    this.loadPreview(file, (url) => (this.csfPreviewUrl = url));
    this.clienteForm.patchValue({ constanciaSituacionFiscal: file });
    this.clienteForm.get('constanciaSituacionFiscal')?.setErrors(null);
    this.uploadCsf(file);
  }
  private uploadingCsf = false;
  private uploadCsf(file: File): void {
    if (this.uploadingCsf) return;
    this.uploadingCsf = true;

    const fd = new FormData();
    fd.append('file', file, file.name);
    fd.append('folder', 'clientes');
    fd.append('idModule', '1');

    this.usuaService.uploadFile(fd)
      .pipe(finalize(() => { this.uploadingCsf = false; }))
      .subscribe({
        next: (res: any) => {
          const url = this.extractFileUrl(res);
          if (url) {
            this.clienteForm.patchValue({ constanciaSituacionFiscal: url });
            this.csfPreviewUrl = this.isImageUrl(url) ? url : null;
          } else {
            this.clienteForm.get('constanciaSituacionFiscal')?.setErrors({ uploadFailed: true });
          }
        },
        error: () => {
          this.clienteForm.get('constanciaSituacionFiscal')?.setErrors({ uploadFailed: true });
        },
      });
  }

  openCompDomFilePicker() {
    this.compDomFileInput.nativeElement.click();
  }
  onCompDomDragOver(e: DragEvent) {
    e.preventDefault();
    this.compDomDragging = true;
  }
  onCompDomDragLeave(e: DragEvent) {
    e.preventDefault();
    this.compDomDragging = false;
  }
  onCompDomDrop(e: DragEvent) {
    e.preventDefault();
    this.compDomDragging = false;
    const f = e.dataTransfer?.files?.[0] || null;
    if (f) this.handleCompDomFile(f);
  }
  onCompDomFileSelected(e: Event) {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0] || null;
    if (f) this.handleCompDomFile(f);
    if (input) input.value = '';
  }
  clearCompDomFile(e: Event) {
    e.stopPropagation();
    this.compDomPreviewUrl = null;
    this.compDomFileName = null;
    this.compDomFileInput.nativeElement.value = '';
    this.clienteForm.patchValue({ comprobanteDomicilio: this.originalDocs.comprobanteDomicilio || null });
    this.clienteForm.get('comprobanteDomicilio')?.setErrors(null);
  }
  private handleCompDomFile(file: File) {
    if (!this.isAllowedDoc(file)) {
      this.clienteForm.get('comprobanteDomicilio')?.setErrors({ invalid: true });
      return;
    }
    this.compDomFileName = file.name;
    this.loadPreview(file, (url) => (this.compDomPreviewUrl = url));
    this.clienteForm.patchValue({ comprobanteDomicilio: file });
    this.clienteForm.get('comprobanteDomicilio')?.setErrors(null);
    this.uploadCompDom(file);
  }
  private uploadingComp = false;
  private uploadCompDom(file: File): void {
    if (this.uploadingComp) return;
    this.uploadingComp = true;

    const fd = new FormData();
    fd.append('file', file, file.name);
    fd.append('folder', 'clientes');
    fd.append('idModule', '1');

    this.usuaService.uploadFile(fd)
      .pipe(finalize(() => { this.uploadingComp = false; }))
      .subscribe({
        next: (res: any) => {
          const url = this.extractFileUrl(res);
          if (url) {
            this.clienteForm.patchValue({ comprobanteDomicilio: url });
            this.compDomPreviewUrl = this.isImageUrl(url) ? url : null;
          } else {
            this.clienteForm.get('comprobanteDomicilio')?.setErrors({ uploadFailed: true });
          }
        },
        error: () => {
          this.clienteForm.get('comprobanteDomicilio')?.setErrors({ uploadFailed: true });
        },
      });
  }

  openActaFilePicker() {
    this.actaFileInput.nativeElement.click();
  }
  onActaDragOver(e: DragEvent) {
    e.preventDefault();
    this.actaDragging = true;
  }
  onActaDragLeave(e: DragEvent) {
    e.preventDefault();
    this.actaDragging = false;
  }
  onActaDrop(e: DragEvent) {
    e.preventDefault();
    this.actaDragging = false;
    const f = e.dataTransfer?.files?.[0] || null;
    if (f) this.handleActaFile(f);
  }
  onActaFileSelected(e: Event) {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0] || null;
    if (f) this.handleActaFile(f);
    if (input) input.value = '';
  }
  clearActaFile(e: Event) {
    e.stopPropagation();
    this.actaPreviewUrl = null;
    this.actaFileName = null;
    this.actaFileInput.nativeElement.value = '';
    this.clienteForm.patchValue({ actaConstitutiva: this.originalDocs.actaConstitutiva || null });
    this.clienteForm.get('actaConstitutiva')?.setErrors(null);
  }
  private handleActaFile(file: File) {
    if (!this.isAllowedDoc(file)) {
      this.clienteForm.get('actaConstitutiva')?.setErrors({ invalid: true });
      return;
    }
    this.actaFileName = file.name;
    this.loadPreview(file, (url) => (this.actaPreviewUrl = url));
    this.clienteForm.patchValue({ actaConstitutiva: file });
    this.clienteForm.get('actaConstitutiva')?.setErrors(null);
    this.uploadActa(file);
  }
  private uploadingActa = false;
  private uploadActa(file: File): void {
    if (this.uploadingActa) return;
    this.uploadingActa = true;

    const fd = new FormData();
    fd.append('file', file, file.name);
    fd.append('folder', 'clientes');
    fd.append('idModule', '1');

    this.usuaService.uploadFile(fd)
      .pipe(finalize(() => { this.uploadingActa = false; }))
      .subscribe({
        next: (res: any) => {
          const url = this.extractFileUrl(res);
          if (url) {
            this.clienteForm.patchValue({ actaConstitutiva: url });
            this.actaPreviewUrl = this.isImageUrl(url) ? url : null;
          } else {
            this.clienteForm.get('actaConstitutiva')?.setErrors({ uploadFailed: true });
          }
        },
        error: () => {
          this.clienteForm.get('actaConstitutiva')?.setErrors({ uploadFailed: true });
        },
      });
  }

  private extractFileUrl(res: any): string {
    return (
      res?.url ??
      res?.Location ??
      res?.data?.url ??
      res?.data?.Location ??
      res?.key ??
      res?.Key ??
      res?.path ??
      res?.filePath ??
      ''
    );
  }

  private buildFD(file: File): FormData {
    const fd = new FormData();
    fd.append('file', file, file.name);
    fd.append('folder', 'clientes');
    fd.append('idModule', '1');
    return fd;
  }

  private resolveUrlForField(field: keyof typeof this.originalDocs, value: any) {
    if (this.isFileLike(value)) {
      return this.usuaService.uploadFile(this.buildFD(value)).pipe(
        map((r: any) => this.extractFileUrl(r) || ''),
        catchError(() => of(this.originalDocs[field] || ''))
      );
    }
    if (typeof value === 'string' && value.trim()) return of(value.trim());
    return of(this.originalDocs[field] || '');
  }
}