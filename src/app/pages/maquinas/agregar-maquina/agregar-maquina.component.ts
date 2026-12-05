import { alertaTrasCargando, CargandoGlobal } from 'src/app/shared/utils/cargando-global';
import { mensajeError } from 'src/app/shared/utils/api-error';
import { AfterViewInit, Component, ElementRef, HostListener, OnInit, ViewChild } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { fadeInRightAnimation } from 'src/app/core/fade-in-right.animation';
import { ClientesService } from 'src/app/shared/services/clientes.service';
import { SalaService } from 'src/app/shared/services/salas.service';
import { ZonaService } from 'src/app/shared/services/zona.service';
import { MaquinasService } from 'src/app/shared/services/maquinas.service';
import { UsuariosService } from 'src/app/shared/services/usuario.service';
import { RolAccesoService } from 'src/app/shared/services/rol-acceso.service';
import { forkJoin } from 'rxjs';
import Swal from 'sweetalert2';
import {
  aplicarMontoBlurEnCampo,
  aplicarMontoInputEnCampo,
  textoMontoDesdeValorControl,
} from 'src/app/shared/utils/monto-input-formato.util';
import { dxDateBoxInputAttr } from 'src/app/shared/utils/dx-date-box-input-attr';

type SelectItem = { id: number; text: string };

type CampoMontoMaquina = 'costoAdquisicion' | 'denominacionMinima' | 'denominacionMaxima';

const LISTA_SI_NO: SelectItem[] = [
  { id: 1, text: 'Sí' },
  { id: 0, text: 'No' },
];

@Component({
  selector: 'app-agregar-maquina',
  templateUrl: './agregar-maquina.component.html',
  styleUrl: './agregar-maquina.component.scss',
  animations: [fadeInRightAnimation],
})
export class AgregarMaquinaComponent implements OnInit, AfterViewInit {
  public submitButton: string = 'Guardar';
  public loading: boolean = false;
  public idMaquina: number;
  public title = 'Agregar Máquina';
  public listaClientes: any;
  public listaZonas: any[] = [];
  public listaSalas: any[] = [];
  public listaTipoMaquina: any;
  public listaFabricantes: any;
  public listaEstatusMaquina: any;
  public listaSiNo: SelectItem[] = LISTA_SI_NO;
  maquinaForm: FormGroup;

  readonly dateBoxAttr = dxDateBoxInputAttr;

  constructor(
    private fb: FormBuilder,
    private route: Router,
    private activatedRoute: ActivatedRoute,
    private usuaService: UsuariosService,
    private maquinasService: MaquinasService,
    private clienService: ClientesService,
    private salasService: SalaService,
    private zonaService: ZonaService,
    private rolAcceso: RolAccesoService,
  ) { }

  ngOnInit(): void {
    this.initForm();
    this.enlazarCascadaUbicacionMaquina();

    this.activatedRoute.params.subscribe((params) => {
      this.idMaquina = params['idMaquina'];
      if (this.idMaquina) {
        this.title = 'Actualizar Máquina';
        this.submitButton = 'Actualizar';
        // Cargar todas las listas primero, luego obtener la máquina
        forkJoin({
          clientes: this.clienService.obtenerClientes(),
          tipoMaquina: this.maquinasService.obtenerTiposMaquina(),
          fabricantes: this.maquinasService.obtenerFabricantes(),
          estatusMaquina: this.maquinasService.obtenerEstatusMaquina()
        }).subscribe({
          next: (responses) => {
            this.procesarListas(responses);
            this.obtenerMaquina();
          },
          error: (error) => {
            console.error('Error al cargar listas:', error);
            this.cargarListasIndividualmente();
            this.obtenerMaquina();
          }
        });
      } else {
        this.title = 'Agregar Máquina';
        this.submitButton = 'Guardar';
        this.cargarListasIndividualmente();
      }
    });
  }

  ngAfterViewInit(): void {
    queueMicrotask(() => this.refrescarVistasMontosMaquina());
  }

