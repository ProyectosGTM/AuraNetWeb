# Cambios del Front según ESPECIFICACION_FRONT.md

Lista de lo que se implementó en el front (auraNetWeb) para `ESPECIFICACION_FRONT.md`, incluye lo que ya estaba hecho.
Está ordenada **como el sidebar**. Cada punto dice **qué se hizo**, **dónde se ve**, **para qué sirve** y la sección de la especificación (§).

Rama: `dev-evera`.

---

## Acceso (pantallas fuera del sistema)

### Login
- **Segundo paso con código cuando llega `tokenDesafio`** (§13.1).
  - **Dónde:** Login → **Verificación en Dos Pasos**.
  - Selector **App de Autenticación** (6 casillas numéricas) o **Código de Respaldo** (8 casillas `XXXX-XXXX`).
  - Flujo: cargando → mínimo 1 segundo → alerta. Con código incorrecto o ya usado se queda en el paso; solo si venció el desafío regresa a usuario y contraseña.
  - **Para qué:** los mandos (SA, Cliente, Administrador, Gerente) entran con su app autenticadora.
- **El 401 del login y del código no recarga ni cierra la sesión** (§2, §13.1): se muestra el mensaje.
- **Usuario inexistente (401) y bloqueo por intentos (429)** (§7): se muestra el mensaje de la API.
- **Redirección si `debeCambiarPassword`** (§7) a Cambiar Contraseña, y si `debeConfigurarSegundoFactor` (§13.2) a Configura tu Segundo Factor.
- **Código de recuperación de 6 dígitos con `userName`** (§7), en casillas.
  - **Dónde:** Login → Recuperar acceso → paso del código.
- **Archivos:** `src/app/account/auth/login/*`, `src/app/core/services/auth.service.ts`.

### Configura tu Segundo Factor (`/account/segundo-factor`)
- **Alta obligatoria como asistente** (§13.2): **Escanear** (QR de `uri`; la clave manual solo si la piden) → **Confirmar** (6 casillas) → **Respaldo** (10 códigos, Copiar Todos, Imprimir y confirmación).
- **Si ya está activo:** aviso con **Entrar a mi Cuenta**, **Volver al Login** y cómo cambiar de teléfono.
- Se abre si `debeConfigurarSegundoFactor` o si llega `403 SEGUNDO_FACTOR_PENDIENTE` (§2).
- **Archivos:** `src/app/account/auth/segundo-factor/*`, `segundo-factor.service.ts`, `shared/ui/qr-code`.

### Cambiar Contraseña (`/account/cambiar-contrasena`)
- **`passwordActual` obligatorio** en sesión normal (§7); mínimo 6 caracteres.
- **Archivos:** `src/app/account/auth/cambiar-contrasena/*`, `usuario.service.ts`.

---

## Principal

### Tablero
- **Fechas en hora local** (§12): las columnas `datetime` muestran la hora correcta con el instante real que devuelve la API.

---

## Administración

### Clientes
- **404 de otro cliente** se muestra como "No encontrado." (§9).

### Bitácora
- **Paginada con `GET /bitacora/:page/:limit`** (página desde 1) en lugar de `/bitacora/list` (§11).
- **Sin `'+0000'`** en las fechas (§12): se muestran en la hora local.
- **Solo la ven** SA, Dev, Cliente, Administrador y Gerente (§8).
- **Archivos:** `src/app/pages/bitacora/*`, `bitacora.service.ts`.

## Usuarios

- **Reiniciar Contraseña** de un usuario (§7): muestra la contraseña temporal; el usuario entra con `debeCambiarPassword`.
  - **Dónde:** Usuarios → botón de acciones (llave).
- **Reiniciar Segundo Factor** (§13.2): para un teléfono perdido.
  - **Dónde:** Usuarios → botón de acciones (escudo).
- **Gestionar usuarios** solo SA, Cliente, Administrador y Gerente (§8).
- **Archivos:** `src/app/pages/usuarios/lista-usuarios/*`, `acciones-seguridad.service.ts`, `usuario.service.ts`.

---

## Organización → Estructura

