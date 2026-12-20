// GYMMATE - Reinicia la base de datos local y vuelve a sembrar los datos demo.
// ATENCION: elimina todos los datos guardados en la base (socios, pagos, etc.).
// Uso: npm run seed:reset  (requiere escribir --confirmar para no borrar por error)
const fs = require('fs');
const path = require('path');
const { abrirBaseDeDatos, rutaPorDefecto } = require('../src/db');

const CONFIRMAR = process.argv.includes('--confirmar');

function borrarArchivo(ruta) {
    try {
        if (fs.existsSync(ruta)) fs.unlinkSync(ruta);
    } catch (err) {
        console.error('No se pudo eliminar ' + ruta + ': ' + err.message);
        process.exitCode = 1;
        throw err;
    }
}

function main() {
    const ruta = rutaPorDefecto();
    if (!CONFIRMAR) {
        console.log('Esto eliminara la base de datos y todos sus datos:');
        console.log('  ' + ruta);
        console.log('');
        console.log('Si deseas continuar ejecuta: npm run seed:reset -- --confirmar');
        return;
    }

    for (const sufijo of ['', '-wal', '-shm']) {
        borrarArchivo(ruta + sufijo);
    }
    console.log('Base de datos anterior eliminada.');

    const db = abrirBaseDeDatos({ ruta, demo: true });
    try {
        const contar = (t) => Number(db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n) || 0;
        console.log('Base de datos demo creada de nuevo en:');
        console.log('  ' + path.resolve(ruta));
        console.log('');
        console.log('Datos sembrados: ' + contar('Socios') + ' socios, ' + contar('Planes') + ' planes, ' +
            contar('Pagos') + ' pagos, ' + contar('Gastos') + ' gastos, ' + contar('Asistencias') + ' asistencias.');
        console.log('');
        console.log('Cuentas de demostracion:');
        console.log('  Administrador: admin / admin123');
        console.log('  Recepcionista: recepcion / recepcion123');
        console.log('  Entrenador:    entrenador / entrenador123');
    } finally {
        try { db.close(); } catch (e) { /* ya cerrada */ }
    }
}

try {
    main();
} catch (err) {
    console.error('Error: ' + (err && err.message ? err.message : err));
    process.exitCode = 1;
}