  private procesarListas(responses: any) {
    this.listaClientes = (responses.clientes.data || []).map((c: any) => ({
      ...c,
      id: Number(c.id),
      text: (c.nombre ?? '').trim() || 'Sin nombre',
    }));
    // Procesar tipo máquina
    this.listaTipoMaquina = (responses.tipoMaquina.data || []).map((t: any) => ({
      id: Number(t.id),
      text: t.nombre || ''
    } as SelectItem));
    
    // Procesar fabricantes
    this.listaFabricantes = (responses.fabricantes.data || []).map((f: any) => ({
      id: Number(f.id),
      text: f.nombre || ''
    } as SelectItem));
    
    // Procesar estatus máquina
    this.listaEstatusMaquina = (responses.estatusMaquina.data || []).map((e: any) => ({
      id: Number(e.id),
      text: e.nombre || ''
    } as SelectItem));
  }

  private cargarListasIndividualmente() {
    this.obtenerClientes();
    this.obtenerTiposMaquina();
    this.obtenerFabricantes();
    this.obtenerEstatusMaquina();
  }

  obtenerClientes() {
    this.clienService.obtenerClientes().subscribe((response) => {
      this.listaClientes = (response.data || []).map((c: any) => ({
        ...c,
        id: Number(c.id),
        text: (c.nombre ?? '').trim() || 'Sin nombre',
      }));
      if (!this.idMaquina) {
        this.aplicarIdClienteSesionSiAltaMaquina();
      }
    });
  }

  /** Precarga cliente del login en altas (no SA/Dev); dispara cascada sala/zona vía valueChanges. */
  private aplicarIdClienteSesionSiAltaMaquina(): void {
    const id = this.rolAcceso.obtenerIdClientePorDefectoFormulario();
    if (id == null) {
      return;
    }
    const cur = this.maquinaForm.get('idCliente')?.value;
    if (cur != null && cur !== '' && Number(cur) > 0) {
      return;
    }
    this.maquinaForm.patchValue({ idCliente: id });
  }

  private mapearSalasDesdeRespuesta(response: any): any[] {
    const rows = response?.data ?? response ?? [];
    const arr = Array.isArray(rows) ? rows : [];
    return arr.map((s: any) => ({
      ...s,
      id: Number(s.idSala ?? s.id),
      nombre: s.nombreSala || s.nombre || '',
      text: (s.nombreSala ?? s.nombre ?? 'Sin nombre').trim(),
    }));
  }

  private mapearZonasDesdeRespuesta(response: any): any[] {
    const rows = response?.data ?? response ?? [];
    const arr = Array.isArray(rows) ? rows : [];
    return arr.map((z: any) => ({
      ...z,
      id: Number(z.idZona ?? z.id),
      nombre: z.nombreZona || z.nombre || '',
      text: (z.nombreZona ?? z.nombre ?? 'Sin nombre').trim(),
    }));
  }

  private cargarSalasPorCliente(idCliente: number): void {
    this.salasService.obtenerSalasPorCliente(idCliente).subscribe({
      next: (response: any) => {
        this.listaSalas = this.mapearSalasDesdeRespuesta(response);
      },
      error: () => {
        this.listaSalas = [];
      },
    });
  }

  private cargarZonasPorSala(idSala: number): void {
    this.zonaService.obtenerZonasPorSala(idSala).subscribe({
      next: (response: any) => {
        this.listaZonas = this.mapearZonasDesdeRespuesta(response);
      },
      error: () => {
        this.listaZonas = [];
      },
    });
  }

  /** Tras cargar registro: llena listas en cascada sin disparar valueChanges. */
  private aplicarUbicacionJerarquicaMaquina(idCliente: number, idSala: number, idZona: number): void {
    this.listaSalas = [];
    this.listaZonas = [];
    const idC = Number(idCliente);
    const idS = Number(idSala);
    const idZ = Number(idZona);
    if (!Number.isFinite(idC) || idC <= 0) {
      this.maquinaForm.patchValue({ idCliente: null, idSala: null, idZona: null }, { emitEvent: false });
      return;
    }
    this.salasService.obtenerSalasPorCliente(idC).subscribe({
      next: (response: any) => {
        this.listaSalas = this.mapearSalasDesdeRespuesta(response);
        this.maquinaForm.patchValue(
          { idCliente: idC, idSala: Number.isFinite(idS) && idS > 0 ? idS : null },
          { emitEvent: false }
        );
        if (!Number.isFinite(idS) || idS <= 0) {
          this.maquinaForm.patchValue({ idZona: null }, { emitEvent: false });
          return;
        }
        this.zonaService.obtenerZonasPorSala(idS).subscribe({
          next: (zr: any) => {
            this.listaZonas = this.mapearZonasDesdeRespuesta(zr);
            this.maquinaForm.patchValue(
              { idZona: Number.isFinite(idZ) && idZ > 0 ? idZ : null },
              { emitEvent: false }
            );
          },
          error: () => {
            this.listaZonas = [];
            this.maquinaForm.patchValue({ idZona: null }, { emitEvent: false });
          },
        });
      },
      error: () => {
        this.listaSalas = [];
        this.maquinaForm.patchValue({ idSala: null, idZona: null }, { emitEvent: false });
      },
    });
  }