### Salas
- **Interruptor Exigir PIN** de la sala (§13.4), para el Gerente, con `PATCH /salas/:id/exige-pin`.
  - **Dónde:** Salas → botón candado en acciones del grid.
  - **Para qué:** si la sala no exige PIN, el campo se oculta en descarga, traspaso y reemplazo.
- **Alta y edición solo con perfil Cliente**, con el aviso de rol (§8).
- **Archivos:** `src/app/pages/salas/*`, `salas.service.ts`, `pin-sala.service.ts`.

### Máquinas
- **Enrolamiento del RB** (§10): genera el código `XXXX-XXXX` grande con su vencimiento, de un solo uso.
- **Revocar RB** (§10): desconecta el RB de la máquina.
  - **Dónde:** Máquinas → botones RB en acciones del grid (Técnico y Gerente).
- **Archivos:** `src/app/pages/maquinas/*`, `maquinas.service.ts`, `acciones-seguridad.service.ts`.

### Cajas
- **Alta y edición solo con perfil Cliente**, con el aviso de rol (§8).

### Afiliados
- **Bloquear y desbloquear** con motivo y fecha fin (§10), Gerente y Jefe de Sala.
- **Autoexclusión** con motivo y duración ≥ 30 días, y **cancelar autoexclusión** (§10).
  - **Dónde:** Afiliados → botones de acciones del grid.
- **Mensaje para `AFILIADO_RESTRINGIDO`** (§2).
- **Alta y edición** para Gerente, Jefe de Sala y Cajero (§8).
- **Archivos:** `src/app/pages/afiliados/lista-afiliados/*`, `afiliados.service.ts`.

### Monederos
- **Ajuste de saldo** (§4), solo Gerente:
  - selector de **motivo** (`GET /monederos/motivos-ajuste`) y **justificación obligatoria**;
  - **segunda autorización** de otro Gerente o Administrador si responde `422 AJUSTE_REQUIERE_AUTORIZACION`;
  - **código del segundo factor** de quien autoriza si lo tiene activo (§13.3).
  - **Dónde:** Monederos → botón Ajuste.
- **Cambiar estatus** (Activo, Extraviado, Robado, Cancelado) con motivo (§5), Gerente y Jefe de Sala.
- **Reemplazo con `pinActual`** obligatorio y PIN nuevo opcional; siempre transfiere los saldos (§3).
- **Traspaso con el PIN del monedero origen** (§3).
- **Edición separada de la creación** (§5): el `PATCH` solo manda campos editables.
- **Columna PIN con `tienePin`** (§5): el PIN nunca llega al front.
- **Monedero Digital** (§13.7): vincular teléfono con PIN (código grande y QR con cuenta regresiva), lista de teléfonos vinculados y revocar con motivo (Gerente).
- **Mensajes para `MONEDERO_SIN_PIN` y `MONEDERO_OTRA_SALA`** ("Este monedero es de otra sala.") (§3, §13.5).
- **Historial sin `getUTC*`** (§12): fechas en hora local.
- **Montos con 2 decimales como máximo** (§6).
- **Archivos:** `src/app/pages/monederos/lista-monederos/*`, `monederos.service.ts`.

---

## Operación

### Bóveda (Tesorería)
- **Idempotency-Key** en abrir, cerrar, reponer, retirar y retirar ganancia (§1).
- **Roles** (§8): abrir, cerrar y reponer → Gerente y Jefe de Sala; retirar, retirar ganancia y eliminar → solo Gerente.
- **Montos con 2 decimales como máximo** (§6) en Abrir Bóveda y en los movimientos.
- **Historial sin `getUTC*`** (§12).
- **Archivos:** `src/app/pages/tesoreria/*`, `tesoreria.service.ts`.

### Ap. Turnos
- **Idempotency-Key** en abrir, cerrar, reponer, retirar y cierre forzado (§1).
- **Roles** (§8): reponer, retirar, suspender y reactivar → Gerente y Jefe de Sala; abrir y corte parcial → Cajero.
- **Montos con 2 decimales como máximo** (§6).
- **Archivos:** `src/app/pages/turnos/*`, `turnos.service.ts`.

