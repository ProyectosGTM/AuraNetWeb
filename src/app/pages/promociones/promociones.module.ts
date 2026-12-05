import { MontoInputDirective } from 'src/app/shared/ui/monto-input.directive';
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';

import { PromocionesRoutingModule } from './promociones-routing.module';
import { AgregarPromocionComponent } from './agregar-promocion/agregar-promocion.component';
import { ListaPromocionesComponent } from './lista-promociones/lista-promociones.component';

import { DxDataGridModule, DxDateBoxModule, DxSelectBoxModule, DxTagBoxModule } from 'devextreme-angular';
import { NgbModalModule, NgbTooltipModule } from '@ng-bootstrap/ng-bootstrap';
import { SharedModule } from 'src/app/shared/shared.module';

@NgModule({
  declarations: [ListaPromocionesComponent, AgregarPromocionComponent],
  imports: [
    MontoInputDirective,
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    RouterModule,
    PromocionesRoutingModule,
    DxDataGridModule,
    DxSelectBoxModule,
    DxDateBoxModule,
    DxTagBoxModule,
    NgbModalModule,
    NgbTooltipModule,
    SharedModule,
  ],
})
export class PromocionesModule {}
