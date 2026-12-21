// ============================================================
// GYMMATE - Backend Express + API REST
// Sistema de gestion para gimnasios: socios, membresias, pagos,
// asistencia y recordatorios de vencimiento por WhatsApp.
// ============================================================
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { rateLimit } = require('express-rate-limit');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const GymUtils = require('./public/utils');
const { abrirBaseDeDatos, leerConfig, guardarConfig, CONFIG_POR_DEFECTO, CATEGORIAS_GASTO } = require('./src/db');
const { revisarVencimientos, mensajeParaSocio, resumenParaAdmin, iniciarRecordatorios } = require('./src/recordatorios');
const { whatsappCloudConfigurado, enviarWhatsAppCloud } = require('./src/whatsapp');

const VERSION = '0.1.0';
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const FRONTEND_DIR = path.join(__dirname, 'public');
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '8h';

const METODOS_PAGO = ['Efectivo', 'Tarjeta', 'Transferencia'];
const CONCEPTOS_PAGO = ['Membresía', 'Inscripción', 'Producto', 'Otro'];
const ESTADOS_USUARIO = ['Activo', 'Inactivo'];

let JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
    JWT_SECRET = crypto.randomBytes(48).toString('hex');
    console.warn('[GYMMATE] JWT_SECRET no está definido en .env: se generó uno temporal para esta sesión.');
}

const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

// ============================================================
// Utilidades del servidor
// ============================================================
function limpiarTexto(valor, maximo = 300) {
    if (valor === null || valor === undefined) return '';
    return String(valor).trim().slice(0, maximo);
}

function aEntero(valor) {
    const n = Number(valor);
    return Number.isInteger(n) && n > 0 ? n : null;
}

function esEmailValido(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// Claves de apariencia que el login necesita antes de autenticar (sin datos sensibles).
const APARIENCIA_PUBLICA = [
    'NombreGym', 'Tema', 'ColorPrincipal', 'Logo', 'LoginFondo', 'LoginFondoOpacidad',
    'LoginEtiqueta', 'LoginTitulo', 'LoginSubtitulo', 'LoginFormTitulo', 'LoginFormTexto', 'MostrarDemo'
];
const MAX_LOGO_BYTES = 240 * 1024;
const MAX_FONDO_BYTES = 560 * 1024;
const TIPOS_IMAGEN = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };

function esDataUrlImagen(valor, maxBytes) {
    if (typeof valor !== 'string') return false;
    const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(valor);
    if (!m) return false;
    const limpio = m[2].replace(/\s+/g, '');
    if (!limpio || limpio.length % 4 !== 0) return false;
    if (Math.floor(limpio.length / 4) * 3 > maxBytes + 4) return false;
    let buf;
    try { buf = Buffer.from(limpio, 'base64'); } catch (e) { return false; }
    if (!buf || buf.length < 12 || buf.length > maxBytes) return false;
    const tipo = Object.keys(TIPOS_IMAGEN).find(k => TIPOS_IMAGEN[k] === m[1]);
    if (tipo === 'png') return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47;
    if (tipo === 'jpeg') return buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF;
    if (tipo === 'webp') return buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
    return false;
}

function datosApariencia(cfg) {
    const salida = {};
    for (const clave of APARIENCIA_PUBLICA) {
        const valor = cfg && cfg[clave] !== undefined && cfg[clave] !== null
            ? cfg[clave]
            : (CONFIG_POR_DEFECTO[clave] !== undefined ? CONFIG_POR_DEFECTO[clave] : '');
        salida[clave] = String(valor);
    }
    return salida;
}

function fallo(res, codigo, mensaje) {
    return res.status(codigo).json({ success: false, message: mensaje });
}

function error500(res, err, contexto) {
    console.error(`[GYMMATE] ${contexto}:`, err && err.message ? err.message : err);
    return res.status(500).json({ success: false, message: 'Error interno del servidor.' });
}

