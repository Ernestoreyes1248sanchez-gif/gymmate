// GYMMATE - Pruebas de integracion de la API (servidor Express + SQLite temporal)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

// Entorno de pruebas: secreto JWT fijo y sin WhatsApp Cloud API (modo manual).
process.env.JWT_SECRET = 'clave-de-pruebas-gymmate-2026-solo-tests';
process.env.GYMMATE_DEMO = '1';
delete process.env.WHATSAPP_TOKEN;
delete process.env.WHATSAPP_PHONE_NUMBER_ID;
delete process.env.GYMMATE_DB;

const U = require('../public/utils');
const { abrirBaseDeDatos } = require('../src/db');
const { crearServidor } = require('../server');

test('API GYMMATE', async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gymmate-test-'));
    const rutaDb = path.join(dir, 'test.db');
    const db = abrirBaseDeDatos({ ruta: rutaDb, demo: true, silencioso: true });
    const app = crearServidor(db);
    const server = await new Promise((resolve, reject) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
        s.on('error', reject);
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    const hoy = U.hoyISO();

    async function pedir(metodo, ruta, opciones = {}) {
        const { token, body } = opciones;
        const headers = {};
        if (token) headers.Authorization = 'Bearer ' + token;
        if (body !== undefined) headers['Content-Type'] = 'application/json';
        const resp = await fetch(base + ruta, {
            method: metodo,
            headers,
            body: body !== undefined ? JSON.stringify(body) : undefined
        });
        const texto = await resp.text();
        let data = texto;
        try { data = JSON.parse(texto); } catch (e) { /* respuesta no JSON */ }
        return { status: resp.status, data, headers: resp.headers };
    }

    async function login(usuario, contrasena) {
        return pedir('POST', '/api/login', { body: { usuario, contrasena } });
    }

    const ctx = { tokens: {}, socios: {}, planes: {} };

    t.after(async () => {
        await new Promise((resolve) => {
            try { if (typeof server.closeAllConnections === 'function') server.closeAllConnections(); } catch (e) { /* nada */ }
            try { server.close(() => resolve()); } catch (e) { resolve(); }
            setTimeout(resolve, 1500);
        });
        try { db.close(); } catch (e) { /* ya cerrada */ }
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* archivo en uso */ }
    });

    // ------------------------------------------------------------
    await t.test('salud, cabeceras de seguridad y CSP', async () => {
        const r = await pedir('GET', '/api/health');
        assert.equal(r.status, 200);
        assert.equal(r.data.success, true);
        assert.equal(r.data.app, 'GYMMATE');
        assert.equal(r.data.baseDatos, 'sqlite');
        assert.equal(r.data.whatsappCloud, false);
        const csp = r.headers.get('content-security-policy') || '';
        assert.match(csp, /script-src 'self'/);
        assert.match(csp, /object-src 'none'/);
        assert.match(csp, /frame-ancestors 'none'/);
        assert.equal(r.headers.get('x-frame-options'), 'DENY');
        assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
        assert.equal(r.headers.get('x-powered-by'), null);
    });

    // ------------------------------------------------------------
    await t.test('login: solo Administrador, credenciales invalidas y cuentas de otros roles rechazadas', async () => {
        assert.equal((await login('admin', 'mala')).status, 401);
        assert.equal((await login('', '')).status, 400);
        assert.equal((await login('noexiste', 'x123456')).status, 401);

        const admin = await login('admin', 'admin123');
        assert.equal(admin.status, 200);
        assert.equal(admin.data.rol, 'Administrador');
        assert.equal(typeof admin.data.token, 'string');
        ctx.tokens.admin = admin.data.token;

        // Las cuentas demo de Recepcionista/Entrenador ya no existen en el sistema.
        assert.equal((await login('recepcion', 'recepcion123')).status, 401);
        assert.equal((await login('entrenador', 'entrenador123')).status, 401);

        // Defensa adicional: una cuenta legada de otro rol no puede entrar ni usar su token.
        const rolLegacy = Number(db.prepare("INSERT INTO Roles (Nombre) VALUES ('Recepcionista')").run().lastInsertRowid);
        const idLegacy = Number(db.prepare(
            "INSERT INTO Usuarios (NombreCompleto, Usuario, Email, Contrasena, IdRol, Estado) VALUES ('Cuenta Legada', 'legacy', NULL, ?, ?, 'Activo')"
        ).run(bcrypt.hashSync('legacy123', 4), rolLegacy).lastInsertRowid);
        const loginLegacy = await login('legacy', 'legacy123');
        assert.equal(loginLegacy.status, 403);
        assert.match(loginLegacy.data.message, /Administrador/);
        const tokenLegacy = jwt.sign({ sub: idLegacy }, process.env.JWT_SECRET, { expiresIn: '1h' });
        assert.equal((await pedir('GET', '/api/auth/me', { token: tokenLegacy })).status, 403);
        db.prepare('DELETE FROM Usuarios WHERE Id = ?').run(idLegacy);
        db.prepare('DELETE FROM Roles WHERE Id = ?').run(rolLegacy);

        const me = await pedir('GET', '/api/auth/me', { token: ctx.tokens.admin });
        assert.equal(me.status, 200);
        assert.equal(me.data.rol, 'Administrador');
    });

    await t.test('migracion: al iniciar se limpian roles y cuentas distintos de Administrador', () => {
        const rutaVieja = path.join(dir, 'legacy.db');
        let vieja = abrirBaseDeDatos({ ruta: rutaVieja, demo: false, silencioso: true });
        const rolRec = Number(vieja.prepare("INSERT INTO Roles (Nombre) VALUES ('Recepcionista')").run().lastInsertRowid);
        vieja.prepare(
            "INSERT INTO Usuarios (NombreCompleto, Usuario, Email, Contrasena, IdRol, Estado) VALUES ('Recep Legada', 'recep_legacy', NULL, ?, ?, 'Activo')"
        ).run(bcrypt.hashSync('legacy123', 4), rolRec);
        vieja.close();

        vieja = abrirBaseDeDatos({ ruta: rutaVieja, demo: false, silencioso: true });
        try {
            const roles = vieja.prepare('SELECT Nombre FROM Roles').all().map(r => r.Nombre);
            assert.deepEqual(roles, ['Administrador']);
            const usuarios = vieja.prepare('SELECT Usuario FROM Usuarios').all().map(u => u.Usuario);
            assert.deepEqual(usuarios, ['admin']);
        } finally {
            vieja.close();
        }
    });

    await t.test('rutas protegidas rechazan peticiones sin token o con token invalido', async () => {
        assert.equal((await pedir('GET', '/api/dashboard')).status, 401);
        assert.equal((await pedir('GET', '/api/socios')).status, 401);
        assert.equal((await pedir('GET', '/api/dashboard', { token: 'token.falso.invalido' })).status, 401);
        assert.equal((await pedir('GET', '/api/auth/me', { token: ctx.tokens.admin })).status, 200);
    });

    // ------------------------------------------------------------
    await t.test('dashboard: conteos de socios y finanzas del demo', async () => {
        const r = await pedir('GET', '/api/dashboard', { token: ctx.tokens.admin });
        assert.equal(r.status, 200);
        const d = r.data.data;
        assert.equal(d.conteo.total, 8);
        assert.equal(d.conteo.vigentes, 5);
        assert.equal(d.conteo.activos, 2);
        assert.equal(d.conteo.porVencer, 3);
        assert.equal(d.conteo.vencidos, 2);
        assert.equal(d.conteo.inactivos, 1);
        assert.equal(d.porVencer.length, 3);
        assert.equal(d.vencidosRecientes.length, 2);
        assert.equal(d.recordatoriosPendientes, 0);
        assert.ok(Array.isArray(d.serie) && d.serie.length >= 1);
        assert.equal(typeof d.finanzas.ingresosMes, 'number');
        assert.equal(typeof d.finanzas.gastosMes, 'number');
    });

    // ------------------------------------------------------------
    await t.test('roles: rol unico Administrador con acceso a todas las secciones', async () => {
        const roles = await pedir('GET', '/api/roles', { token: ctx.tokens.admin });
        assert.equal(roles.status, 200);
        assert.equal(roles.data.data.length, 1);
        assert.equal(roles.data.data[0].Nombre, 'Administrador');

        for (const ruta of ['/api/usuarios', '/api/pagos', '/api/gastos', '/api/recordatorios',
            '/api/socios', '/api/planes', '/api/asistencias', '/api/configuracion', '/api/dashboard']) {
            assert.equal((await pedir('GET', ruta, { token: ctx.tokens.admin })).status, 200, ruta);
        }

        const usuarios = await pedir('GET', '/api/usuarios', { token: ctx.tokens.admin });
        assert.equal(usuarios.status, 200);
        assert.equal(usuarios.data.data.length, 1);
        assert.equal(usuarios.data.data[0].Rol, 'Administrador');
    });

    // ------------------------------------------------------------
    await t.test('socios: listado, filtros, busqueda y ficha', async () => {
        const todos = await pedir('GET', '/api/socios?estado=todos', { token: ctx.tokens.admin });
        assert.equal(todos.status, 200);
        assert.equal(todos.data.data.length, 8);
        assert.equal(todos.data.conteo.total, 8);
        assert.equal(todos.data.conteo.porVencer, 3);
        ctx.socios.ana = todos.data.data.find(s => s.Nombre.startsWith('Ana'));
        ctx.socios.carlos = todos.data.data.find(s => s.Nombre.startsWith('Carlos'));
        ctx.socios.maria = todos.data.data.find(s => s.Nombre.startsWith('María'));
        ctx.socios.luis = todos.data.data.find(s => s.Nombre.startsWith('Luis'));
        ctx.socios.roberto = todos.data.data.find(s => s.Nombre.startsWith('Roberto'));
        assert.ok(ctx.socios.ana && ctx.socios.carlos && ctx.socios.maria && ctx.socios.luis && ctx.socios.roberto);
        assert.equal(ctx.socios.ana.ClaveEstado, 'por_vencer');
        assert.equal(ctx.socios.ana.DiasRestantes, 2);
        assert.equal(ctx.socios.carlos.ClaveEstado, 'vencido');
        assert.equal(ctx.socios.maria.ClaveEstado, 'activo');
        assert.equal(ctx.socios.roberto.ClaveEstado, 'inactivo');

        const porVencer = await pedir('GET', '/api/socios?estado=por_vencer', { token: ctx.tokens.admin });
        assert.equal(porVencer.data.data.length, 3);
        const busqueda = await pedir('GET', '/api/socios?buscar=ana%20maria', { token: ctx.tokens.admin });
        assert.equal(busqueda.data.data.length, 1);
        assert.equal(busqueda.data.data[0].Nombre, 'Ana María López');
        // La busqueda ignora acentos y mayusculas.
        const busqueda2 = await pedir('GET', '/api/socios?buscar=MARIA%20JOSE', { token: ctx.tokens.admin });
        assert.equal(busqueda2.data.data.length, 1);
        assert.equal(busqueda2.data.data[0].Nombre, 'María José Hernández');

        const ficha = await pedir('GET', '/api/socios/' + ctx.socios.ana.Id, { token: ctx.tokens.admin });
        assert.equal(ficha.status, 200);
        assert.ok(Array.isArray(ficha.data.data.pagos) && ficha.data.data.pagos.length >= 1);
        assert.ok(Array.isArray(ficha.data.data.asistencias));
    });

    await t.test('socios: alta con pago inicial, edicion, baja logica y reactivacion', async () => {
        const planes = await pedir('GET', '/api/planes', { token: ctx.tokens.admin });
        ctx.planes.lista = planes.data.data;
        const mensual = ctx.planes.lista.find(p => p.Nombre === 'Mensual');
        assert.ok(mensual);
        assert.equal(ctx.planes.lista.length, 5);

        const correoMalo = await pedir('POST', '/api/socios', {
            token: ctx.tokens.admin,
            body: { Nombre: 'Correo Malo', Email: 'no-es-correo' }
        });
        assert.equal(correoMalo.status, 400);

        const sinNombre = await pedir('POST', '/api/socios', { token: ctx.tokens.admin, body: { Telefono: '7000-0000' } });
        assert.equal(sinNombre.status, 400);

        const creado = await pedir('POST', '/api/socios', {
            token: ctx.tokens.admin,
            body: {
                Nombre: 'Socio Prueba',
                Telefono: '7000-1111',
                Email: 'socio.prueba@ejemplo.com',
                DUI: '01234567-8',
                Direccion: 'Calle de prueba',
                IdPlan: mensual.Id,
                FechaInscripcion: hoy,
                Pago: { Monto: 25, Metodo: 'Tarjeta', FechaPago: hoy }
            }
        });
        assert.equal(creado.status, 201);
        const nuevo = creado.data.data;
        ctx.socios.nuevo = nuevo;
        assert.equal(nuevo.Nombre, 'Socio Prueba');
        assert.equal(nuevo.FechaVencimiento, U.sumarDias(hoy, 30));
        assert.equal(nuevo.ClaveEstado, 'activo');
        assert.equal(nuevo.DiasRestantes, 30);

        const ficha = await pedir('GET', '/api/socios/' + nuevo.Id, { token: ctx.tokens.admin });
        assert.equal(ficha.status, 200);
        assert.equal(ficha.data.data.pagos.length, 1);
        assert.equal(ficha.data.data.pagos[0].Concepto, 'Membresía');
        assert.equal(ficha.data.data.pagos[0].Monto, 25);
        assert.equal(ficha.data.data.pagos[0].PlanNombre, 'Mensual');

        // Edicion
        const editado = await pedir('PUT', '/api/socios/' + nuevo.Id, {
            token: ctx.tokens.admin,
            body: { Nombre: 'Socio Prueba Editado', Telefono: '7000-2222', Notas: 'Nota de prueba' }
        });
        assert.equal(editado.status, 200);
        assert.equal(editado.data.data.Nombre, 'Socio Prueba Editado');
        assert.equal(editado.data.data.Telefono, '7000-2222');
        assert.equal(editado.data.data.FechaVencimiento, nuevo.FechaVencimiento);

        // Baja logica
        const baja = await pedir('DELETE', '/api/socios/' + nuevo.Id, { token: ctx.tokens.admin });
        assert.equal(baja.status, 200);

        const trasBaja = await pedir('GET', '/api/socios/' + nuevo.Id, { token: ctx.tokens.admin });
        assert.equal(trasBaja.data.data.socio.Activo, 0);
        assert.equal(trasBaja.data.data.socio.ClaveEstado, 'inactivo');
        assert.equal(trasBaja.data.data.pagos.length, 1, 'el historial de pagos se conserva');

        // Reactivar
        const reactivado = await pedir('POST', '/api/socios/' + nuevo.Id + '/reactivar', { token: ctx.tokens.admin });
        assert.equal(reactivado.status, 200);
        assert.equal(reactivado.data.data.Activo, 1);

        // Enlace de WhatsApp
        const enlace = await pedir('GET', '/api/socios/' + nuevo.Id + '/enlace-whatsapp', { token: ctx.tokens.admin });
        assert.equal(enlace.status, 200);
        assert.match(enlace.data.url, /^https:\/\/wa\.me\/50370002222\?text=/);
    });

    // ------------------------------------------------------------
    await t.test('planes: solo el administrador crea, edita y elimina', async () => {
        const planes = await pedir('GET', '/api/planes', { token: ctx.tokens.admin });
        const mensual = planes.data.data.find(p => p.Nombre === 'Mensual');
        assert.equal(mensual.Precio, 25);
        assert.equal(mensual.DuracionDias, 30);

        const creado = await pedir('POST', '/api/planes', {
            token: ctx.tokens.admin,
            body: { Nombre: 'Plan Prueba', Precio: 12.5, DuracionDias: 20, Descripcion: 'Plan temporal' }
        });
        assert.equal(creado.status, 201);
        const plan = creado.data.data;
        assert.equal(plan.Nombre, 'Plan Prueba');
        assert.equal(plan.Precio, 12.5);

        const duplicado = await pedir('POST', '/api/planes', {
            token: ctx.tokens.admin,
            body: { Nombre: 'plan prueba', Precio: 5, DuracionDias: 5 }
        });
        assert.equal(duplicado.status, 409);

        const invalido = await pedir('POST', '/api/planes', {
            token: ctx.tokens.admin,
            body: { Nombre: 'Plan Cero', Precio: 5, DuracionDias: 0 }
        });
        assert.equal(invalido.status, 400);

        const editado = await pedir('PUT', '/api/planes/' + plan.Id, {
            token: ctx.tokens.admin,
            body: { Nombre: 'Plan Prueba', Precio: 15, DuracionDias: 25, Descripcion: 'Actualizado' }
        });
        assert.equal(editado.status, 200);
        assert.equal(editado.data.data.Precio, 15);
        assert.equal(editado.data.data.DuracionDias, 25);

        const nombreDuplicado = await pedir('PUT', '/api/planes/' + plan.Id, {
            token: ctx.tokens.admin,
            body: { Nombre: 'Mensual' }
        });
        assert.equal(nombreDuplicado.status, 409);

        // Un plan en uso no se elimina; uno sin uso si.
        const enUso = await pedir('DELETE', '/api/planes/' + mensual.Id, { token: ctx.tokens.admin });
        assert.equal(enUso.status, 400);

        const eliminado = await pedir('DELETE', '/api/planes/' + plan.Id, { token: ctx.tokens.admin });
        assert.equal(eliminado.status, 200);
    });

    // ------------------------------------------------------------
    await t.test('pagos: renovacion suma dias si esta vigente y anulacion', async () => {
        const planes = await pedir('GET', '/api/planes', { token: ctx.tokens.admin });
        const mensual = planes.data.data.find(p => p.Nombre === 'Mensual');
        ctx.planes.mensual = mensual;

        // Carlos esta vencido (ayer): renueva desde hoy -> +30 dias desde hoy.
        const renovado = await pedir('POST', '/api/pagos', {
            token: ctx.tokens.admin,
            body: { IdSocio: ctx.socios.carlos.Id, IdPlan: mensual.Id, Monto: 25, Metodo: 'Efectivo', FechaPago: hoy, Renovar: true }
        });
        assert.equal(renovado.status, 201);
        assert.equal(renovado.data.data.socio.FechaVencimiento, U.sumarDias(hoy, 30));
        assert.equal(renovado.data.data.socio.ClaveEstado, 'activo');
        ctx.pagos = { renovado: renovado.data.data.pago };

        // Si la membresia sigue vigente, los dias se suman al vencimiento actual.
        const vigente = ctx.socios.maria; // vence en +14 dias
        const renovadoVigente = await pedir('POST', '/api/pagos', {
            token: ctx.tokens.admin,
            body: { IdSocio: vigente.Id, IdPlan: mensual.Id, Monto: 25, FechaPago: hoy, Renovar: true }
        });
        assert.equal(renovadoVigente.status, 201);
        assert.equal(renovadoVigente.data.data.socio.FechaVencimiento, U.sumarDias(hoy, 14 + 30));
        assert.equal(renovadoVigente.data.data.pago.PeriodoDesde, U.sumarDias(hoy, 15));

        // Venta que no renueva membresia (producto)
        const producto = await pedir('POST', '/api/pagos', {
            token: ctx.tokens.admin,
            body: { IdSocio: ctx.socios.maria.Id, Concepto: 'Producto', Monto: 7.5, Metodo: 'Efectivo', FechaPago: hoy, Renovar: false, Notas: 'Botella' }
        });
        assert.equal(producto.status, 201);
        assert.equal(producto.data.data.pago.PlanNombre, null);
        assert.equal(producto.data.data.pago.Concepto, 'Producto');

        // Listado con totales
        const lista = await pedir('GET', '/api/pagos?desde=' + hoy + '&hasta=' + hoy, { token: ctx.tokens.admin });
        assert.equal(lista.status, 200);
        assert.ok(lista.data.totales.ingresos >= 57.5);
        ctx.pagos.producto = producto.data.data.pago;

        // Anular y repetir
        const anulado = await pedir('POST', '/api/pagos/' + producto.data.data.pago.Id + '/anular', { token: ctx.tokens.admin });
        assert.equal(anulado.status, 200);
        assert.equal((await pedir('POST', '/api/pagos/' + producto.data.data.pago.Id + '/anular', { token: ctx.tokens.admin })).status, 400);

        const lista2 = await pedir('GET', '/api/pagos?desde=' + hoy + '&hasta=' + hoy, { token: ctx.tokens.admin });
        assert.ok(lista2.data.totales.ingresos <= lista.data.totales.ingresos - 7.5 + 0.001);
        assert.ok(lista2.data.totales.anulados >= 1);
    });

    // ------------------------------------------------------------
    await t.test('gastos: registro, validaciones y anulacion', async () => {
        const creado = await pedir('POST', '/api/gastos', {
            token: ctx.tokens.admin,
            body: { Descripcion: 'Gasto de prueba', Categoria: 'Servicios', Monto: 10.5, Fecha: hoy, Notas: 'Recibo 001' }
        });
        assert.equal(creado.status, 201);
        const gasto = creado.data.data;
        assert.equal(gasto.Descripcion, 'Gasto de prueba');

        const cero = await pedir('POST', '/api/gastos', { token: ctx.tokens.admin, body: { Descripcion: 'Cero', Monto: 0 } });
        assert.equal(cero.status, 400);

        const lista = await pedir('GET', '/api/gastos?desde=' + hoy + '&hasta=' + hoy, { token: ctx.tokens.admin });
        assert.equal(lista.status, 200);
        assert.ok(lista.data.totales.gastos >= 10.5);
        assert.ok(Array.isArray(lista.data.categorias) && lista.data.categorias.includes('Renta'));
        assert.ok(lista.data.data.some(g => g.Id === gasto.Id));

        assert.equal((await pedir('POST', '/api/gastos/' + gasto.Id + '/anular', { token: ctx.tokens.admin })).status, 200);
        assert.equal((await pedir('POST', '/api/gastos/' + gasto.Id + '/anular', { token: ctx.tokens.admin })).status, 400);

        const lista2 = await pedir('GET', '/api/gastos?desde=' + hoy + '&hasta=' + hoy, { token: ctx.tokens.admin });
        assert.ok(lista2.data.totales.gastos <= lista.data.totales.gastos - 10.5 + 0.001);
    });

    // ------------------------------------------------------------
    await t.test('asistencia: check-in, duplicados, vencidos, inactivos y eliminacion', async () => {
        const ok = await pedir('POST', '/api/asistencias', {
            token: ctx.tokens.admin,
            body: { IdSocio: ctx.socios.ana.Id, Fecha: hoy }
        });
        assert.equal(ok.status, 201);
        assert.ok(ok.data.data.Hora);
        ctx.asistencia = ok.data.data;

        // Duplicado el mismo dia
        const dup = await pedir('POST', '/api/asistencias', {
            token: ctx.tokens.admin,
            body: { IdSocio: ctx.socios.ana.Id, Fecha: hoy }
        });
        assert.equal(dup.status, 409);

        // Vencido no puede ingresar
        const vencido = await pedir('POST', '/api/asistencias', {
            token: ctx.tokens.admin,
            body: { IdSocio: ctx.socios.luis.Id, Fecha: hoy }
        });
        assert.equal(vencido.status, 400);
        assert.match(vencido.data.message, /venció/i);

        // Inactivo no puede ingresar
        const inactivo = await pedir('POST', '/api/asistencias', {
            token: ctx.tokens.admin,
            body: { IdSocio: ctx.socios.roberto.Id, Fecha: hoy }
        });
        assert.equal(inactivo.status, 400);

        // Fecha futura
        const futuro = await pedir('POST', '/api/asistencias', {
            token: ctx.tokens.admin,
            body: { IdSocio: ctx.socios.maria.Id, Fecha: U.sumarDias(hoy, 1) }
        });
        assert.equal(futuro.status, 400);

        const lista = await pedir('GET', '/api/asistencias?fecha=' + hoy, { token: ctx.tokens.admin });
        assert.equal(lista.status, 200);
        assert.ok(lista.data.data.some(a => a.IdSocio === ctx.socios.ana.Id && a.Fecha === hoy));

        // Eliminar y volver a registrar
        assert.equal((await pedir('DELETE', '/api/asistencias/' + ctx.asistencia.Id, { token: ctx.tokens.admin })).status, 200);

        // Tras eliminarla se puede volver a registrar
        const deNuevo = await pedir('POST', '/api/asistencias', {
            token: ctx.tokens.admin,
            body: { IdSocio: ctx.socios.ana.Id, Fecha: hoy }
        });
        assert.equal(deNuevo.status, 201);
    });

    // ------------------------------------------------------------
    await t.test('recordatorios: generar, aviso al administrador, enviar y marcar', async () => {
        // Antes de generar no hay pendientes
        const antes = await pedir('GET', '/api/recordatorios?estado=Pendiente', { token: ctx.tokens.admin });
        assert.equal(antes.status, 200);
        assert.equal(antes.data.conteo.pendientes, 0);
        assert.equal(antes.data.whatsappCloud, false);

        // Generar: Ana, Jose y Carmen estan por vencer; Luis esta vencido.
        // (Carlos ya fue renovado en la prueba de pagos, por eso ya no aparece.)
        const gen = await pedir('POST', '/api/recordatorios/generar', { token: ctx.tokens.admin });
        assert.equal(gen.status, 200);
        assert.equal(gen.data.data.creados, 4);
        assert.equal(gen.data.data.porVencer, 3);
        assert.equal(gen.data.data.vencidos, 1);
        assert.equal(gen.data.data.enviados, 0);

        // Generar de nuevo no duplica
        const gen2 = await pedir('POST', '/api/recordatorios/generar', { token: ctx.tokens.admin });
        assert.equal(gen2.data.data.creados, 0);

        const pend = await pedir('GET', '/api/recordatorios?estado=Pendiente', { token: ctx.tokens.admin });
        assert.equal(pend.data.data.length, 4);
        assert.equal(pend.data.conteo.pendientes, 4);
        const anaRec = pend.data.data.find(r => r.IdSocio === ctx.socios.ana.Id);
        assert.ok(anaRec);
        assert.equal(anaRec.Tipo, 'Por vencer');
        assert.match(anaRec.Mensaje, /^Hola Ana/);
        assert.match(anaRec.Mensaje, /GYMMATE Fitness/);
        assert.equal(anaRec.Telefono, ctx.socios.ana.Telefono);
        const luisRec = pend.data.data.find(r => r.IdSocio === ctx.socios.luis.Id);
        assert.equal(luisRec.Tipo, 'Vencido');

        // La notificacion de resumen para el panel se creo una sola vez
        const notis = await pedir('GET', '/api/notificaciones', { token: ctx.tokens.admin });
        assert.equal(notis.status, 200);
        assert.ok(notis.data.noLeidas >= 1);
        assert.ok(notis.data.data.some(n => n.Tipo === 'resumen_vencimientos'));

        // Aviso al administrador sin WhatsappAdmin configurado -> 400
        const sinAdmin = await pedir('GET', '/api/recordatorios/aviso-admin', { token: ctx.tokens.admin });
        assert.equal(sinAdmin.status, 400);

        // Configurar WhatsappAdmin
        const cfg = await pedir('PUT', '/api/configuracion', {
            token: ctx.tokens.admin,
            body: { WhatsappAdmin: '7100-9999' }
        });
        assert.equal(cfg.status, 200);
        assert.equal(cfg.data.data.WhatsappAdmin, '50371009999');

        const aviso = await pedir('GET', '/api/recordatorios/aviso-admin', { token: ctx.tokens.admin });
        assert.equal(aviso.status, 200);
        assert.match(aviso.data.url, /^https:\/\/wa\.me\/50371009999\?text=/);
        assert.match(aviso.data.mensaje, /GYMMATE Fitness/);
        assert.equal(aviso.data.porVencer, 3);
        assert.equal(aviso.data.vencidos, 1);

        // Enviar en modo manual: devuelve url wa.me y no marca como enviado
        const r1 = pend.data.data.find(r => r.Id !== anaRec.Id);
        const env = await pedir('POST', '/api/recordatorios/' + r1.Id + '/enviar', { token: ctx.tokens.admin });
        assert.equal(env.status, 200);
        assert.equal(env.data.enviado, false);
        assert.match(env.data.url, /^https:\/\/wa\.me\//);

        const marcar = await pedir('POST', '/api/recordatorios/' + r1.Id + '/marcar-enviado', { token: ctx.tokens.admin });
        assert.equal(marcar.status, 200);
        assert.equal((await pedir('POST', '/api/recordatorios/' + r1.Id + '/marcar-enviado', { token: ctx.tokens.admin })).status, 400);

        const trasMarcar = await pedir('GET', '/api/recordatorios?estado=Pendiente', { token: ctx.tokens.admin });
        assert.equal(trasMarcar.data.conteo.pendientes, 3);
        const enviados = await pedir('GET', '/api/recordatorios?estado=Enviado', { token: ctx.tokens.admin });
        assert.equal(enviados.data.conteo.enviados, 1);
        assert.equal(enviados.data.data[0].Id, r1.Id);

        // Renovar a Ana elimina su recordatorio pendiente y actualiza su vencimiento
        const pagoAna = await pedir('POST', '/api/pagos', {
            token: ctx.tokens.admin,
            body: { IdSocio: ctx.socios.ana.Id, IdPlan: ctx.planes.mensual.Id, Monto: 25, FechaPago: hoy, Renovar: true }
        });
        assert.equal(pagoAna.status, 201);
        // Vencia en hoy+2 (sigue vigente): +30 dias al vencimiento actual.
        assert.equal(pagoAna.data.data.socio.FechaVencimiento, U.sumarDias(hoy, 32));

        const trasRenovar = await pedir('GET', '/api/recordatorios?estado=Pendiente', { token: ctx.tokens.admin });
        assert.equal(trasRenovar.data.conteo.pendientes, 2);
        assert.ok(!trasRenovar.data.data.some(r => r.IdSocio === ctx.socios.ana.Id));

        // Marcar notificaciones como leidas
        const leer = await pedir('POST', '/api/notificaciones/leer', { token: ctx.tokens.admin });
        assert.equal(leer.status, 200);
        const notis2 = await pedir('GET', '/api/notificaciones', { token: ctx.tokens.admin });
        assert.equal(notis2.data.noLeidas, 0);
    });

    // ------------------------------------------------------------
    await t.test('usuarios: solo administradores, alta, edicion, proteccion de la propia cuenta y baja', async () => {
        const roles = await pedir('GET', '/api/roles', { token: ctx.tokens.admin });
        assert.equal(roles.status, 200);
        assert.equal(roles.data.data.length, 1);
        assert.equal(roles.data.data[0].Nombre, 'Administrador');

        // Todas las cuentas se crean con el rol Administrador (aunque se envie otro IdRol).
        const creado = await pedir('POST', '/api/usuarios', {
            token: ctx.tokens.admin,
            body: {
                NombreCompleto: 'Administrador Prueba',
                Usuario: 'prueba',
                Email: 'prueba@gym.test',
                Contrasena: 'prueba123',
                IdRol: 99
            }
        });
        assert.equal(creado.status, 201);
        const u = creado.data.data;
        assert.equal(u.Usuario, 'prueba');
        assert.equal(u.Rol, 'Administrador');

        // Duplicado y validaciones
        assert.equal((await pedir('POST', '/api/usuarios', {
            token: ctx.tokens.admin,
            body: { NombreCompleto: 'Otro', Usuario: 'prueba', Contrasena: 'prueba123' }
        })).status, 409);
        assert.equal((await pedir('POST', '/api/usuarios', {
            token: ctx.tokens.admin,
            body: { NombreCompleto: 'Otro', Usuario: 'ab', Contrasena: 'prueba123' }
        })).status, 400);
        assert.equal((await pedir('POST', '/api/usuarios', {
            token: ctx.tokens.admin,
            body: { NombreCompleto: 'Otro', Usuario: 'otro.user', Contrasena: '123' }
        })).status, 400);

        // La nueva cuenta inicia sesion como Administrador y accede a todo.
        const loginNuevo = await login('prueba', 'prueba123');
        assert.equal(loginNuevo.status, 200);
        assert.equal(loginNuevo.data.rol, 'Administrador');
        assert.equal((await pedir('GET', '/api/usuarios', { token: loginNuevo.data.token })).status, 200);
        assert.equal((await pedir('GET', '/api/roles', { token: loginNuevo.data.token })).status, 200);

        // El admin no puede desactivarse ni eliminarse a si mismo.
        const me = await pedir('GET', '/api/auth/me', { token: ctx.tokens.admin });
        const adminId = me.data.id;
        const autoDesactivar = await pedir('PUT', '/api/usuarios/' + adminId, {
            token: ctx.tokens.admin,
            body: { Estado: 'Inactivo' }
        });
        assert.equal(autoDesactivar.status, 400);
        const autoEliminar = await pedir('DELETE', '/api/usuarios/' + adminId, { token: ctx.tokens.admin });
        assert.equal(autoEliminar.status, 400);

        // Desactivar al usuario nuevo -> no puede iniciar sesion
        const desactivado = await pedir('PUT', '/api/usuarios/' + u.Id, {
            token: ctx.tokens.admin,
            body: { NombreCompleto: 'Administrador Prueba', Estado: 'Inactivo' }
        });
        assert.equal(desactivado.status, 200);
        assert.equal(desactivado.data.data.Estado, 'Inactivo');
        assert.equal(desactivado.data.data.Rol, 'Administrador');
        const loginInactivo = await login('prueba', 'prueba123');
        assert.equal(loginInactivo.status, 403);

        // Reactivar conserva el rol y permite volver a entrar.
        const reactivado = await pedir('PUT', '/api/usuarios/' + u.Id, {
            token: ctx.tokens.admin,
            body: { Estado: 'Activo' }
        });
        assert.equal(reactivado.status, 200);
        assert.equal((await login('prueba', 'prueba123')).status, 200);

        // Eliminar y confirmar que el login y el token dejan de servir
        const eliminado = await pedir('DELETE', '/api/usuarios/' + u.Id, { token: ctx.tokens.admin });
        assert.equal(eliminado.status, 200);
        assert.equal((await login('prueba', 'prueba123')).status, 401);
        const meNuevo = await pedir('GET', '/api/auth/me', { token: loginNuevo.data.token });
        assert.equal(meNuevo.status, 401);
    });

    // ------------------------------------------------------------
    await t.test('configuracion: lectura y escritura del administrador', async () => {
        const lectura = await pedir('GET', '/api/configuracion', { token: ctx.tokens.admin });
        assert.equal(lectura.status, 200);
        assert.equal(lectura.data.whatsappCloud, false);
        assert.ok(lectura.data.data.NombreGym);

        const editado = await pedir('PUT', '/api/configuracion', {
            token: ctx.tokens.admin,
            body: {
                NombreGym: 'GYMMATE Test',
                SimboloMoneda: '$',
                DiasAviso: 5,
                EnvioAutomatico: false,
                PlantillaPorVencer: 'Hola {nombre}, te habla {gym}. Vence en {dias} dia(s) ({fecha}).',
                PlantillaAdmin: 'Resumen {gym} {fecha}: {por_vencer} por vencer, {vencidos} vencidos.{detalle}'
            }
        });
        assert.equal(editado.status, 200);
        assert.equal(editado.data.data.NombreGym, 'GYMMATE Test');
        assert.equal(editado.data.data.DiasAviso, '5');
        assert.equal(editado.data.data.EnvioAutomatico, '0');

        const releer = await pedir('GET', '/api/configuracion', { token: ctx.tokens.admin });
        assert.equal(releer.data.data.NombreGym, 'GYMMATE Test');
        assert.equal(releer.data.data.DiasAviso, '5');

        const plantillaMala = await pedir('PUT', '/api/configuracion', {
            token: ctx.tokens.admin,
            body: { PlantillaPorVencer: 'Falta la variable importante' }
        });
        assert.equal(plantillaMala.status, 400);

        const diasMalos = await pedir('PUT', '/api/configuracion', {
            token: ctx.tokens.admin,
            body: { DiasAviso: 999 }
        });
        assert.equal(diasMalos.status, 400);
    });

    // ------------------------------------------------------------
    await t.test('apariencia: endpoint publico, personalizacion y validaciones', async () => {
        const publico = await pedir('GET', '/api/apariencia');
        assert.equal(publico.status, 200);
        assert.equal(publico.data.data.Tema, 'claro');
        assert.equal(publico.data.data.ColorPrincipal, '#16a34a');
        assert.equal(publico.data.data.NombreGym, 'GYMMATE Test');
        assert.equal(publico.data.data.WhatsappAdmin, undefined);
        assert.equal(publico.data.data.PlantillaAdmin, undefined);

        const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

        const guardado = await pedir('PUT', '/api/configuracion', {
            token: ctx.tokens.admin,
            body: {
                Tema: 'oscuro',
                ColorPrincipal: '#2563EB',
                Logo: png,
                LoginFondo: png,
                LoginFondoOpacidad: 55,
                LoginEtiqueta: 'Mi Gym',
                LoginTitulo: 'Bienvenido a mi gimnasio',
                LoginSubtitulo: 'Entrena con nosotros',
                LoginFormTitulo: 'Hola de nuevo',
                LoginFormTexto: 'Ingresa tus datos',
                MostrarDemo: false
            }
        });
        assert.equal(guardado.status, 200);
        assert.equal(guardado.data.data.Tema, 'oscuro');
        assert.equal(guardado.data.data.ColorPrincipal, '#2563eb');
        assert.equal(guardado.data.data.Logo, png);
        assert.equal(guardado.data.data.LoginFondo, png);
        assert.equal(guardado.data.data.LoginFondoOpacidad, '55');
        assert.equal(guardado.data.data.LoginTitulo, 'Bienvenido a mi gimnasio');
        assert.equal(guardado.data.data.MostrarDemo, '0');

        const publico2 = await pedir('GET', '/api/apariencia');
        assert.equal(publico2.data.data.Logo, png);
        assert.equal(publico2.data.data.Tema, 'oscuro');
        assert.equal(publico2.data.data.LoginTitulo, 'Bienvenido a mi gimnasio');
        assert.equal(publico2.data.data.MostrarDemo, '0');

        const invalidos = [
            { Tema: 'neon' },
            { ColorPrincipal: 'verde' },
            { Logo: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' },
            { Logo: 'data:image/png;base64,AAAA' },
            { Logo: 'data:image/png;base64,' + 'A'.repeat(350000) },
            { LoginFondo: 'javascript:alert(1)' },
            { LoginFondo: 'data:image/png;base64,' + 'A'.repeat(800000) },
            { LoginFondoOpacidad: 150 },
            { LoginFondoOpacidad: 12.5 }
        ];
        for (const body of invalidos) {
            const r = await pedir('PUT', '/api/configuracion', { token: ctx.tokens.admin, body });
            assert.equal(r.status, 400, JSON.stringify(body).slice(0, 70));
        }

        const sinFondo = await pedir('PUT', '/api/configuracion', {
            token: ctx.tokens.admin,
            body: { LoginFondo: 'ninguno', Logo: '', Tema: 'auto' }
        });
        assert.equal(sinFondo.status, 200);
        assert.equal(sinFondo.data.data.LoginFondo, 'ninguno');
        assert.equal(sinFondo.data.data.Logo, '');
        assert.equal(sinFondo.data.data.Tema, 'auto');
    });

    // ------------------------------------------------------------
    await t.test('contrasena propia: validacion y cambio efectivo', async () => {
        const mala = await pedir('PUT', '/api/auth/password', {
            token: ctx.tokens.admin,
            body: { actual: 'incorrecta', nueva: 'nuevaClave123' }
        });
        assert.equal(mala.status, 400);

        const corta = await pedir('PUT', '/api/auth/password', {
            token: ctx.tokens.admin,
            body: { actual: 'admin123', nueva: '123' }
        });
        assert.equal(corta.status, 400);

        const ok = await pedir('PUT', '/api/auth/password', {
            token: ctx.tokens.admin,
            body: { actual: 'admin123', nueva: 'nuevaClave123' }
        });
        assert.equal(ok.status, 200);

        assert.equal((await login('admin', 'admin123')).status, 401);
        const nuevoLogin = await login('admin', 'nuevaClave123');
        assert.equal(nuevoLogin.status, 200);

        // El token anterior sigue siendo valido hasta expirar
        assert.equal((await pedir('GET', '/api/auth/me', { token: ctx.tokens.admin })).status, 200);
    });

    // ------------------------------------------------------------
    await t.test('SPA, rutas inexistentes y errores JSON', async () => {
        const raiz = await pedir('GET', '/');
        assert.equal(raiz.status, 200);
        assert.match(String(raiz.data), /GYMMATE/);

        const spa = await pedir('GET', '/socios');
        assert.equal(spa.status, 200);
        assert.match(String(spa.data), /<div id="appShell"/);

        const api404 = await pedir('GET', '/api/no-existe', { token: ctx.tokens.admin });
        assert.equal(api404.status, 404);
        assert.equal(api404.data.success, false);

        const resp = await fetch(base + '/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{ json roto'
        });
        assert.equal(resp.status, 400);
        const cuerpo = await resp.json();
        assert.equal(cuerpo.success, false);

        // La carpeta data/ o archivos fuera de public no se exponen.
        const traversal = await fetch(base + '/..%2f..%2fpackage.json');
        assert.ok([404, 400].includes(traversal.status));
    });
});
