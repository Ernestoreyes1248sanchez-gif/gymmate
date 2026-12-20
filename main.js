const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { iniciarServidor } = require('./server');

// GYMMATE escritorio: el mismo servidor Express + SQLite local que usa la web,
// dentro de una ventana Electron endurecida.
//
// Igual que COMEDMATE, en algunos Windows los drivers GPU dejan el renderer
// sin responder. El renderizado por software es el modo por defecto; se puede
// reactivar la GPU con GYMMATE_GPU=1 para diagnostico.
if (process.env.GYMMATE_GPU !== '1') {
    app.disableHardwareAcceleration();
}

let mainWindow = null;
let servidor = null;
let cerrando = false;

const PUERTO = Number(process.env.PORT) || 3000;
const SERVER_URL = 'http://127.0.0.1:' + PUERTO;

const MAX_REINTENTOS_CARGA = 6;
const MAX_RECUPERACIONES_POR_MINUTO = 3;
const ESPERA_ANTES_DE_REINICIAR_RENDERER = 2500;

let intentosCarga = 0;
let temporizadorReintento = null;
let recuperacionEnCurso = false;
let recuperacionesRecientes = 0;
let inicioVentanaRecuperacion = Date.now();

// Enlaces externos permitidos: solo WhatsApp por https.
const URL_WHATSAPP = /^https:\/\/(wa\.me\/|api\.whatsapp\.com\/|web\.whatsapp\.com\/)/i;

function esUrlWhatsAppPermitida(valor) {
    if (typeof valor !== 'string' || valor.length > 4096) return false;
    try {
        const u = new URL(valor);
        return u.protocol === 'https:' && URL_WHATSAPP.test(u.href);
    } catch (e) {
        return false;
    }
}

function esUrlLocal(valor) {
    return typeof valor === 'string' && valor.startsWith(SERVER_URL);
}

function abrirEnNavegador(url) {
    if (!esUrlWhatsAppPermitida(url)) return false;
    try {
        shell.openExternal(url);
        return true;
    } catch (e) {
        return false;
    }
}

// ------- Bloqueo de instancia unica -------
const obtuvoBloqueo = app.requestSingleInstanceLock();
if (!obtuvoBloqueo) {
    app.quit();
} else {
    app.on('second-instance', () => {
        if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
        }
    });
}

// ------- Servidor embebido -------
async function iniciarServidorLocal() {
    if (servidor) return;
    const resultado = await iniciarServidor();
    servidor = resultado && resultado.server ? resultado.server : resultado;
}

function cerrarServidor() {
    return new Promise((resolve) => {
        if (!servidor) return resolve();
        const s = servidor;
        servidor = null;
        try {
            // Cierra conexiones keep-alive y luego el listener.
            if (typeof s.closeAllConnections === 'function') s.closeAllConnections();
        } catch (e) { /* ignorar */ }
        try {
            s.close(() => resolve());
        } catch (e) {
            resolve();
        }
        // No dejar el proceso colgado si alguna conexion tarda.
        setTimeout(resolve, 1200);
    });
}

// ------- Ventana -------
function programarReintentoCarga() {
    if (cerrando || !mainWindow) return;
    if (intentosCarga >= MAX_REINTENTOS_CARGA) {
        dialog.showErrorBox('GYMMATE', 'No se pudo cargar la interfaz despues de varios intentos.\n\nCierra la aplicacion y vuelve a abrirla.');
        return;
    }
    intentosCarga += 1;
    const espera = Math.min(4000, 400 * intentosCarga);
    clearTimeout(temporizadorReintento);
    temporizadorReintento = setTimeout(() => {
        if (cerrando || !mainWindow) return;
        mainWindow.loadURL(SERVER_URL + '/').catch(() => { /* se reintenta */ });
    }, espera);
}

function programarRecuperacionRenderer(detalle) {
    if (cerrando || recuperacionEnCurso || !mainWindow) return;
    const ahora = Date.now();
    if (ahora - inicioVentanaRecuperacion > 60000) {
        inicioVentanaRecuperacion = ahora;
        recuperacionesRecientes = 0;
    }
    if (recuperacionesRecientes >= MAX_RECUPERACIONES_POR_MINUTO) {
        dialog.showErrorBox('GYMMATE', 'La interfaz se cerro inesperadamente varias veces seguidas (' + detalle + ').\n\nReinicia la aplicacion.');
        return;
    }
    recuperacionesRecientes += 1;
    recuperacionEnCurso = true;
    setTimeout(async () => {
        try {
            if (cerrando || !mainWindow) return;
            try {
                if (mainWindow.webContents && typeof mainWindow.webContents.clearCache === 'function') {
                    await mainWindow.webContents.clearCache();
                }
            } catch (e) { /* cache no critica */ }
            intentosCarga = 0;
            if (mainWindow && !mainWindow.isDestroyed()) {
                await mainWindow.loadURL(SERVER_URL + '/');
            }
        } catch (e) { /* se reintentara por did-fail-load */ }
        finally {
            recuperacionEnCurso = false;
        }
    }, ESPERA_ANTES_DE_REINICIAR_RENDERER);
}