function firmarToken(usuario) {
    return jwt.sign({ sub: Number(usuario.Id) }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

function requiereRol(...roles) {
    const permitidos = roles.map(r => String(r).toLowerCase());
    return (req, res, next) => {
        const rol = String((req.user && req.user.rol) || '').toLowerCase();
        if (!permitidos.includes(rol)) {
            return fallo(res, 403, 'No tienes permisos para esta operación.');
        }
        return next();
    };
}

function crearAutenticacion(db) {
    return (req, res, next) => {
        const encabezado = req.headers.authorization || '';
        const token = encabezado.startsWith('Bearer ') ? encabezado.slice(7).trim() : '';
        if (!token) return fallo(res, 401, 'No autenticado.');

        try {
            const payload = jwt.verify(token, JWT_SECRET);
            const u = db.prepare(`
                SELECT u.Id, u.NombreCompleto, u.Usuario, u.Email, u.Estado, r.Nombre AS Rol
                FROM Usuarios u
                INNER JOIN Roles r ON r.Id = u.IdRol
                WHERE u.Id = ?
            `).get(payload.sub);

            if (!u) return fallo(res, 401, 'Sesión inválida.');
            if (String(u.Estado).toLowerCase() !== 'activo') return fallo(res, 403, 'La cuenta está desactivada.');
            if (String(u.Rol).toLowerCase() !== 'administrador') {
                return fallo(res, 403, 'GYMMATE está disponible únicamente para el Administrador.');
            }

            req.user = {
                id: Number(u.Id),
                nombre: u.NombreCompleto,
                usuario: u.Usuario,
                rol: u.Rol,
                email: u.Email || ''
            };
            return next();
        } catch (err) {
            return fallo(res, 401, 'Sesión inválida o expirada.');
        }
    };
}

// ============================================================
// Consultas y decoracion de socios
// ============================================================
const SQL_SOCIO = `
    SELECT s.*, p.Nombre AS PlanNombre, p.Precio AS PlanPrecio, p.DuracionDias AS PlanDuracion
    FROM Socios s
    LEFT JOIN Planes p ON p.Id = s.IdPlan
`;

function decorarSocio(fila, cfg, hoy) {
    const fechaHoy = hoy || GymUtils.hoyISO();
    const est = GymUtils.estadoMembresia(fila, fechaHoy, Number(cfg.DiasAviso || 0));
    return Object.assign({}, fila, {
        Activo: Number(fila.Activo),
        EstadoMembresia: est.estado,
        ClaveEstado: est.clave,
        DiasRestantes: est.diasRestantes
    });
}

function obtenerSocioDecorado(db, id, cfg, hoy) {
    const fila = db.prepare(SQL_SOCIO + ' WHERE s.Id = ?').get(id);
    return fila ? decorarSocio(fila, cfg, hoy) : null;
}

// ============================================================
// Creacion del servidor
// ============================================================
function crearServidor(dbExterna) {
    const db = dbExterna || obtenerBaseDatos();
    const app = express();

    app.disable('x-powered-by');
    app.use(express.json({ limit: '1mb' }));
    app.use((req, res, next) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-Frame-Options', 'DENY');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
        res.setHeader('Content-Security-Policy', CSP);
        next();
    });

    // Servir UNICAMENTE la carpeta public.
    app.use(express.static(FRONTEND_DIR, { dotfiles: 'deny', index: 'index.html' }));

    app.get('/api/health', (req, res) => {
        res.json({
            success: true,
            status: 'ok',
            app: 'GYMMATE',
            version: VERSION,
            baseDatos: 'sqlite',
            whatsappCloud: whatsappCloudConfigurado()
        });
    });

    // Las respuestas de negocio nunca se sirven desde cache.
    app.use('/api', (req, res, next) => {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        next();
    });

    // Apariencia publica: permite pintar el inicio de sesion antes de autenticar.
    app.get('/api/apariencia', (req, res) => {
        try {
            res.json({ success: true, data: datosApariencia(leerConfig(db)) });
        } catch (err) {
            return error500(res, err, 'GET /api/apariencia');
        }
    });

    const loginLimiter = rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 40,
        standardHeaders: true,
        legacyHeaders: false,
        message: { success: false, message: 'Demasiados intentos de inicio de sesión. Intenta más tarde.' }
    });

    // ==================== LOGIN ====================
    app.post('/api/login', loginLimiter, async (req, res) => {
        const usuario = limpiarTexto(req.body && req.body.usuario, 120);
        const contrasena = String((req.body && req.body.contrasena) || '');

        if (!usuario || !contrasena) {
            return fallo(res, 400, 'Usuario y contraseña son obligatorios.');
        }

        try {
            const u = db.prepare(`
                SELECT u.Id, u.NombreCompleto, u.Usuario, u.Email, u.Contrasena, u.Estado, r.Nombre AS Rol
                FROM Usuarios u
                INNER JOIN Roles r ON r.Id = u.IdRol
                WHERE u.Usuario = ? COLLATE NOCASE
                   OR (u.Email IS NOT NULL AND u.Email = ? COLLATE NOCASE)
                LIMIT 1
            `).get(usuario, usuario);

            if (!u) return fallo(res, 401, 'Usuario o contraseña incorrectos.');
            if (String(u.Estado).toLowerCase() !== 'activo') {
                return fallo(res, 403, 'Tu cuenta está desactivada. Contacta al administrador.');
            }

            const valida = await bcrypt.compare(contrasena, String(u.Contrasena || ''));
            if (!valida) return fallo(res, 401, 'Usuario o contraseña incorrectos.');

            // GYMMATE es un sistema de uso exclusivo del Administrador.
            if (String(u.Rol).toLowerCase() !== 'administrador') {
                return fallo(res, 403, 'GYMMATE está disponible únicamente para el Administrador.');
            }

            db.prepare("UPDATE Usuarios SET UltimoAcceso = datetime('now', 'localtime') WHERE Id = ?").run(u.Id);

            return res.json({
                success: true,
                token: firmarToken(u),
                usuario: u.NombreCompleto,
                rol: u.Rol,
                id: Number(u.Id),
                email: u.Email || ''
            });
        } catch (err) {
            return error500(res, err, 'POST /api/login');
        }
    });

    // A partir de aqui TODAS las rutas /api requieren token valido.
    app.use('/api', crearAutenticacion(db));

    app.get('/api/auth/me', (req, res) => {
        res.json({
            success: true,
            usuario: req.user.nombre,
            rol: req.user.rol,
            id: req.user.id,
            email: req.user.email
        });
    });

    app.put('/api/auth/password', async (req, res) => {
        try {
            const actual = String((req.body && req.body.actual) || '');
            const nueva = String((req.body && req.body.nueva) || '');
            if (!actual || !nueva) return fallo(res, 400, 'Debes ingresar tu contraseña actual y la nueva.');
            if (nueva.length < 6) return fallo(res, 400, 'La nueva contraseña debe tener al menos 6 caracteres.');

            const fila = db.prepare('SELECT Contrasena FROM Usuarios WHERE Id = ?').get(req.user.id);
            const coincide = fila ? await bcrypt.compare(actual, String(fila.Contrasena || '')) : false;
            if (!coincide) return fallo(res, 400, 'La contraseña actual no es correcta.');

            const hash = await bcrypt.hash(nueva, 10);
            db.prepare('UPDATE Usuarios SET Contrasena = ? WHERE Id = ?').run(hash, req.user.id);
            return res.json({ success: true, message: 'Contraseña actualizada correctamente.' });
        } catch (err) {
            return error500(res, err, 'PUT /api/auth/password');
        }
    });

    // ==================== PANEL DE INICIO ====================
    app.get('/api/dashboard', (req, res) => {
        try {
            const cfg = leerConfig(db);
            const hoy = GymUtils.hoyISO();
            const socios = db.prepare(SQL_SOCIO + ' ORDER BY s.Nombre COLLATE NOCASE ASC').all()
                .map(s => decorarSocio(s, cfg, hoy));

            const conteo = { total: socios.length, vigentes: 0, activos: 0, porVencer: 0, vencidos: 0, inactivos: 0 };
            for (const s of socios) {
                if (s.ClaveEstado === 'activo') { conteo.activos++; conteo.vigentes++; }
                else if (s.ClaveEstado === 'por_vencer') { conteo.porVencer++; conteo.vigentes++; }
                else if (s.ClaveEstado === 'vencido') conteo.vencidos++;
                else conteo.inactivos++;
            }

            const inicioMes = hoy.slice(0, 8) + '01';
            const finMes = hoy.slice(0, 8) + '31';
            const sumaPagos = (desde, hasta) => Number(db.prepare(
                'SELECT COALESCE(SUM(Monto), 0) AS total FROM Pagos WHERE Anulado = 0 AND FechaPago >= ? AND FechaPago <= ?'
            ).get(desde, hasta).total) || 0;
            const sumaGastos = (desde, hasta) => Number(db.prepare(
                'SELECT COALESCE(SUM(Monto), 0) AS total FROM Gastos WHERE Anulado = 0 AND Fecha >= ? AND Fecha <= ?'
            ).get(desde, hasta).total) || 0;

            const ingresosHoy = GymUtils.redondear2(sumaPagos(hoy, hoy));
            const ingresosMes = GymUtils.redondear2(sumaPagos(inicioMes, finMes));
            const gastosMes = GymUtils.redondear2(sumaGastos(inicioMes, finMes));
            const sociosNuevosMes = Number(db.prepare(
                'SELECT COUNT(*) AS n FROM Socios WHERE FechaInscripcion >= ? AND FechaInscripcion <= ?'
            ).get(inicioMes, finMes).n) || 0;
            const asistenciasHoy = Number(db.prepare(
                'SELECT COUNT(*) AS n FROM Asistencias WHERE Fecha = ?'
            ).get(hoy).n) || 0;

            // Serie de los ultimos 6 meses para el grafico ingresos vs gastos
            const ahora = new Date();
            const serie = [];
            for (let atras = 5; atras >= 0; atras--) {
                const d = new Date(ahora.getFullYear(), ahora.getMonth() - atras, 1);
                const anio = d.getFullYear();
                const mes = d.getMonth() + 1;
                const periodo = `${anio}-${String(mes).padStart(2, '0')}`;
                const ingresos = Number(db.prepare(
                    "SELECT COALESCE(SUM(Monto), 0) AS total FROM Pagos WHERE Anulado = 0 AND substr(FechaPago, 1, 7) = ?"
                ).get(periodo).total) || 0;
                const gastos = Number(db.prepare(
                    "SELECT COALESCE(SUM(Monto), 0) AS total FROM Gastos WHERE Anulado = 0 AND substr(Fecha, 1, 7) = ?"
                ).get(periodo).total) || 0;
                serie.push({
                    periodo,
                    etiqueta: GymUtils.nombreMesCorto(anio, mes),
                    ingresos: GymUtils.redondear2(ingresos),
                    gastos: GymUtils.redondear2(gastos)
                });
            }

            const porVencer = socios
                .filter(s => s.ClaveEstado === 'por_vencer')
                .sort((a, b) => (a.DiasRestantes ?? 0) - (b.DiasRestantes ?? 0));
            const vencidos = socios
                .filter(s => s.ClaveEstado === 'vencido')
                .sort((a, b) => (b.DiasRestantes ?? 0) - (a.DiasRestantes ?? 0));

            const ultimosPagos = db.prepare(`
                SELECT pg.Id, pg.FechaPago, pg.Monto, pg.Concepto, pg.Metodo,
                       s.Nombre AS SocioNombre, p.Nombre AS PlanNombre
                FROM Pagos pg
                JOIN Socios s ON s.Id = pg.IdSocio
                LEFT JOIN Planes p ON p.Id = pg.IdPlan
                WHERE pg.Anulado = 0
                ORDER BY pg.FechaPago DESC, pg.Id DESC
                LIMIT 5
            `).all();

            const planes = db.prepare(`
                SELECT p.*, (SELECT COUNT(*) FROM Socios s WHERE s.IdPlan = p.Id AND s.Activo = 1) AS SociosActivos
                FROM Planes p
                ORDER BY p.Activo DESC, p.Precio ASC
            `).all();

            const recordatoriosPendientes = Number(db.prepare(
                "SELECT COUNT(*) AS n FROM Recordatorios WHERE Estado = 'Pendiente'"
            ).get().n) || 0;

            res.json({
                success: true,
                data: {
                    fecha: hoy,
                    gym: cfg.NombreGym,
                    conteo,
                    finanzas: {
                        ingresosHoy,
                        ingresosMes,
                        gastosMes,
                        gananciaMes: GymUtils.redondear2(ingresosMes - gastosMes),
                        sociosNuevosMes
                    },
                    asistenciasHoy,
                    porVencer,
                    vencidosRecientes: vencidos.slice(0, 6),
                    ultimosPagos,
                    serie,
                    planes,
                    recordatoriosPendientes
                }
            });
        } catch (err) {
            return error500(res, err, 'GET /api/dashboard');
        }
    });

    // ==================== SOCIOS ====================
    app.get('/api/socios', (req, res) => {
        try {
            const cfg = leerConfig(db);
            const hoy = GymUtils.hoyISO();
            const estado = String(req.query.estado || 'todos').toLowerCase();
            const buscar = GymUtils.normalizarTexto(req.query.buscar || '');

            const todos = db.prepare(SQL_SOCIO + ' ORDER BY s.Nombre COLLATE NOCASE ASC').all()
                .map(s => decorarSocio(s, cfg, hoy));

            const conteo = { total: todos.length, vigentes: 0, activos: 0, porVencer: 0, vencidos: 0, inactivos: 0 };
            for (const s of todos) {
                if (s.ClaveEstado === 'activo') { conteo.activos++; conteo.vigentes++; }
                else if (s.ClaveEstado === 'por_vencer') { conteo.porVencer++; conteo.vigentes++; }
                else if (s.ClaveEstado === 'vencido') conteo.vencidos++;
                else conteo.inactivos++;
            }

            let filas = todos;
            if (estado === 'vigente') filas = filas.filter(s => s.ClaveEstado === 'activo' || s.ClaveEstado === 'por_vencer');
            else if (['activo', 'por_vencer', 'vencido', 'inactivo'].includes(estado)) filas = filas.filter(s => s.ClaveEstado === estado);

            if (buscar) {
                filas = filas.filter(s => GymUtils.normalizarTexto(
                    [s.Nombre, s.Telefono, s.Email, s.DUI, s.PlanNombre].filter(Boolean).join(' ')
                ).includes(buscar));
            }

            res.json({ success: true, data: filas, total: filas.length, conteo, fecha: hoy });
        } catch (err) {
            return error500(res, err, 'GET /api/socios');
        }
    });

    app.post('/api/socios', requiereRol('Administrador'), (req, res) => {
        try {
            const b = req.body || {};
            const cfg = leerConfig(db);
            const hoy = GymUtils.hoyISO();

            const nombre = limpiarTexto(b.Nombre, 200);
            if (!nombre) return fallo(res, 400, 'El nombre del socio es obligatorio.');

            const email = limpiarTexto(b.Email, 120);
            if (email && !esEmailValido(email)) return fallo(res, 400, 'El correo electrónico no es válido.');

            const idPlan = b.IdPlan ? aEntero(b.IdPlan) : null;
            if (b.IdPlan && !idPlan) return fallo(res, 400, 'El plan seleccionado no es válido.');
            let plan = null;
            if (idPlan) {
                plan = db.prepare('SELECT * FROM Planes WHERE Id = ?').get(idPlan);
                if (!plan) return fallo(res, 400, 'El plan seleccionado no existe.');
            }

            let fechaInscripcion = hoy;
            if (b.FechaInscripcion) {
                fechaInscripcion = GymUtils.normalizarFechaISO(b.FechaInscripcion);
                if (!fechaInscripcion) return fallo(res, 400, 'La fecha de inscripción no es válida.');
            }

            let vencimiento = '';
            if (b.FechaVencimiento) {
                vencimiento = GymUtils.normalizarFechaISO(b.FechaVencimiento);
                if (!vencimiento) return fallo(res, 400, 'La fecha de vencimiento no es válida.');
            }

            let fechaNacimiento = null;
            if (b.FechaNacimiento) {
                fechaNacimiento = GymUtils.normalizarFechaISO(b.FechaNacimiento);
                if (!fechaNacimiento) return fallo(res, 400, 'La fecha de nacimiento no es válida.');
            }

            // Pago inicial opcional (membresia)
            let datosPago = null;
            if (b.Pago && typeof b.Pago === 'object') {
                if (!plan) return fallo(res, 400, 'Selecciona un plan para registrar el pago de la membresía.');
                const monto = typeof b.Pago.Monto === 'number' ? b.Pago.Monto : GymUtils.parsearDecimal(b.Pago.Monto);
                if (!Number.isFinite(monto) || monto < 0) return fallo(res, 400, 'El monto del pago no es válido.');
                let fechaPago = hoy;
                if (b.Pago.FechaPago) {
                    fechaPago = GymUtils.normalizarFechaISO(b.Pago.FechaPago);
                    if (!fechaPago) return fallo(res, 400, 'La fecha de pago no es válida.');
                }
                const nuevoVencimiento = GymUtils.sumarDias(fechaPago, Number(plan.DuracionDias));
                vencimiento = nuevoVencimiento;
                datosPago = {
                    Monto: GymUtils.redondear2(monto),
                    Metodo: METODOS_PAGO.includes(b.Pago.Metodo) ? b.Pago.Metodo : 'Efectivo',
                    FechaPago: fechaPago,
                    PeriodoDesde: fechaPago,
                    PeriodoHasta: nuevoVencimiento
                };
            } else if (plan && !vencimiento) {
                vencimiento = GymUtils.sumarDias(hoy, Number(plan.DuracionDias));
            }

            db.exec('BEGIN');
            let idNuevo;
            try {
                const info = db.prepare(`
                    INSERT INTO Socios (Nombre, DUI, Telefono, Email, Direccion, FechaNacimiento,
                        ContactoEmergencia, TelefonoEmergencia, Notas, IdPlan, FechaInscripcion,
                        FechaVencimiento, Activo)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
                `).run(
                    nombre,
                    limpiarTexto(b.DUI, 20) || null,
                    limpiarTexto(b.Telefono, 30) || null,
                    email || null,
                    limpiarTexto(b.Direccion, 300) || null,
                    fechaNacimiento,
                    limpiarTexto(b.ContactoEmergencia, 200) || null,
                    limpiarTexto(b.TelefonoEmergencia, 30) || null,
                    limpiarTexto(b.Notas, 500) || null,
                    idPlan,
                    fechaInscripcion,
                    vencimiento || null
                );
                idNuevo = Number(info.lastInsertRowid);

                if (datosPago) {
                    db.prepare(`
                        INSERT INTO Pagos (IdSocio, IdPlan, Concepto, Monto, Metodo, FechaPago,
                            PeriodoDesde, PeriodoHasta, Notas, IdUsuario)
                        VALUES (?, ?, 'Membresía', ?, ?, ?, ?, ?, ?, ?)
                    `).run(
                        idNuevo, idPlan, datosPago.Monto, datosPago.Metodo, datosPago.FechaPago,
                        datosPago.PeriodoDesde, datosPago.PeriodoHasta, 'Pago inicial', req.user.id
                    );
                }
                db.exec('COMMIT');
            } catch (err) {
                try { db.exec('ROLLBACK'); } catch (e) { /* transaccion ya cerrada */ }
                throw err;
            }

            const socio = obtenerSocioDecorado(db, idNuevo, cfg, hoy);
            return res.status(201).json({
                success: true,
                data: socio,
                message: datosPago
                    ? `Socio registrado. Membresía pagada hasta el ${GymUtils.formatearFecha(vencimiento)}.`
                    : 'Socio registrado correctamente.'
            });
        } catch (err) {
            return error500(res, err, 'POST /api/socios');
        }
    });

    app.get('/api/socios/:id/enlace-whatsapp', requiereRol('Administrador'), (req, res) => {
        try {
            const id = aEntero(req.params.id);
            const cfg = leerConfig(db);
            const hoy = GymUtils.hoyISO();
            const fila = id ? db.prepare(SQL_SOCIO + ' WHERE s.Id = ?').get(id) : null;
            if (!fila) return fallo(res, 404, 'Socio no encontrado.');
            if (!fila.Telefono) return fallo(res, 400, 'El socio no tiene teléfono registrado.');

            const tipo = String(req.query.tipo || '').toLowerCase() === 'vencido' ? 'Vencido' : 'Por vencer';
            const mensaje = mensajeParaSocio(fila, tipo, cfg, hoy);
            const url = GymUtils.enlaceWhatsApp(fila.Telefono, mensaje, cfg.CodigoPais);
            if (!url) return fallo(res, 400, 'El teléfono del socio no es válido. Revisa el número e incluye el código de país.');

            return res.json({ success: true, url, mensaje, telefono: fila.Telefono });
        } catch (err) {
            return error500(res, err, 'GET /api/socios/:id/enlace-whatsapp');
        }
    });

    app.get('/api/socios/:id', (req, res) => {
        try {
            const id = aEntero(req.params.id);
            if (!id) return fallo(res, 404, 'Socio no encontrado.');
            const cfg = leerConfig(db);
            const socio = obtenerSocioDecorado(db, id, cfg);
            if (!socio) return fallo(res, 404, 'Socio no encontrado.');

            const pagos = db.prepare(`
                SELECT pg.*, p.Nombre AS PlanNombre, u.NombreCompleto AS UsuarioNombre
                FROM Pagos pg
                LEFT JOIN Planes p ON p.Id = pg.IdPlan
                LEFT JOIN Usuarios u ON u.Id = pg.IdUsuario
                WHERE pg.IdSocio = ?
                ORDER BY pg.FechaPago DESC, pg.Id DESC
            `).all(id);
            const asistencias = db.prepare(
                'SELECT * FROM Asistencias WHERE IdSocio = ? ORDER BY Fecha DESC, Hora DESC LIMIT 15'
            ).all(id);
            const recordatorios = db.prepare(
                'SELECT * FROM Recordatorios WHERE IdSocio = ? ORDER BY Id DESC LIMIT 10'
            ).all(id);

            return res.json({ success: true, data: { socio, pagos, asistencias, recordatorios } });
        } catch (err) {
            return error500(res, err, 'GET /api/socios/:id');
        }
    });

    app.put('/api/socios/:id', requiereRol('Administrador'), (req, res) => {
        try {
            const id = aEntero(req.params.id);
            const actual = id ? db.prepare('SELECT * FROM Socios WHERE Id = ?').get(id) : null;
            if (!actual) return fallo(res, 404, 'Socio no encontrado.');

            const b = req.body || {};
            const cfg = leerConfig(db);
            const hoy = GymUtils.hoyISO();

            const nombre = b.Nombre !== undefined ? limpiarTexto(b.Nombre, 200) : actual.Nombre;
            if (!nombre) return fallo(res, 400, 'El nombre del socio es obligatorio.');

            const email = b.Email !== undefined ? limpiarTexto(b.Email, 120) : (actual.Email || '');
            if (email && !esEmailValido(email)) return fallo(res, 400, 'El correo electrónico no es válido.');

            let idPlan = actual.IdPlan !== null && actual.IdPlan !== undefined ? Number(actual.IdPlan) : null;
            if (b.IdPlan !== undefined) {
                if (b.IdPlan === null || b.IdPlan === '' || b.IdPlan === 0) idPlan = null;
                else {
                    idPlan = aEntero(b.IdPlan);
                    if (!idPlan) return fallo(res, 400, 'El plan seleccionado no es válido.');
                    if (!db.prepare('SELECT Id FROM Planes WHERE Id = ?').get(idPlan)) {
                        return fallo(res, 400, 'El plan seleccionado no existe.');
                    }
                }
            }

            let vencimiento = actual.FechaVencimiento || null;
            if (b.FechaVencimiento !== undefined) {
                if (b.FechaVencimiento === null || b.FechaVencimiento === '') vencimiento = null;
                else {
                    vencimiento = GymUtils.normalizarFechaISO(b.FechaVencimiento);
                    if (!vencimiento) return fallo(res, 400, 'La fecha de vencimiento no es válida.');
                }
            }

            let fechaInscripcion = actual.FechaInscripcion;
            if (b.FechaInscripcion) {
                fechaInscripcion = GymUtils.normalizarFechaISO(b.FechaInscripcion);
                if (!fechaInscripcion) return fallo(res, 400, 'La fecha de inscripción no es válida.');
            }

            let fechaNacimiento = actual.FechaNacimiento || null;
            if (b.FechaNacimiento !== undefined) {
                if (b.FechaNacimiento === null || b.FechaNacimiento === '') fechaNacimiento = null;
                else {
                    fechaNacimiento = GymUtils.normalizarFechaISO(b.FechaNacimiento);
                    if (!fechaNacimiento) return fallo(res, 400, 'La fecha de nacimiento no es válida.');
                }
            }

            let activo = Number(actual.Activo) === 1 ? 1 : 0;
            if (b.Activo !== undefined) activo = (b.Activo === true || Number(b.Activo) === 1) ? 1 : 0;

            const campo = (clave, maximo) => b[clave] !== undefined ? (limpiarTexto(b[clave], maximo) || null) : (actual[clave] || null);

            db.exec('BEGIN');
            try {
                db.prepare(`
                    UPDATE Socios SET
                        Nombre = ?, DUI = ?, Telefono = ?, Email = ?, Direccion = ?, FechaNacimiento = ?,
                        ContactoEmergencia = ?, TelefonoEmergencia = ?, Notas = ?, IdPlan = ?,
                        FechaInscripcion = ?, FechaVencimiento = ?, Activo = ?,
                        ActualizadoEn = datetime('now', 'localtime')
                    WHERE Id = ?
                `).run(
                    nombre,
                    campo('DUI', 20),
                    campo('Telefono', 30),
                    email || null,
                    campo('Direccion', 300),
                    fechaNacimiento,
                    campo('ContactoEmergencia', 200),
                    campo('TelefonoEmergencia', 30),
                    campo('Notas', 500),
                    idPlan,
                    fechaInscripcion,
                    vencimiento,
                    activo,
                    id
                );
                if (activo === 0) {
                    db.prepare("DELETE FROM Recordatorios WHERE IdSocio = ? AND Estado = 'Pendiente'").run(id);
                }
                db.exec('COMMIT');
            } catch (err) {
                try { db.exec('ROLLBACK'); } catch (e) { /* transaccion ya cerrada */ }
                throw err;
            }

            return res.json({
                success: true,
                data: obtenerSocioDecorado(db, id, cfg, hoy),
                message: 'Socio actualizado correctamente.'
            });
        } catch (err) {
            return error500(res, err, 'PUT /api/socios/:id');
        }
    });

    // Baja logica: conserva pagos e historial del socio.
    app.delete('/api/socios/:id', requiereRol('Administrador'), (req, res) => {
        try {
            const id = aEntero(req.params.id);
            const socio = id ? db.prepare('SELECT Id, Nombre FROM Socios WHERE Id = ?').get(id) : null;
            if (!socio) return fallo(res, 404, 'Socio no encontrado.');

            db.exec('BEGIN');
            try {
                db.prepare("UPDATE Socios SET Activo = 0, ActualizadoEn = datetime('now', 'localtime') WHERE Id = ?").run(id);
                db.prepare("DELETE FROM Recordatorios WHERE IdSocio = ? AND Estado = 'Pendiente'").run(id);
                db.exec('COMMIT');
            } catch (err) {
                try { db.exec('ROLLBACK'); } catch (e) { /* transaccion ya cerrada */ }
                throw err;
            }
            return res.json({ success: true, message: `${socio.Nombre} fue dado de baja. Su historial se conserva.` });
        } catch (err) {
            return error500(res, err, 'DELETE /api/socios/:id');
        }
    });

    app.post('/api/socios/:id/reactivar', requiereRol('Administrador'), (req, res) => {
        try {
            const id = aEntero(req.params.id);
            const socio = id ? db.prepare('SELECT Id, Nombre FROM Socios WHERE Id = ?').get(id) : null;
            if (!socio) return fallo(res, 404, 'Socio no encontrado.');

            db.prepare("UPDATE Socios SET Activo = 1, ActualizadoEn = datetime('now', 'localtime') WHERE Id = ?").run(id);
            const cfg = leerConfig(db);
            return res.json({
                success: true,
                data: obtenerSocioDecorado(db, id, cfg),
                message: `${socio.Nombre} fue reactivado.`
            });
        } catch (err) {
            return error500(res, err, 'POST /api/socios/:id/reactivar');
        }
    });

    // ==================== PLANES / MEMBRESIAS ====================
    app.get('/api/planes', (req, res) => {
        try {
            const data = db.prepare(`
                SELECT p.*, (SELECT COUNT(*) FROM Socios s WHERE s.IdPlan = p.Id AND s.Activo = 1) AS SociosActivos
                FROM Planes p
                ORDER BY p.Activo DESC, p.Precio ASC
            `).all();
            res.json({ success: true, data });
        } catch (err) {
            return error500(res, err, 'GET /api/planes');
        }
    });

    app.post('/api/planes', requiereRol('Administrador'), (req, res) => {
        try {
            const b = req.body || {};
            const nombre = limpiarTexto(b.Nombre, 80);
            if (!nombre) return fallo(res, 400, 'El nombre del plan es obligatorio.');

            const precio = typeof b.Precio === 'number' ? b.Precio : GymUtils.parsearDecimal(b.Precio);
            if (!Number.isFinite(precio) || precio < 0) return fallo(res, 400, 'El precio del plan no es válido.');

            const duracion = Number(b.DuracionDias);
            if (!Number.isInteger(duracion) || duracion < 1 || duracion > 3650) {
                return fallo(res, 400, 'La duración debe ser un número entero de días (1 a 3650).');
            }
            if (db.prepare('SELECT Id FROM Planes WHERE Nombre = ? COLLATE NOCASE').get(nombre)) {
                return fallo(res, 409, 'Ya existe un plan con ese nombre.');
            }

            const activo = b.Activo === undefined ? 1 : ((b.Activo === true || Number(b.Activo) === 1) ? 1 : 0);
            const info = db.prepare(
                'INSERT INTO Planes (Nombre, Precio, DuracionDias, Descripcion, Activo) VALUES (?, ?, ?, ?, ?)'
            ).run(nombre, GymUtils.redondear2(precio), duracion, limpiarTexto(b.Descripcion, 300) || null, activo);

            const plan = db.prepare('SELECT * FROM Planes WHERE Id = ?').get(Number(info.lastInsertRowid));
            return res.status(201).json({ success: true, data: plan, message: 'Plan creado correctamente.' });
        } catch (err) {
            return error500(res, err, 'POST /api/planes');
        }
    });

    app.put('/api/planes/:id', requiereRol('Administrador'), (req, res) => {
        try {
            const id = aEntero(req.params.id);
            const actual = id ? db.prepare('SELECT * FROM Planes WHERE Id = ?').get(id) : null;
            if (!actual) return fallo(res, 404, 'Plan no encontrado.');

            const b = req.body || {};
            const nombre = b.Nombre !== undefined ? limpiarTexto(b.Nombre, 80) : actual.Nombre;
            if (!nombre) return fallo(res, 400, 'El nombre del plan es obligatorio.');

            const precio = b.Precio !== undefined
                ? (typeof b.Precio === 'number' ? b.Precio : GymUtils.parsearDecimal(b.Precio))
                : Number(actual.Precio);
            if (!Number.isFinite(precio) || precio < 0) return fallo(res, 400, 'El precio del plan no es válido.');

            const duracion = b.DuracionDias !== undefined ? Number(b.DuracionDias) : Number(actual.DuracionDias);
            if (!Number.isInteger(duracion) || duracion < 1 || duracion > 3650) {
                return fallo(res, 400, 'La duración debe ser un número entero de días (1 a 3650).');
            }

            const duplicado = db.prepare('SELECT Id FROM Planes WHERE Nombre = ? COLLATE NOCASE AND Id <> ?').get(nombre, id);
            if (duplicado) return fallo(res, 409, 'Ya existe otro plan con ese nombre.');

            const activo = b.Activo !== undefined ? ((b.Activo === true || Number(b.Activo) === 1) ? 1 : 0) : Number(actual.Activo);
            const descripcion = b.Descripcion !== undefined ? (limpiarTexto(b.Descripcion, 300) || null) : (actual.Descripcion || null);

            db.prepare('UPDATE Planes SET Nombre = ?, Precio = ?, DuracionDias = ?, Descripcion = ?, Activo = ? WHERE Id = ?')
                .run(nombre, GymUtils.redondear2(precio), duracion, descripcion, activo, id);

            return res.json({
                success: true,
                data: db.prepare('SELECT * FROM Planes WHERE Id = ?').get(id),
                message: 'Plan actualizado correctamente.'
            });
        } catch (err) {
            return error500(res, err, 'PUT /api/planes/:id');
        }
    });

    app.delete('/api/planes/:id', requiereRol('Administrador'), (req, res) => {
        try {
            const id = aEntero(req.params.id);
            const plan = id ? db.prepare('SELECT * FROM Planes WHERE Id = ?').get(id) : null;
            if (!plan) return fallo(res, 404, 'Plan no encontrado.');

            const enUso = Number(db.prepare(
                'SELECT (SELECT COUNT(*) FROM Socios WHERE IdPlan = ?) + (SELECT COUNT(*) FROM Pagos WHERE IdPlan = ?) AS n'
            ).get(id, id).n) || 0;
            if (enUso > 0) {
                return fallo(res, 400, 'El plan tiene socios o pagos asociados. Desactívalo en lugar de eliminarlo.');
            }
            db.prepare('DELETE FROM Planes WHERE Id = ?').run(id);
            return res.json({ success: true, message: 'Plan eliminado.' });
        } catch (err) {
            return error500(res, err, 'DELETE /api/planes/:id');
        }
    });

    // ==================== PAGOS ====================
    app.get('/api/pagos', requiereRol('Administrador'), (req, res) => {
        try {
            const desde = req.query.desde ? GymUtils.normalizarFechaISO(req.query.desde) : '';
            const hasta = req.query.hasta ? GymUtils.normalizarFechaISO(req.query.hasta) : '';
            const buscar = GymUtils.normalizarTexto(req.query.buscar || '');

            let sql = `
                SELECT pg.*, s.Nombre AS SocioNombre, s.Telefono AS SocioTelefono,
                       p.Nombre AS PlanNombre, u.NombreCompleto AS UsuarioNombre
                FROM Pagos pg
                JOIN Socios s ON s.Id = pg.IdSocio
                LEFT JOIN Planes p ON p.Id = pg.IdPlan
                LEFT JOIN Usuarios u ON u.Id = pg.IdUsuario
                WHERE 1 = 1
            `;
            const params = [];
            if (desde) { sql += ' AND pg.FechaPago >= ?'; params.push(desde); }
            if (hasta) { sql += ' AND pg.FechaPago <= ?'; params.push(hasta); }
            sql += ' ORDER BY pg.FechaPago DESC, pg.Id DESC LIMIT 500';

            let filas = db.prepare(sql).all(...params);
            if (buscar) {
                filas = filas.filter(f => GymUtils.normalizarTexto(
                    [f.SocioNombre, f.Concepto, f.PlanNombre, f.Metodo, f.Notas, f.Id].filter(Boolean).join(' ')
                ).includes(buscar));
            }

            let total = 0;
            let anulados = 0;
            for (const f of filas) {
                if (Number(f.Anulado) === 1) anulados++;
                else total += Number(f.Monto) || 0;
            }

            res.json({
                success: true,
                data: filas,
                totales: { ingresos: GymUtils.redondear2(total), cantidad: filas.length - anulados, anulados },
                filtros: { desde: desde || null, hasta: hasta || null }
            });
        } catch (err) {
            return error500(res, err, 'GET /api/pagos');
        }
    });

    app.post('/api/pagos', requiereRol('Administrador'), (req, res) => {
        try {
            const b = req.body || {};
            const hoy = GymUtils.hoyISO();
            const cfg = leerConfig(db);

            const idSocio = aEntero(b.IdSocio);
            if (!idSocio) return fallo(res, 400, 'Selecciona el socio.');
            const socio = db.prepare(SQL_SOCIO + ' WHERE s.Id = ?').get(idSocio);
            if (!socio) return fallo(res, 404, 'Socio no encontrado.');

            let fechaPago = hoy;
            if (b.FechaPago) {
                fechaPago = GymUtils.normalizarFechaISO(b.FechaPago);
                if (!fechaPago) return fallo(res, 400, 'La fecha de pago no es válida.');
            }

            const monto = typeof b.Monto === 'number' ? b.Monto : GymUtils.parsearDecimal(b.Monto);
            if (!Number.isFinite(monto) || monto < 0) return fallo(res, 400, 'El monto del pago no es válido.');

            const metodo = METODOS_PAGO.includes(b.Metodo) ? b.Metodo : 'Efectivo';
            const notas = limpiarTexto(b.Notas, 300) || null;
            const renovar = b.Renovar === true || b.Renovar === 1 || b.Renovar === 'true';
            const concepto = CONCEPTOS_PAGO.includes(b.Concepto) ? b.Concepto : (renovar ? 'Membresía' : 'Otro');
            const esMembresia = renovar || concepto === 'Membresía';

            if (esMembresia) {
                let idPlan = b.IdPlan ? aEntero(b.IdPlan) : null;
                if (b.IdPlan && !idPlan) return fallo(res, 400, 'El plan seleccionado no es válido.');
                if (!idPlan && socio.IdPlan) idPlan = Number(socio.IdPlan);
                const plan = idPlan ? db.prepare('SELECT * FROM Planes WHERE Id = ?').get(idPlan) : null;
                if (!plan) return fallo(res, 400, 'Selecciona un plan válido para la membresía.');

                const calc = GymUtils.calcularRenovacion(socio.FechaVencimiento, plan.DuracionDias, fechaPago, hoy);

                db.exec('BEGIN');
                let idPago;
                try {
                    const info = db.prepare(`
                        INSERT INTO Pagos (IdSocio, IdPlan, Concepto, Monto, Metodo, FechaPago,
                            PeriodoDesde, PeriodoHasta, Notas, IdUsuario)
                        VALUES (?, ?, 'Membresía', ?, ?, ?, ?, ?, ?, ?)
                    `).run(
                        idSocio, idPlan, GymUtils.redondear2(monto), metodo, fechaPago,
                        calc.periodoDesde, calc.nuevoVencimiento, notas, req.user.id
                    );
                    idPago = Number(info.lastInsertRowid);
                    db.prepare(`
                        UPDATE Socios SET IdPlan = ?, FechaVencimiento = ?, Activo = 1,
                            ActualizadoEn = datetime('now', 'localtime')
                        WHERE Id = ?
                    `).run(idPlan, calc.nuevoVencimiento, idSocio);
                    db.prepare("DELETE FROM Recordatorios WHERE IdSocio = ? AND Estado = 'Pendiente'").run(idSocio);
                    db.exec('COMMIT');
                } catch (err) {
                    try { db.exec('ROLLBACK'); } catch (e) { /* transaccion ya cerrada */ }
                    throw err;
                }

                const pago = db.prepare(`
                    SELECT pg.*, s.Nombre AS SocioNombre, p.Nombre AS PlanNombre
                    FROM Pagos pg JOIN Socios s ON s.Id = pg.IdSocio LEFT JOIN Planes p ON p.Id = pg.IdPlan
                    WHERE pg.Id = ?
                `).get(idPago);

                return res.status(201).json({
                    success: true,
                    data: { pago, socio: obtenerSocioDecorado(db, idSocio, cfg, hoy) },
                    message: `Pago registrado. Nueva fecha de vencimiento: ${GymUtils.formatearFecha(calc.nuevoVencimiento)}.`
                });
            }

            // Ingreso que no renueva membresia (inscripcion, producto, otro)
            if (!(GymUtils.redondear2(monto) > 0)) return fallo(res, 400, 'El monto debe ser mayor a cero.');
            const info = db.prepare(`
                INSERT INTO Pagos (IdSocio, IdPlan, Concepto, Monto, Metodo, FechaPago, Notas, IdUsuario)
                VALUES (?, NULL, ?, ?, ?, ?, ?, ?)
            `).run(idSocio, concepto, GymUtils.redondear2(monto), metodo, fechaPago, notas, req.user.id);

            const pago = db.prepare(`
                SELECT pg.*, s.Nombre AS SocioNombre, p.Nombre AS PlanNombre
                FROM Pagos pg JOIN Socios s ON s.Id = pg.IdSocio LEFT JOIN Planes p ON p.Id = pg.IdPlan
                WHERE pg.Id = ?
            `).get(Number(info.lastInsertRowid));

            return res.status(201).json({ success: true, data: { pago }, message: 'Pago registrado correctamente.' });
        } catch (err) {
            return error500(res, err, 'POST /api/pagos');
        }
    });

    app.post('/api/pagos/:id/anular', requiereRol('Administrador'), (req, res) => {
        try {
            const id = aEntero(req.params.id);
            const pago = id ? db.prepare('SELECT * FROM Pagos WHERE Id = ?').get(id) : null;
            if (!pago) return fallo(res, 404, 'Pago no encontrado.');
            if (Number(pago.Anulado) === 1) return fallo(res, 400, 'El pago ya estaba anulado.');

            db.prepare('UPDATE Pagos SET Anulado = 1 WHERE Id = ?').run(id);
            return res.json({
                success: true,
                message: 'Pago anulado. Nota: el vencimiento del socio no se modificó automáticamente.'
            });
        } catch (err) {
            return error500(res, err, 'POST /api/pagos/:id/anular');
        }
    });

    // ==================== GASTOS (solo Administrador) ====================
    app.get('/api/gastos', requiereRol('Administrador'), (req, res) => {
        try {
            const desde = req.query.desde ? GymUtils.normalizarFechaISO(req.query.desde) : '';
            const hasta = req.query.hasta ? GymUtils.normalizarFechaISO(req.query.hasta) : '';

            let sql = `
                SELECT g.*, u.NombreCompleto AS UsuarioNombre
                FROM Gastos g LEFT JOIN Usuarios u ON u.Id = g.IdUsuario
                WHERE 1 = 1
            `;
            const params = [];
            if (desde) { sql += ' AND g.Fecha >= ?'; params.push(desde); }
            if (hasta) { sql += ' AND g.Fecha <= ?'; params.push(hasta); }
            sql += ' ORDER BY g.Fecha DESC, g.Id DESC LIMIT 500';

            const filas = db.prepare(sql).all(...params);
            let total = 0;
            for (const f of filas) if (Number(f.Anulado) === 0) total += Number(f.Monto) || 0;

            res.json({
                success: true,
                data: filas,
                totales: { gastos: GymUtils.redondear2(total), cantidad: filas.filter(f => Number(f.Anulado) === 0).length },
                categorias: CATEGORIAS_GASTO
            });
        } catch (err) {
            return error500(res, err, 'GET /api/gastos');
        }
    });

    app.post('/api/gastos', requiereRol('Administrador'), (req, res) => {
        try {
            const b = req.body || {};
            const descripcion = limpiarTexto(b.Descripcion, 200);
            if (!descripcion) return fallo(res, 400, 'La descripción del gasto es obligatoria.');

            const monto = typeof b.Monto === 'number' ? b.Monto : GymUtils.parsearDecimal(b.Monto);
            if (!Number.isFinite(monto) || monto <= 0) return fallo(res, 400, 'El monto del gasto debe ser mayor a cero.');

            let fecha = GymUtils.hoyISO();
            if (b.Fecha) {
                fecha = GymUtils.normalizarFechaISO(b.Fecha);
                if (!fecha) return fallo(res, 400, 'La fecha del gasto no es válida.');
            }
            const categoria = CATEGORIAS_GASTO.includes(b.Categoria) ? b.Categoria : 'Otros';

            const info = db.prepare(
                'INSERT INTO Gastos (Descripcion, Categoria, Monto, Fecha, Notas, IdUsuario) VALUES (?, ?, ?, ?, ?, ?)'
            ).run(descripcion, categoria, GymUtils.redondear2(monto), fecha, limpiarTexto(b.Notas, 300) || null, req.user.id);

            const gasto = db.prepare('SELECT * FROM Gastos WHERE Id = ?').get(Number(info.lastInsertRowid));
            return res.status(201).json({ success: true, data: gasto, message: 'Gasto registrado correctamente.' });
        } catch (err) {
            return error500(res, err, 'POST /api/gastos');
        }
    });

    app.post('/api/gastos/:id/anular', requiereRol('Administrador'), (req, res) => {
        try {
            const id = aEntero(req.params.id);
            const gasto = id ? db.prepare('SELECT * FROM Gastos WHERE Id = ?').get(id) : null;
            if (!gasto) return fallo(res, 404, 'Gasto no encontrado.');
            if (Number(gasto.Anulado) === 1) return fallo(res, 400, 'El gasto ya estaba anulado.');

            db.prepare('UPDATE Gastos SET Anulado = 1 WHERE Id = ?').run(id);
            return res.json({ success: true, message: 'Gasto anulado.' });
        } catch (err) {
            return error500(res, err, 'POST /api/gastos/:id/anular');
        }
    });

    // ==================== ANÁLISIS FINANCIERO ====================
    // Resumen anual (ingresos, gastos, ganancia/pérdida y margen), serie de 12 meses,
    // comparativo entre años, gastos por categoría y movimientos filtrables.
    app.get('/api/finanzas/analisis', requiereRol('Administrador'), (req, res) => {
        try {
            const cfg = leerConfig(db);
            const hoy = GymUtils.hoyISO();
            const anioActual = Number(hoy.slice(0, 4));
            const anioPedido = aEntero(req.query.anio);
            const anio = anioPedido && anioPedido >= 2000 && anioPedido <= 2100 ? anioPedido : anioActual;

            // Totales por año (solo pagos y gastos activos)
            const porAnio = new Map();
            const anioDe = (valor) => {
                const n = Number(valor);
                return Number.isInteger(n) && n >= 1900 && n <= 2200 ? n : null;
            };
            const filaAnio = (a) => {
                if (!porAnio.has(a)) porAnio.set(a, { ingresos: 0, gastos: 0, cantidadIngresos: 0, cantidadGastos: 0 });
                return porAnio.get(a);
            };
            for (const r of db.prepare(
                "SELECT substr(FechaPago, 1, 4) AS anio, COALESCE(SUM(Monto), 0) AS total, COUNT(*) AS cantidad FROM Pagos WHERE Anulado = 0 GROUP BY substr(FechaPago, 1, 4)"
            ).all()) {
                const a = anioDe(r.anio);
                if (!a) continue;
                const reg = filaAnio(a);
                reg.ingresos = GymUtils.redondear2(reg.ingresos + (Number(r.total) || 0));
                reg.cantidadIngresos += Number(r.cantidad) || 0;
            }
            for (const r of db.prepare(
                "SELECT substr(Fecha, 1, 4) AS anio, COALESCE(SUM(Monto), 0) AS total, COUNT(*) AS cantidad FROM Gastos WHERE Anulado = 0 GROUP BY substr(Fecha, 1, 4)"
            ).all()) {
                const a = anioDe(r.anio);
                if (!a) continue;
                const reg = filaAnio(a);
                reg.gastos = GymUtils.redondear2(reg.gastos + (Number(r.total) || 0));
                reg.cantidadGastos += Number(r.cantidad) || 0;
            }

            const aniosSet = new Set(porAnio.keys());
            aniosSet.add(anioActual);
            aniosSet.add(anio);
            const anios = Array.from(aniosSet).sort((x, y) => y - x);

            const comparativo = anios.map(a => {
                const reg = porAnio.get(a) || { ingresos: 0, gastos: 0, cantidadIngresos: 0, cantidadGastos: 0 };
                const calc = GymUtils.calcularResultado(reg.ingresos, reg.gastos);
                return {
                    anio: a,
                    ingresos: calc.ingresos,
                    gastos: calc.gastos,
                    resultado: calc.resultado,
                    margen: calc.margen,
                    esPerdida: calc.esPerdida,
                    cantidadIngresos: reg.cantidadIngresos,
                    cantidadGastos: reg.cantidadGastos
                };
            });
            const porAnioMap = new Map(comparativo.map(c => [c.anio, c]));
            for (const c of comparativo) {
                const previo = porAnioMap.get(c.anio - 1);
                c.variacionIngresos = previo ? GymUtils.variacionPorcentual(c.ingresos, previo.ingresos) : null;
                c.variacionGastos = previo ? GymUtils.variacionPorcentual(c.gastos, previo.gastos) : null;
            }
            const resumen = porAnioMap.get(anio);

            // Serie de los 12 meses del año seleccionado
            const ingMes = new Map();
            for (const r of db.prepare(
                "SELECT substr(FechaPago, 6, 2) AS mes, COALESCE(SUM(Monto), 0) AS total, COUNT(*) AS cantidad FROM Pagos WHERE Anulado = 0 AND substr(FechaPago, 1, 4) = ? GROUP BY substr(FechaPago, 6, 2)"
            ).all(String(anio))) {
                ingMes.set(Number(r.mes), { total: Number(r.total) || 0, cantidad: Number(r.cantidad) || 0 });
            }
            const gasMes = new Map();
            for (const r of db.prepare(
                "SELECT substr(Fecha, 6, 2) AS mes, COALESCE(SUM(Monto), 0) AS total, COUNT(*) AS cantidad FROM Gastos WHERE Anulado = 0 AND substr(Fecha, 1, 4) = ? GROUP BY substr(Fecha, 6, 2)"
            ).all(String(anio))) {
                gasMes.set(Number(r.mes), { total: Number(r.total) || 0, cantidad: Number(r.cantidad) || 0 });
            }
            const mensual = [];
            for (let m = 1; m <= 12; m++) {
                const im = ingMes.get(m) || { total: 0, cantidad: 0 };
                const gm = gasMes.get(m) || { total: 0, cantidad: 0 };
                const calc = GymUtils.calcularResultado(im.total, gm.total);
                mensual.push({
                    mes: m,
                    periodo: `${anio}-${String(m).padStart(2, '0')}`,
                    etiqueta: GymUtils.MESES_CORTOS[m - 1],
                    nombre: GymUtils.nombreMesLargo(m),
                    ingresos: calc.ingresos,
                    gastos: calc.gastos,
                    resultado: calc.resultado,
                    margen: calc.margen,
                    esPerdida: calc.esPerdida,
                    cantidadIngresos: im.cantidad,
                    cantidadGastos: gm.cantidad
                });
            }

            // Gastos del año por categoría
            const categorias = db.prepare(`
                SELECT COALESCE(NULLIF(TRIM(Categoria), ''), 'Otros') AS categoria,
                       COALESCE(SUM(Monto), 0) AS total, COUNT(*) AS cantidad
                FROM Gastos
                WHERE Anulado = 0 AND substr(Fecha, 1, 4) = ?
                GROUP BY COALESCE(NULLIF(TRIM(Categoria), ''), 'Otros')
                ORDER BY total DESC, categoria ASC
            `).all(String(anio)).map(c => {
                const total = GymUtils.redondear2(Number(c.total) || 0);
                return {
                    categoria: String(c.categoria),
                    total,
                    cantidad: Number(c.cantidad) || 0,
                    porcentaje: resumen.gastos > 0 ? GymUtils.redondear2((total / resumen.gastos) * 100) : 0
                };
            });

            // Categorías disponibles para el filtro de movimientos
            const catsSet = new Set(CATEGORIAS_GASTO);
            for (const r of db.prepare(
                "SELECT DISTINCT COALESCE(NULLIF(TRIM(Categoria), ''), 'Otros') AS categoria FROM Gastos ORDER BY 1"
            ).all()) catsSet.add(String(r.categoria));
            const categoriasDisponibles = Array.from(catsSet);

            // Movimientos activos del rango (por defecto, el año seleccionado)
            const anioDesde = `${anio}-01-01`;
            const anioHasta = `${anio}-12-31`;
            const desdePedido = req.query.desde ? GymUtils.normalizarFechaISO(req.query.desde) : '';
            const hastaPedido = req.query.hasta ? GymUtils.normalizarFechaISO(req.query.hasta) : '';
            let desde = desdePedido || anioDesde;
            let hasta = hastaPedido || anioHasta;
            if (desde > hasta) { const tmp = desde; desde = hasta; hasta = tmp; }

            let movimientos = db.prepare(`
                SELECT pg.Id AS Id, 'Ingreso' AS Tipo, 'EN' AS Naturaleza, pg.FechaPago AS Fecha,
                       pg.Monto AS Monto, pg.Concepto AS Descripcion,
                       COALESCE(p.Nombre, '') AS Categoria, pg.Metodo AS Detalle,
                       s.Nombre AS SocioNombre, pg.Notas AS Notas
                FROM Pagos pg
                LEFT JOIN Socios s ON s.Id = pg.IdSocio
                LEFT JOIN Planes p ON p.Id = pg.IdPlan
                WHERE pg.Anulado = 0 AND pg.FechaPago >= ? AND pg.FechaPago <= ?
            `).all(desde, hasta).map(r => Object.assign({}, r, { Monto: GymUtils.redondear2(Number(r.Monto) || 0) }));

            const gastosRango = db.prepare(`
                SELECT g.Id AS Id, 'Gasto' AS Tipo, 'SA' AS Naturaleza, g.Fecha AS Fecha,
                       g.Monto AS Monto, g.Descripcion AS Descripcion,
                       COALESCE(NULLIF(TRIM(g.Categoria), ''), 'Otros') AS Categoria, '' AS Detalle,
                       NULL AS SocioNombre, g.Notas AS Notas
                FROM Gastos g
                WHERE g.Anulado = 0 AND g.Fecha >= ? AND g.Fecha <= ?
            `).all(desde, hasta).map(r => Object.assign({}, r, { Monto: GymUtils.redondear2(Number(r.Monto) || 0) }));
            movimientos = movimientos.concat(gastosRango);

            const tipoFiltro = String(req.query.tipo || 'todos').toLowerCase();
            const tipo = ['ingreso', 'ingresos'].includes(tipoFiltro) ? 'ingreso'
                : ['gasto', 'gastos'].includes(tipoFiltro) ? 'gasto' : 'todos';
            const categoriaFiltro = GymUtils.normalizarTexto(req.query.categoria || '');
            const buscar = GymUtils.normalizarTexto(req.query.buscar || '');
            // Filtrar por categoría de gasto implica mostrar solo gastos, aunque se pida tipo=ingreso.
            const tipoEfectivo = categoriaFiltro && tipo === 'ingreso' ? 'gasto' : tipo;
            if (tipoEfectivo === 'ingreso') {
                movimientos = movimientos.filter(m => m.Tipo === 'Ingreso');
            } else if (tipoEfectivo === 'gasto') {
                movimientos = movimientos.filter(m => m.Tipo === 'Gasto');
            }
            if (categoriaFiltro) {
                movimientos = movimientos.filter(m => GymUtils.normalizarTexto(m.Categoria) === categoriaFiltro);
            }
            if (buscar) {
                movimientos = movimientos.filter(m => GymUtils.normalizarTexto(
                    [m.Descripcion, m.Categoria, m.Detalle, m.SocioNombre, m.Notas, m.Tipo, m.Fecha].join(' ')
                ).includes(buscar));
            }
            movimientos.sort((a, b) => {
                if (a.Fecha !== b.Fecha) return b.Fecha > a.Fecha ? 1 : -1;
                if (a.Tipo !== b.Tipo) return a.Tipo === 'Ingreso' ? -1 : 1;
                return Number(b.Id) - Number(a.Id);
            });

            let totIngresos = 0;
            let totGastos = 0;
            let cantIngresos = 0;
            let cantGastos = 0;
            for (const m of movimientos) {
                if (m.Tipo === 'Ingreso') { totIngresos += m.Monto; cantIngresos++; }
                else { totGastos += m.Monto; cantGastos++; }
            }
            const totalesMovimientos = {
                ingresos: GymUtils.redondear2(totIngresos),
                gastos: GymUtils.redondear2(totGastos),
                resultado: GymUtils.redondear2(totIngresos - totGastos),
                cantidadIngresos: cantIngresos,
                cantidadGastos: cantGastos,
                cantidad: movimientos.length
            };
            const MAX_MOVIMIENTOS = 1000;
            const movimientosTotal = movimientos.length;
            if (movimientos.length > MAX_MOVIMIENTOS) movimientos = movimientos.slice(0, MAX_MOVIMIENTOS);

            res.json({
                success: true,
                data: {
                    fecha: hoy,
                    anio,
                    anioActual,
                    esAnioActual: anio === anioActual,
                    anios,
                    moneda: { simbolo: cfg.SimboloMoneda, codigo: cfg.Moneda },
                    rango: { desde, hasta },
                    filtros: {
                        tipo: tipoEfectivo,
                        categoria: limpiarTexto(req.query.categoria, 60),
                        buscar: limpiarTexto(req.query.buscar, 120)
                    },
                    resumen,
                    mensual,
                    comparativo,
                    categorias,
                    categoriasDisponibles,
                    movimientos,
                    totalesMovimientos,
                    movimientosTotal,
                    movimientosTruncados: movimientosTotal > MAX_MOVIMIENTOS
                }
            });
        } catch (err) {
            return error500(res, err, 'GET /api/finanzas/analisis');
        }
    });

    // ==================== ASISTENCIA / CHECK-IN ====================
    app.get('/api/asistencias', (req, res) => {
        try {
            const cfg = leerConfig(db);
            const hoy = GymUtils.hoyISO();
            const fecha = req.query.fecha ? GymUtils.normalizarFechaISO(req.query.fecha) : hoy;
            if (!fecha) return fallo(res, 400, 'La fecha no es válida.');

            const data = db.prepare(`
                SELECT a.*, s.Nombre AS SocioNombre, s.Telefono AS SocioTelefono,
                       s.FechaVencimiento, p.Nombre AS PlanNombre, u.NombreCompleto AS UsuarioNombre
                FROM Asistencias a
                JOIN Socios s ON s.Id = a.IdSocio
                LEFT JOIN Planes p ON p.Id = s.IdPlan
                LEFT JOIN Usuarios u ON u.Id = a.IdUsuario
                WHERE a.Fecha = ?
                ORDER BY a.Hora DESC, a.Id DESC
            `).all(fecha).map(a => Object.assign({}, a, {
                DiasRestantes: a.FechaVencimiento ? GymUtils.diferenciaDias(hoy, a.FechaVencimiento) : null
            }));

            res.json({ success: true, data, fecha, total: data.length, hoy });
        } catch (err) {
            return error500(res, err, 'GET /api/asistencias');
        }
    });

    app.post('/api/asistencias', requiereRol('Administrador'), (req, res) => {
        try {
            const b = req.body || {};
            const cfg = leerConfig(db);
            const hoy = GymUtils.hoyISO();

            const idSocio = aEntero(b.IdSocio);
            if (!idSocio) return fallo(res, 400, 'Selecciona el socio.');

            let fecha = hoy;
            if (b.Fecha) {
                fecha = GymUtils.normalizarFechaISO(b.Fecha);
                if (!fecha) return fallo(res, 400, 'La fecha no es válida.');
            }
            if (fecha > hoy) return fallo(res, 400, 'No se puede registrar asistencia en una fecha futura.');

            const fila = db.prepare(SQL_SOCIO + ' WHERE s.Id = ?').get(idSocio);
            if (!fila) return fallo(res, 404, 'Socio no encontrado.');
            const socio = decorarSocio(fila, cfg, hoy);

            if (socio.Activo !== 1) return fallo(res, 400, 'El socio está dado de baja.');
            if (socio.ClaveEstado === 'vencido') {
                return fallo(res, 400, `La membresía venció el ${GymUtils.formatearFecha(socio.FechaVencimiento)}. Renueva antes de registrar el ingreso.`);
            }

            const existente = db.prepare('SELECT Id, Hora FROM Asistencias WHERE IdSocio = ? AND Fecha = ?').get(idSocio, fecha);
            if (existente) {
                return fallo(res, 409, `Ya se registró la asistencia de ${socio.Nombre} para el ${GymUtils.formatearFecha(fecha)} a las ${existente.Hora}.`);
            }

            const hora = GymUtils.formatearHora(new Date());
            const info = db.prepare(
                'INSERT INTO Asistencias (IdSocio, Fecha, Hora, Nota, IdUsuario) VALUES (?, ?, ?, ?, ?)'
            ).run(idSocio, fecha, hora, limpiarTexto(b.Nota, 200) || null, req.user.id);

            do {
                // tras el alta, devolver la fila con datos del socio
            } while (false);

            const registro = db.prepare(`
                SELECT a.*, s.Nombre AS SocioNombre, s.Telefono AS SocioTelefono,
                       s.FechaVencimiento, p.Nombre AS PlanNombre
                FROM Asistencias a JOIN Socios s ON s.Id = a.IdSocio LEFT JOIN Planes p ON p.Id = s.IdPlan
                WHERE a.Id = ?
            `).get(Number(info.lastInsertRowid));

            return res.status(201).json({
                success: true,
                data: registro,
                message: `Ingreso registrado: ${socio.Nombre} (${hora}).`
            });
        } catch (err) {
            return error500(res, err, 'POST /api/asistencias');
        }
    });

    app.delete('/api/asistencias/:id', requiereRol('Administrador'), (req, res) => {
        try {
            const id = aEntero(req.params.id);
            const registro = id ? db.prepare('SELECT Id FROM Asistencias WHERE Id = ?').get(id) : null;
            if (!registro) return fallo(res, 404, 'Registro de asistencia no encontrado.');

            db.prepare('DELETE FROM Asistencias WHERE Id = ?').run(id);
            return res.json({ success: true, message: 'Asistencia eliminada.' });
        } catch (err) {
            return error500(res, err, 'DELETE /api/asistencias/:id');
        }
    });

    // ==================== RECORDATORIOS WHATSAPP ====================
    app.get('/api/recordatorios', requiereRol('Administrador'), (req, res) => {
        try {
            const hoy = GymUtils.hoyISO();
            const estado = ['Pendiente', 'Enviado'].includes(req.query.estado) ? req.query.estado : 'Pendiente';
            const data = db.prepare(`
                SELECT r.*, s.Nombre AS SocioNombre, s.Telefono AS SocioTelefono,
                       s.FechaVencimiento, s.IdPlan, p.Nombre AS PlanNombre
                FROM Recordatorios r
                JOIN Socios s ON s.Id = r.IdSocio
                LEFT JOIN Planes p ON p.Id = s.IdPlan
                WHERE r.Estado = ?
                ORDER BY r.Id DESC
                LIMIT 200
            `).all(estado).map(r => Object.assign({}, r, {
                DiasRestantes: r.FechaVencimiento ? GymUtils.diferenciaDias(hoy, r.FechaVencimiento) : null,
                TipoClave: r.Tipo === 'Vencido' ? 'vencido' : 'por_vencer'
            }));

            const conteo = {
                pendientes: Number(db.prepare("SELECT COUNT(*) AS n FROM Recordatorios WHERE Estado = 'Pendiente'").get().n) || 0,
                enviados: Number(db.prepare("SELECT COUNT(*) AS n FROM Recordatorios WHERE Estado = 'Enviado'").get().n) || 0
            };

            res.json({ success: true, data, estado, conteo, fecha: hoy, whatsappCloud: whatsappCloudConfigurado() });
        } catch (err) {
            return error500(res, err, 'GET /api/recordatorios');
        }
    });

    app.post('/api/recordatorios/generar', requiereRol('Administrador'), async (req, res) => {
        try {
            const resultado = await revisarVencimientos(db);
            return res.json({
                success: true,
                data: resultado,
                message: resultado.creados > 0
                    ? `Revisión completada: ${resultado.creados} recordatorio(s) nuevo(s).`
                    : 'Revisión completada: no hay recordatorios nuevos por generar.'
            });
        } catch (err) {
            return error500(res, err, 'POST /api/recordatorios/generar');
        }
    });

    app.get('/api/recordatorios/aviso-admin', requiereRol('Administrador'), (req, res) => {
        try {
            const cfg = leerConfig(db);
            const resumen = resumenParaAdmin(db, cfg, GymUtils.hoyISO());
            if (!resumen.telefono) {
                return fallo(res, 400, 'Configura el WhatsApp del administrador en la sección Configuración.');
            }
            const url = GymUtils.enlaceWhatsApp(resumen.telefono, resumen.mensaje, cfg.CodigoPais);
            if (!url) return fallo(res, 400, 'El número de WhatsApp del administrador no es válido. Revisa la Configuración.');

            return res.json({
                success: true,
                url,
                mensaje: resumen.mensaje,
                telefono: resumen.telefono,
                porVencer: resumen.porVencer.length,
                vencidos: resumen.vencidos.length
            });
        } catch (err) {
            return error500(res, err, 'GET /api/recordatorios/aviso-admin');
        }
    });

    app.post('/api/recordatorios/:id/enviar', requiereRol('Administrador'), async (req, res) => {
        try {
            const id = aEntero(req.params.id);
            const r = id ? db.prepare('SELECT * FROM Recordatorios WHERE Id = ?').get(id) : null;
            if (!r) return fallo(res, 404, 'Recordatorio no encontrado.');
            if (r.Estado === 'Enviado') return fallo(res, 400, 'Este recordatorio ya fue enviado.');
            if (!r.Telefono) return fallo(res, 400, 'El socio no tiene teléfono registrado.');

            const cfg = leerConfig(db);
            const url = GymUtils.enlaceWhatsApp(r.Telefono, r.Mensaje, cfg.CodigoPais);
            if (!url) return fallo(res, 400, 'El teléfono del socio no es válido.');

            if (whatsappCloudConfigurado() && cfg.EnvioAutomatico === '1') {
                const resultado = await enviarWhatsAppCloud(r.Telefono, r.Mensaje, cfg.CodigoPais);
                if (resultado.ok) {
                    db.prepare("UPDATE Recordatorios SET Estado = 'Enviado', FechaEnvio = datetime('now', 'localtime') WHERE Id = ?").run(id);
                    return res.json({ success: true, enviado: true, message: 'Recordatorio enviado por WhatsApp Cloud API.' });
                }
                return res.json({
                    success: true,
                    enviado: false,
                    url,
                    message: `No se pudo enviar automáticamente (${resultado.error}). Abre WhatsApp con el mensaje listo.`
                });
            }

            return res.json({
                success: true,
                enviado: false,
                url,
                message: 'Abre WhatsApp con el mensaje listo y confirma el envío.'
            });
        } catch (err) {
            return error500(res, err, 'POST /api/recordatorios/:id/enviar');
        }
    });

    app.post('/api/recordatorios/:id/marcar-enviado', requiereRol('Administrador'), (req, res) => {
        try {
            const id = aEntero(req.params.id);
            const r = id ? db.prepare('SELECT * FROM Recordatorios WHERE Id = ?').get(id) : null;
            if (!r) return fallo(res, 404, 'Recordatorio no encontrado.');
            if (r.Estado === 'Enviado') return fallo(res, 400, 'Este recordatorio ya fue marcado como enviado.');

            db.prepare("UPDATE Recordatorios SET Estado = 'Enviado', FechaEnvio = COALESCE(FechaEnvio, datetime('now', 'localtime')) WHERE Id = ?").run(id);
            return res.json({ success: true, message: 'Recordatorio marcado como enviado.' });
        } catch (err) {
            return error500(res, err, 'POST /api/recordatorios/:id/marcar-enviado');
        }
    });

    // ==================== NOTIFICACIONES ====================
    app.get('/api/notificaciones', (req, res) => {
        try {
            const data = db.prepare('SELECT * FROM Notificaciones ORDER BY Id DESC LIMIT 20').all();
            const noLeidas = Number(db.prepare('SELECT COUNT(*) AS n FROM Notificaciones WHERE Leida = 0').get().n) || 0;
            res.json({ success: true, data, noLeidas });
        } catch (err) {
            return error500(res, err, 'GET /api/notificaciones');
        }
    });

    app.post('/api/notificaciones/leer', (req, res) => {
        try {
            db.prepare('UPDATE Notificaciones SET Leida = 1 WHERE Leida = 0').run();
            res.json({ success: true, message: 'Notificaciones marcadas como leídas.' });
        } catch (err) {
            return error500(res, err, 'POST /api/notificaciones/leer');
        }
    });

    // ==================== USUARIOS (solo Administrador) ====================
    app.get('/api/roles', requiereRol('Administrador'), (req, res) => {
        try {
            // Rol unico del sistema: Administrador.
            const data = db.prepare("SELECT * FROM Roles WHERE Nombre = 'Administrador' ORDER BY Id ASC").all();
            res.json({ success: true, data });
        } catch (err) {
            return error500(res, err, 'GET /api/roles');
        }
    });

    app.get('/api/usuarios', requiereRol('Administrador'), (req, res) => {
        try {
            const data = db.prepare(`
                SELECT u.Id, u.NombreCompleto, u.Usuario, u.Email, u.Estado, u.UltimoAcceso, u.CreadoEn,
                       u.IdRol, r.Nombre AS Rol
                FROM Usuarios u INNER JOIN Roles r ON r.Id = u.IdRol
                ORDER BY u.Id ASC
            `).all();
            res.json({ success: true, data });
        } catch (err) {
            return error500(res, err, 'GET /api/usuarios');
        }
    });

    app.post('/api/usuarios', requiereRol('Administrador'), async (req, res) => {
        try {
            const b = req.body || {};
            const nombre = limpiarTexto(b.NombreCompleto, 200);
            const usuario = limpiarTexto(b.Usuario, 50).toLowerCase();
            const email = limpiarTexto(b.Email, 120);
            const contrasena = String(b.Contrasena || '');
            // Todas las cuentas pertenecen al rol Administrador.
            const rolAdmin = db.prepare("SELECT Id FROM Roles WHERE Nombre = 'Administrador'").get();
            const idRol = Number(rolAdmin.Id);

            if (!nombre) return fallo(res, 400, 'El nombre completo es obligatorio.');
            if (!/^[a-z0-9._-]{3,50}$/.test(usuario)) {
                return fallo(res, 400, 'El usuario debe tener de 3 a 50 caracteres (letras, números, punto, guion o guion bajo), sin espacios.');
            }
            if (email && !esEmailValido(email)) return fallo(res, 400, 'El correo electrónico no es válido.');
            if (contrasena.length < 6) return fallo(res, 400, 'La contraseña debe tener al menos 6 caracteres.');
            if (db.prepare('SELECT Id FROM Usuarios WHERE Usuario = ? COLLATE NOCASE').get(usuario)) {
                return fallo(res, 409, 'Ya existe un usuario con ese nombre de usuario.');
            }

            const hash = await bcrypt.hash(contrasena, 10);
            const info = db.prepare(
                'INSERT INTO Usuarios (NombreCompleto, Usuario, Email, Contrasena, IdRol, Estado) VALUES (?, ?, ?, ?, ?, ?)'
            ).run(nombre, usuario, email || null, hash, idRol, ESTADOS_USUARIO.includes(b.Estado) ? b.Estado : 'Activo');

            const nuevo = db.prepare(`
                SELECT u.Id, u.NombreCompleto, u.Usuario, u.Email, u.Estado, u.IdRol, r.Nombre AS Rol
                FROM Usuarios u INNER JOIN Roles r ON r.Id = u.IdRol WHERE u.Id = ?
            `).get(Number(info.lastInsertRowid));

            return res.status(201).json({ success: true, data: nuevo, message: 'Usuario creado correctamente.' });
        } catch (err) {
            return error500(res, err, 'POST /api/usuarios');
        }
    });

    app.put('/api/usuarios/:id', requiereRol('Administrador'), async (req, res) => {
        try {
            const id = aEntero(req.params.id);
            const actual = id ? db.prepare('SELECT * FROM Usuarios WHERE Id = ?').get(id) : null;
            if (!actual) return fallo(res, 404, 'Usuario no encontrado.');

            const b = req.body || {};
            const nombre = b.NombreCompleto !== undefined ? limpiarTexto(b.NombreCompleto, 200) : actual.NombreCompleto;
            if (!nombre) return fallo(res, 400, 'El nombre completo es obligatorio.');

            const email = b.Email !== undefined ? limpiarTexto(b.Email, 120) : (actual.Email || '');
            if (email && !esEmailValido(email)) return fallo(res, 400, 'El correo electrónico no es válido.');

            // Rol unico: Administrador (se ignora cualquier otro rol recibido).
            const rolAdmin = db.prepare("SELECT Id FROM Roles WHERE Nombre = 'Administrador'").get();
            const idRol = Number(rolAdmin.Id);
            const estado = b.Estado !== undefined ? (ESTADOS_USUARIO.includes(b.Estado) ? b.Estado : null) : actual.Estado;
            if (!estado) return fallo(res, 400, 'El estado debe ser Activo o Inactivo.');

            // Protecciones: no quedarse sin administradores activos
            const esAdminActivo = Number(actual.IdRol) === Number(rolAdmin.Id) && String(actual.Estado).toLowerCase() === 'activo';
            const seguiraAdminActivo = idRol === Number(rolAdmin.Id) && String(estado).toLowerCase() === 'activo';
            if (id === req.user.id && (idRol !== Number(rolAdmin.Id) || String(estado).toLowerCase() !== 'activo')) {
                return fallo(res, 400, 'No puedes desactivar tu propia cuenta.');
            }
            if (esAdminActivo && !seguiraAdminActivo) {
                const otros = Number(db.prepare(`
                    SELECT COUNT(*) AS n FROM Usuarios u INNER JOIN Roles r ON r.Id = u.IdRol
                    WHERE r.Nombre = 'Administrador' AND lower(u.Estado) = 'activo' AND u.Id <> ?
                `).get(id).n) || 0;
                if (otros === 0) return fallo(res, 400, 'Debe existir al menos un administrador activo.');
            }

            const nuevaContrasena = b.Contrasena ? String(b.Contrasena) : '';
            if (nuevaContrasena && nuevaContrasena.length < 6) {
                return fallo(res, 400, 'La nueva contraseña debe tener al menos 6 caracteres.');
            }

            if (nuevaContrasena) {
                const hash = await bcrypt.hash(nuevaContrasena, 10);
                db.prepare('UPDATE Usuarios SET NombreCompleto = ?, Email = ?, IdRol = ?, Estado = ?, Contrasena = ? WHERE Id = ?')
                    .run(nombre, email || null, idRol, estado, hash, id);
            } else {
                db.prepare('UPDATE Usuarios SET NombreCompleto = ?, Email = ?, IdRol = ?, Estado = ? WHERE Id = ?')
                    .run(nombre, email || null, idRol, estado, id);
            }

            const actualizado = db.prepare(`
                SELECT u.Id, u.NombreCompleto, u.Usuario, u.Email, u.Estado, u.IdRol, r.Nombre AS Rol
                FROM Usuarios u INNER JOIN Roles r ON r.Id = u.IdRol WHERE u.Id = ?
            `).get(id);

            return res.json({
                success: true,
                data: actualizado,
                message: nuevaContrasena ? 'Usuario actualizado y contraseña restablecida.' : 'Usuario actualizado correctamente.'
            });
        } catch (err) {
            return error500(res, err, 'PUT /api/usuarios/:id');
        }
    });

    app.delete('/api/usuarios/:id', requiereRol('Administrador'), (req, res) => {
        try {
            const id = aEntero(req.params.id);
            const usuario = id ? db.prepare(`
                SELECT u.*, r.Nombre AS Rol FROM Usuarios u INNER JOIN Roles r ON r.Id = u.IdRol WHERE u.Id = ?
            `).get(id) : null;
            if (!usuario) return fallo(res, 404, 'Usuario no encontrado.');
            if (id === req.user.id) return fallo(res, 400, 'No puedes eliminar tu propia cuenta.');

            if (usuario.Rol === 'Administrador' && String(usuario.Estado).toLowerCase() === 'activo') {
                const otros = Number(db.prepare(`
                    SELECT COUNT(*) AS n FROM Usuarios u INNER JOIN Roles r ON r.Id = u.IdRol
                    WHERE r.Nombre = 'Administrador' AND lower(u.Estado) = 'activo' AND u.Id <> ?
                `).get(id).n) || 0;
                if (otros === 0) return fallo(res, 400, 'Debe existir al menos un administrador activo.');
            }

            // Las referencias historicas quedan en NULL (IdUsuario) sin borrar pagos ni asistencias.
            db.exec('BEGIN');
            try {
                db.prepare('UPDATE Pagos SET IdUsuario = NULL WHERE IdUsuario = ?').run(id);
                db.prepare('UPDATE Gastos SET IdUsuario = NULL WHERE IdUsuario = ?').run(id);
                db.prepare('UPDATE Asistencias SET IdUsuario = NULL WHERE IdUsuario = ?').run(id);
                db.prepare('DELETE FROM Usuarios WHERE Id = ?').run(id);
                db.exec('COMMIT');
            } catch (err) {
                try { db.exec('ROLLBACK'); } catch (e) { /* transaccion ya cerrada */ }
                throw err;
            }

            return res.json({ success: true, message: 'Usuario eliminado.' });
        } catch (err) {
            return error500(res, err, 'DELETE /api/usuarios/:id');
        }
    });

    // ==================== CONFIGURACION ====================
    app.get('/api/configuracion', (req, res) => {
        try {
            res.json({
                success: true,
                data: leerConfig(db),
                whatsappCloud: whatsappCloudConfigurado(),
                version: VERSION
            });
        } catch (err) {
            return error500(res, err, 'GET /api/configuracion');
        }
    });

    app.put('/api/configuracion', requiereRol('Administrador'), (req, res) => {
        try {
            const b = req.body || {};
            const actual = leerConfig(db);
            const cambios = {};

            if (b.NombreGym !== undefined) {
                const v = limpiarTexto(b.NombreGym, 80);
                if (!v) return fallo(res, 400, 'El nombre del gimnasio es obligatorio.');
                cambios.NombreGym = v;
            }
            if (b.SimboloMoneda !== undefined) {
                const v = limpiarTexto(b.SimboloMoneda, 5);
                if (!v) return fallo(res, 400, 'El símbolo de moneda es obligatorio.');
                cambios.SimboloMoneda = v;
            }

            let codigoPais = String(actual.CodigoPais || '503');
            if (b.CodigoPais !== undefined) {
                codigoPais = limpiarTexto(b.CodigoPais, 6).replace(/\D/g, '');
                if (!/^\d{1,4}$/.test(codigoPais)) return fallo(res, 400, 'El código de país debe tener de 1 a 4 dígitos (ej. 503).');
                cambios.CodigoPais = codigoPais;
            }

            if (b.WhatsappAdmin !== undefined) {
                const bruto = limpiarTexto(b.WhatsappAdmin, 30);
                if (!bruto) cambios.WhatsappAdmin = '';
                else {
                    const numero = GymUtils.normalizarTelefono(bruto, codigoPais);
                    if (numero.length < 8 || numero.length > 15) {
                        return fallo(res, 400, 'El WhatsApp del administrador no es válido. Incluye el código de país.');
                    }
                    cambios.WhatsappAdmin = numero;
                }
            }

            if (b.DiasAviso !== undefined) {
                const n = Number(b.DiasAviso);
                if (!Number.isInteger(n) || n < 0 || n > 60) {
                    return fallo(res, 400, 'Los días de aviso deben ser un número entero entre 0 y 60.');
                }
                cambios.DiasAviso = String(n);
            }

            for (const clave of ['EnvioAutomatico', 'AvisoAdminAuto']) {
                if (b[clave] !== undefined) {
                    cambios[clave] = (b[clave] === true || b[clave] === 1 || b[clave] === '1' || b[clave] === 'true') ? '1' : '0';
                }
            }

            const plantillas = { PlantillaPorVencer: '{nombre}', PlantillaVencido: '{nombre}', PlantillaAdmin: '{por_vencer}' };
            for (const [clave, requerido] of Object.entries(plantillas)) {
                if (b[clave] !== undefined) {
                    const v = limpiarTexto(b[clave], 1000);
                    if (!v) return fallo(res, 400, 'Las plantillas de mensaje no pueden quedar vacías.');
                    if (!v.includes(requerido)) {
                        return fallo(res, 400, `La plantilla debe incluir la variable ${requerido}.`);
                    }
                    cambios[clave] = v;
                }
            }

            // Apariencia e identidad visual
            if (b.Tema !== undefined) {
                const v = limpiarTexto(b.Tema, 10).toLowerCase();
                if (!['claro', 'oscuro', 'auto'].includes(v)) {
                    return fallo(res, 400, 'El tema debe ser claro, oscuro o automático.');
                }
                cambios.Tema = v;
            }
            if (b.ColorPrincipal !== undefined) {
                const v = limpiarTexto(b.ColorPrincipal, 7).toLowerCase();
                if (!/^#[0-9a-f]{6}$/.test(v)) {
                    return fallo(res, 400, 'El color principal debe ser un color hexadecimal válido (ej. #16a34a).');
                }
                cambios.ColorPrincipal = v;
            }
            if (b.Logo !== undefined) {
                const v = typeof b.Logo === 'string' ? b.Logo.trim() : '';
                if (v && !esDataUrlImagen(v, MAX_LOGO_BYTES)) {
                    return fallo(res, 400, 'El logo debe ser una imagen PNG, JPG o WebP válida de máximo 240 KB.');
                }
                cambios.Logo = v;
            }
            if (b.LoginFondo !== undefined) {
                const v = typeof b.LoginFondo === 'string' ? b.LoginFondo.trim() : '';
                if (v && v !== 'ninguno' && !esDataUrlImagen(v, MAX_FONDO_BYTES)) {
                    return fallo(res, 400, 'El fondo del inicio de sesión debe ser una imagen PNG, JPG o WebP válida de máximo 550 KB, o "ninguno".');
                }
                cambios.LoginFondo = v;
            }
            if (b.LoginFondoOpacidad !== undefined) {
                const n = Number(b.LoginFondoOpacidad);
                if (!Number.isInteger(n) || n < 0 || n > 100) {
                    return fallo(res, 400, 'La opacidad del fondo debe ser un número entero entre 0 y 100.');
                }
                cambios.LoginFondoOpacidad = String(n);
            }
            for (const [clave, maximo] of [['LoginEtiqueta', 30], ['LoginTitulo', 90], ['LoginSubtitulo', 220], ['LoginFormTitulo', 60], ['LoginFormTexto', 160]]) {
                if (b[clave] !== undefined) cambios[clave] = limpiarTexto(b[clave], maximo);
            }
            if (b.MostrarDemo !== undefined) {
                cambios.MostrarDemo = (b.MostrarDemo === true || b.MostrarDemo === 1 || b.MostrarDemo === '1' || b.MostrarDemo === 'true') ? '1' : '0';
            }

            guardarConfig(db, cambios);
            return res.json({
                success: true,
                data: leerConfig(db),
                whatsappCloud: whatsappCloudConfigurado(),
                message: 'Configuración guardada correctamente.'
            });
        } catch (err) {
            return error500(res, err, 'PUT /api/configuracion');
        }
    });

    // ==================== 404 API + FALLBACK SPA ====================
    app.use('/api', (req, res) => fallo(res, 404, 'Ruta no encontrada.'));

    app.use((req, res, next) => {
        if (req.method !== 'GET') return next();
        if (req.path === '/index.html' || req.path === '/index.htm') return res.redirect(301, '/');
        if (req.path.startsWith('/.') || req.path.includes('..') || path.extname(req.path)) {
            return res.status(404).send('No encontrado');
        }
        return res.sendFile(path.join(FRONTEND_DIR, 'index.html'));
    });

    // Manejo central de errores (JSON invalido, cuerpo demasiado grande, etc.)
    // eslint-disable-next-line no-unused-vars
    app.use((err, req, res, next) => {
        if (res.headersSent) return next(err);
        if (err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) {
            return res.status(400).json({ success: false, message: 'El cuerpo de la solicitud no es un JSON válido.' });
        }
        if (err && err.type === 'entity.too.large') {
            return res.status(413).json({ success: false, message: 'La solicitud es demasiado grande.' });
        }
        console.error('[GYMMATE] Error no controlado:', err);
        return res.status(500).json({ success: false, message: 'Error interno del servidor.' });
    });

    return app;
}

// ============================================================
// Base de datos compartida + arranque del servidor
// ============================================================
let dbCompartida = null;

function obtenerBaseDatos() {
    if (!dbCompartida) {
        dbCompartida = abrirBaseDeDatos({ demo: process.env.GYMMATE_DEMO !== '0' });
    }
    return dbCompartida;
}

function iniciarServidor() {
    return new Promise((resolve, reject) => {
        try {
            const db = obtenerBaseDatos();
            const app = crearServidor(db);
            const server = app.listen(PORT, HOST, () => {
                console.log(`[GYMMATE] Servidor listo en http://${HOST}:${PORT}`);
                try {
                    iniciarRecordatorios(db);
                } catch (err) {
                    console.error('[GYMMATE] No se pudo iniciar la revisión de recordatorios:', err.message);
                }
                resolve(server);
            });
            server.on('error', reject);
        } catch (err) {
            reject(err);
        }
    });
}

// Modo standalone: node server.js
if (require.main === module) {
    iniciarServidor().catch(err => {
        console.error('[GYMMATE] No se pudo iniciar el servidor:', err.message);
        process.exit(1);
    });
}

module.exports = { crearServidor, iniciarServidor };
