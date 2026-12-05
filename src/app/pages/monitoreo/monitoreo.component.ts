import { AfterViewInit, Component, ElementRef, NgZone, OnDestroy, ViewChild } from '@angular/core';
import { SalaService } from 'src/app/shared/services/salas.service';

type Licencia = 'VIGENTE' | 'POR_VENCER' | 'VENCIDA' | 'SIN';
type Filtro = 'TODAS' | Licencia | 'SIN_UBICACION';

interface SalaMapa {
  id: number;
  nombre: string;
  comercial: string;
  cliente: string;
  direccion: string;
  lugar: string;
  logo: string;
  lat: number | null;
  lng: number | null;
  metros: number | null;
  capacidad: number | null;
  vence: string | null;
  diasLicencia: number | null;
  licencia: Licencia;
}

declare global {
  interface Window { google: any; }
}

const COLOR: Record<Licencia, string> = {
  VIGENTE: '#22c55e',
  POR_VENCER: '#f59e0b',
  VENCIDA: '#ef4444',
  SIN: '#94a3b8',
};

/** Marcador de cada estatus (assets/images, 426 × 620, la punta es la ubicación). */
const PIN: Record<Licencia, string> = {
  VIGENTE: 'assets/images/vip_vigente.png',
  POR_VENCER: 'assets/images/vip_por_vencer.png',
  VENCIDA: 'assets/images/vip_vencida.png',
  SIN: 'assets/images/vip_sin_ubicacion.png',
};
const PIN_ALTO = { normal: 64, fijo: 84 };

@Component({
  selector: 'app-monitoreo',
  templateUrl: './monitoreo.component.html',
  styleUrls: ['./monitoreo.component.scss'],
})
export class MonitoreoComponent implements AfterViewInit, OnDestroy {
  @ViewChild('mapa') mapaRef?: ElementRef<HTMLDivElement>;
  @ViewChild('cartas') cartasRef?: ElementRef<HTMLDivElement>;

  cargando = true;
  error = '';
  query = '';
  filtro: Filtro = 'TODAS';
  estiloOscuro = true;

  salas: SalaMapa[] = [];
  filtradas: SalaMapa[] = [];
  seleccionada: SalaMapa | null = null;
  /** Tooltips visibles: el fijo (sala seleccionada) y el de la sala bajo el mouse. */
  globos: SalaMapa[] = [];
  private encima: SalaMapa | null = null;
  private capa: any;

  private map: any;
  private markers = new Map<number, any>();
  private espera: any;

  readonly color = COLOR;
  readonly palo: Record<Licencia, string> = { VIGENTE: '♣', POR_VENCER: '♦', VENCIDA: '♥', SIN: '♠' };

  readonly filtros: { id: Filtro; texto: string; c: string }[] = [
    { id: 'TODAS', texto: 'Todas', c: '#b3264f' },
    { id: 'VIGENTE', texto: 'Vigentes', c: COLOR.VIGENTE },
    { id: 'POR_VENCER', texto: 'Por Vencer', c: COLOR.POR_VENCER },
    { id: 'VENCIDA', texto: 'Vencidas', c: COLOR.VENCIDA },
    { id: 'SIN_UBICACION', texto: 'Sin Ubicación', c: '#64748b' },
  ];

  constructor(private salaService: SalaService, private zone: NgZone) {}

  ngAfterViewInit(): void {
    this.cargar();
  }

  ngOnDestroy(): void {
    clearTimeout(this.espera);
    this.markers.forEach(m => m.setMap(null));
  }

  cargar(): void {
    this.cargando = true;
    this.error = '';
    this.salaService.obtenerSalas().subscribe({
      next: (r: any) => {
        const raw: any[] = Array.isArray(r?.data) ? r.data : Array.isArray(r) ? r : [];
        this.salas = raw.map(s => this.mapear(s));
        this.cargando = false;
        this.aplicarFiltros(false);
        this.esperarGoogle();
      },
      error: (e: any) => {
        this.cargando = false;
        this.error = e?.error?.message || e?.message || 'No fue posible cargar las salas.';
        this.salas = [];
        this.aplicarFiltros(false);
        this.esperarGoogle();
      },
    });
  }

