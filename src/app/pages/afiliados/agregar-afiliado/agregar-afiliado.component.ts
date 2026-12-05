import { dxDateBoxInputAttr } from 'src/app/shared/utils/dx-date-box-input-attr';
import { PreviewSection } from 'src/app/shared/ui/form-preview/form-preview.component';
import { alertaTrasCargando, CargandoGlobal } from 'src/app/shared/utils/cargando-global';
import { mensajeError } from 'src/app/shared/utils/api-error';
import { AfterViewInit, Component, ElementRef, HostListener, OnInit, ViewChild } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { fadeInRightAnimation } from 'src/app/core/fade-in-right.animation';
import { AfiliadosService } from 'src/app/shared/services/afiliados.service';
import { RolAccesoService } from 'src/app/shared/services/rol-acceso.service';
import { FormularioValidacionSwalService } from 'src/app/shared/services/formulario-validacion-swal.service';
import { SalaService } from 'src/app/shared/services/salas.service';
import { UsuariosService } from 'src/app/shared/services/usuario.service';
import { forkJoin } from 'rxjs';
import Swal from 'sweetalert2';
import {
  aplicarMontoBlurEnCampo,
  aplicarMontoInputEnCampo,
  textoMontoDesdeValorControl,
} from 'src/app/shared/utils/monto-input-formato.util';
type SelectItem = { id: number; text: string };

type CampoMontoAfiliado = 'limiteApuestaDiaria' | 'limiteRetiroDiario';

const LISTA_SI_NO: SelectItem[] = [
  { id: 1, text: 'Sí' },
  { id: 0, text: 'No' },
];

/** Email vacío válido; si hay texto, debe ser correo válido. */
function optionalEmailValidator(control: AbstractControl): ValidationErrors | null {
  const v = (control.value ?? '').toString().trim();
  if (!v) {
    return null;
  }
  return Validators.email(control);
}

@Component({
  selector: 'app-agregar-afiliado',
  templateUrl: './agregar-afiliado.component.html',
  styleUrl: './agregar-afiliado.component.scss',
  animations: [fadeInRightAnimation],
})
export class AgregarAfiliadoComponent implements OnInit, AfterViewInit {
  readonly dateBoxAttr = dxDateBoxInputAttr;

  public submitButton: string = 'Guardar';
  public loading: boolean = false;
  public idAfiliado: number;
  public title = 'Agregar Afiliado';
  public listaSalas: any[] = [];
  public listaTipoIdentificacion: SelectItem[] = [];
  public listaEstatusAfiliado: SelectItem[] = [];
  public listaNivelesVip: SelectItem[] = [];
  public listaSiNo: SelectItem[] = LISTA_SI_NO;
  public listaSexo: { id: string; text: string }[] = [
    { id: 'M', text: 'Masculino' },
    { id: 'F', text: 'Femenino' },
  ];
  /** Valores de parentesco de contacto de emergencia (catálogo fijo en UI). */
  public listaParentescoEmergencia: { id: string; text: string }[] = [
    { id: 'Cónyuge', text: 'Cónyuge' },
    { id: 'Padre', text: 'Padre' },
    { id: 'Madre', text: 'Madre' },
    { id: 'Hijo(a)', text: 'Hijo(a)' },
    { id: 'Hermano(a)', text: 'Hermano(a)' },
    { id: 'Tío(a)', text: 'Tío(a)' },
    { id: 'Abuelo(a)', text: 'Abuelo(a)' },
    { id: 'Amigo(a)', text: 'Amigo(a)' },
    { id: 'Otro', text: 'Otro' },
  ];

  afiliadoForm: FormGroup;

  @ViewChild('identificacionFrenteInput', { static: false })
  identificacionFrenteInput!: ElementRef<HTMLInputElement>;
  @ViewChild('fotoPerfilInput', { static: false })
  fotoPerfilInput!: ElementRef<HTMLInputElement>;

  @ViewChild('inpLimiteApuestaDiaria', { static: false })
  inpLimiteApuestaDiaria?: ElementRef<HTMLInputElement>;
  @ViewChild('inpLimiteRetiroDiario', { static: false })
  inpLimiteRetiroDiario?: ElementRef<HTMLInputElement>;

  identificacionFrenteNombre: string | null = null;
  identificacionPreviewUrl: string | null = null;
  fotoPerfilNombre: string | null = null;
  fotoPerfilPreviewUrl: string | ArrayBuffer | null = null;
  uploadingIdentificacionFrente = false;
  uploadingFotoPerfil = false;

