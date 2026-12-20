// ============================================================
// GYMMATE - Recordatorios de vencimiento por WhatsApp
// Detecta socios por vencer y vencidos, redacta el mensaje con
// las plantillas configuradas y (si esta configurado) lo envia
// por WhatsApp Cloud API. Si no, queda pendiente para enviarlo
// manualmente desde la interfaz con un enlace wa.me.
// ============================================================
const { leerConfig, guardarConfig, CONFIG_POR_DEFECTO } = require('./db');
const {
    hoyISO,
    diferenciaDias,
    formatearFecha,
    aplicarPlantilla
} = require('../public/utils');
const { enviarWhatsAppCloud, whatsappCloudConfigurado } = require('./whatsapp');

let temporizador = null;

function primerNombre(nombre) {
    const partes = String(nombre || '').trim().split(/\s+/);
    return partes[0] || '';
}

function variablesSocio(socio, cfg, hoy) {
    const dias = socio.FechaVencimiento ? Math.max(0, diferenciaDias(hoy, socio.FechaVencimiento) || 0) : 0;
    return {
        nombre: primerNombre(socio.Nombre),
        gym: cfg.NombreGym,
        plan: socio.PlanNombre || 'del gimnasio',
        dias: String(dias),
        fecha: socio.FechaVencimiento ? formatearFecha(socio.FechaVencimiento) : ''
    };
}

// tipo: 'Por vencer' | 'Vencido'
function mensajeParaSocio(socio, tipo, cfg, hoy) {
    const fechaHoy = hoy || hoyISO();
    const plantilla = tipo === 'Vencido' ? cfg.PlantillaVencido : cfg.PlantillaPorVencer;
    return aplicarPlantilla(plantilla, variablesSocio(socio, cfg, fechaHoy));
}

function listarCasos(db, cfg, hoy = hoyISO()) {
    const diasAviso = Math.max(0, Number(cfg.DiasAviso || 0));
    const filas = db.prepare(`
        SELECT s.*, p.Nombre AS PlanNombre
        FROM Socios s
        LEFT JOIN Planes p ON p.Id = s.IdPlan
        WHERE s.Activo = 1 AND s.FechaVencimiento IS NOT NULL AND s.FechaVencimiento <> ''
    `).all();

    const porVencer = [];
    const vencidos = [];
    for (const socio of filas) {
        const dias = diferenciaDias(hoy, socio.FechaVencimiento);
        if (dias === null) continue;
        if (dias < 0) vencidos.push(Object.assign({}, socio, { DiasRestantes: dias }));
        else if (dias <= diasAviso) porVencer.push(Object.assign({}, socio, { DiasRestantes: dias }));
    }
    porVencer.sort((a, b) => a.DiasRestantes - b.DiasRestantes);
    vencidos.sort((a, b) => b.DiasRestantes - a.DiasRestantes);
    return { porVencer, vencidos };
}

// Crea un recordatorio pendiente por cada socio y ciclo de vencimiento.
// "Referencia" guarda la fecha de vencimiento: si el socio renueva, el
// ciclo cambia y podra generarse un recordatorio nuevo mas adelante.
function asegurarRecordatorios(db, cfg, hoy = hoyISO()) {
    const { porVencer, vencidos } = listarCasos(db, cfg, hoy);
    const casos = [];
    for (const socio of porVencer) casos.push({ socio, tipo: 'Por vencer' });
    for (const socio of vencidos) casos.push({ socio, tipo: 'Vencido' });

    const existeCiclo = db.prepare(
        'SELECT Id FROM Recordatorios WHERE IdSocio = ? AND Tipo = ? AND Referencia = ? LIMIT 1'
    );
    const existePendiente = db.prepare(
        "SELECT Id FROM Recordatorios WHERE IdSocio = ? AND Tipo = ? AND Estado = 'Pendiente' LIMIT 1"
    );
    const insertar = db.prepare(
        "INSERT INTO Recordatorios (IdSocio, Tipo, Telefono, Mensaje, Referencia, Estado) VALUES (?, ?, ?, ?, ?, 'Pendiente')"
    );

    let creados = 0;
    for (const { socio, tipo } of casos) {
        if (existeCiclo.get(socio.Id, tipo, socio.FechaVencimiento)) continue;
        if (existePendiente.get(socio.Id, tipo)) continue;
        insertar.run(
            socio.Id,
            tipo,
            socio.Telefono || '',
            mensajeParaSocio(socio, tipo, cfg, hoy),
            socio.FechaVencimiento
        );
        creados++;
    }
    return { porVencer, vencidos, creados };
}

// Crea una sola notificacion de resumen por dia para el administrador.
function crearNotificacionResumen(db, cfg, hoy, porVencer, vencidos) {
    if (!porVencer.length && !vencidos.length) return false;
    const ya = db.prepare(
        "SELECT Id FROM Notificaciones WHERE Tipo = 'resumen_vencimientos' AND date(CreadoEn) = ? LIMIT 1"
    ).get(hoy);
    if (ya) return false;

    const titulo = `${porVencer.length} por vencer · ${vencidos.length} vencidos`;
    const lineas = [];
    if (porVencer.length) {
        lineas.push('Por vencer: ' + porVencer.map(s => {
            const d = diferenciaDias(hoy, s.FechaVencimiento);
            return `${s.Nombre} (${d === 0 ? 'vence hoy' : 'en ' + d + ' día(s)'})`;
        }).join(', '));
    }
    if (vencidos.length) {
        lineas.push('Vencidos: ' + vencidos.map(s => `${s.Nombre} (${formatearFecha(s.FechaVencimiento)})`).join(', '));
    }
    db.prepare(
        "INSERT INTO Notificaciones (Tipo, Titulo, Mensaje) VALUES ('resumen_vencimientos', ?, ?)"
    ).run(titulo, lineas.join('\n'));
    return true;
}