  obtenerTiposMaquina() {
    return this.maquinasService.obtenerTiposMaquina().subscribe((response) => {
      this.listaTipoMaquina = (response.data || []).map((t: any) => ({
        id: Number(t.id),
        text: t.nombre || ''
      } as SelectItem));
    });
  }

  obtenerFabricantes() {
    return this.maquinasService.obtenerFabricantes().subscribe((response) => {
      this.listaFabricantes = (response.data || []).map((f: any) => ({
        id: Number(f.id),
        text: f.nombre || ''
      } as SelectItem));
    });
  }

  obtenerEstatusMaquina() {
    return this.maquinasService.obtenerEstatusMaquina().subscribe((response) => {
      this.listaEstatusMaquina = (response.data || []).map((e: any) => ({
        id: Number(e.id),
        text: e.nombre || ''
      } as SelectItem));
    });
  }

  obtenerMaquina() {
    this.maquinasService.obtenerMaquina(this.idMaquina).subscribe({
      next: (response: any) => {
        const data = response.data || {};
        
        const formatDate = (dateStr: string | null | undefined): string | null => {
          if (!dateStr) return null;
          try {
            const d = new Date(dateStr);
            if (isNaN(d.getTime())) return null;
            const year = d.getFullYear();
            const month = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');
            return `${year}-${month}-${day}`;
          } catch {
            return null;
          }
        };
        
        const idClienteRec = Number(data.idCliente ?? 0);
        const idSalaRec = Number(data.idSala ?? 0);
        const idZonaRec = Number(data.idZona ?? 0);

        this.maquinaForm.patchValue({
          numeroSerie: data.numeroSerieMaquina || data.numeroSerie || '',
          nombre: data.nombreMaquina || data.nombre || '',
          marca: data.marcaMaquina || data.marca || '',
          modelo: data.modeloMaquina || data.modelo || '',
          idTipoMaquina: Number(data.idTipoMaquina ?? 0),
          idFabricante: Number(data.idFabricante ?? 0),
          idEstatusMaquina: Number(data.idEstatusMaquina ?? 0),
          anioFabricacion: formatDate(data.anioFabricacion),
          fechaAdquisicion: formatDate(data.fechaAdquisicion),
          costoAdquisicion: Number(data.costoAdquisicion ?? 0),
          fechaUltimoMantenimiento: formatDate(data.fechaUltimoMantenimiento),
          proximoMantenimiento: formatDate(data.proximoMantenimiento),
          direccionIP: data.direccionIP ?? '',
          mac: data.mac ?? '',
          observaciones: data.observaciones ?? '',
          mostrarNombre: Number(data.mostrarNombre ?? 0),
          mostrarNumero: Number(data.mostrarNumero ?? 0),
          denominacionMinima: Number(data.denominacionMinima ?? 0),
          denominacionMaxima: Number(data.denominacionMaxima ?? 0),
          porcentajePago: Number(data.porcentajePago ?? 0),
          imagenMaquina: data.imagenMaquina || '',
          iconoMaquina: data.iconoMaquina || '',
        });

        this.aplicarUbicacionJerarquicaMaquina(idClienteRec, idSalaRec, idZonaRec);

        // Cargar imágenes si existen
        if (data.imagenMaquina) {
          this.imagenPreviewUrl = data.imagenMaquina;
        }
        if (data.iconoMaquina) {
          this.iconoPreviewUrl = data.iconoMaquina;
        }
        queueMicrotask(() => this.refrescarVistasMontosMaquina());
      },
      error: (error) => {
        console.error('Error al obtener máquina:', error);
        alertaTrasCargando({
          title: '¡Ops!',
          text: 'No se pudo cargar la información de la máquina.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  /** Sala solo tras elegir cliente; zona solo tras elegir sala. */
  get ubicacionMaquinaSalaReadonly(): boolean {
    const v = this.maquinaForm?.get('idCliente')?.value;
    const n = Number(v);
    return !Number.isFinite(n) || n <= 0;
  }

  get ubicacionMaquinaZonaReadonly(): boolean {
    const v = this.maquinaForm?.get('idSala')?.value;
    const n = Number(v);
    return !Number.isFinite(n) || n <= 0;
  }

  private enlazarCascadaUbicacionMaquina(): void {
    this.maquinaForm.get('idCliente')?.valueChanges.subscribe((v) => {
      const id = Number(v);
      this.listaSalas = [];
      this.listaZonas = [];
      this.maquinaForm.patchValue({ idSala: null, idZona: null }, { emitEvent: false });
      if (!Number.isFinite(id) || id <= 0) {
        return;
      }
      this.cargarSalasPorCliente(id);
    });

    this.maquinaForm.get('idSala')?.valueChanges.subscribe((v) => {
      const id = Number(v);
      this.listaZonas = [];
      this.maquinaForm.patchValue({ idZona: null }, { emitEvent: false });
      if (!Number.isFinite(id) || id <= 0) {
        return;
      }
      this.cargarZonasPorSala(id);
    });
  }

  private initForm(): void {
    this.maquinaForm = this.fb.group({
      numeroSerie: ['', Validators.required],
      nombre: [''],
      marca: [''],
      modelo: [''],
      idZona: [null],
      idSala: [null, Validators.required],
      idCliente: [null, Validators.required],
      idTipoMaquina: [null, Validators.required],
      idFabricante: [null, Validators.required],
      idEstatusMaquina: [null, Validators.required],
      anioFabricacion: [null],
      fechaAdquisicion: [null],
      costoAdquisicion: [null],
      fechaUltimoMantenimiento: [null],
      proximoMantenimiento: [null],
      direccionIP: [''],
      mac: [''],
      observaciones: [''],
      mostrarNombre: [0],
      mostrarNumero: [0],
      denominacionMinima: [null],
      denominacionMaxima: [null],
      porcentajePago: [null],
      imagenMaquina: [''],
      iconoMaquina: [''],
    });
  }

  // File upload properties
  @ViewChild('imagenFileInput') imagenFileInput!: ElementRef<HTMLInputElement>;
  @ViewChild('iconoFileInput') iconoFileInput!: ElementRef<HTMLInputElement>;

  @ViewChild('inpCostoAdquisicion', { static: false }) inpCostoAdquisicion?: ElementRef<HTMLInputElement>;
  @ViewChild('inpDenominacionMinima', { static: false }) inpDenominacionMinima?: ElementRef<HTMLInputElement>;
  @ViewChild('inpDenominacionMaxima', { static: false }) inpDenominacionMaxima?: ElementRef<HTMLInputElement>;

  imagenPreviewUrl: string | ArrayBuffer | null = null;
  imagenFileName: string | null = null;
  private imagenFile: File | null = null;

  iconoPreviewUrl: string | ArrayBuffer | null = null;
  iconoFileName: string | null = null;
  private iconoFile: File | null = null;

  private readonly MAX_FILE_MB = 5;

  private isImage(file: File) {
    return /^image\/(png|jpe?g|webp)$/i.test(file.type);
  }

  private uploadImagenAuto(): void {
    if (!this.imagenFile) return;
    const fd = new FormData();
    fd.append('file', this.imagenFile, this.imagenFile.name);
    fd.append('folder', 'maquinas');
    fd.append('idModule', '8');

    this.usuaService.uploadFile(fd).subscribe({
      next: (res: any) => {
        const url = res?.url ?? res?.Location ?? res?.data?.url ?? '';
        if (url) {
          this.maquinaForm.patchValue({ imagenMaquina: url });
          this.imagenPreviewUrl = url;
        }
      },
      error: (err) => console.error('Error al subir imagen', err),
    });
  }

  private uploadIconoAuto(): void {
    if (!this.iconoFile) return;
    const fd = new FormData();
    fd.append('file', this.iconoFile, this.iconoFile.name);
    fd.append('folder', 'maquinas');
    fd.append('idModule', '8');

    this.usuaService.uploadFile(fd).subscribe({
      next: (res: any) => {
        const url = res?.url ?? res?.Location ?? res?.data?.url ?? '';
        if (url) {
          this.maquinaForm.patchValue({ iconoMaquina: url });
          this.iconoPreviewUrl = url;
        }
      },
      error: (err) => console.error('Error al subir icono', err),
    });
  }

  onImagenSelected(e: Event) {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0] || null;
    if (f && this.isImage(f) && f.size <= this.MAX_FILE_MB * 1024 * 1024) {
      this.imagenFile = f;
      this.imagenFileName = f.name;
      const reader = new FileReader();
      reader.onload = () => this.imagenPreviewUrl = reader.result;
      reader.readAsDataURL(f);
      this.uploadImagenAuto();
    }
    input.value = '';
  }

  onIconoSelected(e: Event) {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0] || null;
    if (f && this.isImage(f) && f.size <= this.MAX_FILE_MB * 1024 * 1024) {
      this.iconoFile = f;
      this.iconoFileName = f.name;
      const reader = new FileReader();
      reader.onload = () => this.iconoPreviewUrl = reader.result;
      reader.readAsDataURL(f);
      this.uploadIconoAuto();
    }
    input.value = '';
  }

  /* Vista previa de imagen e icono */
  docAbierto: 'imagen' | 'icono' | null = null;

  get imagenFuente(): string | null {
    return typeof this.imagenPreviewUrl === 'string' && this.imagenPreviewUrl ? this.imagenPreviewUrl : null;
  }

  get iconoFuente(): string | null {
    return typeof this.iconoPreviewUrl === 'string' && this.iconoPreviewUrl ? this.iconoPreviewUrl : null;
  }

  docFuente(k: 'imagen' | 'icono' | null): string | null {
    return k === 'imagen' ? this.imagenFuente : k === 'icono' ? this.iconoFuente : null;
  }

  docTitulo(k: 'imagen' | 'icono' | null): string {
    return k === 'icono' ? 'Icono de la Máquina' : 'Imagen de la Máquina';
  }

  docNombre(k: 'imagen' | 'icono' | null): string {
    const archivo = k === 'imagen' ? this.imagenFileName : k === 'icono' ? this.iconoFileName : null;
    if (archivo) return archivo;
    const fuente = this.docFuente(k) || '';
    const ultimo = fuente.split(/[?#]/)[0].split('/').pop() || '';
    if (!ultimo || fuente.startsWith('data:')) return 'Imagen cargada';
    try {
      return decodeURIComponent(ultimo);
    } catch {
      return ultimo;
    }
  }

  verDoc(k: 'imagen' | 'icono', e: Event) {
    e.stopPropagation();
    this.docAbierto = k;
  }

  @HostListener('document:keydown.escape')
  cerrarDoc() {
    this.docAbierto = null;
  }

  openImagenFilePicker() {
    this.imagenFileInput.nativeElement.click();
  }

  openIconoFilePicker() {
    this.iconoFileInput.nativeElement.click();
  }

  clearImagen(e: Event) {
    e.stopPropagation();
    this.imagenPreviewUrl = null;
    this.imagenFileName = null;
    this.imagenFile = null;
    this.maquinaForm.patchValue({ imagenMaquina: '' });
    this.imagenFileInput.nativeElement.value = '';
  }

  clearIcono(e: Event) {
    e.stopPropagation();
    this.iconoPreviewUrl = null;
    this.iconoFileName = null;
    this.iconoFile = null;
    this.maquinaForm.patchValue({ iconoMaquina: '' });
    this.iconoFileInput.nativeElement.value = '';
  }

  allowOnlyNumbers(event: KeyboardEvent): void {
    const charCode = event.keyCode ? event.keyCode : event.which;
    const key = event.key;
    const allowedKeys = [8, 9, 13, 37, 38, 39, 40, 46];
    const isNumber = (charCode >= 48 && charCode <= 57) || (charCode >= 96 && charCode <= 105);
    const isDecimal = key === '.' || key === ',' || charCode === 190 || charCode === 188 || charCode === 110;
    const isAllowedKey = allowedKeys.includes(charCode);
    
    if (!isNumber && !isAllowedKey && !isDecimal) {
      event.preventDefault();
    }
  }

  onMontoMaquinaInput(ev: Event, campo: CampoMontoMaquina): void {
    aplicarMontoInputEnCampo(ev.target as HTMLInputElement, this.maquinaForm.get(campo));
  }

  onMontoMaquinaBlur(ev: Event, campo: CampoMontoMaquina): void {
    aplicarMontoBlurEnCampo(ev.target as HTMLInputElement, this.maquinaForm.get(campo));
  }

  private refrescarVistasMontosMaquina(): void {
    const pares: [CampoMontoMaquina, ElementRef<HTMLInputElement> | undefined][] = [
      ['costoAdquisicion', this.inpCostoAdquisicion],
      ['denominacionMinima', this.inpDenominacionMinima],
      ['denominacionMaxima', this.inpDenominacionMaxima],
    ];
    for (const [campo, ref] of pares) {
      const el = ref?.nativeElement;
      if (!el) {
        continue;
      }
      el.value = textoMontoDesdeValorControl(this.maquinaForm.get(campo)?.value);
    }
  }

  buildPayloadMaquina(): any {
    const v = this.maquinaForm.getRawValue();
    return {
      numeroSerie: v.numeroSerie ?? '',
      nombre: v.nombre ?? '',
      marca: v.marca ?? '',
      modelo: v.modelo ?? '',
      idZona: Number(v.idZona) || 0,
      idSala: Number(v.idSala) || 0,
      idCliente: Number(v.idCliente) || 0,
      idTipoMaquina: Number(v.idTipoMaquina) || 0,
      idFabricante: Number(v.idFabricante) || 0,
      idEstatusMaquina: Number(v.idEstatusMaquina) || 0,
      anioFabricacion: v.anioFabricacion ?? null,
      fechaAdquisicion: v.fechaAdquisicion ?? null,
      costoAdquisicion: Number(v.costoAdquisicion) || 0,
      fechaUltimoMantenimiento: v.fechaUltimoMantenimiento ?? null,
      proximoMantenimiento: v.proximoMantenimiento ?? null,
      direccionIP: v.direccionIP ?? '',
      mac: v.mac ?? '',
      observaciones: v.observaciones ?? '',
      mostrarNombre: Number(v.mostrarNombre) || 0,
      mostrarNumero: Number(v.mostrarNumero) || 0,
      denominacionMinima: Number(v.denominacionMinima) || 0,
      denominacionMaxima: Number(v.denominacionMaxima) || 0,
      porcentajePago: Number(v.porcentajePago) || 0,
      imagenMaquina: v.imagenMaquina ?? '',
      iconoMaquina: v.iconoMaquina ?? '',
    };
  }

  submit(): void {
    if (this.maquinaForm.invalid) {
      this.maquinaForm.markAllAsTouched();
      Swal.fire({
        title: '¡Campos incompletos!',
        text: 'Completa número de serie, cliente, sala, tipo de máquina, fabricante y estatus (campos obligatorios).',
        icon: 'warning',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Entendido',
      });
      return;
    }

    this.submitButton = this.idMaquina ? 'Actualizando...' : 'Guardando...';
    this.loading = true;

    if (this.idMaquina) {
      this.actualizarMaquina();
    } else {
      this.agregarMaquina();
    }
  }

  agregarMaquina(): void {
    const payload = this.buildPayloadMaquina();
    CargandoGlobal.mostrar('Guardando');
    this.maquinasService.agregarMaquina(payload).subscribe({
      next: () => {
        this.submitButton = 'Guardar';
        this.loading = false;
        alertaTrasCargando({
          title: '¡Operación Exitosa!',
          background: '#0d121d',
          text: 'Se agregó una nueva máquina de manera exitosa.',
          icon: 'success',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
        this.regresar();
      },
      error: (error) => {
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
      },
    });
  }

  actualizarMaquina(): void {
    const payload = this.buildPayloadMaquina();
    CargandoGlobal.mostrar('Actualizando');
    this.maquinasService.actualizarMaquina(this.idMaquina, payload).subscribe({
      next: () => {
        this.submitButton = 'Actualizar';
        this.loading = false;
        alertaTrasCargando({
          title: '¡Operación Exitosa!',
          background: '#0d121d',
          text: 'Los datos de la máquina se actualizaron correctamente.',
          icon: 'success',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
        this.regresar();
      },
      error: (error) => {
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
      },
    });
  }

  public regresar() {
    this.route.navigateByUrl('/maquinas');
  }
}