### Tablero de Sala (`/tablero-sala`)
- **Pantalla nueva** con `GET /dashboard/sala` (§10), para Gerente y Jefe de Sala:
  - turnos abiertos, efectivo en cajas y en tesorería, sesiones abiertas y máquinas sin comunicación;
  - montos convertidos de centavos;
  - **alerta cuando algo no cuadra** con el ledger.
- **Cierre manual de sesión de juego** (Gerente), con motivo y monto verificado, con Idempotency-Key (§10).
- **Archivos:** `src/app/pages/operacion-sala/*`, `operacion-sala.service.ts`.

### POS (Recarga)
- **Descarga con `{ idMonedero, monto, pin }`**, sin `idTurnoCaja` (§3).
- **Traspaso con el PIN del monedero origen** (§3).
- **El PIN se oculta si la sala no lo exige** (§13.4) y se limpia después de cada intento.
- **Cierre propio del turno** con la **diferencia mostrada antes de confirmar** (§6).
- **Cierre forzado** de un turno ajeno, solo Gerente, con motivo de 5 a 500 caracteres (§6); el Cajero ya no puede cerrar turnos ajenos.
- **Leer el QR del teléfono** como alternativa a la tarjeta (§13.7), con mensajes para `QR_VENCIDO`, `QR_USADO` y `QR_DISPOSITIVO_REVOCADO`.
- **Idempotency-Key** en cargar, descargar, promoción y puntos (§1).
- **Montos con 2 decimales como máximo** (§6).
- **Archivos:** `src/app/pages/recarga/*`, `monederos.service.ts`, `acciones-seguridad.service.ts`.

---

## Gestión Comercial

### Promociones
- **Idempotency-Key** en otorgar, otorgar masivo, cancelar y convertir (§1).
- **Roles** (§8): otorgar en ventanilla → Gerente, Jefe de Sala y Cajero; monto manual, masivo, cancelar y convertir → solo Gerente.

---

## Programas

### Lealtad
- **Idempotency-Key en el canje de puntos** (§1) y el servicio con PIN listo (§3).
- **Pendiente:** la pantalla de canje.

---

## Cuenta

### Perfil
- **Seguridad del segundo factor** (§13.2): estado, regenerar códigos de respaldo y desactivar (solo si no es obligatorio).
- **Soporta campos `null` y fechas ISO** de la respuesta del login (§13.6).
- **Archivos:** `src/app/pages/contacts/profile/*`, `acciones-seguridad.service.ts`.

---

## Generales (aplican a todo el sistema)

- **Interceptor de Idempotency-Key** (§1) en todas las rutas de dinero, saldo y puntos.
  - **Archivo:** `src/app/core/helpers/idempotency.interceptor.ts`.
- **Manejo de errores** (§2):
  - mensaje en texto plano listo para mostrar;
  - lectura de `X-Codigo-Error` con mensajes propios para los códigos clave;
  - 404 como "No encontrado." (también de otra sala u otro cliente, §9);
  - 403 `SEGUNDO_FACTOR_PENDIENTE` lleva al alta del segundo factor;
  - 409, 422 y 429 muestran el mensaje de la API.
  - **Archivos:** `src/app/core/helpers/error.interceptor.ts`, `src/app/shared/utils/api-error.ts`.
- **Matriz de roles R2** (§8), con los nombres correctos (6 = Jefe de Sala, 8 = Técnico) y el aviso **Tu Rol Actual** / **Rol(es) Que Pueden Hacerlo**.
  - **Archivo:** `src/app/shared/services/rol-acceso.service.ts`.
- **Sala y cliente desde la sesión** (§9): los usuarios de sala ya no mandan `idCliente` ni `idSala`.
- **Validador de montos con 2 decimales** (§6): `src/app/shared/utils/validadores-monto.ts`.

---

## Pendientes de la especificación

- **Lealtad → pantalla de canje de puntos** (§3): el servicio y la idempotencia están listos.
- **Tablero de Sala → catálogo de estatus nuevos de sesión** (§10): 6 INICIANDO, 7 EN_REVISION, 8 CANCELADA.
- **Botón "Reintentar" en errores 409** (§2): opcional.