  private readonly MAX_FILE_MB = 5;

  /** Etiquetas solo para campos obligatorios (validación Swal). */
  private readonly etiquetasCamposAfiliado: Record<string, string> = {
    idSala: 'Sala',
    idTipoIdentificacion: 'Tipo de identificación',
    numeroIdentificacion: 'Número de identificación',
    nombre: 'Nombre',
    apellidoPaterno: 'Apellido paterno',
    fechaNacimiento: 'Fecha de nacimiento',
    sexo: 'Sexo',
    idEstatusAfiliado: 'Estatus del afiliado',
    email: 'Correo electrónico',
  };

  constructor(
    private sanitizer: DomSanitizer,
    private fb: FormBuilder,
    private route: Router,
    private activatedRoute: ActivatedRoute,
    private afiliadosService: AfiliadosService,
    private salasService: SalaService,
    private usuariosService: UsuariosService,
    private rolAcceso: RolAccesoService,
    private formularioValidacionSwal: FormularioValidacionSwalService,
  ) { }

  ngOnInit(): void {
    this.initForm();
    
    this.activatedRoute.params.subscribe((params) => {
      this.idAfiliado = params['idAfiliado'];
      if (this.idAfiliado) {
        this.title = 'Actualizar Afiliado';
        this.submitButton = 'Actualizar';
        forkJoin({
          salas: this.salasService.obtenerSalas(),
          tipoIdentificacion: this.afiliadosService.obtenerTipoIdentificacion(),
          estatusAfiliado: this.afiliadosService.obtenerCatalogoEstatusAfiliado(),
          nivelesVip: this.afiliadosService.obtenerNivelesVip(),
        }).subscribe({
          next: (responses) => {
            this.procesarListas(responses);
            this.obtenerAfiliado();
          },
          error: (error) => {
            console.error('Error al cargar listas:', error);
            this.cargarListasIndividualmente();
            if (this.idAfiliado) {
              this.obtenerAfiliado();
            }
          }
        });
      } else {
        this.cargarListasIndividualmente();
      }
    });
  }

  ngAfterViewInit(): void {
    queueMicrotask(() => this.refrescarVistasMontosAfiliado());
  }

  allowOnlyNumbers(event: KeyboardEvent): void {
    const charCode = event.keyCode ? event.keyCode : event.which;
    if (charCode < 48 || charCode > 57) {
      event.preventDefault();
    }
  }

