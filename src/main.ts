import { enableProdMode } from '@angular/core';
import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';

import { AppModule } from './app/app.module';
import { environment } from './environments/environment';

import config from 'devextreme/core/config';
import { DxDateBoxComponent } from 'devextreme-angular/ui/date-box';
import { licenseKey } from './devextreme-license'; // este archivo está en /src

config({ licenseKey } as any); // <-- forma correcta para Angular

// Los formularios inician las fechas con '' y el calendario de DevExtreme lo toma como fecha inválida:
// al cambiar a meses/años la vista queda vacía. Solo al dx-date-box se le entrega null;
// el valor del formulario no cambia (writeValue no notifica al form).
const escribirFecha = DxDateBoxComponent.prototype.writeValue;
DxDateBoxComponent.prototype.writeValue = function (valor: any) {
  return escribirFecha.call(this, valor === '' ? null : valor);
};

if (environment.production) {
  enableProdMode();
}
platformBrowserDynamic().bootstrapModule(AppModule)
  .catch(err => console.error(err));
