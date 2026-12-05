# Cambios del Back para el Front

Lo que cambiamos en la API (AuranetAPI, rama `Dev`) y qué significa para el front.

> **Estado:** estos cambios están solo en local. No tienen commit ni están en producción. Mientras no se publiquen, `https://auran3t.mx/api` sigue con el comportamiento de la columna **Antes**.

## Resumen

| # | Módulo | Cambio | ¿El front debe hacer algo? |
|---|---|---|---|
| 1 | Promociones | Ya responden Por Vencer, Por Convertir y Reporte | No |
| 2 | Promociones | Otorgar a varios usa el código guardado en la promoción | No pedir ni enviar el código |
| 3 | Bóveda | No se puede reponer ni retirar en una bóveda de un día anterior | Mostrar el mensaje de la API |
| 4 | Bóveda | El historial trae `entraBoveda` | Ya lo usa |
| 5 | Todos | Los textos dicen "Bóveda" en lugar de "Tesorería" | No comparar contra los textos viejos |

Ninguna ruta, tabla ni campo existente cambió de nombre. Siguen igual `/tesorerias/...`, `idTesoreria` y `/catestatustesoreria`.

---

## Promociones

### 1. Por Vencer, Por Convertir y Reporte

| Servicio | Roles | Parámetros opcionales |
|---|---|---|
| `GET /promociones/por-vencer` | SA, Dev, Gerente, Jefe de Sala | `dias` (3 si no se envía) |
| `GET /promociones/pendientes-conversion` | SA, Dev, Gerente, Jefe de Sala | |
| `GET /promociones/reporte` | SA, Dev, Administrador, Gerente | `fechaDesde`, `fechaHasta` (`AAAA-MM-DD`) |

- **Antes:** daban error, porque la API los confundía con `GET /promociones/:id` y esperaba un número.
- **Ahora:** responden bien. `GET /promociones/:id` funciona igual que antes.
- **Dónde se ve:** Promociones → pestañas Por Vencer, Por Convertir y Reporte.
- **Archivo:** `src/promociones/promociones.controller.ts`.

### 2. Otorgar a varios monederos

`POST /promociones/otorgar-masivo`

```json
{ "idPromocion": 1, "idMonederos": [3, 8], "montoBono": 100, "montoDeposito": 1000 }
```

`montoBono` y `montoDeposito` son opcionales. Lleva `Idempotency-Key`, como siempre.

- **Antes:** si la promoción pedía código, fallaba en todos los monederos, porque este servicio no recibe el código.
- **Ahora:** la API toma el código guardado en la promoción.
- **Respuesta:** la misma (`exitosos`, `fallidos`, `errores`, `mensaje`). Puede responder bien y traer `fallidos`, así que hay que revisar `errores`.
- **Ojo:** `POST /promociones/otorgar` (un solo monedero) no cambió. Si la promoción pide código, hay que enviar `codigoPromo`.
- **Archivo:** `src/promociones/promociones.service.ts`.

---

## Bóveda

### 3. Bóveda de un día anterior

Aplica en `POST /tesorerias/reponer` y `POST /tesorerias/retirar`. Si la bóveda abierta es de un día anterior, responden `400`:

> La bóveda es de un día anterior (caducada). Cierra sus turnos y la bóveda; no se pueden registrar movimientos en ella.

- **Antes:** dejaban registrar el movimiento.
- **No aplica** en `POST /tesorerias/retirar-ganancia` ni en el cierre.
- **Archivo:** `src/tesorerias/tesorerias.service.ts`.

### 4. Historial de movimientos

`GET /tesorerias/movimientos/historial/:idTesoreria` trae un campo nuevo en cada movimiento:

| Campo | Valor | Significado |
|---|---|---|
| `entraBoveda` | `1` | El dinero entra a la bóveda |
| `entraBoveda` | `0` | El dinero sale de la bóveda |

- **Para qué:** saber el signo del movimiento sin adivinarlo por el nombre del tipo.
- **En el front:** `lista-tesoreria.component.ts` ya lo usa. Si no llega, como en producción hoy, lo calcula por el tipo.

---

## Todos los módulos

### 5. "Tesorería" ahora es "Bóveda" en los textos

- **Mensajes que ve el usuario:** bóveda, turnos, POS y movimientos de dinero. Por ejemplo: "La bóveda no está abierta. No se puede abrir el turno."
- **Swagger:** títulos, descripciones y ejemplos.
- **Catálogos iniciales:** los nombres y descripciones dicen "Bóveda". Esto solo aplica en una base nueva: la base actual sigue mandando "Tesorería" hasta que se actualicen sus catálogos.

---

## Para publicar

1. Publicar primero la API con estos cambios. Los puntos 1 a 4 no necesitan migraciones.
2. Publicar el front con `src/environments/environment.ts` apuntando a `https://auran3t.mx/api`. `npm run build` usa ese archivo.