  /** Misma idea que `parseLim` al leer del API: número finito o null. */
  private limiteNumeroDesdeApi(raw: unknown): number | null {
    if (raw === null || raw === undefined || raw === '') {
      return null;
    }
    if (typeof raw === 'number') {
      return Number.isFinite(raw) ? raw : null;
    }
    const n = parseFloat(String(raw).replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }

  onMontoAfiliadoInput(ev: Event, campo: CampoMontoAfiliado): void {
    aplicarMontoInputEnCampo(ev.target as HTMLInputElement, this.afiliadoForm.get(campo));
  }

  onMontoAfiliadoBlur(ev: Event, campo: CampoMontoAfiliado): void {
    aplicarMontoBlurEnCampo(ev.target as HTMLInputElement, this.afiliadoForm.get(campo));
  }

  private refrescarVistasMontosAfiliado(): void {
    const pares: [CampoMontoAfiliado, ElementRef<HTMLInputElement> | undefined][] = [
      ['limiteApuestaDiaria', this.inpLimiteApuestaDiaria],
      ['limiteRetiroDiario', this.inpLimiteRetiroDiario],
    ];
    for (const [campo, ref] of pares) {
      const el = ref?.nativeElement;
      if (!el) {
        continue;
      }
      el.value = textoMontoDesdeValorControl(this.afiliadoForm.get(campo)?.value);
    }
  }

  esUrlPdf(url: string): boolean {
    return /\.pdf(\?|#|$)/i.test((url || '').trim());
  }

  identificacionArchivoEsPdf(): boolean {
    const u = this.trimStr(this.afiliadoForm?.get('archivoIdentificacionFrente')?.value);
    return u !== '' && this.esUrlPdf(u);
  }

  /* Tarjetas de archivos y vista previa */
  docAbierto: 'ident' | 'foto' | null = null;
  private docSeguros = new Map<string, SafeResourceUrl>();

  docFuente(k: 'ident' | 'foto' | null): string {
    if (k === 'ident') return this.trimStr(this.afiliadoForm?.get('archivoIdentificacionFrente')?.value) || this.identificacionPreviewUrl || '';
    if (k === 'foto') return typeof this.fotoPerfilPreviewUrl === 'string' ? this.fotoPerfilPreviewUrl : '';
    return '';
  }

  docTiene(k: 'ident' | 'foto'): boolean {
    return k === 'ident' ? this.tieneArchivoIdentificacionFrente() || !!this.identificacionPreviewUrl : !!this.fotoPerfilPreviewUrl;
  }

  docTipo(k: 'ident' | 'foto' | null): 'imagen' | 'pdf' | 'archivo' {
    const src = this.docFuente(k);
    if (!src) return 'archivo';
    if (this.esUrlPdf(src) || src.startsWith('data:application/pdf')) return 'pdf';
    return 'imagen';
  }

  docTitulo(k: 'ident' | 'foto' | null): string {
    return k === 'foto' ? 'Foto de Perfil' : 'Identificación (frente)';
  }

  docNombre(k: 'ident' | 'foto' | null): string {
    const nombre = k === 'ident' ? this.identificacionFrenteNombre : k === 'foto' ? this.fotoPerfilNombre : null;
    if (nombre) return nombre;
    const src = this.docFuente(k);
    const ultimo = src.split(/[?#]/)[0].split('/').pop() || '';
    if (!ultimo || src.startsWith('data:')) return 'Archivo cargado';
    try {
      return decodeURIComponent(ultimo);
    } catch {
      return ultimo;
    }
  }

  docSeguro(url: string): SafeResourceUrl {
    let s = this.docSeguros.get(url);
    if (!s) {
      s = this.sanitizer.bypassSecurityTrustResourceUrl(url);
      this.docSeguros.set(url, s);
    }
    return s;
  }

  docMiniatura(k: 'ident' | 'foto'): SafeResourceUrl | null {
    const src = this.docFuente(k);
    return src ? this.docSeguro(`${src}#toolbar=0&navpanes=0&scrollbar=0&view=FitH`) : null;
  }

  verDoc(k: 'ident' | 'foto', e: Event) {
    e.stopPropagation();
    this.docAbierto = k;
  }

  @HostListener('document:keydown.escape')
  cerrarDoc() {
    this.docAbierto = null;
  }

  tieneArchivoIdentificacionFrente(): boolean {
    return this.trimStr(this.afiliadoForm?.get('archivoIdentificacionFrente')?.value) !== '';
  }

  private actualizarVistaIdentificacionFrente(url: string): void {
    const u = (url || '').trim();
    if (!u || this.esUrlPdf(u)) {
      this.identificacionPreviewUrl = null;
    } else {
      this.identificacionPreviewUrl = u;
    }
  }

  private procesarListas(responses: any) {
    this.listaSalas = (responses.salas.data || []).map((s: any) => ({
      ...s,
      id: Number(s.id),
      text: (s.nombreSala ?? s.nombre ?? 'Sin nombre').trim(),
    }));

    this.listaTipoIdentificacion = (responses.tipoIdentificacion.data || []).map((t: any) => ({
      id: Number(t.id),
      text: t.nombre || ''
    } as SelectItem));

    this.listaEstatusAfiliado = (responses.estatusAfiliado.data || []).map((e: any) => ({
      id: Number(e.id),
      text:
        String(e.nombre ?? e.nombreEstatusAfiliado ?? e.descripcion ?? '').trim() ||
        `Estatus ${e.id}`,
    } as SelectItem));
    if (responses.nivelesVip != null) {
      this.aplicarListaNivelesVip(responses.nivelesVip);
    }
  }

  private aplicarListaNivelesVip(res: any): void {
    const raw = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
    this.listaNivelesVip = raw
      .filter((x: any) => x?.id != null)
      .map((x: any) => ({
        id: Number(x.id),
        text:
          String(x.nombre ?? x.nombreNivelVip ?? x.descripcion ?? '').trim() || `Nivel ${x.id}`,
      }));
  }

  private cargarListasIndividualmente() {
    this.obtenerSalas();
    this.obtenerTipoIdentificacion();
    this.obtenerEstatusAfiliado();
    this.afiliadosService.obtenerNivelesVip().subscribe({
      next: (r) => this.aplicarListaNivelesVip(r),
      error: () => {
        this.listaNivelesVip = [];
      },
    });
  }

  obtenerSalas(): void {
    this.salasService.obtenerSalas().subscribe({
      next: (response: any) => {
        this.listaSalas = (response.data || []).map((s: any) => ({
          ...s,
          id: Number(s.id),
          text: (s.nombreSala ?? s.nombre ?? 'Sin nombre').trim(),
        }));
      },
      error: (error) => {
        console.error('Error al obtener salas:', error);
      }
    });
  }

  obtenerTipoIdentificacion(): void {
    this.afiliadosService.obtenerTipoIdentificacion().subscribe({
      next: (response: any) => {
        this.listaTipoIdentificacion = (response.data || []).map((t: any) => ({
          id: Number(t.id),
          text: t.nombre || ''
        } as SelectItem));
      },
      error: (error) => {
        console.error('Error al obtener tipos de identificación:', error);
      }
    });
  }

  obtenerEstatusAfiliado(): void {
    this.afiliadosService.obtenerCatalogoEstatusAfiliado().subscribe({
      next: (response: any) => {
        this.listaEstatusAfiliado = (response.data || []).map((e: any) => ({
          id: Number(e.id),
          text:
            String(e.nombre ?? e.nombreEstatusAfiliado ?? e.descripcion ?? '').trim() ||
            `Estatus ${e.id}`,
        } as SelectItem));
      },
      error: (error) => {
        console.error('Error al obtener estatus de afiliado:', error);
      }
    });
  }

  obtenerAfiliado(): void {
    this.afiliadosService.obtenerAfiliadoPorId(this.idAfiliado).subscribe({
      next: (response: any) => {
        const data = response.data || response;

        this.afiliadoForm.patchValue({
          idSala: Number(data.idSala ?? 0),
          idTipoIdentificacion: data.idTipoIdentificacion ? Number(data.idTipoIdentificacion) : null,
          numeroIdentificacion: data.numeroIdentificacion || '',
          nombre: data.nombre || '',
          apellidoPaterno: data.apellidoPaterno || '',
          apellidoMaterno: data.apellidoMaterno || '',
          fechaNacimiento: this.formatDate(data.fechaNacimiento),
          sexo: data.sexo || '',
          idEstatusAfiliado: data.idEstatusAfiliado ? Number(data.idEstatusAfiliado) : null,
          email: data.email || '',
          telefonoCelular: data.telefonoCelular || '',
          vigenciaIdentificacion: this.formatDate(data.vigenciaIdentificacion),
          archivoIdentificacionFrente: data.archivoIdentificacionFrente || '',
          curp: data.curp || '',
          rfc: data.rfc || '',
          telefono: data.telefono || '',
          estado: data.estado || '',
          municipio: data.municipio || '',
          colonia: data.colonia || '',
          calle: data.calle || '',
          numeroExterior: data.numeroExterior || '',
          numeroInterior: data.numeroInterior || '',
          codigoPostal: data.codigoPostal || '',
          nombreEmergencia: data.nombreEmergencia || '',
          telefonoEmergencia: data.telefonoEmergencia || '',
          parentescoEmergencia: data.parentescoEmergencia || '',
          fotoPerfil: data.fotoPerfil || '',
          idNivelVIP: data.idNivelVIP != null ? Number(data.idNivelVIP) : null,
          limiteApuestaDiaria: this.limiteNumeroDesdeApi(data.limiteApuestaDiaria),
          limiteRetiroDiario: this.limiteNumeroDesdeApi(data.limiteRetiroDiario),
          aceptaPromociones:
            data.aceptaPromociones === 0 || data.aceptaPromociones === 1 ? Number(data.aceptaPromociones) : 1,
          aceptaEmail: data.aceptaEmail === 0 || data.aceptaEmail === 1 ? Number(data.aceptaEmail) : 1,
          observaciones: data.observaciones || '',
        });
        const urlId = (data.archivoIdentificacionFrente || '').toString().trim();
        this.identificacionFrenteNombre = urlId ? urlId.split('/').pop() || urlId : null;
        this.actualizarVistaIdentificacionFrente(urlId);
        const urlFoto = (data.fotoPerfil || '').toString().trim();
        this.fotoPerfilNombre = urlFoto ? urlFoto.split('/').pop() || urlFoto : null;
        this.fotoPerfilPreviewUrl = /^https?:\/\//i.test(urlFoto) || urlFoto.startsWith('data:') ? urlFoto : urlFoto || null;
        queueMicrotask(() => this.refrescarVistasMontosAfiliado());
      },
      error: (error) => {
        alertaTrasCargando({
          title: '¡Ops!',
          text: mensajeError(error, 'No se pudo obtener la información del afiliado.'),
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  formatDate(dateValue: string | Date | null): string {
    if (!dateValue) return '';
    if (dateValue instanceof Date) {
      if (isNaN(dateValue.getTime())) return '';
      const year = dateValue.getFullYear();
      const month = String(dateValue.getMonth() + 1).padStart(2, '0');
      const day = String(dateValue.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }
    const raw = String(dateValue).trim();
    if (!raw) return '';
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      return `${match[1]}-${match[2]}-${match[3]}`;
    }
    try {
      const d = new Date(raw);
      if (isNaN(d.getTime())) return '';
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    } catch {
      return '';
    }
  }

  private normalizarFechaParaApi(valor: unknown): string | null {
    if (valor == null || valor === '') {
      return null;
    }
    if (valor instanceof Date) {
      if (isNaN(valor.getTime())) {
        return null;
      }
      return this.formatDate(valor);
    }
    const texto = String(valor).trim();
    if (!texto) {
      return null;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
      return texto;
    }
    const normalizada = this.formatDate(texto);
    return normalizada || null;
  }

  initForm() {
    this.afiliadoForm = this.fb.group({
      idSala: [null, Validators.required],
      idTipoIdentificacion: [null, Validators.required],
      numeroIdentificacion: ['', Validators.required],
      nombre: ['', Validators.required],
      apellidoPaterno: ['', Validators.required],
      apellidoMaterno: [''],
      fechaNacimiento: ['', Validators.required],
      sexo: ['', Validators.required],
      idEstatusAfiliado: [null, Validators.required],
      email: ['', optionalEmailValidator],
      telefonoCelular: [''],
      vigenciaIdentificacion: [''],
      archivoIdentificacionFrente: [''],
      curp: [''],
      rfc: [''],
      telefono: [''],
      estado: [''],
      municipio: [''],
      colonia: [''],
      calle: [''],
      numeroExterior: [''],
      numeroInterior: [''],
      codigoPostal: [''],
      nombreEmergencia: [''],
      telefonoEmergencia: [''],
      parentescoEmergencia: [''],
      fotoPerfil: [''],
      idNivelVIP: [null],
      limiteApuestaDiaria: [null as number | null],
      limiteRetiroDiario: [null as number | null],
      aceptaPromociones: [1],
      aceptaEmail: [1],
      observaciones: [''],
    });
  }

  guardar() {
    if (this.uploadingIdentificacionFrente || this.uploadingFotoPerfil) {
      Swal.fire({
        title: '¡Espera Un Momento!',
        text: 'Aún se está subiendo un archivo. Intenta de nuevo en unos segundos.',
        icon: 'info',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
      });
      return;
    }
    if (
      this.formularioValidacionSwal.resaltarYAlertarSiInvalido(
        this.afiliadoForm,
        this.etiquetasCamposAfiliado
      )
    ) {
      return;
    }

    if (!this.rolAcceso.validar('registrarAfiliado')) {
      return;
    }

    // Vista previa antes de guardar
    if (!this.previewConfirmado) {
      this.abrirVistaPrevia();
      return;
    }
    this.previewConfirmado = false;

    this.loading = true;
    const payload = this.buildPayloadAfiliado();

    if (this.idAfiliado) {
      // La API no acepta idSala al editar ("property idSala should not exist"): la sala no se cambia aquí.
      delete payload.idSala;
      CargandoGlobal.mostrar('Actualizando');
      this.afiliadosService.actualizarAfiliado(this.idAfiliado, payload).subscribe({
        next: (response) => {
          this.loading = false;
          alertaTrasCargando({
            title: '¡Operación Exitosa!',
            text: 'Se ha actualizado el afiliado de manera exitosa.',
            icon: 'success',
            background: '#0d121d',
            confirmButtonColor: '#3085d6',
            confirmButtonText: 'Confirmar',
          })
          this.route.navigateByUrl('/afiliados');
        },
        error: (error) => {
          this.loading = false;
          alertaTrasCargando({
            title: '¡Ops!',
            text: mensajeError(error, 'No se pudo actualizar el afiliado.'),
            icon: 'error',
            background: '#0d121d',
            confirmButtonColor: '#3085d6',
            confirmButtonText: 'Confirmar',
          });
        }
      });
    } else {
      CargandoGlobal.mostrar('Guardando');
      this.afiliadosService.agregarAfiliado(payload).subscribe({
        next: (response) => {
          this.loading = false;
          alertaTrasCargando({
            title: '¡Operación Exitosa!',
            text: 'Se ha agregado el afiliado de manera exitosa.',
            icon: 'success',
            background: '#0d121d',
            confirmButtonColor: '#3085d6',
            confirmButtonText: 'Confirmar',
          })
          this.route.navigateByUrl('/afiliados');
        },
        error: (error) => {
          this.loading = false;
          alertaTrasCargando({
            title: '¡Ops!',
            text: mensajeError(error, 'No se pudo registrar el afiliado.'),
            icon: 'error',
            background: '#0d121d',
            confirmButtonColor: '#3085d6',
            confirmButtonText: 'Confirmar',
          });
        }
      });
    }
  }

  private trimStr(v: unknown): string {
    if (v == null) {
      return '';
    }
    return String(v).trim();
  }

  buildPayloadAfiliado(): any {
    const v = this.afiliadoForm.getRawValue();
    const t = (x: unknown) => this.trimStr(x);
    const payload: Record<string, unknown> = {
      idSala: v.idSala,
      idTipoIdentificacion: v.idTipoIdentificacion,
      numeroIdentificacion: t(v.numeroIdentificacion),
      nombre: t(v.nombre),
      apellidoPaterno: t(v.apellidoPaterno),
      apellidoMaterno: t(v.apellidoMaterno) || null,
      fechaNacimiento: this.normalizarFechaParaApi(v.fechaNacimiento),
      sexo: v.sexo,
      idEstatusAfiliado: v.idEstatusAfiliado,
      pais: 'MEX',
      email: t(v.email) || null,
      telefonoCelular: t(v.telefonoCelular) || null,
      vigenciaIdentificacion: this.normalizarFechaParaApi(v.vigenciaIdentificacion),
      archivoIdentificacionFrente: t(v.archivoIdentificacionFrente) || null,
      curp: t(v.curp) || null,
      rfc: t(v.rfc) || null,
      telefono: t(v.telefono) || null,
      estado: t(v.estado) || null,
      municipio: t(v.municipio) || null,
      colonia: t(v.colonia) || null,
      calle: t(v.calle) || null,
      numeroExterior: t(v.numeroExterior) || null,
      numeroInterior: t(v.numeroInterior) || null,
      codigoPostal: t(v.codigoPostal) || null,
      nombreEmergencia: t(v.nombreEmergencia) || null,
      telefonoEmergencia: t(v.telefonoEmergencia) || null,
      parentescoEmergencia: t(v.parentescoEmergencia) || null,
      fotoPerfil: t(v.fotoPerfil) || null,
      observaciones: t(v.observaciones) || null,
      aceptaPromociones: v.aceptaPromociones === 0 || v.aceptaPromociones === 1 ? Number(v.aceptaPromociones) : 1,
      aceptaEmail: v.aceptaEmail === 0 || v.aceptaEmail === 1 ? Number(v.aceptaEmail) : 1,
    };
    const idNv = v.idNivelVIP;
    if (idNv != null && !(typeof idNv === 'string' && idNv.trim() === '')) {
      const nv = Math.trunc(Number(idNv));
      if (Number.isFinite(nv)) {
        payload.idNivelVIP = nv;
      }
    }
    const parseLim = (x: unknown): number | undefined => {
      if (x === null || x === undefined || x === '') {
        return undefined;
      }
      const n = typeof x === 'number' ? x : parseFloat(String(x).replace(',', '.'));
      return Number.isFinite(n) ? n : undefined;
    };
    const la = parseLim(v.limiteApuestaDiaria);
    if (la !== undefined) {
      payload.limiteApuestaDiaria = la;
    }
    const lr = parseLim(v.limiteRetiroDiario);
    if (lr !== undefined) {
      payload.limiteRetiroDiario = lr;
    }
    return payload;
  }

  private isImagenPerfil(file: File): boolean {
    return /^image\/(png|jpe?g|webp)$/i.test(file.type);
  }

  private isDocIdentificacion(file: File): boolean {
    return /^image\/(png|jpe?g|webp)$/i.test(file.type) || file.type === 'application/pdf';
  }

  private subirArchivoS3(file: File, onOk: (url: string) => void, onFinally: () => void): void {
    const fd = new FormData();
    fd.append('file', file, file.name);
    fd.append('folder', 'afiliados');
    fd.append('idModule', '6');
    this.usuariosService.uploadFile(fd).subscribe({
      next: (res: any) => {
        const url = res?.url ?? res?.Location ?? res?.data?.url ?? '';
        if (url) {
          onOk(String(url));
        } else {
          Swal.fire({
            title: '¡Subida Incompleta!',
            text: 'No se recibió la URL del archivo. Intenta de nuevo.',
            icon: 'warning',
            background: '#0d121d',
            confirmButtonColor: '#3085d6',
          });
        }
        onFinally();
      },
      error: () => {
        Swal.fire({
          title: '¡Error Al Subir!',
          text: 'No se pudo subir el archivo. Revisa tu conexión o vuelve a intentarlo.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
        });
        onFinally();
      },
    });
  }

  openIdentificacionFrentePicker(): void {
    this.identificacionFrenteInput?.nativeElement?.click();
  }

  openFotoPerfilPicker(): void {
    this.fotoPerfilInput?.nativeElement?.click();
  }

  onIdentificacionFrenteSelected(e: Event): void {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0] || null;
    input.value = '';
    if (!file) {
      return;
    }
    if (!this.isDocIdentificacion(file) || file.size > this.MAX_FILE_MB * 1024 * 1024) {
      Swal.fire({
        title: '¡Archivo No Válido!',
        text: `Usa imagen (JPG, PNG, WEBP) o PDF de hasta ${this.MAX_FILE_MB} MB.`,
        icon: 'info',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
      });
      return;
    }
    this.uploadingIdentificacionFrente = true;
    this.identificacionFrenteNombre = file.name;
    this.subirArchivoS3(
      file,
      (url) => {
        this.afiliadoForm.patchValue({ archivoIdentificacionFrente: url });
        this.actualizarVistaIdentificacionFrente(url);
      },
      () => {
        this.uploadingIdentificacionFrente = false;
      }
    );
  }

  onFotoPerfilSelected(e: Event): void {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0] || null;
    input.value = '';
    if (!file) {
      return;
    }
    if (!this.isImagenPerfil(file) || file.size > this.MAX_FILE_MB * 1024 * 1024) {
      Swal.fire({
        title: '¡Archivo No Válido!',
        text: `Usa imagen JPG, PNG o WEBP de hasta ${this.MAX_FILE_MB} MB.`,
        icon: 'info',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
      });
      return;
    }
    this.uploadingFotoPerfil = true;
    this.fotoPerfilNombre = file.name;
    const reader = new FileReader();
    reader.onload = () => (this.fotoPerfilPreviewUrl = reader.result);
    reader.readAsDataURL(file);
    this.subirArchivoS3(
      file,
      (url) => {
        this.afiliadoForm.patchValue({ fotoPerfil: url });
        this.fotoPerfilPreviewUrl = url;
      },
      () => {
        this.uploadingFotoPerfil = false;
      }
    );
  }

  limpiarIdentificacionFrente(ev: Event): void {
    ev.stopPropagation();
    this.identificacionFrenteNombre = null;
    this.identificacionPreviewUrl = null;
    this.afiliadoForm.patchValue({ archivoIdentificacionFrente: '' });
    if (this.identificacionFrenteInput?.nativeElement) {
      this.identificacionFrenteInput.nativeElement.value = '';
    }
  }

  limpiarFotoPerfil(ev: Event): void {
    ev.stopPropagation();
    this.fotoPerfilNombre = null;
    this.fotoPerfilPreviewUrl = null;
    this.afiliadoForm.patchValue({ fotoPerfil: '' });
    if (this.fotoPerfilInput?.nativeElement) {
      this.fotoPerfilInput.nativeElement.value = '';
    }
  }

  cancelar() {
    this.route.navigateByUrl('/afiliados');
  }

  /* ===== Vista previa antes de guardar ===== */
  public previewOpen = false;
  public previewSections: PreviewSection[] = [];
  private previewConfirmado = false;

  private textoDe(lista: any[], id: any): string {
    if (id === null || id === undefined || id === '') return '';
    return (lista || []).find((x: any) => String(x.id) === String(id))?.text ?? '';
  }

  private fechaTexto(f: any): string {
    if (!f) return '';
    const d = new Date(f);
    return isNaN(d.getTime()) ? String(f) : d.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  cerrarVistaPrevia(): void {
    this.previewOpen = false;
  }

  confirmarVistaPrevia(): void {
    this.previewOpen = false;
    this.previewConfirmado = true;
    this.guardar();
  }

  get previewNombre(): string {
    const v = this.afiliadoForm?.value || {};
    return [v.nombre, v.apellidoPaterno, v.apellidoMaterno].filter(Boolean).join(' ');
  }

  get previewFoto(): string | null {
    const u: any = this.fotoPerfilPreviewUrl || this.afiliadoForm?.value?.fotoPerfil;
    return typeof u === 'string' && u ? u : null;
  }

  get previewBadges(): string[] {
    const v = this.afiliadoForm?.value || {};
    return [this.textoDe(this.listaNivelesVip, v.idNivelVIP), this.textoDe(this.listaEstatusAfiliado, v.idEstatusAfiliado)].filter(Boolean);
  }

  abrirVistaPrevia(): void {
    const v = this.afiliadoForm.getRawValue ? this.afiliadoForm.getRawValue() : this.afiliadoForm.value;
    this.previewSections = [
      {
        title: 'Datos Personales', icon: 'fas fa-user',
        items: [
          { label: 'Nombre', value: v.nombre, icon: 'fas fa-user' },
          { label: 'Apellido Paterno', value: v.apellidoPaterno, icon: 'fas fa-user' },
          { label: 'Apellido Materno', value: v.apellidoMaterno, icon: 'fas fa-user' },
          { label: 'Fecha de Nacimiento', value: this.fechaTexto(v.fechaNacimiento), icon: 'fas fa-birthday-cake' },
          { label: 'Sexo', value: this.textoDe(this.listaSexo, v.sexo), icon: 'fas fa-venus-mars' },
          { label: 'Estatus del Afiliado', value: this.textoDe(this.listaEstatusAfiliado, v.idEstatusAfiliado), icon: 'fas fa-toggle-on' },
        ],
      },
      {
        title: 'Sala e Identificación', icon: 'fas fa-id-card',
        items: [
          { label: 'Sala', value: this.textoDe(this.listaSalas, v.idSala), icon: 'fas fa-store' },
          { label: 'Tipo de Identificación', value: this.textoDe(this.listaTipoIdentificacion, v.idTipoIdentificacion), icon: 'fas fa-id-badge' },
          { label: 'Número de Identificación', value: v.numeroIdentificacion, icon: 'fas fa-hashtag' },
          { label: 'Vigencia de Identificación', value: this.fechaTexto(v.vigenciaIdentificacion), icon: 'fas fa-calendar-check' },
        ],
      },
      {
        title: 'Contacto', icon: 'fas fa-address-book',
        items: [
          { label: 'Correo Electrónico', value: v.email, icon: 'fas fa-envelope' },
          { label: 'Teléfono', value: v.telefono, icon: 'fas fa-phone' },
          { label: 'Teléfono Celular', value: v.telefonoCelular, icon: 'fas fa-mobile-alt' },
          { label: 'CURP', value: v.curp, icon: 'fas fa-fingerprint' },
          { label: 'RFC', value: v.rfc, icon: 'fas fa-file-invoice' },
        ],
      },
      {
        title: 'Domicilio', icon: 'fas fa-map-marker-alt',
        items: [
          { label: 'Estado', value: v.estado, icon: 'fas fa-flag' },
          { label: 'Municipio', value: v.municipio, icon: 'fas fa-city' },
          { label: 'Colonia', value: v.colonia, icon: 'fas fa-map' },
          { label: 'Calle', value: v.calle, icon: 'fas fa-road' },
          { label: 'Número Exterior', value: v.numeroExterior, icon: 'fas fa-hashtag' },
          { label: 'Número Interior', value: v.numeroInterior, icon: 'fas fa-hashtag' },
          { label: 'Código Postal', value: v.codigoPostal, icon: 'fas fa-mail-bulk' },
        ],
      },
      {
        title: 'Contacto de Emergencia', icon: 'fas fa-first-aid',
        items: [
          { label: 'Nombre', value: v.nombreEmergencia, icon: 'fas fa-user-shield' },
          { label: 'Teléfono', value: v.telefonoEmergencia, icon: 'fas fa-phone' },
          { label: 'Parentesco', value: this.textoDe(this.listaParentescoEmergencia, v.parentescoEmergencia), icon: 'fas fa-users' },
        ],
      },
      {
        title: 'Preferencias y Límites', icon: 'fas fa-crown',
        items: [
          { label: 'Nivel VIP', value: this.textoDe(this.listaNivelesVip, v.idNivelVIP), icon: 'fas fa-crown' },
          { label: 'Límite de Apuesta Diaria', value: v.limiteApuestaDiaria, icon: 'fas fa-coins' },
          { label: 'Límite de Retiro Diario', value: v.limiteRetiroDiario, icon: 'fas fa-money-bill-wave' },
          { label: 'Acepta Promociones', value: this.textoDe(this.listaSiNo, v.aceptaPromociones), icon: 'fas fa-gift' },
          { label: 'Acepta Correo', value: this.textoDe(this.listaSiNo, v.aceptaEmail), icon: 'fas fa-envelope-open-text' },
          { label: 'Observaciones', value: v.observaciones, icon: 'fas fa-align-left' },
        ],
      },
    ];
    this.previewOpen = true;
  }
}
