import { Injectable } from '@angular/core';
import { HttpEvent, HttpHandler, HttpInterceptor, HttpRequest, HttpResponse, HttpErrorResponse } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

/**
 * En pantalla el término es "Bóveda", no "Tesorería".
 * Cambia solo los textos de mensaje que manda la API (message / mensaje / error / descripcion),
 * nunca datos, ids ni nombres de campo.
 */
const CAMPOS_TEXTO = ['message', 'mensaje', 'error', 'descripcion', 'detail'];

function aBoveda(txt: string): string {
  return txt
    .replace(/TESORERÍAS|TESORERIAS/g, 'BÓVEDAS')
    .replace(/TESORERÍA|TESORERIA/g, 'BÓVEDA')
    .replace(/Tesorerías|Tesorerias/g, 'Bóvedas')
    .replace(/tesorerías|tesorerias/g, 'bóvedas')
    .replace(/Tesorería|Tesoreria/g, 'Bóveda')
    .replace(/tesorería|tesoreria/g, 'bóveda');
}

function limpiarMensajes(body: any): any {
  if (typeof body === 'string') return aBoveda(body);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
  let copia: any = null;
  for (const k of CAMPOS_TEXTO) {
    const v = body[k];
    if (typeof v === 'string' && /tesorer/i.test(v)) {
      copia = copia || { ...body };
      copia[k] = aBoveda(v);
    } else if (Array.isArray(v) && v.some((x) => typeof x === 'string' && /tesorer/i.test(x))) {
      copia = copia || { ...body };
      copia[k] = v.map((x) => (typeof x === 'string' ? aBoveda(x) : x));
    }
  }
  return copia || body;
}

@Injectable()
export class TextosBovedaInterceptor implements HttpInterceptor {
  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    return next.handle(req).pipe(
      map((ev) => (ev instanceof HttpResponse && ev.body && typeof ev.body !== 'string' && !(ev.body instanceof Blob)
        ? ev.clone({ body: limpiarMensajes(ev.body) })
        : ev)),
      catchError((err) => {
        if (err instanceof HttpErrorResponse && err.error) {
          return throwError(() => new HttpErrorResponse({
            error: limpiarMensajes(err.error),
            headers: err.headers, status: err.status, statusText: err.statusText, url: err.url || undefined,
          }));
        }
        return throwError(() => err);
      }),
    );
  }
}