  private mapear(s: any): SalaMapa {
    const num = (v: any) => (v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v));
    const la = num(s.latitudSala ?? s.latitud);
    const ln = num(s.longitudSala ?? s.longitud);
    const ok = la !== null && ln !== null && !(la === 0 && ln === 0);
    const vence = s.fechaVencimientoLicencia ?? null;
    let dias: number | null = null;
    let licencia: Licencia = 'SIN';
    if (vence) {
      const f = new Date(String(vence).slice(0, 10) + 'T12:00:00');
      if (!isNaN(f.getTime())) {
        dias = Math.ceil((f.getTime() - Date.now()) / 86400000);
        licencia = dias < 0 ? 'VENCIDA' : dias <= 30 ? 'POR_VENCER' : 'VIGENTE';
      }
    }
    const cliente = [s.nombreCliente, s.apellidoPaternoCliente, s.apellidoMaternoCliente].filter(Boolean).join(' ')
      .replace(/(^|\s+)null(?=\s|$)/g, '').trim(); // la API manda "null" como texto si no hay apellidos
    return {
      id: Number(s.id),
      nombre: s.nombreSala ?? s.nombre ?? 'Sala ' + s.id,
      comercial: s.nombreComercialSala ?? s.nombreComercial ?? '',
      cliente: cliente || 'Sin Cliente',
      direccion: s.direccionSala ?? s.direccion ?? '',
      lugar: [s.municipioSala ?? s.municipio, s.estadoSala ?? s.estado].filter(Boolean).join(', '),
      logo: s.logotipoSala ?? s.logotipo ?? '',
      lat: ok ? la : null,
      lng: ok ? ln : null,
      metros: num(s.metrosCuadradosSala ?? s.metrosCuadrados),
      capacidad: num(s.capacidadPersonasSala ?? s.capacidadPersonas),
      vence: vence ? String(vence).slice(0, 10) : null,
      diasLicencia: dias,
      licencia,
    };
  }

  /* ───────── conteos ───────── */
  get conUbicacion(): number { return this.salas.filter(s => s.lat !== null).length; }

  conteo(f: Filtro): number {
    if (f === 'TODAS') return this.salas.length;
    if (f === 'SIN_UBICACION') return this.salas.length - this.conUbicacion;
    return this.salas.filter(s => s.licencia === f).length;
  }

  etiqueta(l: Licencia): string {
    return { VIGENTE: 'Licencia Vigente', POR_VENCER: 'Por Vencer', VENCIDA: 'Licencia Vencida', SIN: 'Sin Licencia' }[l];
  }

  textoDias(s: SalaMapa): string {
    if (s.diasLicencia === null) return 'Sin fecha de vencimiento';
    if (s.diasLicencia < 0) return `Venció hace ${this.dias(-s.diasLicencia)}`;
    if (s.diasLicencia === 0) return 'Vence hoy';
    return `Vence en ${this.dias(s.diasLicencia)}`;
  }

  /** Número grande del boleto y su texto. */
  numDias(s: SalaMapa): number { return Math.abs(s.diasLicencia ?? 0); }

  pieDias(s: SalaMapa): string {
    if (s.diasLicencia === null) return 'Sin Fecha';
    if (s.diasLicencia === 0) return 'Vence Hoy';
    const d = this.numDias(s) === 1 ? 'Día' : 'Días';
    return s.diasLicencia < 0 ? `${d} Vencida` : `${d} Para Vencer`;
  }

  private dias(n: number): string { return n === 1 ? '1 día' : `${n} días`; }

  iniciales(t: string): string {
    return (t || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase();
  }

  /* ───────── filtros ───────── */
  setFiltro(f: Filtro): void {
    this.filtro = f;
    this.aplicarFiltros();
  }

  limpiarBusqueda(): void {
    this.query = '';
    this.aplicarFiltros();
  }

  aplicarFiltros(mover = true): void {
    const q = this.query.trim().toLowerCase();
    this.filtradas = this.salas.filter(s => {
      const okQ = !q || [s.nombre, s.comercial, s.cliente, s.lugar, s.direccion].some(t => t.toLowerCase().includes(q));
      const okF = this.filtro === 'TODAS' ? true
        : this.filtro === 'SIN_UBICACION' ? s.lat === null
        : s.licencia === this.filtro;
      return okQ && okF;
    });
    if (this.seleccionada && !this.filtradas.some(s => s.id === this.seleccionada!.id)) this.seleccionada = null;
    if (this.map) {
      this.pintarMarcadores();
      if (mover) this.ajustar();
    }
  }

  /* ───────── mapa ───────── */
  private esperarGoogle(): void {
    if (this.map) { this.pintarMarcadores(); this.ajustar(); return; }
    if (!window.google?.maps || !this.mapaRef) {
      this.espera = setTimeout(() => this.esperarGoogle(), 150);
      return;
    }
    const g = window.google.maps;
    this.map = new g.Map(this.mapaRef.nativeElement, {
      center: { lat: 23.6345, lng: -102.5528 },
      zoom: 5,
      disableDefaultUI: true,
      zoomControl: window.innerWidth >= 992,
      zoomControlOptions: { position: g.ControlPosition.RIGHT_CENTER },
      clickableIcons: false,
      gestureHandling: 'greedy',
      styles: this.estilo(),
    });
    this.map.addListener('click', () => this.zone.run(() => this.cerrarDetalle()));
    // Capa vacía: solo sirve para convertir coordenadas a pixeles.
    this.capa = new g.OverlayView();
    this.capa.onAdd = this.capa.onRemove = () => {};
    this.capa.draw = () => this.ubicarGlobos();
    this.capa.setMap(this.map);
    this.map.addListener('bounds_changed', () => this.ubicarGlobos());
    this.pintarMarcadores();
    this.ajustar();
  }

  private pintarMarcadores(): void {
    const g = window.google.maps;
    const vivos = new Set<number>();
    for (const s of this.filtradas) {
      if (s.lat === null || s.lng === null) continue;
      vivos.add(s.id);
      const sel = this.seleccionada?.id === s.id;
      let m = this.markers.get(s.id);
      if (!m) {
        m = new g.Marker({ map: this.map, position: { lat: s.lat, lng: s.lng } });
        m.addListener('click', () => this.zone.run(() => this.seleccionar(s, false)));
        m.addListener('mouseover', () => this.zone.run(() => { this.encima = s; this.actualizarGlobos(); }));
        m.addListener('mouseout', () => this.zone.run(() => { this.encima = null; this.actualizarGlobos(); }));
        this.markers.set(s.id, m);
      } else if (!m.getMap()) {
        m.setMap(this.map);
      }
      m.setIcon(this.icono(s, sel));
      m.setZIndex(sel ? 999 : 1);
    }
    this.markers.forEach((m, id) => { if (!vivos.has(id)) m.setMap(null); });
    if (this.encima && !vivos.has(this.encima.id)) this.encima = null;
    this.actualizarGlobos();
  }

  /* ───────── tooltips ───────── */
  private actualizarGlobos(): void {
    const sel = this.seleccionada?.lat != null ? this.seleccionada : null;
    const enc = this.encima && this.encima.id !== sel?.id ? this.encima : null;
    this.globos = [sel, enc].filter((s): s is SalaMapa => !!s);
    setTimeout(() => this.ubicarGlobos());
  }

  /** Coloca cada tooltip sobre su marcador sin salirse del mapa. */
  private ubicarGlobos(): void {
    const proy = this.capa?.getProjection?.();
    const mapa = this.mapaRef?.nativeElement;
    if (!proy || !mapa) return;
    for (const s of this.globos) {
      const el = document.getElementById('globo-' + s.id);
      if (!el) continue;
      const p = proy.fromLatLngToContainerPixel(new window.google.maps.LatLng(s.lat, s.lng));
      const fijo = s.id === this.seleccionada?.id;
      const w = el.offsetWidth, h = el.offsetHeight;
      const pin = fijo ? PIN_ALTO.fijo : PIN_ALTO.normal;
      const x = Math.min(Math.max(p.x - w / 2, 10), mapa.clientWidth - w - 10);
      const abajo = !fijo && p.y - pin - h - 12 < 8;
      const y = abajo ? p.y + 14 : p.y - pin - h - 12;
      // Si el marcador sale de la vista, su tooltip fijo se va con él.
      const fuera = p.x < 0 || p.x > mapa.clientWidth || p.y < 0 || p.y > mapa.clientHeight + pin;
      el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      el.style.visibility = fuera ? 'hidden' : 'visible';
      el.style.setProperty('--fx', `${Math.min(Math.max(p.x - x, 28), w - 28)}px`);
      el.classList.toggle('mn-globo--abajo', abajo);
    }
  }

  /** Baja el mapa lo necesario para que el tooltip fijo quepa completo arriba del marcador. */
  private darEspacio(s: SalaMapa): void {
    const proy = this.capa?.getProjection?.();
    const el = document.getElementById('globo-' + s.id);
    if (!proy || !el) return;
    const p = proy.fromLatLngToContainerPixel(new window.google.maps.LatLng(s.lat, s.lng));
    const falta = el.offsetHeight + PIN_ALTO.fijo + 12 + 84 - p.y;
    if (falta > 0) this.map.panBy(0, -falta);
  }

  /** Centra la sala, más abajo si hace falta para que su tooltip quepa completo. */
  private viajarA(s: SalaMapa): void {
    const actual = this.map.getZoom() ?? 5;
    const zoom = actual < 13 ? 15 : actual;
    const alto = document.getElementById('globo-' + s.id)?.offsetHeight ?? 0;
    const falta = Math.max(0, alto + PIN_ALTO.fijo + 12 + 84 - this.mapaRef!.nativeElement.clientHeight / 2);
    const proy = this.map.getProjection();
    const centro = new window.google.maps.LatLng(s.lat, s.lng);
    this.map.setZoom(zoom);
    if (!proy) { this.map.setCenter(centro); return; }
    const p = proy.fromLatLngToPoint(centro);
    this.map.setCenter(proy.fromPointToLatLng(new window.google.maps.Point(p.x, p.y - falta / 2 ** zoom)));
  }

  private icono(s: SalaMapa, sel: boolean): any {
    const h = sel ? PIN_ALTO.fijo : PIN_ALTO.normal;
    const w = Math.round(h * 426 / 620);
    return {
      url: PIN[s.licencia],
      scaledSize: new window.google.maps.Size(w, h),
      anchor: new window.google.maps.Point(w / 2, h),
    };
  }

  /** Desde una carta el mapa viaja a la sala; desde el marcador solo se fija su tooltip. */
  seleccionar(s: SalaMapa, viajar = true): void {
    this.seleccionada = s;
    // Espera a que la mano de cartas se ajuste al abrir el detalle.
    setTimeout(() => document.getElementById('sala-' + s.id)?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }), 380);
    if (!this.map) return;
    this.pintarMarcadores();
    if (s.lat === null || s.lng === null) return;
    if (viajar) {
      // Espera a que el tooltip exista para saber cuánto mide.
      setTimeout(() => { if (this.seleccionada?.id === s.id) this.viajarA(s); }, 30);
    } else {
      setTimeout(() => this.darEspacio(s), 30);
    }
  }

  cerrarDetalle(): void {
    this.seleccionada = null;
    if (this.map) this.pintarMarcadores();
  }

  ajustar(): void {
    if (!this.map) return;
    const pts = this.filtradas.filter(s => s.lat !== null);
    if (!pts.length) { this.map.setCenter({ lat: 23.6345, lng: -102.5528 }); this.map.setZoom(5); return; }
    if (pts.length === 1) { this.map.setCenter({ lat: pts[0].lat, lng: pts[0].lng }); this.map.setZoom(14); return; }
    const b = new window.google.maps.LatLngBounds();
    pts.forEach(s => b.extend({ lat: s.lat, lng: s.lng }));
    const chico = window.innerWidth < 992;
    this.map.fitBounds(b, chico ? { top: 190, bottom: 170, left: 40, right: 40 } : { top: 150, bottom: 190, left: 220, right: 80 });
  }

  /** Recorre la mano de cartas con las flechas. */
  mover(dir: number): void {
    const el = this.cartasRef?.nativeElement;
    el?.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' });
  }

  alternarEstilo(): void {
    this.estiloOscuro = !this.estiloOscuro;
    this.map?.setOptions({ styles: this.estilo() });
  }

  comoLlegar(s: SalaMapa): void {
    if (s.lat === null) return;
    window.open(`https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`, '_blank');
  }

  trackById(_: number, s: SalaMapa): number { return s.id; }

  private estilo(): any[] {
    if (!this.estiloOscuro) {
      return [
        { featureType: 'poi', stylers: [{ visibility: 'off' }] },
        { featureType: 'transit', stylers: [{ visibility: 'off' }] },
      ];
    }
    return [
      { elementType: 'geometry', stylers: [{ color: '#141a21' }] },
      { elementType: 'labels.text.stroke', stylers: [{ color: '#141a21' }] },
      { elementType: 'labels.text.fill', stylers: [{ color: '#8b95a8' }] },
      { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: '#2c3946' }] },
      { featureType: 'poi', stylers: [{ visibility: 'off' }] },
      { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#1f2933' }] },
      { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3a1a26' }] },
      { featureType: 'transit', stylers: [{ visibility: 'off' }] },
      { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0b1118' }] },
    ];
  }
}