function crearVentana() {
    mainWindow = new BrowserWindow({
        width: 1400,
        height: 900,
        minWidth: 1024,
        minHeight: 600,
        title: 'GYMMATE - Gestion de Gimnasios',
        backgroundColor: '#f1f5f9',
        show: false,
        autoHideMenuBar: true,
        webPreferences: {
            preload: require('path').join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webSecurity: true,
            allowRunningInsecureContent: false,
            spellcheck: false
        }
    });

    mainWindow.setMenuBarVisibility(false);
    mainWindow.once('ready-to-show', () => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
    });

    // Toda ventana nueva se deniega. Los enlaces de WhatsApp (wa.me y
    // api.whatsapp.com) se abren en el navegador del sistema.
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (esUrlWhatsAppPermitida(url)) {
            abrirEnNavegador(url);
        }
        return { action: 'deny' };
    });

    // Navegacion dentro de la ventana: solo el servidor local.
    mainWindow.webContents.on('will-navigate', (evento, url) => {
        if (esUrlLocal(url)) return;
        evento.preventDefault();
        if (esUrlWhatsAppPermitida(url)) abrirEnNavegador(url);
    });

    mainWindow.webContents.on('will-redirect', (evento, url) => {
        if (esUrlLocal(url)) return;
        evento.preventDefault();
    });

    mainWindow.webContents.on('did-fail-load', (_e, codigo, descripcion, url, esPrincipal) => {
        // -3 = ABORTED (navegacion cancelada), no cuenta como fallo real.
        if (!esPrincipal || codigo === -3) return;
        if (codigo === -102 || codigo === -6 || codigo === -7 || codigo === -118) {
            // Servidor aun iniciando o conexion rechazada: reintentar.
            programarReintentoCarga();
        } else {
            programarReintentoCarga();
        }
    });

    mainWindow.webContents.on('did-finish-load', () => {
        intentosCarga = 0;
    });

    mainWindow.webContents.on('render-process-gone', (_e, detalles) => {
        programarRecuperacionRenderer((detalles && detalles.reason) || 'desconocido');
    });

    mainWindow.webContents.on('will-attach-webview', (evento) => {
        evento.preventDefault();
    });

    // Bloquea permisos no usados por la interfaz (camara, microfono, etc.).
    mainWindow.webContents.session.setPermissionRequestHandler((_wc, _permiso, callback) => callback(false));

    mainWindow.on('closed', () => {
        mainWindow = null;
    });

    mainWindow.loadURL(SERVER_URL + '/').catch(() => {
        programarReintentoCarga();
    });
}

// ------- IPC -------
ipcMain.handle('app:abrirExterno', (_evento, url) => {
    return abrirEnNavegador(url);
});

ipcMain.handle('app:reiniciar', async () => {
    try {
        if (mainWindow && !mainWindow.isDestroyed()) {
            try { await mainWindow.webContents.clearCache(); } catch (e) { /* ignorar */ }
            try { mainWindow.webContents.reloadIgnoringCache(); } catch (e) { /* ignorar */ }
        }
        return { ok: true };
    } catch (e) {
        return { ok: false };
    }
});

// ------- Ciclo de vida -------
app.on('window-all-closed', () => {
    app.quit();
});

app.on('before-quit', async (evento) => {
    if (cerrando) return;
    evento.preventDefault();
    cerrando = true;
    clearTimeout(temporizadorReintento);
    try {
        await cerrarServidor();
    } finally {
        app.exit(0);
    }
});

app.whenReady().then(async () => {
    if (!obtuvoBloqueo) return;
    try {
        await iniciarServidorLocal();
        crearVentana();
    } catch (err) {
        dialog.showErrorBox('GYMMATE', 'No se pudo iniciar la aplicacion:\n\n' + ((err && err.message) || String(err)));
        app.quit();
    }
});

process.on('uncaughtException', (err) => {
    try {
        console.error('[GYMMATE] Error no controlado:', err && err.message ? err.message : err);
    } catch (e) { /* nada */ }
});
