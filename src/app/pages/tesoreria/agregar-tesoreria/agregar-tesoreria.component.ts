import { mensajeError } from 'src/app/shared/utils/api-error';
import { AfterViewInit, Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { fadeInRightAnimation } from 'src/app/core/fade-in-right.animation';
import { TesoreriaService } from 'src/app/shared/services/tesoreria.service';
import { SalaService } from 'src/app/shared/services/salas.service';
import { forkJoin } from 'rxjs';
import Swal from 'sweetalert2';
import {
  aplicarMontoBlurEnCampo,
  aplicarMontoInputEnCampo,
  textoMontoDesdeValorControl,
} from 'src/app/shared/utils/monto-input-formato.util';

type SelectItem = { id: number; text: string };

@Component({
  selector: 'app-agregar-tesoreria',
  templateUrl: './agregar-tesoreria.component.html',
  styleUrl: './agregar-tesoreria.component.scss',
  animations: [fadeInRightAnimation],
})
export class AgregarTesoreriaComponent implements OnInit, AfterViewInit {
  public submitButton: string = 'Guardar';
  public loading: boolean = false;
  public idTesoreria: number;
  public title = 'Agregar Bóveda';
  public listaSalas: any[] = [];
  public listaEstatusTesoreria: SelectItem[] = [];

  tesoreriaForm: FormGroup;

  @ViewChild('inpFondoInicial', { static: false }) inpFondoInicial?: ElementRef<HTMLInputElement>;

  constructor(
    private fb: FormBuilder,
    private route: Router,
    private activatedRoute: ActivatedRoute,
    private tesoreriaService: TesoreriaService,
    private salasService: SalaService,
  ) { }

  ngOnInit(): void {
    this.initForm();
    
    this.activatedRoute.params.subscribe((params) => {
      this.idTesoreria = params['idTesoreria'];
      if (this.idTesoreria) {
        this.title = 'Actualizar Bóveda';
        this.submitButton = 'Actualizar';
        // Cargar todas las listas primero, luego obtener el registro
        forkJoin({
          salas: this.salasService.obtenerSalas(),
          estatusTesoreria: this.tesoreriaService.obtenerEstatusTesoreria()
        }).subscribe({
          next: (responses) => {
            // Procesar salas
            this.listaSalas = (responses.salas.data || []).map((s: any) => ({
              ...s,
              id: Number(s.id),
              text: (s.nombreSala ?? s.nombre ?? 'Sin nombre').trim(),
            }));
            
            // Procesar estatus bóveda
            const estatus = (responses.estatusTesoreria.data || []).map((e: any) => ({
              id: Number(e.id),
              text: e.nombre || ''
            } as SelectItem));
            this.listaEstatusTesoreria = estatus;
            
            // Ahora obtener el registro con todas las listas cargadas
            this.obtenerTesoreria();
          },
          error: (error) => {
            console.error('Error al cargar listas:', error);
            this.obtenerSalas();
            this.obtenerEstatusTesoreria();
            if (this.idTesoreria) {
              this.obtenerTesoreria();
            }
          }
        });
      } else {
        // Modo agregar: cargar listas individualmente
        this.obtenerSalas();
        this.obtenerEstatusTesoreria();
      }
    });
  }

  ngAfterViewInit(): void {
    queueMicrotask(() => this.refrescarVistaFondoInicial());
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

  obtenerEstatusTesoreria(): void {
    this.tesoreriaService.obtenerEstatusTesoreria().subscribe({
      next: (response: any) => {
        const estatus = (response.data || []).map((e: any) => ({
          id: Number(e.id),
          text: e.nombre || ''
        } as SelectItem));
        this.listaEstatusTesoreria = estatus;
      },
      error: (error) => {
        console.error('Error al obtener estatus bóveda:', error);
      }
    });
  }

  obtenerTesoreria(): void {
    this.tesoreriaService.obtenerTesoreriaPorId(this.idTesoreria).subscribe({
      next: (response: any) => {
        // Acceder a data.data si existe, sino a data directamente
        const data = response.data || response;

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

        this.tesoreriaForm.patchValue({
          idSala: Number(data.idSala ?? 0),
          fecha: formatDate(data.fecha),
          fondoInicial: Number(data.fondoInicial ?? 0),
          idEstatusTesoreria: data.idEstatusTesoreria ? Number(data.idEstatusTesoreria) : null,
        });
        queueMicrotask(() => this.refrescarVistaFondoInicial());
      },
      error: (error) => {
        console.error('Error al obtener bóveda:', error);
        Swal.fire({
          title: '¡Error!',
          text: 'No se pudo cargar la información del registro.',
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  initForm(): void {
    this.tesoreriaForm = this.fb.group({
      idSala: [null, Validators.required],
      fecha: [null, Validators.required],
      fondoInicial: [null as number | null, Validators.required],
      idEstatusTesoreria: [null, Validators.required],
    });
  }

  onFondoInicialInput(ev: Event): void {
    aplicarMontoInputEnCampo(ev.target as HTMLInputElement, this.tesoreriaForm.get('fondoInicial'));
  }

  onFondoInicialBlur(ev: Event): void {
    aplicarMontoBlurEnCampo(ev.target as HTMLInputElement, this.tesoreriaForm.get('fondoInicial'));
  }

  private refrescarVistaFondoInicial(): void {
    const el = this.inpFondoInicial?.nativeElement;
    if (!el) {
      return;
    }
    el.value = textoMontoDesdeValorControl(this.tesoreriaForm.get('fondoInicial')?.value);
  }

  buildPayloadTesoreria(): any {
    const formValue = this.tesoreriaForm.value;
    return {
      idSala: Number(formValue.idSala ?? 0),
      fecha: formValue.fecha || null,
      fondoInicial: Number(formValue.fondoInicial ?? 0),
      idEstatusTesoreria: formValue.idEstatusTesoreria ? Number(formValue.idEstatusTesoreria) : null,
    };
  }

  agregarTesoreria(): void {
    const payload = this.buildPayloadTesoreria();
    this.loading = true;
    this.tesoreriaService.agregarTesoreria(payload).subscribe({
      next: (response) => {
        this.loading = false;
        Swal.fire({
          title: '¡Operación Exitosa!',
          text: 'Se ha agregado el registro de bóveda de manera exitosa.',
          icon: 'success',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        })
        this.route.navigateByUrl('/tesoreria');
      },
      error: (error) => {
        this.loading = false;
        Swal.fire({
          title: '¡Error!',
          text: mensajeError(error),
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  actualizarTesoreria(): void {
    const payload = this.buildPayloadTesoreria();
    this.loading = true;
    this.tesoreriaService.actualizarTesoreria(this.idTesoreria, payload).subscribe({
      next: (response) => {
        this.loading = false;
        Swal.fire({
          title: '¡Operación Exitosa!',
          text: 'Se ha actualizado el registro de bóveda de manera exitosa.',
          icon: 'success',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        })
        this.route.navigateByUrl('/tesoreria');
      },
      error: (error) => {
        this.loading = false;
        Swal.fire({
          title: '¡Error!',
          text: mensajeError(error),
          icon: 'error',
          background: '#0d121d',
          confirmButtonColor: '#3085d6',
          confirmButtonText: 'Confirmar',
        });
      }
    });
  }

  submit(): void {
    if (this.tesoreriaForm.invalid) {
      Swal.fire({
        title: '¡Atención!',
        text: 'Por favor, completa todos los campos requeridos.',
        icon: 'warning',
        background: '#0d121d',
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Confirmar',
      });
      return;
    }

    if (this.idTesoreria) {
      this.actualizarTesoreria();
    } else {
      this.agregarTesoreria();
    }
  }

  cancelar(): void {
    this.route.navigateByUrl('/tesoreria');
  }
}
