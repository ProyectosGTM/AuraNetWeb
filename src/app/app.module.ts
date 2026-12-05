import { BrowserModule } from '@angular/platform-browser';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { APP_INITIALIZER, CUSTOM_ELEMENTS_SCHEMA, NgModule } from '@angular/core';
import { HttpClientModule, HTTP_INTERCEPTORS, HttpClient } from '@angular/common/http';
import { DxFileUploaderModule, 
  DxButtonModule,
  DxDataGridModule,
  DxDropDownBoxModule, 
  DxFormModule,
  DxTextAreaModule,
  DxPopoverModule, 
  DxPopupModule, 
  DxSelectBoxModule, 
  DxTemplateModule,
  DxDateRangeBoxModule,
  DxTreeListModule,DxChartModule,
  DxLoadIndicatorModule,
  DxTreeMapModule,
  DxValidatorModule,
  DxTextBoxModule,
  DxTagBoxModule,
  DxValidationSummaryModule, 
  DxScrollViewModule } from 'devextreme-angular';
import { environment } from '../environments/environment';

import { NgbNavModule, NgbAccordionModule, NgbTooltipConfig, NgbTooltipModule, NgbModule } from '@ng-bootstrap/ng-bootstrap';
import { CarouselModule } from 'ngx-owl-carousel-o';

import { LayoutsModule } from './layouts/layouts.module';
import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { TranslateModule, TranslateLoader } from '@ngx-translate/core';

import { initFirebaseBackend } from './authUtils';
import { UIModule } from './shared/ui/ui.module';
import { ErrorInterceptor } from './core/helpers/error.interceptor';
import { IdempotencyInterceptor } from './core/helpers/idempotency.interceptor';
import { TextosBovedaInterceptor } from './core/helpers/textos-boveda.interceptor';
import { SesionSalaInterceptor } from './core/helpers/sesion-sala.interceptor';
import { JwtInterceptor } from './core/helpers/jwt.interceptor';
import { FakeBackendInterceptor } from './core/helpers/fake-backend';
import { AuthModule } from './account/auth/auth.module';
import { InterceptService } from './account/auth/login/intercept.service';
import { CommonModule, DatePipe } from '@angular/common';
import { NgxPermissionsModule } from 'ngx-permissions';

import { DxoColorizerModule, DxoSizeModule, DxoTitleModule } from 'devextreme-angular/ui/nested';
import { locale, loadMessages } from "devextreme/localization"; // Importa localización
import { StaticTranslateLoader } from './core/i18n/static-translate.loader';

@NgModule({
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  declarations: [
    AppComponent,
  ],
  imports: [
    NgxPermissionsModule.forRoot(),
    BrowserModule.withServerTransition({ appId: 'serverApp' }),
    BrowserAnimationsModule,
    UIModule,
    HttpClientModule,
    DxFileUploaderModule, 
    DxButtonModule,
    DxDataGridModule,
    DxDropDownBoxModule,
    DxFormModule,
    DxTextAreaModule,
    DxPopoverModule, 
    DxPopupModule,
    DxDateRangeBoxModule,
    DxSelectBoxModule,
    DxoTitleModule,
    DxoColorizerModule,
    DxoSizeModule,
    DxTemplateModule, 
    DxTreeListModule,
    DxChartModule,
    DxLoadIndicatorModule,
    DxTreeMapModule,
    DxValidatorModule,
    DxTextBoxModule,
    DxTagBoxModule,
    DxValidationSummaryModule, 
    DxScrollViewModule, // Aquí está la importación del módulo DxDataGridModule
    TranslateModule.forRoot({
      loader: {
        provide: TranslateLoader,
        useClass: StaticTranslateLoader
      }
    }),
    LayoutsModule,
    AppRoutingModule,
    CarouselModule,
    NgbAccordionModule,
    NgbNavModule,
    NgbTooltipModule,
    NgbModule,
    AuthModule,
  ],
  bootstrap: [AppComponent],
/*  providers: [
    { provide: HTTP_INTERCEPTORS, useClass: JwtInterceptor, multi: true },
    { provide: HTTP_INTERCEPTORS, useClass: ErrorInterceptor, multi: true },
    { provide: HTTP_INTERCEPTORS, useClass: FakeBackendInterceptor, multi: true },
  ],
*/
providers: [
  DatePipe,
  { provide: HTTP_INTERCEPTORS, useClass: InterceptService, multi: true },
  { provide: HTTP_INTERCEPTORS, useClass: SesionSalaInterceptor, multi: true },
  { provide: HTTP_INTERCEPTORS, useClass: IdempotencyInterceptor, multi: true },
  { provide: HTTP_INTERCEPTORS, useClass: ErrorInterceptor, multi: true },
  { provide: HTTP_INTERCEPTORS, useClass: TextosBovedaInterceptor, multi: true },


],
})
export class AppModule {
  constructor(tooltipConfig: NgbTooltipConfig) {
  // Tooltips (ng-bootstrap): evitar que se queden “pegados” por focus/click
  tooltipConfig.triggers = 'mouseenter:mouseleave';
  // No forzar container body: en grids DevExtreme desalinea el tooltip (Popper + transform).
  tooltipConfig.container = undefined as unknown as string;
  tooltipConfig.placement = 'top';
  tooltipConfig.tooltipClass = 'aura-tooltip';
  tooltipConfig.openDelay = 0;
  tooltipConfig.closeDelay = 0;
  tooltipConfig.animation = false;
  tooltipConfig.popperOptions = (options) => ({
    ...options,
    strategy: 'fixed',
  });

  // Carga los mensajes en español
  loadMessages({
    "es": {
      "dxDataGrid-groupContinuesMessage": "Continúa en la siguiente página",
      "dxDataGrid-groupContinuedMessage": "Continúa desde la página anterior",
      // Otros textos personalizados
    }
  });

  // Configura el idioma español
  locale("es");
} }
