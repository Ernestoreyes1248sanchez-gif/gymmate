// ============================================================
// GYMMATE - Base de datos local (SQLite integrado de Node.js)
// Esquema propio del gimnasio. No usa ni toca las tablas de COMEDMATE.
// ============================================================
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const { DatabaseSync } = require('node:sqlite');
const {
    ahoraLocal,
    hoyISO,
    sumarDias,
    redondear2
} = require('../public/utils');

// El sistema es solo para el Administrador: rol unico.
const ROLES = ['Administrador'];

const CATEGORIAS_GASTO = ['Renta', 'Servicios', 'Planilla', 'Mantenimiento', 'Equipamiento', 'Marketing', 'Otros'];

// Claves de configuracion y sus valores por defecto.
const CONFIG_POR_DEFECTO = {
    NombreGym: 'GYMMATE Fitness',
    SimboloMoneda: '$',
    Moneda: 'USD',
    CodigoPais: '503',
    WhatsappAdmin: '',
    DiasAviso: '3',
    EnvioAutomatico: '1',
    AvisoAdminAuto: '1',
    UltimoAvisoAdmin: '',
    PlantillaPorVencer: 'Hola {nombre} 👋 Te saluda {gym}. Tu membresía {plan} vence en {dias} día(s), el {fecha}. ¡Renueva a tiempo y sigue entrenando sin pausas! 💪',
    PlantillaVencido: 'Hola {nombre} 👋 Te saluda {gym}. Tu membresía {plan} venció el {fecha}. Renueva hoy y vuelve a entrenar con nosotros. 💪',
    PlantillaAdmin: 'Hola 👋 Resumen de {gym} ({fecha}): {por_vencer} socio(s) por vencer y {vencidos} vencido(s).{detalle}',
    // Apariencia e identidad visual (editables por el administrador)
    Tema: 'claro',
    ColorPrincipal: '#16a34a',
    Logo: '',
    LoginFondo: '',
    LoginFondoOpacidad: '28',
    LoginEtiqueta: 'GYMMATE',
    LoginTitulo: 'Tu gimnasio, bien administrado.',
    LoginSubtitulo: 'Socios, membresías, pagos, asistencia y recordatorios por WhatsApp en un solo lugar.',
    LoginFormTitulo: 'Bienvenido de nuevo',
    LoginFormTexto: 'Ingresa con tu cuenta para administrar el gimnasio.',
    MostrarDemo: '1'
};