// Mensaje de resumen que recibe el administrador por WhatsApp.
function resumenParaAdmin(db, cfg, hoy = hoyISO()) {
    const { porVencer, vencidos } = listarCasos(db, cfg, hoy);
    const partes = [];
    if (porVencer.length) {
        partes.push('Por vencer: ' + porVencer.map(s => {
            const d = diferenciaDias(hoy, s.FechaVencimiento);
            return `${s.Nombre} (${d === 0 ? 'vence hoy' : 'en ' + d + ' día(s)'})`;
        }).join(', '));
    }
    if (vencidos.length) {
        partes.push('Vencidos: ' + vencidos.map(s => `${s.Nombre} (${formatearFecha(s.FechaVencimiento)})`).join(', '));
    }
    const plantilla = cfg.PlantillaAdmin || CONFIG_POR_DEFECTO.PlantillaAdmin;
    const mensaje = aplicarPlantilla(plantilla, {
        gym: cfg.NombreGym,
        fecha: formatearFecha(hoy),
        por_vencer: String(porVencer.length),
        vencidos: String(vencidos.length),
        detalle: partes.length ? '\n' + partes.join('\n') : ''
    });
    return { mensaje, porVencer, vencidos, telefono: cfg.WhatsappAdmin || '' };
}

// Revision completa: genera pendientes, notifica al panel y, si la
// WhatsApp Cloud API esta configurada, envia automaticamente.
async function revisarVencimientos(db, opciones = {}) {
    const enviar = opciones.enviar !== false;
    const hoy = opciones.hoy || hoyISO();
    const cfg = leerConfig(db);

    const { porVencer, vencidos, creados } = asegurarRecordatorios(db, cfg, hoy);
    const notificacionCreada = crearNotificacionResumen(db, cfg, hoy, porVencer, vencidos);

    let enviados = 0;
    let errores = 0;
    let adminAvisado = false;
    const autoActivo = enviar && cfg.EnvioAutomatico === '1' && whatsappCloudConfigurado();

    if (autoActivo) {
        const pendientes = db.prepare(`
            SELECT r.*, s.Nombre AS SocioNombre
            FROM Recordatorios r
            JOIN Socios s ON s.Id = r.IdSocio
            WHERE r.Estado = 'Pendiente'
            ORDER BY r.Id ASC
        `).all();

        for (const r of pendientes) {
            if (!r.Telefono) continue;
            const resultado = await enviarWhatsAppCloud(r.Telefono, r.Mensaje, cfg.CodigoPais);
            if (resultado.ok) {
                db.prepare(
                    "UPDATE Recordatorios SET Estado = 'Enviado', FechaEnvio = datetime('now', 'localtime') WHERE Id = ?"
                ).run(r.Id);
                enviados++;
            } else {
                errores++;
                console.warn(`[GYMMATE] No se pudo enviar el recordatorio #${r.Id}: ${resultado.error}`);
            }
        }

        // Aviso diario al administrador (solo una vez al dia)
        if (cfg.AvisoAdminAuto === '1' && cfg.WhatsappAdmin && (porVencer.length || vencidos.length)) {
            const ultimo = String(cfg.UltimoAvisoAdmin || '');
            if (ultimo !== hoy) {
                const { mensaje } = resumenParaAdmin(db, cfg, hoy);
                const resultado = await enviarWhatsAppCloud(cfg.WhatsappAdmin, mensaje, cfg.CodigoPais);
                if (resultado.ok) {
                    guardarConfig(db, { UltimoAvisoAdmin: hoy });
                    adminAvisado = true;
                } else {
                    errores++;
                    console.warn(`[GYMMATE] No se pudo avisar al administrador: ${resultado.error}`);
                }
            }
        }
    }

    return {
        success: true,
        creados,
        enviados,
        errores,
        notificacionCreada,
        adminAvisado,
        porVencer: porVencer.length,
        vencidos: vencidos.length,
        modoAutomatico: autoActivo
    };
}

// Arranca la revision periodica (al iniciar y cada 30 minutos).
function iniciarRecordatorios(db) {
    if (temporizador) return temporizador;

    const ejecutar = () => {
        revisarVencimientos(db).catch(err => {
            console.error('[GYMMATE] Error al revisar vencimientos:', err.message);
        });
    };

    ejecutar();
    temporizador = setInterval(ejecutar, 30 * 60 * 1000);
    if (typeof temporizador.unref === 'function') temporizador.unref();
    return temporizador;
}

module.exports = {
    primerNombre,
    mensajeParaSocio,
    listarCasos,
    asegurarRecordatorios,
    crearNotificacionResumen,
    resumenParaAdmin,
    revisarVencimientos,
    iniciarRecordatorios
};
