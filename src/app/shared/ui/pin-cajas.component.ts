import { Component, forwardRef, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

/**
 * PIN en cajas (4 a 6 dígitos) con botón para ver u ocultar.
 * Solo cambia cómo se ve: el formulario recibe exactamente el texto que se escribe,
 * igual que con un <input type="password">.
 *
 * Uso: <app-pin-cajas formControlName="pin"></app-pin-cajas>
 *      <app-pin-cajas [(ngModel)]="pin" [ngModelOptions]="{ standalone: true }"></app-pin-cajas>
 */
@Component({
  selector: 'app-pin-cajas',
  standalone: true,
  imports: [CommonModule],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => PinCajasComponent), multi: true }],
  template: `
    <span class="pin-fila">
      <span class="pin-otp" [class.pin-otp--ver]="visible">
        <input class="pin-otp-input" [type]="visible ? 'text' : 'password'" inputmode="numeric" maxlength="6"
          autocomplete="new-password" [attr.aria-label]="etiqueta" [value]="valor" [disabled]="deshabilitado"
          (input)="alEscribir($event)" (focus)="foco = true" (blur)="foco = false; onTouched()" />
        <span class="pin-otp-caja" *ngFor="let i of cajas"
          [class.pin-otp-caja--llena]="valor.length > i"
          [class.pin-otp-caja--opcional]="i >= 4"
          [class.pin-otp-caja--activa]="foco && valor.length === i">{{ visible ? (valor[i] || '') : '' }}</span>
      </span>
      <button type="button" class="pin-ojo" [class.pin-ojo--on]="visible" [disabled]="deshabilitado"
        (click)="$event.preventDefault(); visible = !visible"
        [attr.aria-label]="visible ? 'Ocultar PIN' : 'Ver PIN'" [title]="visible ? 'Ocultar PIN' : 'Ver PIN'">
        <i class="fas" [ngClass]="visible ? 'fa-eye-slash' : 'fa-eye'"></i>
      </button>
    </span>
  `,
})
export class PinCajasComponent implements ControlValueAccessor {
  @Input() etiqueta = 'PIN de 4 a 6 dígitos';

  readonly cajas = [0, 1, 2, 3, 4, 5];
  valor = '';
  visible = false;
  foco = false;
  deshabilitado = false;

  private onChange: (v: string) => void = () => {};
  onTouched: () => void = () => {};

  alEscribir(e: Event): void {
    this.valor = (e.target as HTMLInputElement).value;
    this.onChange(this.valor);
  }

  writeValue(v: unknown): void {
    this.valor = v === null || v === undefined ? '' : String(v);
  }
  registerOnChange(fn: (v: string) => void): void { this.onChange = fn; }
  registerOnTouched(fn: () => void): void { this.onTouched = fn; }
  setDisabledState(d: boolean): void { this.deshabilitado = d; }
}