const ESQUEMA = `
CREATE TABLE IF NOT EXISTS Roles (
    Id      INTEGER PRIMARY KEY AUTOINCREMENT,
    Nombre  TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS Usuarios (
    Id              INTEGER PRIMARY KEY AUTOINCREMENT,
    NombreCompleto  TEXT NOT NULL,
    Usuario         TEXT NOT NULL UNIQUE COLLATE NOCASE,
    Email           TEXT,
    Contrasena      TEXT NOT NULL,
    IdRol           INTEGER NOT NULL REFERENCES Roles(Id),
    Estado          TEXT NOT NULL DEFAULT 'Activo',
    UltimoAcceso    TEXT,
    CreadoEn        TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS Planes (
    Id            INTEGER PRIMARY KEY AUTOINCREMENT,
    Nombre        TEXT NOT NULL UNIQUE COLLATE NOCASE,
    Precio        REAL NOT NULL DEFAULT 0,
    DuracionDias  INTEGER NOT NULL DEFAULT 30,
    Descripcion   TEXT,
    Activo        INTEGER NOT NULL DEFAULT 1,
    CreadoEn      TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS Socios (
    Id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    Nombre              TEXT NOT NULL,
    DUI                 TEXT,
    Telefono            TEXT,
    Email               TEXT,
    Direccion           TEXT,
    FechaNacimiento     TEXT,
    ContactoEmergencia  TEXT,
    TelefonoEmergencia  TEXT,
    Notas               TEXT,
    IdPlan              INTEGER REFERENCES Planes(Id),
    FechaInscripcion    TEXT NOT NULL,
    FechaVencimiento    TEXT,
    Activo              INTEGER NOT NULL DEFAULT 1,
    CreadoEn            TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    ActualizadoEn       TEXT
);

CREATE TABLE IF NOT EXISTS Pagos (
    Id           INTEGER PRIMARY KEY AUTOINCREMENT,
    IdSocio      INTEGER NOT NULL REFERENCES Socios(Id),
    IdPlan       INTEGER REFERENCES Planes(Id),
    Concepto     TEXT NOT NULL DEFAULT 'Membresía',
    Monto        REAL NOT NULL DEFAULT 0,
    Metodo       TEXT NOT NULL DEFAULT 'Efectivo',
    FechaPago    TEXT NOT NULL,
    PeriodoDesde TEXT,
    PeriodoHasta TEXT,
    Notas        TEXT,
    Anulado      INTEGER NOT NULL DEFAULT 0,
    IdUsuario    INTEGER REFERENCES Usuarios(Id),
    CreadoEn     TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS Gastos (
    Id          INTEGER PRIMARY KEY AUTOINCREMENT,
    Descripcion TEXT NOT NULL,
    Categoria   TEXT NOT NULL DEFAULT 'Otros',
    Monto       REAL NOT NULL DEFAULT 0,
    Fecha       TEXT NOT NULL,
    Notas       TEXT,
    Anulado     INTEGER NOT NULL DEFAULT 0,
    IdUsuario   INTEGER REFERENCES Usuarios(Id),
    CreadoEn    TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS Asistencias (
    Id        INTEGER PRIMARY KEY AUTOINCREMENT,
    IdSocio   INTEGER NOT NULL REFERENCES Socios(Id),
    Fecha     TEXT NOT NULL,
    Hora      TEXT NOT NULL,
    Nota      TEXT,
    IdUsuario INTEGER REFERENCES Usuarios(Id),
    CreadoEn  TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    UNIQUE (IdSocio, Fecha)
);

CREATE TABLE IF NOT EXISTS Recordatorios (
    Id          INTEGER PRIMARY KEY AUTOINCREMENT,
    IdSocio     INTEGER NOT NULL REFERENCES Socios(Id),
    Tipo        TEXT NOT NULL,
    Telefono    TEXT,
    Mensaje     TEXT NOT NULL,
    Referencia  TEXT,
    Estado      TEXT NOT NULL DEFAULT 'Pendiente',
    FechaEnvio  TEXT,
    CreadoEn    TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS Notificaciones (
    Id       INTEGER PRIMARY KEY AUTOINCREMENT,
    Tipo     TEXT NOT NULL,
    Titulo   TEXT NOT NULL,
    Mensaje  TEXT NOT NULL,
    Leida    INTEGER NOT NULL DEFAULT 0,
    CreadoEn TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS Configuracion (
    Clave TEXT PRIMARY KEY,
    Valor TEXT
);

CREATE INDEX IF NOT EXISTS IX_Socios_Vencimiento ON Socios (FechaVencimiento);
CREATE INDEX IF NOT EXISTS IX_Pagos_Fecha ON Pagos (FechaPago);
CREATE INDEX IF NOT EXISTS IX_Asistencias_Fecha ON Asistencias (Fecha);
CREATE INDEX IF NOT EXISTS IX_Recordatorios_Socio ON Recordatorios (IdSocio, Tipo, Referencia);
`;

function leerConfig(db) {
    const cfg = Object.assign({}, CONFIG_POR_DEFECTO);
    const filas = db.prepare('SELECT Clave, Valor FROM Configuracion').all();
    for (const fila of filas) {
        if (Object.prototype.hasOwnProperty.call(CONFIG_POR_DEFECTO, fila.Clave) && fila.Valor !== null) {
            cfg[fila.Clave] = fila.Valor;
        }
    }
    return cfg;
}

function guardarConfig(db, cambios) {
    const stmt = db.prepare(`
        INSERT INTO Configuracion (Clave, Valor) VALUES (?, ?)
        ON CONFLICT(Clave) DO UPDATE SET Valor = excluded.Valor
    `);
    for (const clave of Object.keys(cambios)) {
        if (!Object.prototype.hasOwnProperty.call(CONFIG_POR_DEFECTO, clave)) continue;
        stmt.run(clave, String(cambios[clave] === null || cambios[clave] === undefined ? '' : cambios[clave]));
    }
}

