// GYMMATE - Pruebas unitarias de las utilidades compartidas (public/utils.js)
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../public/utils');

test('parsearDecimal interpreta formatos con punto y coma decimal', () => {
    assert.equal(U.parsearDecimal('1,234.56'), 1234.56);
    assert.equal(U.parsearDecimal('1.234,56'), 1234.56);
    assert.equal(U.parsearDecimal('25'), 25);
    assert.equal(U.parsearDecimal('25.50'), 25.5);
    assert.equal(U.parsearDecimal('$ 12.50'), 12.5);
    assert.equal(U.parsearDecimal('0.75'), 0.75);
    assert.equal(U.parsearDecimal(42), 42);
    assert.ok(Number.isNaN(U.parsearDecimal('')));
    assert.ok(Number.isNaN(U.parsearDecimal('abc')));
    assert.ok(Number.isNaN(U.parsearDecimal(null)));
});

test('redondear2 y redondear4 evitan errores de coma flotante', () => {
    assert.equal(U.redondear2(1.005), 1.01);
    assert.equal(U.redondear2(12.345), 12.35);
    assert.equal(U.redondear4(1.23456), 1.2346);
});

test('escHTML escapa caracteres peligrosos', () => {
    assert.equal(U.escHTML('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
    assert.equal(U.escHTML("a & b 'c'"), 'a &amp; b &#39;c&#39;');
    assert.equal(U.escHTML(null), '');
    assert.equal(U.escHTML(0), '0');
});

test('normalizarTexto quita acentos y espacios', () => {
    assert.equal(U.normalizarTexto('  José María  '), 'jose maria');
    assert.equal(U.normalizarTexto('Peña'), 'pena');
    assert.equal(U.normalizarTexto(null), '');
});

test('formatearDUI agrupa 8 digitos y guion + verificador', () => {
    assert.equal(U.formatearDUI('012345678'), '01234567-8');
    assert.equal(U.formatearDUI('01234567-8'), '01234567-8');
    assert.equal(U.formatearDUI('1234'), '1234');
    assert.equal(U.formatearDUI(''), '');
});

test('fechas: sumar, restar, normalizar y formatear', () => {
    assert.equal(U.sumarDias('2026-01-31', 1), '2026-02-01');
    assert.equal(U.sumarDias('2024-02-28', 1), '2024-02-29');
    assert.equal(U.sumarDias('2026-12-31', 1), '2027-01-01');
    assert.equal(U.sumarDias('2026-12-20', -5), '2026-12-15');
    assert.equal(U.diferenciaDias('2026-01-01', '2026-01-31'), 30);
    assert.equal(U.diferenciaDias('2026-03-01', '2026-02-28'), -1);
    assert.equal(U.normalizarFechaISO('2026-12-25'), '2026-12-25');
    assert.equal(U.normalizarFechaISO('25/12/2026'), '2026-12-25');
    assert.equal(U.normalizarFechaISO('2026-02-30'), '');
    assert.equal(U.formatearFecha('2026-12-25'), '25/12/2026');
    assert.equal(U.formatearFecha(''), '');
    assert.equal(U.formatearFechaLarga('2026-12-25'), '25 dic 2026');
    assert.equal(U.nombreMesLargo(12), 'diciembre');
    assert.equal(U.nombreMesCorto(2026, 1), 'ene 26');
    assert.equal(U.formatearHora('2026-12-25 09:05:00'), '09:05');
});

test('telefono: normaliza con codigo de pais y arma enlace wa.me', () => {
    assert.equal(U.normalizarTelefono('7100-1234', '503'), '50371001234');
    assert.equal(U.normalizarTelefono('+503 7100 1234', '503'), '50371001234');
    assert.equal(U.normalizarTelefono('00503 7100 1234', '503'), '50371001234');
    assert.equal(U.normalizarTelefono('', '503'), '');
    assert.equal(U.enlaceWhatsApp('7100-1234', 'Hola mundo', '503'), 'https://wa.me/50371001234?text=Hola%20mundo');
    assert.equal(U.enlaceWhatsApp('', 'Hola', '503'), '');
    assert.equal(U.enlaceWhatsApp('123', 'Hola', '503'), '');
});

test('aplicarPlantilla reemplaza variables y conserva las desconocidas', () => {
    assert.equal(U.aplicarPlantilla('Hola {nombre}, {falta}', { nombre: 'Ana' }), 'Hola Ana, {falta}');
    assert.equal(U.aplicarPlantilla('', { nombre: 'Ana' }), '');
    assert.equal(U.aplicarPlantilla('Plan {plan} de {gym}', { plan: 'Mensual', gym: 'GYMMATE' }), 'Plan Mensual de GYMMATE');
});

test('estadoMembresia clasifica activo, por vencer, vencido e inactivo', () => {
    const hoy = '2026-12-20';
    assert.deepEqual(
        U.estadoMembresia({ Activo: 1, FechaVencimiento: '2026-12-22' }, hoy, 3),
        { clave: 'por_vencer', estado: 'Por vencer', diasRestantes: 2 }
    );
    assert.deepEqual(
        U.estadoMembresia({ Activo: 1, FechaVencimiento: '2026-12-20' }, hoy, 3),
        { clave: 'por_vencer', estado: 'Por vencer', diasRestantes: 0 }
    );
    assert.deepEqual(
        U.estadoMembresia({ Activo: 1, FechaVencimiento: '2026-12-19' }, hoy, 3),
        { clave: 'vencido', estado: 'Vencido', diasRestantes: -1 }
    );
    assert.deepEqual(
        U.estadoMembresia({ Activo: 1, FechaVencimiento: '2027-01-15' }, hoy, 3),
        { clave: 'activo', estado: 'Activo', diasRestantes: 26 }
    );
    assert.equal(U.estadoMembresia({ Activo: 0, FechaVencimiento: '2027-01-15' }, hoy, 3).clave, 'inactivo');
    assert.equal(U.estadoMembresia({ Activo: 1, FechaVencimiento: null }, hoy, 3).clave, 'activo');
});

test('textoDiasRestantes usa lenguaje natural', () => {
    assert.equal(U.textoDiasRestantes(0), 'Vence hoy');
    assert.equal(U.textoDiasRestantes(1), 'Vence mañana');
    assert.equal(U.textoDiasRestantes(5), 'Vence en 5 días');
    assert.equal(U.textoDiasRestantes(-1), 'Venció ayer');
    assert.equal(U.textoDiasRestantes(-3), 'Vencido hace 3 días');
    assert.equal(U.textoDiasRestantes(null), 'Sin vencimiento');
});

test('calcularRenovacion suma dias si la membresia sigue vigente', () => {
    // Vence el 31/12/2026 y paga 30 dias el 20/12/2026 -> base 31/12 -> 30/01/2027
    assert.deepEqual(U.calcularRenovacion('2026-12-31', 30, '2026-12-20', '2026-12-20'), {
        base: '2026-12-31',
        periodoDesde: '2027-01-01',
        nuevoVencimiento: '2027-01-30'
    });
    // Vence hoy: el periodo arranca hoy y suma los dias.
    assert.deepEqual(U.calcularRenovacion('2026-12-20', 7, '2026-12-20', '2026-12-20'), {
        base: '2026-12-20',
        periodoDesde: '2026-12-20',
        nuevoVencimiento: '2026-12-27'
    });
    // Vencida: cuenta desde la fecha de pago.
    assert.deepEqual(U.calcularRenovacion('2026-12-01', 30, '2026-12-20', '2026-12-20'), {
        base: '2026-12-20',
        periodoDesde: '2026-12-20',
        nuevoVencimiento: '2027-01-19'
    });
    // Sin vencimiento previo.
    assert.equal(U.calcularRenovacion('', 15, '2026-12-20', '2026-12-20').nuevoVencimiento, '2027-01-04');
});

test('calcularResultado obtiene ganancia, perdida y margen', () => {
    assert.deepEqual(U.calcularResultado(1500, 750), {
        ingresos: 1500, gastos: 750, resultado: 750, margen: 50, esPerdida: false
    });
    assert.deepEqual(U.calcularResultado(400, 520), {
        ingresos: 400, gastos: 520, resultado: -120, margen: -30, esPerdida: true
    });
    // Sin ingresos no hay margen (evita division por cero).
    assert.deepEqual(U.calcularResultado(0, 0), {
        ingresos: 0, gastos: 0, resultado: 0, margen: 0, esPerdida: false
    });
    assert.deepEqual(U.calcularResultado(0, 80), {
        ingresos: 0, gastos: 80, resultado: -80, margen: 0, esPerdida: true
    });
    // Redondeo a dos decimales.
    const r = U.calcularResultado(1000.005, 333.335);
    assert.equal(r.ingresos, 1000.01);
    assert.equal(r.resultado, U.redondear2(r.ingresos - r.gastos));
    assert.equal(U.calcularResultado(100, 100).margen, 0);
});

test('variacionPorcentual compara contra el periodo anterior', () => {
    assert.equal(U.variacionPorcentual(1500, 1000), 50);
    assert.equal(U.variacionPorcentual(750, 500), 50);
    assert.equal(U.variacionPorcentual(800, 1000), -20);
    assert.equal(U.variacionPorcentual(0, 1000), -100);
    // Sin base de comparacion: null si hay datos nuevos; 0 si ambos son cero.
    assert.equal(U.variacionPorcentual(500, 0), null);
    assert.equal(U.variacionPorcentual(0, 0), 0);
    assert.equal(U.variacionPorcentual(333.34, 200), 66.67);
});

test('generarCSV agrega BOM, escapa celdas y neutraliza formulas', () => {
    const csv = U.generarCSV(
        [
            { Nombre: 'Ana López', Nota: 'Hola; mundo', Monto: 25 },
            { Nombre: '=SUM(A1:A2)', Nota: 'Dijo "hola"', Monto: 10 }
        ],
        [
            { clave: 'Nombre', titulo: 'Nombre' },
            { clave: 'Nota', titulo: 'Nota' },
            { clave: 'Monto', titulo: 'Monto' }
        ]
    );
    assert.ok(csv.startsWith('\uFEFF'));
    const lineas = csv.slice(1).split('\r\n');
    assert.equal(lineas[0], 'Nombre;Nota;Monto');
    assert.equal(lineas[1], 'Ana López;"Hola; mundo";25');
    assert.equal(lineas[2], '\'=SUM(A1:A2);"Dijo ""hola""";10');
    assert.equal(lineas[3], '');
});
