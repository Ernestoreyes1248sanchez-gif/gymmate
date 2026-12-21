# GYMMATE

**GYMMATE** es un sistema de gestión para gimnasios: socios y membresías, planes, pagos, gastos, control de asistencia y **recordatorios de vencimiento por WhatsApp** (al socio y al administrador). Funciona como aplicación web local y también como aplicación de escritorio (Electron).

> Proyecto nuevo e independiente. Reutiliza ideas de diseño de COMEDMATE, pero tiene su **propia base de datos, su propio código y su propia identidad**. Ver [docs/RECICLAJE_COMEDMATE.md](docs/RECICLAJE_COMEDMATE.md).

---

## Funcionalidades

- **Sistema exclusivo del Administrador:** todas las cuentas tienen el rol `Administrador` y acceso completo; el servidor rechaza cualquier cuenta de otros roles (las bases anteriores se migran automáticamente al arrancar).
- **Menú organizado por áreas:** Principal (Inicio), Socios y membresías (Socios, Planes, Asistencia), Finanzas (Pagos, Gastos, Análisis), Comunicación (Recordatorios) y Administración (Usuarios, Configuración).
- **Inicio (dashboard) por bloques:** resumen de socios, movimiento del día, finanzas del mes, socios que requieren atención y gráfica de ingresos vs. gastos con los últimos pagos.
- **Socios:** alta, edición, búsqueda y filtros por estado; ficha con datos, historial de pagos, asistencias y recordatorios; **baja lógica** (conserva el historial) y reactivación; botón para abrir WhatsApp del socio.
- **Planes:** membresías con precio y duración en días (semanal, quincenal, mensual, etc.), separadas en **planes activos** e **inactivos**.
- **Pagos:** resumen del periodo, registro de pagos con renovación automática de la membresía, pago inicial al dar de alta, anulación y totales por rango de fechas.
- **Gastos:** resumen del periodo por categorías (renta, servicios, planilla, mantenimiento, equipamiento, marketing, otros), anulación y totales.
- **Análisis financiero:** ingresos, gastos, ganancia o pérdida y margen por año, comparativa de los últimos 12 meses y de todos los años, reparto de gastos por categoría y lista de movimientos filtrable con exportación a CSV (ver [Análisis financiero](#análisis-financiero)).
- **Asistencia:** check-in de socios por fecha (impide duplicados el mismo día; bloquea a socios vencidos o inactivos).
- **Recordatorios por WhatsApp:** detecta socios por vencer y vencidos, redacta el mensaje con plantillas y lo envía o lo deja pendiente para abrir WhatsApp manualmente. Incluye **resumen para el administrador**.
- **Usuarios:** cuentas de administrador (alta, edición, activación/desactivación y baja) sin selector de rol.
- **Configuración:** nombre del gimnasio, moneda, código de país, días de aviso, WhatsApp del administrador y plantillas de mensajes con vista previa.
- **Apariencia personalizable:** tema claro, oscuro o automático, paletas de color (con color personalizado y contraste automático de letras), logo del gimnasio, imagen y opacidad del fondo del inicio de sesión, textos del login y opción para ocultar la cuenta demo. Todo con vista previa en vivo.
- **Aplicación de escritorio (Electron)** opcional, con la misma interfaz y el servidor embebido.

---

## Requisitos

- **Node.js 22.5 o superior** (recomendado Node 24). Se usa el módulo integrado `node:sqlite`; no hace falta instalar ningún motor de base de datos.
- Windows, Linux o macOS.

---

## Instalación y arranque

```bash
# 1. Instalar dependencias de producción
npm install --omit=dev

# 2. Crear la configuración local a partir del ejemplo
#    (en Windows PowerShell: Copy-Item .env.example .env)
cp .env.example .env
```

Edita `.env` y coloca una cadena larga y aleatoria en `JWT_SECRET`. Puedes generarla con:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

```bash
# 3. Arrancar
npm start
```

Abre **http://127.0.0.1:3000** en el navegador.

> Si en Windows PowerShell `npm` está bloqueado por la política de scripts, usa `npm.cmd` (por ejemplo `npm.cmd start`).

La primera vez se crea automáticamente la base de datos local **`data/gymmate.db`** (SQLite) con la configuración por defecto. Si `GYMMATE_DEMO` no es `0`, también se siembran los datos de demostración.

### Cuenta de demostración

| Rol           | Usuario | Contraseña |
| ------------- | ------- | ---------- |
| Administrador | `admin` | `admin123` |

Los socios, pagos y asistencias de ejemplo se generan relativos a la fecha del día en que se crea la base. **Cambia la contraseña** antes de usar el sistema con datos reales (cada administrador puede cambiar la suya desde la interfaz y editar las demás en *Usuarios*). Las antiguas cuentas demo `recepcion` y `entrenador` ya no existen.

---

## Roles y permisos

GYMMATE es un sistema de uso exclusivo del **Administrador**. Existe un único rol (`Administrador`) con acceso completo a todas las secciones y acciones:

| Sección / acción | Administrador |
| ---------------- | :-----------: |
| Inicio (dashboard) | ✔ |
| Socios: ver, crear, editar, baja lógica, reactivar y enlace de WhatsApp | ✔ |
| Planes: ver, crear, editar y eliminar | ✔ |
| Pagos: ver, registrar y anular | ✔ |
| Gastos: ver, registrar y anular | ✔ |
| Análisis financiero: ver y exportar CSV | ✔ |
| Asistencia: ver, registrar check-in y eliminar | ✔ |
| Recordatorios: generar, enviar y marcar | ✔ |
| Usuarios: cuentas de administrador | ✔ |
| Configuración y apariencia | ✔ |

- El inicio de sesión y el middleware de autenticación rechazan con `403` cualquier cuenta que no tenga el rol `Administrador` (aunque se haya creado a mano en una base anterior).
- `GET /api/roles` devuelve solo el rol `Administrador` y `POST`/`PUT /api/usuarios` fuerzan ese rol aunque se envíe otro `IdRol`.
- Al arrancar, `src/db.js` elimina los roles distintos de `Administrador` y las cuentas que los usaban; el historial de pagos, gastos y asistencias se conserva (su `IdUsuario` queda en `NULL`).
- En la interfaz, *Usuarios* solo gestiona cuentas de administrador y el modal no muestra selector de rol.

---

## Análisis financiero

La sección **Finanzas → Análisis** (y el botón *Ver análisis* del bloque de finanzas del inicio) responde a: ingresos, gastos, ¿hay ganancia o pérdida?, ¿cuánto margen queda?, ¿cómo se reparten los gastos?, ¿cómo va el año frente a los anteriores y mes a mes?

- **Resumen anual:** ingresos, gastos, resultado (ganancia o pérdida), margen (`resultado / ingresos`) y cantidad de movimientos del año elegido. Si no hay ingresos, el margen se muestra como `—`.
- **Evolución mensual:** gráfico de barras y tabla de los 12 meses (ingresos, gastos, resultado, margen); los meses sin movimientos se atenúan y el mes en curso se resalta cuando el año elegido es el actual.
- **Gastos por categoría:** reparto porcentual de los gastos activos del año (renta, servicios, planilla, mantenimiento, equipamiento, marketing, otros).
- **Comparativo por año:** todos los años con actividad (del más reciente al más antiguo) con resultado, margen y variación porcentual de ingresos y gastos frente al año calendario anterior (sin año anterior se muestra `—`). El botón *Ver año* cambia el análisis a ese año.
- **Movimientos:** pagos e ingresos activos (**Ingreso / EN**) y gastos activos (**Gasto / SA**) del rango de fechas, ordenados por fecha descendente (a igual fecha, primero los ingresos). Filtros: rango (todo el año, enero–junio, julio–diciembre o fechas libres), tipo, categoría de gasto (filtra solo gastos) y búsqueda sin distinción de mayúsculas ni acentos.
- **Exportar CSV:** descarga los movimientos filtrados (fecha, tipo, naturaleza EN/SA, descripción, categoría o plan, detalle, socio, notas y monto).

Los anulados nunca suman. El análisis se calcula en el servidor con datos reales de la base; API: `GET /api/finanzas/analisis` (solo Administrador) con parámetros opcionales `anio`, `desde`, `hasta`, `tipo` (`todos`, `ingreso`, `gasto`), `categoria` y `buscar`. Devuelve `resumen`, `mensual`, `comparativo`, `categorias`, `categoriasDisponibles`, `anios`, `rango`, `movimientos` (hasta 1000, con aviso `movimientosTruncados`) y `totalesMovimientos`. Un `anio` inválido vuelve al año actual; si `desde` es posterior a `hasta`, se intercambian.

---

## Recordatorios por WhatsApp

Al arrancar (y luego cada 30 minutos) el servidor revisa los socios **por vencer** (dentro de los `DiasAviso` configurados) y **vencidos**, y crea un recordatorio por socio y vencimiento (sin duplicados). También se puede lanzar a mano con **Generar ahora** o desde `POST /api/recordatorios/generar`.

### Modo manual (predeterminado)

Sin credenciales de la API de WhatsApp, los recordatorios quedan como **Pendientes**. Desde *Recordatorios* se abre WhatsApp con el mensaje ya escrito mediante enlaces `wa.me`; después se confirma con **Marcar enviado** para llevar el control.

### Modo automático (WhatsApp Cloud API, opcional)

Si defines en `.env`:

```env
WHATSAPP_TOKEN=...
WHATSAPP_PHONE_NUMBER_ID=...
WHATSAPP_API_VERSION=v20.0
```

los recordatorios se envían automáticamente por la API de WhatsApp y se marcan como enviados.

### Aviso al administrador

- Cada vez que aparecen vencimientos nuevos se crea una **notificación en la campana** del panel.
- El botón **Avisar al administrador** abre WhatsApp con un resumen de socios por vencer y vencidos dirigido al número configurado en *Configuración → WhatsApp del administrador* (o lo envía automáticamente si el modo Cloud está activo).
- Si el número del administrador no está configurado, la vista lo indica con un aviso y un acceso directo a Configuración.

### Plantillas y variables

Se editan en *Configuración* con vista previa en tiempo real:

- `{nombre}`, `{gym}`, `{plan}`, `{dias}`, `{fecha}`
- Para el resumen del administrador: `{por_vencer}`, `{vencidos}`, `{detalle}`

Variables disponibles según la plantilla:

| Plantilla          | Variables                                                       |
| ------------------ | --------------------------------------------------------------- |
| Por vencer         | `{nombre}`, `{gym}`, `{plan}`, `{dias}`, `{fecha}`              |
| Vencido            | `{nombre}`, `{gym}`, `{plan}`, `{fecha}`                        |
| Resumen admin      | `{gym}`, `{fecha}`, `{por_vencer}`, `{vencidos}`, `{detalle}`   |

### Regla de renovación

Al registrar un pago que renueva la membresía (`Renovar`), el nuevo vencimiento se calcula así:

- Si la membresía **sigue vigente**, los días del plan se **suman al vencimiento actual**.
- Si está **vencida o no tiene vencimiento**, los días se cuentan **desde la fecha de pago**.
- Al renovar se eliminan los recordatorios pendientes de ese socio.

---

## Configuración (`.env`)

| Variable                     | Descripción                                                                 | Valor por defecto |
| ---------------------------- | --------------------------------------------------------------------------- | ----------------- |
| `PORT`                       | Puerto del servidor                                                         | `3000`            |
| `HOST`                       | Interfaz de escucha                                                         | `127.0.0.1`       |
| `JWT_SECRET`                 | Clave para firmar los tokens de sesión. Usa una cadena larga y aleatoria.   | (se genera una temporal) |
| `JWT_EXPIRES_IN`             | Duración de la sesión                                                       | `8h`              |
| `GYMMATE_DB`                 | Ruta del archivo SQLite (opcional)                                          | `data/gymmate.db` |
| `GYMMATE_DEMO`               | `0` desactiva los datos de demostración en bases nuevas                    | `1`               |
| `WHATSAPP_TOKEN`             | Token de WhatsApp Cloud API (opcional)                                      | –                 |
| `WHATSAPP_PHONE_NUMBER_ID`   | ID del número de WhatsApp Cloud API (opcional)                              | –                 |
| `WHATSAPP_API_VERSION`       | Versión de la Graph API                                                     | `v20.0`           |
| `GYMMATE_GPU`                | `1` reactiva la aceleración por GPU en Electron (solo diagnóstico)          | –                 |

Los ajustes del gimnasio (nombre, moneda, código de país, días de aviso, WhatsApp del administrador, plantillas y apariencia) se guardan en la base de datos y se editan desde la interfaz.

---

## Apariencia y personalización

Solo el **Administrador** puede cambiar la apariencia desde *Configuración → Apariencia del sistema*. Los cambios se aplican a todo el sistema (panel y pantalla de inicio de sesión) y se guardan en la tabla `Configuracion`:

- **Tema:** claro, oscuro o automático (sigue la preferencia del dispositivo).
- **Color principal:** 8 paletas predefinidas (verde, azul, morado, rojo, naranja, turquesa, rosa y grafito) o un color personalizado. El color del texto de botones e insignias se elige automáticamente para mantener el contraste.
- **Logo del gimnasio:** se sube desde el equipo (PNG, JPG o WebP), se ajusta en el navegador a 256 px (máx. 240 KB) y se usa en el login, la barra superior y el ícono de la pestaña. Se puede quitar en cualquier momento.
- **Fondo del inicio de sesión:** imagen propia o la imagen por defecto, con control de opacidad (0–100 %). La imagen se optimiza en el navegador a 1600 px (máx. 550 KB) o se puede dejar sin imagen.
- **Textos del inicio de sesión:** etiqueta, título, subtítulo, título y texto del formulario. El nombre del gimnasio se toma de *Datos del gimnasio*.
- **Cuentas demo:** casilla para ocultar la cuenta de demostración en el login.
- **Restaurar apariencia:** devuelve tema, color, logo, fondo, textos y cuentas demo a sus valores por defecto.

La apariencia se sirve antes de iniciar sesión mediante el endpoint público `GET /api/apariencia` (solo devuelve las 12 claves visuales, sin datos sensibles) y se cachea en `localStorage` para pintar la interfaz sin parpadeos.

---

## Scripts

| Comando                                | Qué hace                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------ |
| `npm start`                            | Inicia el servidor web en `http://127.0.0.1:3000`                        |
| `npm run dev`                          | Igual, reiniciando al detectar cambios (`node --watch`)                  |
| `npm test`                             | Ejecuta las pruebas automatizadas (utilidades + API)                     |
| `npm run db:test`                      | Comprueba la conexión a la base local y muestra registros por tabla      |
| `node scripts/probar-conexion.js --memoria` | Prueba la conexión con una base temporal en memoria                 |
| `npm run seed:reset -- --confirmar`    | **Borra** la base local y vuelve a sembrar los datos demo                |
| `npm run electron`                     | Abre GYMMATE como aplicación de escritorio (requiere instalar devDependencies) |
| `npm run build` / `npm run build:portable` | Genera el instalador / ejecutable portable de Windows con Electron   |

> En Windows PowerShell, si `npm` está restringido, usa `npm.cmd`.

### Pruebas

```bash
npm test
```

Se ejecutan **34 pruebas** con `node --test`:

- `tests/utils.test.js`: utilidades puras (formatos de número, fechas, teléfonos, plantillas, cálculo de renovación, resultado y variación porcentual, CSV, etc.).
- `tests/api.test.js`: integración real contra el servidor Express con una base SQLite temporal (login solo Administrador, migración de roles, roles, dashboard, socios, planes, pagos, gastos, **análisis financiero** —resumen anual, 12 meses, categorías, comparativo entre años, filtros, rangos, año vacío y parámetros inválidos—, asistencias, recordatorios, usuarios, configuración, apariencia y contraseña, y SPA).

Las pruebas no tocan la base real: usan un archivo temporal que se elimina al terminar.

---

## Aplicación de escritorio (Electron)

La interfaz web puede ejecutarse dentro de una ventana Electron con el servidor embebido:

```bash
npm install          # incluye las dependencias de desarrollo (electron y electron-builder)
npm run electron     # abre la aplicación de escritorio
npm run build:portable   # genera dist/GYMMATE.exe (portable, Windows x64)
```

La capa Electron (`main.js` / `preload.js`) aplica medidas de seguridad: aislamiento de contexto activado, sin integración de Node en la ventana, `sandbox`, instancia única, permisos denegados y navegación restringida al servidor local. Los enlaces de WhatsApp (`wa.me`, `api.whatsapp.com` y `web.whatsapp.com`) se abren en el navegador externo del sistema.

---

## Base de datos y respaldos

- Motor: **SQLite** mediante `node:sqlite` (incluido en Node.js).
- Archivo: `data/gymmate.db` (configurable con `GYMMATE_DB`).
- Tablas: `Roles`, `Usuarios`, `Planes`, `Socios`, `Pagos`, `Gastos`, `Asistencias`, `Recordatorios`, `Notificaciones`, `Configuracion`.
- Las bajas de socios y anulaciones de pagos/gastos son **lógicas**: los registros no se borran y el historial se conserva.
- **Respaldo:** con el servidor detenido, copia el archivo `data/gymmate.db` (junto con `-wal`/`-shm` si existen).
- `data/` y `.env` están en `.gitignore`: tus datos y credenciales locales nunca se suben al repositorio.

---

## Seguridad

- Contraseñas almacenadas con **bcrypt**.
- Sesiones con **JWT** (expiración configurable) y autorización en el servidor: solo cuentas con rol `Administrador`.
- Límite de intentos en el inicio de sesión (40 intentos cada 15 minutos por IP).
- Cabeceras de seguridad: **CSP** (`script-src 'self'`, sin scripts inline), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` y `Permissions-Policy`.
- Consultas SQL parametrizadas y validación de entradas.
- Sanitización de HTML en la interfaz y neutralización de fórmulas al exportar CSV.
- El servidor escucha por defecto solo en `127.0.0.1`. Si lo publicas en una red, hazlo detrás de HTTPS y con contraseñas y `JWT_SECRET` robustos.

---

## Estructura del proyecto

```text
GYMMATE/
├── server.js                  # Servidor Express: API REST, estáticos, seguridad y SPA
├── main.js / preload.js       # Ventana Electron segura (opcional)
├── package.json
├── .env.example               # Configuración de ejemplo (sin credenciales reales)
├── public/
│   ├── index.html             # Interfaz SPA
│   ├── style.css              # Estilos de GYMMATE
│   ├── app.js                 # Lógica de la SPA por vistas y acciones
│   ├── utils.js               # Utilidades puras compartidas servidor/navegador
│   └── assets/                # Fuentes locales e imagen de inicio de sesión
├── src/
│   ├── db.js                  # Esquema SQLite, configuración y datos demo
│   ├── recordatorios.js       # Detección de vencimientos y avisos
│   └── whatsapp.js            # Envío por WhatsApp Cloud API
├── scripts/
│   ├── probar-conexion.js     # Prueba de conexión a la base
│   └── reiniciar-demo.js      # Reinicio de la base con datos demo
├── tests/
│   ├── utils.test.js
│   └── api.test.js
└── docs/
    └── RECICLAJE_COMEDMATE.md # Qué ideas se tomaron de COMEDMATE y qué es nuevo
```

---

## Licencia

ISC. Ver `package.json`.
