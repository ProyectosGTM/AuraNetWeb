import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

/** Servicios de /promociones (catálogo, bonos otorgados, rollover y reportes). */
@Injectable({
  providedIn: 'root'
})
export class PromocionesService {
  private base = `${environment.API_SECURITY}/promociones`;

  constructor(private http: HttpClient) {}

  private params(p?: { [key: string]: string | number | boolean | null | undefined }): HttpParams {
    let hp = new HttpParams();
    Object.entries(p ?? {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') hp = hp.set(k, String(v));
    });
    return hp;
  }

  /* ───────── Catálogo ───────── */

  /** POST /promociones — Crear promoción */
  crear(payload: Record<string, unknown>): Observable<any> {
    return this.http.post(this.base, payload);
  }

  /** PUT /promociones/{id} — Actualizar promoción */
  actualizar(id: number, payload: Record<string, unknown>): Observable<any> {
    return this.http.put(`${this.base}/${id}`, payload);
  }

  /** GET /promociones/list — Catálogo activo (idSala y soloVigentes opcionales) */
  listar(p?: { idSala?: number; soloVigentes?: boolean }): Observable<any> {
    return this.http.get(`${this.base}/list`, { params: this.params(p) });
  }

  /** GET /promociones/paginado/{page}/{limit} — Catálogo paginado con filtros */
  paginado(page: number, limit: number, p?: { idSala?: number; activa?: boolean; visible?: boolean; tipoNombre?: string }): Observable<any> {
    return this.http.get(`${this.base}/paginado/${page}/${limit}`, { params: this.params(p) });
  }

  /** GET /promociones/{id} */
  obtenerPorId(id: number): Observable<any> {
    return this.http.get(`${this.base}/${id}`);
  }

  /** POST /promociones/{id}/pausar */
  pausar(id: number): Observable<any> {
    return this.http.post(`${this.base}/${id}/pausar`, {});
  }

  /** POST /promociones/{id}/activar */
  activar(id: number): Observable<any> {
    return this.http.post(`${this.base}/${id}/activar`, {});
  }

  /** DELETE /promociones/{id} — baja lógica */
  eliminar(id: number): Observable<any> {
    return this.http.delete(`${this.base}/${id}`);
  }

  /* ───────── Bonos otorgados ───────── */

  /** POST /promociones/otorgar — Idempotency-Key la agrega el interceptor */
  otorgar(payload: { idPromocion: number; idMonedero: number; montoDeposito?: number; montoBonoOverride?: number; codigoPromo?: string; idTurnoCaja?: number }): Observable<any> {
    return this.http.post(`${this.base}/otorgar`, payload);
  }

  /** POST /promociones/otorgar-masivo */
  otorgarMasivo(payload: { idPromocion: number; idMonederos: number[]; montoBono?: number; montoDeposito?: number }): Observable<any> {
    return this.http.post(`${this.base}/otorgar-masivo`, payload);
  }

  /** POST /promociones/cancelar/{idPromocionAfiliado} */
  cancelar(idPromocionAfiliado: number, motivo: string): Observable<any> {
    return this.http.post(`${this.base}/cancelar/${idPromocionAfiliado}`, { motivo });
  }

  /** POST /promociones/convertir/{idPromocionAfiliado} */
  convertir(idPromocionAfiliado: number): Observable<any> {
    return this.http.post(`${this.base}/convertir/${idPromocionAfiliado}`, {});
  }

  /** GET /promociones/afiliado/{id} */
  porAfiliado(idAfiliado: number): Observable<any> {
    return this.http.get(`${this.base}/afiliado/${idAfiliado}`);
  }

  /** GET /promociones/monedero/{id} */
  porMonedero(idMonedero: number): Observable<any> {
    return this.http.get(`${this.base}/monedero/${idMonedero}`);
  }

  /** GET /promociones/por-vencer?dias= */
  porVencer(dias?: number): Observable<any> {
    return this.http.get(`${this.base}/por-vencer`, { params: this.params({ dias }) });
  }

  /** GET /promociones/pendientes-conversion */
  pendientesConversion(): Observable<any> {
    return this.http.get(`${this.base}/pendientes-conversion`);
  }

  /** GET /promociones/{idPromocionAfiliado}/rollover */
  rollover(idPromocionAfiliado: number): Observable<any> {
    return this.http.get(`${this.base}/${idPromocionAfiliado}/rollover`);
  }

  /** GET /promociones/{idPromocionAfiliado}/rollover/historial */
  rolloverHistorial(idPromocionAfiliado: number): Observable<any> {
    return this.http.get(`${this.base}/${idPromocionAfiliado}/rollover/historial`);
  }

  /** GET /promociones/reporte */
  reporte(p?: { fechaDesde?: string; fechaHasta?: string }): Observable<any> {
    return this.http.get(`${this.base}/reporte`, { params: this.params(p) });
  }

  /** Catálogo de estatus de bonos otorgados */
  estatusPromocion(): Observable<any> {
    return this.http.get(`${environment.API_SECURITY}/catestatuspromocion/list`);
  }
}
