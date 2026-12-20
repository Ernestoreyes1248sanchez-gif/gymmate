// GYMMATE - Prueba rapida de conexion a la base de datos local.
// Uso:
//   npm run db:test            -> abre (o crea y siembra) la base real data/gymmate.db
//   node scripts/probar-conexion.js --memoria -> prueba con una base en memoria
const fs = require('fs');
const { abrirBaseDeDatos, rutaPorDefecto, leerConfig } = require('../src/db');

const TABLAS = [
    'Roles', 'Usuarios', 'Planes', 'Socios', 'Pagos', 'Gastos',
    'Asistencias', 'Recordatorios', 'Notificaciones', 'Configuracion'
];

function main() {
    const enMemoria = process.argv.includes('--memoria');
    const opciones = enMemoria
        ? { ruta: ':memory:', demo: true, silencioso: true }
        : { demo: process.env.GYMMATE_DEMO !== '0' };

    if (!enMemoria) {
        const ruta = rutaPorDefecto();
        console.log('Base de datos:', ruta, fs.existsSync(ruta) ? '(existente)' : '(se creara)');
    } else {
        console.log('Base de datos: en memoria (temporal de prueba)');
    }

    const db = abrirBaseDeDatos(opciones);
    try {
        console.log('Estado: CONECTADA (SQLite integrado de Node.js)');
        console.log('');
        console.log('Registros por tabla:');
        for (const t of TABLAS) {
            const n = Number(db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n) || 0;
            console.log('  ' + t.padEnd(16) + String(n).padStart(5));
        }
        const cfg = leerConfig(db);
        console.log('');
        console.log('Configuracion: gimnasio="' + cfg.NombreGym + '", moneda="' + cfg.SimboloMoneda + '", diasAviso=' + cfg.DiasAviso + ', whatsappAdmin=' + (cfg.WhatsappAdmin || '(sin configurar)'));
    } finally {
        try { db.close(); } catch (e) { /* ya cerrada */ }
    }
}

main();
