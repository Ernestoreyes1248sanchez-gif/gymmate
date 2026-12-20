const { contextBridge, ipcRenderer } = require('electron');

// Puente minimo y seguro entre la interfaz web y Electron.
// La interfaz solo puede abrir enlaces externos de WhatsApp y reiniciar la app.
contextBridge.exposeInMainWorld('gymmateAPI', {
    plataforma: process.platform,
    esElectron: true,

    // Abre en el navegador del sistema un enlace https de WhatsApp (wa.me / api.whatsapp.com).
    // El proceso principal vuelve a validar la URL antes de abrirla.
    abrirExterno: (url) => ipcRenderer.invoke('app:abrirExterno', url),

    // Limpia cache del renderer y recarga la interfaz.
    reiniciarAplicacion: () => ipcRenderer.invoke('app:reiniciar')
});
