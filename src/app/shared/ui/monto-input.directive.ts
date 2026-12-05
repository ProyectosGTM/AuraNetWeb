import { Directive, ElementRef, forwardRef, HostListener, Input } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import 'src/app/shared/utils/monto-input-formato.util'; // borrado natural junto a comas y símbolo

/**
 * Formato de moneda ($11,450.50) o porcentaje (%92.5) mientras se escribe.
 * Solo cambia lo que se ve: el formulario recibe el número limpio (11450.5) o null si está vacío,
 * igual que un input type="number". Máximo 2 decimales.
 *
 * Uso: <input formControlName="monto" type="text" appMonto />
 *      <input formControlName="porcentaje" type="text" appMonto="porcentaje" />
 */
@Directive({
  selector: 'input[appMonto]',
  standalone: true,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => MontoInputDirective), multi: true }],
})
export class MontoInputDirective implements ControlValueAccessor {
  @Input('appMonto') tipo: 'moneda' | 'porcentaje' | '' = 'moneda';

  private onChange: (v: number | null) => void = () => {};
  private onTouched: () => void = () => {};

  constructor(private el: ElementRef<HTMLInputElement>) {
    el.nativeElement.setAttribute('inputmode', 'decimal');
    el.nativeElement.setAttribute('autocomplete', 'off');
  }

  private get simbolo(): string {
    return this.tipo === 'porcentaje' ? '%' : '$';
  }

  /** Solo dígitos y un punto, con 2 decimales como máximo. */
  private static limpiar(s: string): string {
    let out = '';
    let punto = false;
    let dec = 0;
    for (const ch of s) {
      if (ch >= '0' && ch <= '9') {
        if (punto) {
          if (dec >= 2) continue;
          dec++;
        }
        out += ch;
      } else if (ch === '.' && !punto) {
        punto = true;
        out += '.';
      }
    }
    return out;
  }

  private static aNumero(norm: string): number | null {
    if (norm === '' || norm === '.') return null;
    const n = Number(norm.startsWith('.') ? `0${norm}` : norm);
    return Number.isFinite(n) ? n : null;
  }

  private static miles(entero: string): string {
    return (entero === '' ? 0 : parseInt(entero, 10)).toLocaleString('en-US');
  }

  /** Vista mientras se escribe: respeta el punto y los decimales tecleados. */
  private vistaEscribiendo(norm: string): string {
    if (norm === '') return '';
    const [ent, dec] = norm.split('.');
    return this.simbolo + MontoInputDirective.miles(ent) + (dec !== undefined ? `.${dec}` : '');
  }

  /** Vista al salir o al cargar: sin decimales si es entero; si no, con 2. */
  private vistaFinal(n: number | null): string {
    if (n === null || !Number.isFinite(n)) return '';
    const entero = Math.trunc(Math.abs(n));
    const centavos = Math.round((Math.abs(n) - entero) * 100);
    const base = (n < 0 ? '-' : '') + this.simbolo + entero.toLocaleString('en-US');
    return centavos ? `${base}.${String(centavos).padStart(2, '0')}` : base;
  }

  private static cursor(vista: string, cuenta: number): number {
    let vistos = 0;
    for (let i = 0; i < vista.length; i++) {
      const ch = vista[i];
      if ((ch >= '0' && ch <= '9') || ch === '.') {
        if (vistos === cuenta) return i;
        vistos++;
      }
    }
    return vista.length;
  }

  @HostListener('input')
  alEscribir(): void {
    const input = this.el.nativeElement;
    const sel = input.selectionStart ?? input.value.length;
    const cuenta = MontoInputDirective.limpiar(input.value.slice(0, sel)).length;
    const norm = MontoInputDirective.limpiar(input.value);
    this.onChange(MontoInputDirective.aNumero(norm));
    const vista = this.vistaEscribiendo(norm);
    input.value = vista;
    const pos = MontoInputDirective.cursor(vista, cuenta);
    input.setSelectionRange(pos, pos);
  }

  @HostListener('blur')
  alSalir(): void {
    const input = this.el.nativeElement;
    input.value = this.vistaFinal(MontoInputDirective.aNumero(MontoInputDirective.limpiar(input.value)));
    this.onTouched();
  }

  writeValue(valor: unknown): void {
    const n = valor === null || valor === undefined || valor === '' ? null : Number(valor);
    this.el.nativeElement.value = this.vistaFinal(n !== null && Number.isFinite(n) ? n : null);
  }

  registerOnChange(fn: (v: number | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(deshabilitado: boolean): void {
    this.el.nativeElement.disabled = deshabilitado;
  }
}
