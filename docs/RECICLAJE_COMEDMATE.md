# Reciclaje de ideas desde COMEDMATE

GYMMATE es un proyecto **nuevo e independiente**. COMEDMATE se usó únicamente como **referencia de lectura** (su carpeta no se modificó, no se eliminó y no se le agregó ningún archivo). No comparte base de datos, tablas, código ni credenciales con COMEDMATE.

## Qué se tomó como referencia (conceptos y diseño)

| Aspecto | En COMEDMATE | En GYMMATE |
| ------- | ------------ | ---------- |
| Autenticación y roles | Sesión con JWT, contraseñas con bcrypt y roles por sección | Misma idea, reimplementada desde cero para un único rol: Administrador |
| Lenguaje visual | Tipografía Inter y Material Symbols locales, paleta roja/verde sobre fondo claro, pantalla de inicio dividida, modales y avisos tipo toast | Mismo estilo visual, adaptado a la identidad y secciones de un gimnasio |
| Utilidades | `parsearDecimal` y `escHTML` como funciones puras | Reescritas y ampliadas en `public/utils.js` (fechas, teléfonos, plantillas, CSV, renovación) |
| Análisis financiero | Panel de finanzas con totales y comparativas por periodo | Mismo concepto, reimplementado como sección propia de gimnasio con resumen anual, 12 meses, categorías, comparativo entre años, filtros y exportación CSV |
| Endurecimiento de Electron | Ventana aislada, sin integración de Node, permisos restringidos y apertura controlada de enlaces externos | Reimplementado en `main.js` / `preload.js` con lista blanca de enlaces de WhatsApp |
| Recursos gráficos | Fuentes locales (Inter y Material Symbols) e imagen de fondo del inicio de sesión | Copiados a `public/assets/` para uso exclusivo de GYMMATE |

## Qué es completamente nuevo

- **Base de datos propia:** `data/gymmate.db` (SQLite con `node:sqlite`) y un esquema nuevo con tablas `Roles`, `Usuarios`, `Planes`, `Socios`, `Pagos`, `Gastos`, `Asistencias`, `Recordatorios`, `Notificaciones` y `Configuracion`. Nada proviene de la base de COMEDMATE.
- **Dominio de gimnasio:** socios y membresías con vencimientos, planes con duración en días, renovación automática de vigencia, pagos, gastos, asistencia (check-in), bajas lógicas y reactivación.
- **Recordatorios por WhatsApp:** detección de socios por vencer y vencidos, plantillas editables con vista previa, modo manual con enlaces `wa.me`, modo automático opcional con WhatsApp Cloud API, control de pendientes/enviados y resumen dirigido al administrador con notificación en el panel.
- **Servidor y API:** `server.js` con Express 5, API REST completa, autorización en cada ruta (solo Administrador), límite de intentos de inicio de sesión, cabeceras de seguridad y CSP estricta sin scripts inline.
- **Interfaz:** SPA en JavaScript sin framework (`public/index.html`, `style.css`, `app.js`) con inicio, socios, planes, asistencia, pagos, gastos, **análisis financiero** (tarjetas anuales, comparativa de 12 meses y de todos los años, gastos por categoría y movimientos con CSV), recordatorios, usuarios y configuración, además de apariencia personalizable (tema claro/oscuro/automático, paletas con contraste automático, logo, fondo y textos del login).
- **Pruebas y scripts:** suite de 34 pruebas automatizadas, comprobación de conexión a la base y reinicio de datos demo.
- **Aplicación de escritorio:** ejecutable portable de Windows mediante Electron.

## Verificación

- La carpeta de COMEDMATE no recibió cambios por parte de este proyecto.
- GYMMATE no lee ni escribe archivos de COMEDMATE en tiempo de ejecución.
- Los únicos recursos compartidos son fuentes de uso libre y una imagen copiada como activo estático dentro de `GYMMATE/public/assets/`.