// ------------------------------------------------------------
// Datos iniciales (roles, planes, usuarios y configuracion)
// ------------------------------------------------------------
function sembrarBase(db, { demo = true, silencioso = false } = {}) {
    const contar = (tabla) => Number(db.prepare('SELECT COUNT(*) AS n FROM ' + tabla).get().n);
    const esNueva = contar('Usuarios') === 0;

    // Migracion: versiones anteriores permitian Recepcionista/Entrenador.
    // Se eliminan esas cuentas (conservando el historial, que queda con IdUsuario en NULL) y los roles sobrantes.
    db.prepare('INSERT OR IGNORE INTO Roles (Nombre) VALUES (?)').run('Administrador');
    const filaAdmin = db.prepare("SELECT Id FROM Roles WHERE Nombre = 'Administrador'").get();
    const idRolAdmin = Number(filaAdmin.Id);
    const roles = { Administrador: idRolAdmin };

    const cuentasNoAdmin = db.prepare('SELECT Id FROM Usuarios WHERE IdRol <> ?').all(idRolAdmin);
    if (cuentasNoAdmin.length) {
        db.exec('BEGIN');
        try {
            for (const fila of cuentasNoAdmin) {
                const idViejo = Number(fila.Id);
                db.prepare('UPDATE Pagos SET IdUsuario = NULL WHERE IdUsuario = ?').run(idViejo);
                db.prepare('UPDATE Gastos SET IdUsuario = NULL WHERE IdUsuario = ?').run(idViejo);
                db.prepare('UPDATE Asistencias SET IdUsuario = NULL WHERE IdUsuario = ?').run(idViejo);
                db.prepare('DELETE FROM Usuarios WHERE Id = ?').run(idViejo);
            }
            db.exec('COMMIT');
        } catch (err) {
            try { db.exec('ROLLBACK'); } catch (e) { /* transaccion ya cerrada */ }
            throw err;
        }
    }
    db.prepare("DELETE FROM Roles WHERE Nombre <> 'Administrador'").run();

    // Configuracion por defecto (solo claves ausentes)
    const existeClave = db.prepare('SELECT 1 AS ok FROM Configuracion WHERE Clave = ?');
    const insertarClave = db.prepare('INSERT INTO Configuracion (Clave, Valor) VALUES (?, ?)');
    for (const clave of Object.keys(CONFIG_POR_DEFECTO)) {
        if (!existeClave.get(clave)) insertarClave.run(clave, String(CONFIG_POR_DEFECTO[clave]));
    }

    if (contar('Planes') === 0) {
        const planes = [
            ['Semanal', 8, 7, 'Acceso libre por 7 días.'],
            ['Quincenal', 15, 15, 'Acceso libre por 15 días.'],
            ['Mensual', 25, 30, 'Acceso libre por 30 días.'],
            ['Trimestral', 65, 90, 'Acceso libre por 90 días con precio preferencial.'],
            ['Anual', 240, 365, 'Acceso libre por 365 días al mejor precio.']
        ];
        const stmt = db.prepare('INSERT INTO Planes (Nombre, Precio, DuracionDias, Descripcion) VALUES (?, ?, ?, ?)');
        for (const p of planes) stmt.run(p[0], p[1], p[2], p[3]);
    }

    if (esNueva) {
        const planes = {};
        for (const fila of db.prepare('SELECT Id, Nombre, Precio, DuracionDias FROM Planes').all()) {
            planes[fila.Nombre] = { id: Number(fila.Id), precio: Number(fila.Precio), duracion: Number(fila.DuracionDias) };
        }

        const stmtUsuario = db.prepare(
            'INSERT INTO Usuarios (NombreCompleto, Usuario, Email, Contrasena, IdRol, Estado) VALUES (?, ?, ?, ?, ?, ?)'
        );
        const hash = (clave) => bcrypt.hashSync(clave, 10);
        const infoAdmin = stmtUsuario.run('Administrador GYMMATE', 'admin', 'admin@gymmate.local', hash('admin123'), roles.Administrador, 'Activo');
        const idAdmin = Number(infoAdmin.lastInsertRowid);

        if (demo) {
            sembrarDemo(db, { planes, idAdmin });
        }
    }

    if (!silencioso) {
        const cfg = leerConfig(db);
        console.log(`[GYMMATE] Base de datos lista (${contar('Socios')} socios, ${contar('Planes')} planes, ${contar('Usuarios')} usuarios). Gimnasio: ${cfg.NombreGym}`);
    }
    return { esNueva, roles };
}

// ------------------------------------------------------------
// Datos de demostracion (solo para bases nuevas)
// ------------------------------------------------------------
function sembrarDemo(db, { planes, idAdmin }) {
    const hoy = hoyISO();
    const sello = ahoraLocal();

    const sociosDemo = [
        {
            Nombre: 'Ana María López', DUI: '01234567-8', Telefono: '7100-1111', Email: 'ana.lopez@example.com',
            Direccion: 'Col. Escalón, San Salvador', FechaNacimiento: '1994-03-12',
            ContactoEmergencia: 'Rosa López', TelefonoEmergencia: '7100-1112',
            Plan: 'Mensual', inscripcionHace: 88, venceEn: 2, pagosHace: [58, 28], asistenciasHace: [1, 2, 4]
        },
        {
            Nombre: 'Carlos Ernesto Martínez', DUI: '02345678-9', Telefono: '7100-2222', Email: 'carlos.martinez@example.com',
            Direccion: 'Barrio San Miguelito, San Salvador', FechaNacimiento: '1989-11-05',
            ContactoEmergencia: 'Marta Martínez', TelefonoEmergencia: '7100-2223',
            Plan: 'Mensual', inscripcionHace: 121, venceEn: -1, pagosHace: [91, 61, 31], asistenciasHace: []
        },
        {
            Nombre: 'María José Hernández', DUI: '03456789-0', Telefono: '7100-3333', Email: 'maria.hernandez@example.com',
            Direccion: 'Res. Altavista, San Salvador', FechaNacimiento: '1997-07-21',
            ContactoEmergencia: 'José Hernández', TelefonoEmergencia: '7100-3334',
            Plan: 'Trimestral', inscripcionHace: 166, venceEn: 14, pagosHace: [166, 76], asistenciasHace: [0, 2, 3]
        },
        {
            Nombre: 'José Antonio Pérez', DUI: '04567890-1', Telefono: '7100-4444', Email: 'jose.perez@example.com',
            Direccion: 'Soyapango, San Salvador', FechaNacimiento: '1992-01-30',
            ContactoEmergencia: 'Ana Pérez', TelefonoEmergencia: '7100-4445',
            Plan: 'Semanal', inscripcionHace: 35, venceEn: 0, pagosHace: [35, 28, 21, 14, 7], asistenciasHace: [3]
        },
        {
            Nombre: 'Sofía Beatriz Ramírez', DUI: '05678901-2', Telefono: '7100-5555', Email: 'sofia.ramirez@example.com',
            Direccion: 'Santa Tecla, La Libertad', FechaNacimiento: '1999-09-14',
            ContactoEmergencia: 'Beatriz Ramírez', TelefonoEmergencia: '7100-5556',
            Plan: 'Anual', inscripcionHace: 155, venceEn: 210, pagosHace: [155], asistenciasHace: [0, 1, 5]
        },
        {
            Nombre: 'Luis Fernando Castillo', DUI: '06789012-3', Telefono: '7100-6666', Email: 'luis.castillo@example.com',
            Direccion: 'Mejicanos, San Salvador', FechaNacimiento: '1985-05-02',
            ContactoEmergencia: 'Carmen Castillo', TelefonoEmergencia: '7100-6667',
            Plan: 'Mensual', inscripcionHace: 162, venceEn: -12, pagosHace: [162, 132, 102, 72, 42], asistenciasHace: []
        },
        {
            Nombre: 'Carmen Elena Flores', DUI: '07890123-4', Telefono: '7100-7777', Email: 'carmen.flores@example.com',
            Direccion: 'Antiguo Cuscatlán, La Libertad', FechaNacimiento: '1990-12-08',
            ContactoEmergencia: 'Rosa Flores', TelefonoEmergencia: '7100-7778',
            Plan: 'Quincenal', inscripcionHace: 42, venceEn: 3, pagosHace: [42, 27, 12], asistenciasHace: [0, 2]
        },
        {
            Nombre: 'Roberto Carlos Díaz', DUI: '08901234-5', Telefono: '7100-8888', Email: 'roberto.diaz@example.com',
            Direccion: 'Apopa, San Salvador', FechaNacimiento: '1987-08-19',
            ContactoEmergencia: 'Elena Díaz', TelefonoEmergencia: '7100-8889',
            Plan: 'Mensual', inscripcionHace: 100, venceEn: -40, pagosHace: [100, 70], asistenciasHace: [],
            Activo: 0, Notas: 'Solicitó baja temporal por viaje.'
        }
    ];

    const insertarSocio = db.prepare(`
        INSERT INTO Socios (Nombre, DUI, Telefono, Email, Direccion, FechaNacimiento,
            ContactoEmergencia, TelefonoEmergencia, Notas, IdPlan, FechaInscripcion,
            FechaVencimiento, Activo, CreadoEn)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertarPago = db.prepare(`
        INSERT INTO Pagos (IdSocio, IdPlan, Concepto, Monto, Metodo, FechaPago, PeriodoDesde, PeriodoHasta, Notas, IdUsuario, CreadoEn)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertarAsistencia = db.prepare(
        'INSERT OR IGNORE INTO Asistencias (IdSocio, Fecha, Hora, IdUsuario, CreadoEn) VALUES (?, ?, ?, ?, ?)'
    );

    const horas = ['06:45', '07:20', '08:10', '17:30', '18:15', '19:05', '20:00'];

    for (const s of sociosDemo) {
        const plan = planes[s.Plan];
        const fechaInscripcion = sumarDias(hoy, -s.inscripcionHace);
        const fechaVencimiento = sumarDias(hoy, s.venceEn);
        const info = insertarSocio.run(
            s.Nombre, s.DUI, s.Telefono, s.Email, s.Direccion, s.FechaNacimiento,
            s.ContactoEmergencia, s.TelefonoEmergencia, s.Notas || null, plan.id, fechaInscripcion,
            fechaVencimiento, s.Activo === undefined ? 1 : s.Activo, sello
        );
        const idSocio = Number(info.lastInsertRowid);

        s.pagosHace.forEach((dias, indice) => {
            const fechaPago = sumarDias(hoy, -dias);
            const metodo = indice % 2 === 0 ? 'Efectivo' : 'Tarjeta';
            insertarPago.run(
                idSocio, plan.id, 'Membresía', redondear2(plan.precio), metodo, fechaPago,
                fechaPago, sumarDias(fechaPago, plan.duracion), null, idAdmin, sello
            );
        });

        // Pago de inscripcion para los socios mas antiguos
        if (s.inscripcionHace >= 150) {
            insertarPago.run(
                idSocio, null, 'Inscripción', 5, 'Efectivo', fechaInscripcion,
                null, null, 'Carné de socio', idAdmin, sello
            );
        }

        s.asistenciasHace.forEach((dias, indice) => {
            insertarAsistencia.run(idSocio, sumarDias(hoy, -dias), horas[(idSocio + indice) % horas.length], idAdmin, sello);
        });
    }

    // Gastos operativos de los ultimos 6 meses (hasta la fecha de hoy)
    const insertarGasto = db.prepare(
        'INSERT INTO Gastos (Descripcion, Categoria, Monto, Fecha, Notas, IdUsuario, CreadoEn) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    const hoyObj = new Date();
    for (let atras = 0; atras < 6; atras++) {
        const d = new Date(hoyObj.getFullYear(), hoyObj.getMonth() - atras, 1);
        const anio = d.getFullYear();
        const mes = String(d.getMonth() + 1).padStart(2, '0');
        const enMes = (dia) => `${anio}-${mes}-${String(dia).padStart(2, '0')}`;
        const hastaHoy = (iso) => iso <= hoy;

        const gastosMes = [
            [enMes(1), 'Alquiler del local', 'Renta', 450, 'Pago mensual'],
            [enMes(5), 'Agua y energía eléctrica', 'Servicios', 75, null],
            [enMes(15), 'Planilla del personal', 'Planilla', 700, 'Quincena'],
            [enMes(10), 'Mantenimiento de máquinas', 'Mantenimiento', 35, null],
            [enMes(12), 'Publicidad en redes sociales', 'Marketing', 25, null]
        ];
        gastosMes.forEach((g, indice) => {
            if (!hastaHoy(g[0])) return;
            // Mantenimiento y marketing solo en meses alternos
            if (indice === 3 && atras % 2 !== 0) return;
            if (indice === 4 && atras % 2 === 0) return;
            insertarGasto.run(g[1], g[2], g[3], g[0], g[4], idAdmin, sello);
        });
    }
}

// ------------------------------------------------------------
// Apertura de la base de datos
// ------------------------------------------------------------
function rutaPorDefecto() {
    if (process.env.GYMMATE_DB) return process.env.GYMMATE_DB;
    return path.join(__dirname, '..', 'data', 'gymmate.db');
}

function abrirBaseDeDatos(opciones = {}) {
    const ruta = opciones.ruta || rutaPorDefecto();
    const demo = opciones.demo !== undefined ? !!opciones.demo : process.env.GYMMATE_DEMO !== '0';
    const silencioso = opciones.silencioso !== undefined ? !!opciones.silencioso : !!opciones.ruta;

    if (ruta !== ':memory:') {
        fs.mkdirSync(path.dirname(ruta), { recursive: true });
    }

    const db = new DatabaseSync(ruta);
    db.exec('PRAGMA foreign_keys = ON');
    if (ruta !== ':memory:') {
        try { db.exec('PRAGMA journal_mode = WAL'); } catch (err) { /* sin WAL disponible */ }
    }
    db.exec(ESQUEMA);

    const info = sembrarBase(db, { demo, silencioso });
    db.ruta = ruta;
    db.esNueva = info.esNueva;
    return db;
}

module.exports = {
    ROLES,
    CATEGORIAS_GASTO,
    CONFIG_POR_DEFECTO,
    leerConfig,
    guardarConfig,
    abrirBaseDeDatos,
    rutaPorDefecto,
    sembrarBase
};
