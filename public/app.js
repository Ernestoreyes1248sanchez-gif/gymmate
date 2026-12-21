// ============================================================
// GYMMATE - Aplicación web (SPA sin dependencias)
// Interfaz en español, llamadas a la API con token JWT.
// ============================================================
(function () {
    'use strict';

    const U = window.GymmateUtils;
    const $ = (sel, ctx = document) => ctx.querySelector(sel);
    const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
    const esc = U.escHTML;

    // ---------------- Constantes ----------------
    // El sistema es solo para el Administrador: todas las vistas le pertenecen.
    const ROLES_TODAS = ['Administrador'];
    const ROLES_STAFF = ROLES_TODAS;

    const NAV = [
        { id: 'inicio', label: 'Inicio', icon: 'dashboard', grupo: 'Principal', roles: ROLES_TODAS, desc: 'Resumen general del gimnasio' },
        { id: 'socios', label: 'Socios', icon: 'group', grupo: 'Socios y membresías', roles: ROLES_TODAS, desc: 'Altas, fichas y vencimientos' },
        { id: 'planes', label: 'Planes', icon: 'workspace_premium', grupo: 'Socios y membresías', roles: ROLES_TODAS, desc: 'Membresías, precios y duración' },
        { id: 'asistencia', label: 'Asistencia', icon: 'how_to_reg', grupo: 'Socios y membresías', roles: ROLES_TODAS, desc: 'Check-in diario de socios' },
        { id: 'pagos', label: 'Pagos', icon: 'payments', grupo: 'Finanzas', roles: ROLES_TODAS, desc: 'Ingresos y renovaciones' },
        { id: 'gastos', label: 'Gastos', icon: 'receipt_long', grupo: 'Finanzas', roles: ['Administrador'], desc: 'Salidas de dinero y ganancia' },
        { id: 'analisis', label: 'Análisis', icon: 'monitoring', grupo: 'Finanzas', roles: ROLES_TODAS, desc: 'Ganancias, pérdidas y comparativas por año' },
        { id: 'recordatorios', label: 'Recordatorios', icon: 'notifications_active', grupo: 'Comunicación', roles: ROLES_STAFF, desc: 'Avisos de vencimiento por WhatsApp' },
        { id: 'usuarios', label: 'Usuarios', icon: 'manage_accounts', grupo: 'Administración', roles: ['Administrador'], desc: 'Cuentas, roles y accesos' },
        { id: 'configuracion', label: 'Configuración', icon: 'settings', grupo: 'Administración', roles: ['Administrador'], desc: 'Gimnasio, WhatsApp y plantillas' }
    ];

    const FILTROS_SOCIOS = [
        { id: 'todos', label: 'Todos', campo: 'total' },
        { id: 'vigente', label: 'Vigentes', campo: 'vigentes' },
        { id: 'activo', label: 'Activos', campo: 'activos' },
        { id: 'por_vencer', label: 'Por vencer', campo: 'porVencer' },
        { id: 'vencido', label: 'Vencidos', campo: 'vencidos' },
        { id: 'inactivo', label: 'Inactivos', campo: 'inactivos' }
    ];

    const METODOS_PAGO = ['Efectivo', 'Tarjeta', 'Transferencia'];
    const CONCEPTOS_OTROS = ['Inscripción', 'Producto', 'Otro'];
    const CATEGORIAS_GASTO_BASE = ['Renta', 'Servicios', 'Planilla', 'Mantenimiento', 'Equipamiento', 'Marketing', 'Otros'];

    const PLANTILLAS_DEFECTO = {
        PlantillaPorVencer: 'Hola {nombre} 👋 Te saluda {gym}. Tu membresía {plan} vence en {dias} día(s), el {fecha}. ¡Renueva a tiempo y sigue entrenando sin pausas! 💪',
        PlantillaVencido: 'Hola {nombre} 👋 Te saluda {gym}. Tu membresía {plan} venció el {fecha}. Renueva hoy y vuelve a entrenar con nosotros. 💪',
        PlantillaAdmin: 'Hola 👋 Resumen de {gym} ({fecha}): {por_vencer} socio(s) por vencer y {vencidos} vencido(s).{detalle}'
    };

    // Apariencia e identidad visual (mismos valores por defecto que el servidor)
    const APARIENCIA_DEFECTO = {
        NombreGym: 'GYMMATE Fitness',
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
    const CLAVES_APARIENCIA = Object.keys(APARIENCIA_DEFECTO);
    const PALETAS = [
        { nombre: 'Verde', hex: '#16a34a' },
        { nombre: 'Azul', hex: '#2563eb' },
        { nombre: 'Morado', hex: '#7c3aed' },
        { nombre: 'Rojo', hex: '#dc2626' },
        { nombre: 'Naranja', hex: '#ea580c' },
        { nombre: 'Turquesa', hex: '#0d9488' },
        { nombre: 'Rosa', hex: '#db2777' },
        { nombre: 'Grafito', hex: '#334155' }
    ];
    const FAVICON_DEFECTO = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%2316a34a'/%3E%3Cpath d='M12 27h5v10h-5zM47 27h5v10h-5zM19 21h7v22h-7zM38 21h7v22h-7zM26 29h12v6H26z' fill='%23ffffff'/%3E%3C/svg%3E`;

    // ---------------- Estado en memoria ----------------
    const state = {
        token: sessionStorage.getItem('gymmate_token') || '',
        usuario: null,
        cfg: null,
        apariencia: Object.assign({}, APARIENCIA_DEFECTO),
        aparienciaEdicion: {},
        whatsappCloud: false,
        vista: 'inicio',
        vistaToken: 0,
        navBadgeRecordatorios: 0,
        planes: [],
        planesCache: [],
        sociosTodos: [],
        sociosConteo: {},
        sociosFiltro: { estado: 'todos', buscar: '' },
        pagosFiltros: { desde: '', hasta: '', buscar: '', rango: 'todo' },
        pagosLista: [],
        gastosFiltros: { desde: '', hasta: '', rango: 'todo' },
        gastosLista: [],
        gastosCategorias: CATEGORIAS_GASTO_BASE.slice(),
        analisis: { anio: '', desde: '', hasta: '', rango: '', tipo: 'todos', categoria: '', buscar: '' },
        analisisData: null,
        analisisCategorias: CATEGORIAS_GASTO_BASE.slice(),
        asistenciaFecha: U.hoyISO(),
        asistenciaBuscar: '',
        asistenciaData: { asistencias: [], socios: [], fecha: U.hoyISO(), hoy: U.hoyISO() },
        recordatoriosTab: 'Pendiente',
        recordatoriosLista: [],
        notificaciones: { lista: [], noLeidas: 0 },
        polling: null,
        debounces: {}
    };

    let VISTAS = {};
    let confirmResolver = null;

    // ---------------- Utilidades de formato ----------------
    function dinero(valor) {
        const n = Number(valor) || 0;
        const simbolo = (state.cfg && state.cfg.SimboloMoneda) || '$';
        return (n < 0 ? '-' : '') + simbolo + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    function fmtDinero(valor) { return esc(dinero(valor)); }
    function fmtNumero(n) { return Number(n || 0).toLocaleString('en-US'); }
    function fmtFecha(iso) { return U.formatearFecha(iso) || '—'; }
    function fmtFechaHora(sql) {
        if (!sql) return '—';
        const m = String(sql).match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);
        return m ? U.formatearFecha(m[1]) + ' ' + m[2] : String(sql);
    }
    function fmtHora(hora) { return String(hora || '').slice(0, 5) || '—'; }
    function primerNombre(nombre) { return String(nombre || '').trim().split(/\s+/)[0] || ''; }
    function hashTexto(texto) {
        let h = 0;
        const s = String(texto || '');
        for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
        return h;
    }
    function iniciales(nombre) {
        const p = String(nombre || '').trim().split(/\s+/).filter(Boolean);
        if (!p.length) return '?';
        if (p.length === 1) return p[0].slice(0, 2).toUpperCase();
        return (p[0][0] + p[p.length - 1][0]).toUpperCase();
    }
    function avatarHTML(nombre, extra = '') {
        return `<span class="avatar ${extra} av-${hashTexto(nombre) % 6}" aria-hidden="true">${esc(iniciales(nombre))}</span>`;
    }
    function chipEstado(clave, texto) {
        const iconos = { activo: 'check_circle', por_vencer: 'schedule', vencido: 'error', inactivo: 'block' };
        return `<span class="chip chip-${clave}"><span class="material-symbols-outlined">${iconos[clave] || 'info'}</span>${esc(texto)}</span>`;
    }
    function chipEstadoSocio(s) { return chipEstado(s.ClaveEstado, s.EstadoMembresia); }
    function esAdmin() { return !!state.usuario && state.usuario.rol === 'Administrador'; }
    function esStaff() { return esAdmin(); }
    function rolPuede(roles) { return !!state.usuario && roles.includes(state.usuario.rol); }
    function skeleCargandoInline(texto = 'Cargando...') {
        return `<div class="cargando"><span class="spinner"></span><span>${esc(texto)}</span></div>`;
    }
    function debounce(clave, fn, ms = 300) {
        clearTimeout(state.debounces[clave]);
        state.debounces[clave] = setTimeout(fn, ms);
    }

    // ---------------- Color e imágenes (apariencia) ----------------
    const IMAGEN_DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
    function esImagenDataUrl(valor) { return typeof valor === 'string' && IMAGEN_DATA_URL.test(valor); }
    function hexARgb(hex) {
        const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
        if (!m) return [22, 163, 74];
        const n = parseInt(m[1], 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    function rgbAHex(r, g, b) {
        const a = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
        return '#' + a(r) + a(g) + a(b);
    }
    function mezclarColor(hexA, hexB, proporcion) {
        const a = hexARgb(hexA);
        const b = hexARgb(hexB);
        const t = Math.max(0, Math.min(1, Number(proporcion) || 0));
        return rgbAHex(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
    }
    function luminanciaColor(hex) {
        const lineal = hexARgb(hex).map(v => {
            const c = v / 255;
            return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * lineal[0] + 0.7152 * lineal[1] + 0.0722 * lineal[2];
    }
    // El texto sobre el color principal se elige buscando al menos 3:1 de contraste
    // con blanco (botones, insignias, íconos); si no lo alcanza, se usa texto oscuro.
    function textoSobreColor(hex) {
        const contrasteBlanco = 1.05 / (luminanciaColor(hex) + 0.05);
        return contrasteBlanco >= 3 ? '#ffffff' : '#0f172a';
    }

    // ---------------- API ----------------
    async function api(ruta, opciones = {}) {
        const { method = 'GET', body, silenciar401 = false } = opciones;
        const opts = { method, headers: {} };
        if (state.token) opts.headers.Authorization = 'Bearer ' + state.token;
        if (body !== undefined) {
            opts.headers['Content-Type'] = 'application/json';
            opts.body = JSON.stringify(body);
        }
        let resp;
        try {
            resp = await fetch(ruta, opts);
        } catch (err) {
            throw new Error('No se pudo conectar con el servidor.');
        }
        let data = null;
        try { data = await resp.json(); } catch (e) { data = null; }
        if (resp.status === 401 && !ruta.startsWith('/api/login') && !silenciar401) {
            cerrarSesion(true);
            throw new Error((data && data.message) || 'La sesión expiró. Inicia sesión nuevamente.');
        }
        if (!resp.ok || (data && data.success === false)) {
            const error = new Error((data && data.message) || ('Error ' + resp.status));
            error.status = resp.status;
            throw error;
        }
        return data;
    }

    async function cargarConfig() {
        const data = await api('/api/configuracion');
        state.cfg = data.data;
        state.whatsappCloud = !!data.whatsappCloud;
        return state.cfg;
    }

    async function conBoton(btn, fn) {
        if (!btn) return fn();
        if (btn.disabled) return;
        const htmlOriginal = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner" style="width:15px;height:15px;border-width:2px"></span><span>Procesando...</span>';
        try {
            return await fn();
        } finally {
            btn.disabled = false;
            if (btn.isConnected) btn.innerHTML = htmlOriginal;
        }
    }

    // ---------------- Toasts ----------------
    function toast(mensaje, tipo = 'ok', duracion = 4200) {
        const cont = $('#toasts');
        if (!cont) return;
        const iconos = { ok: 'check_circle', error: 'error', info: 'info' };
        const el = document.createElement('div');
        el.className = 'toast ' + tipo;
        el.setAttribute('role', tipo === 'error' ? 'alert' : 'status');
        el.innerHTML = `<span class="material-symbols-outlined">${iconos[tipo] || 'info'}</span><span>${esc(mensaje)}</span>`;
        cont.appendChild(el);
        const quitar = () => {
            if (!el.isConnected) return;
            el.classList.add('saliendo');
            setTimeout(() => el.remove(), 220);
        };
        const t = setTimeout(quitar, duracion);
        el.addEventListener('click', () => { clearTimeout(t); quitar(); });
    }

    // ---------------- Modales ----------------
    function abrirModal(opciones) {
        const { titulo = '', html = '', ancho = '' } = opciones || {};
        $('#modalTitle').textContent = titulo;
        $('#modalBox').className = 'modal' + (ancho ? ' modal-' + ancho : '');
        $('#modalBody').innerHTML = html;
        $('#modalOverlay').classList.remove('hidden');
        document.body.classList.add('modal-abierto');
        const foco = $('#modalBody').querySelector('input:not([type="hidden"]):not([disabled]):not([readonly]), select, textarea');
        if (foco) setTimeout(() => { try { foco.focus(); } catch (e) { /* sin foco */ } }, 40);
    }

    function cerrarModal() {
        const overlay = $('#modalOverlay');
        if (!overlay || overlay.classList.contains('hidden')) return;
        overlay.classList.add('hidden');
        $('#modalBody').innerHTML = '';
        $('#modalTitle').textContent = '';
        $('#modalBox').className = 'modal';
        document.body.classList.remove('modal-abierto');
        if (confirmResolver) {
            const r = confirmResolver;
            confirmResolver = null;
            r(false);
        }
    }

    function confirmar({ titulo = 'Confirmar', mensaje = '', textoOk = 'Confirmar', textoCancelar = 'Cancelar', peligro = false } = {}) {
        return new Promise(resolve => {
            confirmResolver = resolve;
            abrirModal({
                titulo,
                ancho: 'sm',
                html: `<p class="confirm-text">${esc(mensaje)}</p>
                    <div class="modal-actions">
                        <button type="button" class="btn btn-outline" data-action="confirm-cancel">${esc(textoCancelar)}</button>
                        <button type="button" class="btn ${peligro ? 'btn-danger' : 'btn-primary'}" data-action="confirm-ok">${esc(textoOk)}</button>
                    </div>`
            });
        });
    }

    function resolverConfirm(valor) {
        const r = confirmResolver;
        confirmResolver = null;
        cerrarModal();
        if (r) r(valor);
    }

    // ---------------- Enlaces externos (WhatsApp) ----------------
    function abrirUrlConFallback(url, mensaje) {
        if (!url) return;
        if (window.gymmateAPI && typeof window.gymmateAPI.abrirExterno === 'function') {
            window.gymmateAPI.abrirExterno(url);
            return;
        }
        let w = null;
        try { w = window.open(url, '_blank'); } catch (e) { w = null; }
        if (w) {
            try { w.opener = null; } catch (e) { /* origen distinto */ }
            return;
        }
        abrirModal({
            titulo: 'Abrir WhatsApp',
            ancho: 'sm',
            html: `<p class="confirm-text">${esc(mensaje || 'Tu navegador bloqueó la ventana emergente. Abre WhatsApp manualmente con este enlace:')}</p>
                <div class="mt-2"><a class="btn btn-whatsapp btn-block" href="${esc(url)}" target="_blank" rel="noopener">Abrir WhatsApp</a></div>
                <div class="modal-actions"><button type="button" class="btn btn-outline" data-action="modal-close">Cerrar</button></div>`
        });
    }

    // ---------------- Apariencia (tema, paleta, logo, login) ----------------
    function setTexto(sel, valor) {
        const el = $(sel);
        if (el) el.textContent = valor;
    }

    function aplicarTema(tema) {
        const preferido = ['claro', 'oscuro', 'auto'].includes(tema) ? tema : 'claro';
        let oscuro = preferido === 'oscuro';
        if (preferido === 'auto') {
            try { oscuro = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); } catch (e) { oscuro = false; }
        }
        document.documentElement.dataset.tema = preferido;
        document.documentElement.dataset.theme = oscuro ? 'oscuro' : 'claro';
    }

    function aplicarLogoUI(logo) {
        const marcaTop = $('#topbarBrandMark');
        const logoLogin = $('#loginBrandLogo');
        const iconoForm = $('#loginFormLogoIcon');
        const favicon = document.querySelector('link[rel="icon"]');
        if (logo) {
            const nombre = (state.apariencia && state.apariencia.NombreGym) || 'GYMMATE';
            if (marcaTop) {
                marcaTop.innerHTML = `<img src="${logo}" alt="">`;
                marcaTop.classList.add('con-logo');
            }
            if (logoLogin) {
                logoLogin.innerHTML = `<img src="${logo}" alt="Logo de ${esc(nombre)}">`;
                logoLogin.classList.add('con-logo');
            }
            if (favicon) favicon.href = logo;
        } else {
            if (marcaTop) {
                marcaTop.textContent = 'fitness_center';
                marcaTop.classList.remove('con-logo');
            }
            if (logoLogin) {
                logoLogin.textContent = 'fitness_center';
                logoLogin.classList.remove('con-logo');
            }
            if (favicon) favicon.href = FAVICON_DEFECTO;
        }
        if (iconoForm) {
            if (logo) iconoForm.outerHTML = `<img id="loginFormLogoIcon" class="logo-mini" src="${logo}" alt="">`;
            else iconoForm.outerHTML = `<span id="loginFormLogoIcon" class="material-symbols-outlined">fitness_center</span>`;
        }
    }

    function aplicarApariencia(cfg) {
        const a = Object.assign({}, APARIENCIA_DEFECTO, cfg || {});
        state.apariencia = a;

        // Tema y paleta de color (con contraste automático para el texto)
        aplicarTema(a.Tema);
        const oscuro = document.documentElement.dataset.theme === 'oscuro';
        const color = /^#[0-9a-f]{6}$/i.test(String(a.ColorPrincipal || '')) ? String(a.ColorPrincipal).toLowerCase() : '#16a34a';
        const [r, g, b] = hexARgb(color);
        const raiz = document.documentElement.style;
        raiz.setProperty('--verde', color);
        raiz.setProperty('--verde-rgb', `${r}, ${g}, ${b}`);
        raiz.setProperty('--verde-oscuro', oscuro ? mezclarColor(color, '#ffffff', 0.45) : mezclarColor(color, '#000000', 0.22));
        raiz.setProperty('--verde-hover', mezclarColor(color, '#000000', oscuro ? 0.16 : 0.24));
        raiz.setProperty('--verde-marca-oscuro', mezclarColor(color, '#000000', 0.3));
        raiz.setProperty('--verde-suave', oscuro ? `rgba(${r}, ${g}, ${b}, 0.16)` : mezclarColor(color, '#ffffff', 0.88));
        raiz.setProperty('--texto-sobre-verde', textoSobreColor(color));
        raiz.setProperty('--login-gradiente', `linear-gradient(150deg, ${mezclarColor(color, '#000000', 0.78)} 0%, ${mezclarColor(color, '#000000', 0.52)} 42%, ${mezclarColor(color, '#000000', 0.18)} 100%)`);

        // Textos e identidad del inicio de sesión
        setTexto('#loginEtiqueta', a.LoginEtiqueta || APARIENCIA_DEFECTO.LoginEtiqueta);
        setTexto('#loginTitulo', a.LoginTitulo || APARIENCIA_DEFECTO.LoginTitulo);
        setTexto('#loginSubtitulo', a.LoginSubtitulo || APARIENCIA_DEFECTO.LoginSubtitulo);
        setTexto('#loginFormTitulo', a.LoginFormTitulo || APARIENCIA_DEFECTO.LoginFormTitulo);
        setTexto('#loginFormTexto', a.LoginFormTexto || APARIENCIA_DEFECTO.LoginFormTexto);
        setTexto('#loginFormLogoText', a.NombreGym || APARIENCIA_DEFECTO.NombreGym);
        const demo = $('#loginDemo');
        if (demo) demo.classList.toggle('hidden', String(a.MostrarDemo) === '0');

        // Logo del gimnasio
        aplicarLogoUI(esImagenDataUrl(a.Logo) ? a.Logo : '');

        // Fondo del panel de inicio de sesión
        const fondo = document.querySelector('.login-brand-bg');
        if (fondo) {
            if (esImagenDataUrl(a.LoginFondo)) fondo.style.backgroundImage = `url("${a.LoginFondo}")`;
            else if (a.LoginFondo === 'ninguno') fondo.style.backgroundImage = 'none';
            else fondo.style.backgroundImage = '';
            const op = Number(a.LoginFondoOpacidad);
            fondo.style.opacity = String(Number.isFinite(op) ? Math.min(100, Math.max(0, op)) / 100 : 0.28);
        }

        // Cache local: pinta la apariencia al instante en la próxima carga
        try {
            const cache = {};
            for (const clave of CLAVES_APARIENCIA) cache[clave] = a[clave];
            localStorage.setItem('gymmate_apariencia', JSON.stringify(cache));
        } catch (e) { /* sin almacenamiento local */ }
    }

    async function cargarApariencia() {
        try {
            const data = await api('/api/apariencia', { silenciar401: true });
            aplicarApariencia((data && data.data) || {});
        } catch (err) {
            /* se conserva la apariencia aplicada desde la cache local */
        }
    }

    // ---------------- Sesión / login ----------------
    function mostrarLogin(aviso) {
        $('#appShell').classList.add('hidden');
        $('#loginScreen').classList.remove('hidden');
        cargarApariencia();
        const err = $('#loginError');
        if (aviso) {
            err.textContent = aviso;
            err.classList.remove('hidden');
        } else {
            err.classList.add('hidden');
        }
        setTimeout(() => {
            const u = $('#loginUsuario');
            const c = $('#loginContrasena');
            if (u && !u.value) u.focus();
            else if (c) c.focus();
        }, 60);
    }

    function limpiarSesion() {
        state.token = '';
        state.usuario = null;
        state.cfg = null;
        state.whatsappCloud = false;
        state.vista = 'inicio';
        state.vistaToken++;
        state.dashboard = null;
        state.planes = [];
        state.sociosTodos = [];
        state.pagosLista = [];
        state.gastosLista = [];
        state.recordatoriosLista = [];
        state.navBadgeRecordatorios = 0;
        state.notificaciones = { lista: [], noLeidas: 0 };
        sessionStorage.removeItem('gymmate_token');
        detenerPolling();
        cerrarDropdowns();
        if (confirmResolver) {
            const r = confirmResolver;
            confirmResolver = null;
            r(false);
        }
        $('#modalOverlay').classList.add('hidden');
        $('#modalBody').innerHTML = '';
        document.body.classList.remove('modal-abierto');
        $('#viewRoot').innerHTML = '';
        $('#navMenu').innerHTML = '';
        $('#sidebarFooter').innerHTML = '';
        $('#notifLista').innerHTML = '';
        $('#notifBadge').classList.add('hidden');
        $('#appShell').classList.remove('sidebar-abierta');
    }

    function cerrarSesion(expirada = false) {
        limpiarSesion();
        mostrarLogin(expirada ? 'Tu sesión expiró o ya no es válida. Inicia sesión nuevamente.' : '');
        if (!expirada) toast('Sesión cerrada. ¡Hasta pronto!', 'info');
    }

    function actualizarPerfilUI() {
        const u = state.usuario;
        if (!u) return;
        $('#perfilNombre').textContent = u.usuario;
        $('#perfilRol').textContent = u.rol;
        const av = $('#perfilAvatar');
        av.className = 'avatar avatar-sm av-' + (hashTexto(u.usuario) % 6);
        av.textContent = iniciales(u.usuario);
        $('#topbarGym').textContent = (state.cfg && state.cfg.NombreGym) || 'GYMMATE';
        $('#topbarFecha').textContent = U.formatearFechaLarga(U.hoyISO());
        document.title = 'GYMMATE · ' + ((state.cfg && state.cfg.NombreGym) || 'Gestión de Gimnasios');
    }

    async function entrarApp() {
        await cargarConfig();
        aplicarApariencia(state.cfg || {});
        $('#loginScreen').classList.add('hidden');
        $('#appShell').classList.remove('hidden');
        actualizarPerfilUI();
        renderNav();
        iniciarPolling();
        cargarNotificaciones(true);
        navegar('inicio');
    }

    async function manejarLogin(evento) {
        evento.preventDefault();
        const usuario = $('#loginUsuario').value.trim();
        const contrasena = $('#loginContrasena').value;
        const errorBox = $('#loginError');
        errorBox.classList.add('hidden');
        if (!usuario || !contrasena) {
            errorBox.textContent = 'Ingresa tu usuario y contraseña.';
            errorBox.classList.remove('hidden');
            return;
        }
        const btn = $('#loginSubmit');
        await conBoton(btn, async () => {
            try {
                const data = await api('/api/login', {
                    method: 'POST',
                    body: { usuario, contrasena },
                    silenciar401: true
                });
                state.token = data.token;
                sessionStorage.setItem('gymmate_token', data.token);
                state.usuario = { usuario: data.usuario, rol: data.rol, id: data.id, email: data.email || '' };
                $('#loginContrasena').value = '';
                await entrarApp();
            } catch (err) {
                errorBox.textContent = err.message || 'No se pudo iniciar sesión.';
                errorBox.classList.remove('hidden');
            }
        });
    }

    async function restaurarSesion() {
        if (!state.token) {
            mostrarLogin();
            return;
        }
        try {
            const me = await api('/api/auth/me', { silenciar401: true });
            state.usuario = { usuario: me.usuario, rol: me.rol, id: me.id, email: me.email || '' };
            await entrarApp();
        } catch (err) {
            limpiarSesion();
            mostrarLogin();
        }
    }

    // ---------------- Navegación / sidebar ----------------
    function renderNav() {
        const u = state.usuario;
        if (!u) return;
        const permitidos = NAV.filter(n => rolPuede(n.roles));
        let html = '';
        let grupoActual = '';
        for (const n of permitidos) {
            if (n.grupo !== grupoActual) {
                grupoActual = n.grupo;
                html += `<div class="nav-seccion">${esc(grupoActual)}</div>`;
            }
            const badge = n.id === 'recordatorios' && state.navBadgeRecordatorios > 0
                ? `<span class="nav-count">${state.navBadgeRecordatorios > 99 ? '99+' : state.navBadgeRecordatorios}</span>` : '';
            html += `<button type="button" class="nav-item" data-action="nav" data-vista="${n.id}" title="${esc(n.desc || n.label)}"><span class="material-symbols-outlined">${n.icon}</span><span>${esc(n.label)}</span>${badge}</button>`;
        }
        $('#navMenu').innerHTML = html;
        $('#sidebarFooter').innerHTML = `
            <div class="sidebar-user">${avatarHTML(u.usuario, 'avatar-sm')}<div><strong>${esc(u.usuario)}</strong><small>${esc(u.rol)}</small></div></div>
            <div class="sidebar-version">GYMMATE v0.1.0 · Datos locales</div>`;
        marcarNavActivo();
    }

    function marcarNavActivo() {
        $$('#navMenu .nav-item').forEach(b => b.classList.toggle('active', b.dataset.vista === state.vista));
    }

    function actualizarBadgeRecordatorios(n) {
        const total = Math.max(0, Number(n) || 0);
        state.navBadgeRecordatorios = total;
        const btn = document.querySelector('#navMenu .nav-item[data-vista="recordatorios"]');
        if (!btn) return;
        let badge = btn.querySelector('.nav-count');
        if (total > 0) {
            if (!badge) {
                badge = document.createElement('span');
                badge.className = 'nav-count';
                btn.appendChild(badge);
            }
            badge.textContent = total > 99 ? '99+' : String(total);
        } else if (badge) {
            badge.remove();
        }
    }

    function pintarErrorVista(err) {
        if (!state.usuario) return;
        $('#viewRoot').innerHTML = `<div class="error-view">
            <span class="material-symbols-outlined">cloud_off</span>
            <h3>No se pudo cargar la sección</h3>
            <p>${esc((err && err.message) || 'Error inesperado.')}</p>
            <button type="button" class="btn btn-primary" data-action="recargar"><span class="material-symbols-outlined">refresh</span>Reintentar</button>
        </div>`;
    }

    async function navegar(vista) {
        if (!state.usuario) return;
        const item = NAV.find(n => n.id === vista);
        if (!item || !rolPuede(item.roles)) {
            toast('No tienes acceso a esa sección.', 'error');
            vista = 'inicio';
        }
        state.vista = vista;
        state.vistaToken++;
        const token = state.vistaToken;
        $('#appShell').classList.remove('sidebar-abierta');
        cerrarDropdowns();
        marcarNavActivo();
        const render = VISTAS[vista] || VISTAS.inicio;
        $('#viewRoot').innerHTML = `<div class="loading-view"><span class="spinner"></span><span>Cargando sección...</span></div>`;
        try {
            await render(token);
            if (token === state.vistaToken) marcarNavActivo();
        } catch (err) {
            if (token === state.vistaToken) pintarErrorVista(err);
        }
    }

    async function recargarVistaActual() {
        if (!state.usuario) return;
        const token = ++state.vistaToken;
        const render = VISTAS[state.vista] || VISTAS.inicio;
        try {
            await render(token);
        } catch (err) {
            if (token === state.vistaToken) pintarErrorVista(err);
        }
    }

    // ---------------- Dropdowns ----------------
    function cerrarDropdowns() {
        const n = $('#notifPanel');
        const p = $('#perfilPanel');
        if (n) n.classList.add('hidden');
        if (p) p.classList.add('hidden');
    }

    function togglePerfil() {
        const p = $('#perfilPanel');
        const estabaOculto = p.classList.contains('hidden');
        cerrarDropdowns();
        if (estabaOculto) p.classList.remove('hidden');
    }

    async function toggleNotif() {
        const p = $('#notifPanel');
        const estabaOculto = p.classList.contains('hidden');
        cerrarDropdowns();
        if (!estabaOculto) return;
        p.classList.remove('hidden');
        await cargarNotificaciones(false);
        pintarNotificaciones();
        if (state.notificaciones.noLeidas > 0) {
            const teniaNoLeidas = state.notificaciones.noLeidas;
            api('/api/notificaciones/leer', { method: 'POST' }).then(() => {
                state.notificaciones.noLeidas = 0;
                actualizarBadgeNotif();
            }).catch(() => { /* se reintentará al abrir de nuevo */ });
            if (teniaNoLeidas > 0) { /* la lista conserva el resaltado hasta el próximo refresco */ }
        }
    }

    // ---------------- Notificaciones ----------------
    function actualizarBadgeNotif() {
        const badge = $('#notifBadge');
        if (!badge) return;
        const n = Number(state.notificaciones.noLeidas) || 0;
        if (n > 0) {
            badge.textContent = n > 99 ? '99+' : String(n);
            badge.classList.remove('hidden');
        } else {
            badge.classList.add('hidden');
            badge.textContent = '0';
        }
    }

    function pintarNotificaciones() {
        const cont = $('#notifLista');
        if (!cont) return;
        const lista = state.notificaciones.lista || [];
        if (!lista.length) {
            cont.innerHTML = `<div class="vacio"><span class="material-symbols-outlined">notifications_off</span><strong>Sin notificaciones</strong>Aquí verás los avisos de vencimientos y pagos.</div>`;
            return;
        }
        cont.innerHTML = lista.map(n => {
            const leida = Number(n.Leida) === 1;
            return `<div class="notif-item ${leida ? '' : 'no-leida'}">
                <span class="notif-dot ${leida ? 'leida' : ''}"></span>
                <div><strong>${esc(n.Titulo)}</strong><p>${esc(n.Mensaje)}</p><time>${esc(fmtFechaHora(n.CreadoEn))}</time></div>
            </div>`;
        }).join('');
    }

    async function cargarNotificaciones(silencioso = false) {
        if (!state.usuario) return;
        try {
            const data = await api('/api/notificaciones', { silenciar401: silencioso });
            const antes = state.notificaciones.noLeidas;
            state.notificaciones.lista = data.data || [];
            state.notificaciones.noLeidas = Number(data.noLeidas || 0);
            actualizarBadgeNotif();
            if (!silencioso) pintarNotificaciones();
            if (silencioso && state.notificaciones.noLeidas > antes && antes !== undefined) {
                const panel = $('#notifPanel');
                if (panel && !panel.classList.contains('hidden')) pintarNotificaciones();
            }
        } catch (err) {
            if (!silencioso) toast(err.message || 'No se pudieron cargar las notificaciones.', 'error');
        }
    }

    function iniciarPolling() {
        detenerPolling();
        state.polling = setInterval(() => {
            if (!state.usuario || document.hidden) return;
            cargarNotificaciones(true);
        }, 60000);
    }

    function detenerPolling() {
        if (state.polling) {
            clearInterval(state.polling);
            state.polling = null;
        }
    }

    // ---------------- Cambiar contraseña ----------------
    function modalPassword() {
        abrirModal({
            titulo: 'Cambiar contraseña',
            ancho: 'sm',
            html: `<form id="passwordForm" novalidate>
                <div class="field"><label for="passActual">Contraseña actual</label><input id="passActual" type="password" autocomplete="current-password" required></div>
                <div class="field"><label for="passNueva">Nueva contraseña</label><input id="passNueva" type="password" autocomplete="new-password" minlength="6" required><small>Mínimo 6 caracteres.</small></div>
                <div class="field"><label for="passConfirmar">Confirmar nueva contraseña</label><input id="passConfirmar" type="password" autocomplete="new-password" required></div>
                <div id="passwordError" class="form-error hidden"></div>
                <div class="modal-actions">
                    <button type="button" class="btn btn-outline" data-action="modal-close">Cancelar</button>
                    <button type="submit" class="btn btn-primary"><span class="material-symbols-outlined">key</span>Guardar contraseña</button>
                </div>
            </form>`
        });
    }

    async function guardarPassword(form) {
        const errBox = $('#passwordError');
        errBox.classList.add('hidden');
        const actual = $('#passActual').value;
        const nueva = $('#passNueva').value;
        const confirmarClave = $('#passConfirmar').value;
        const fallo = (m) => { errBox.textContent = m; errBox.classList.remove('hidden'); };
        if (!actual || !nueva) return fallo('Completa todos los campos.');
        if (nueva.length < 6) return fallo('La nueva contraseña debe tener al menos 6 caracteres.');
        if (nueva !== confirmarClave) return fallo('La nueva contraseña y su confirmación no coinciden.');
        const btn = form.querySelector('button[type="submit"]');
        await conBoton(btn, async () => {
            try {
                const data = await api('/api/auth/password', { method: 'PUT', body: { actual, nueva } });
                cerrarModal();
                toast(data.message || 'Contraseña actualizada correctamente.', 'ok');
            } catch (err) {
                fallo(err.message);
            }
        });
    }

    // ---------------- Acciones delegadas (clic) ----------------
    function manejarAccion(accion, el, evento) {
        const id = el.dataset.id ? Number(el.dataset.id) : null;
        switch (accion) {
            // Sesión y navegación
            case 'cerrar-sesion': cerrarSesion(false); break;
            case 'cambiar-password': cerrarDropdowns(); modalPassword(); break;
            case 'toggle-perfil': togglePerfil(); break;
            case 'toggle-notif': toggleNotif(); break;
            case 'toggle-menu': $('#appShell').classList.toggle('sidebar-abierta'); break;
            case 'cerrar-menu': $('#appShell').classList.remove('sidebar-abierta'); break;
            case 'nav': navegar(el.dataset.vista); break;
            case 'recargar': navegar(state.vista); break;
            case 'modal-close': cerrarModal(); break;
            case 'confirm-ok': resolverConfirm(true); break;
            case 'confirm-cancel': resolverConfirm(false); break;

            // Login
            case 'login-ver-pass': {
                const input = $('#loginContrasena');
                const icono = el.querySelector('.material-symbols-outlined');
                const visible = input.type === 'text';
                input.type = visible ? 'password' : 'text';
                if (icono) icono.textContent = visible ? 'visibility' : 'visibility_off';
                input.focus();
                break;
            }
            case 'usar-demo': {
                $('#loginUsuario').value = el.dataset.usuario || '';
                $('#loginContrasena').value = el.dataset.clave || '';
                $('#loginError').classList.add('hidden');
                $('#loginSubmit').focus();
                break;
            }

            // Dashboard
            case 'nuevo-socio': modalSocio(null); break;
            case 'editar-socio': modalSocio(id); break;
            case 'ver-socio': modalDetalleSocio(id); break;
            case 'baja-socio': bajaSocio(id); break;
            case 'reactivar-socio': reactivarSocio(id); break;
            case 'pago-socio': modalPago(id); break;
            case 'nuevo-pago': modalPago(null); break;
            case 'exportar-socios': exportarSociosCSV(); break;
            case 'filtro-socios': {
                state.sociosFiltro.estado = el.dataset.estado || 'todos';
                pintarChipsSocios();
                pintarListaSocios();
                break;
            }

            // Planes
            case 'nuevo-plan': modalPlan(null); break;
            case 'editar-plan': modalPlan(id); break;
            case 'eliminar-plan': eliminarPlan(id); break;

            // Pagos
            case 'rango-pagos': aplicarRango('pagosFiltros', el.dataset.rango); break;
            case 'anular-pago': anularPago(id); break;

            // Gastos
            case 'nuevo-gasto': modalGasto(); break;
            case 'rango-gastos': aplicarRango('gastosFiltros', el.dataset.rango); break;
            case 'anular-gasto': anularGasto(id); break;

            // Análisis financiero
            case 'analisis-rango': aplicarRangoAnalisis(el.dataset.rango); break;
            case 'analisis-ver-anio': verAnioAnalisis(el.dataset.anio); break;
            case 'exportar-analisis': exportarAnalisisCSV(); break;

            // Asistencia
            case 'registrar-asistencia': registrarAsistencia(id, el); break;
            case 'eliminar-asistencia': eliminarAsistencia(id); break;

            // Recordatorios
            case 'tab-recordatorios':
                state.recordatoriosTab = el.dataset.tab === 'Enviado' ? 'Enviado' : 'Pendiente';
                cargarRecordatorios();
                break;
            case 'generar-recordatorios': generarRecordatorios(el); break;
            case 'aviso-admin': avisarAdministrador(el); break;
            case 'enviar-recordatorio': enviarRecordatorio(id, el, evento); break;
            case 'marcar-enviado': marcarRecordatorioEnviado(id); break;

            // Usuarios
            case 'nuevo-usuario': modalUsuario(null); break;
            case 'editar-usuario': modalUsuario(id); break;
            case 'eliminar-usuario': eliminarUsuario(id); break;

            // Configuración
            case 'restaurar-plantillas': restaurarPlantillas(); break;
            case 'restaurar-apariencia': restaurarAparienciaFormulario(); break;
            case 'subir-logo': { const i = $('#cfgLogoArchivo'); if (i) i.click(); break; }
            case 'quitar-logo':
                state.aparienciaEdicion = state.aparienciaEdicion || {};
                state.aparienciaEdicion.logo = '';
                vistaPreviaApariencia();
                break;
            case 'subir-fondo': { const i = $('#cfgFondoArchivo'); if (i) i.click(); break; }
            case 'usar-fondo-default':
                state.aparienciaEdicion = state.aparienciaEdicion || {};
                state.aparienciaEdicion.fondo = '';
                vistaPreviaApariencia();
                break;
            case 'quitar-fondo':
                state.aparienciaEdicion = state.aparienciaEdicion || {};
                state.aparienciaEdicion.fondo = 'ninguno';
                vistaPreviaApariencia();
                break;

            default: break;
        }
    }

    // ---------------- Eventos globales ----------------
    document.addEventListener('click', (e) => {
        if (!e.target.closest('#notifDropdown')) {
            const n = $('#notifPanel');
            if (n) n.classList.add('hidden');
        }
        if (!e.target.closest('#perfilDropdown')) {
            const p = $('#perfilPanel');
            if (p) p.classList.add('hidden');
        }
        const overlay = $('#modalOverlay');
        if (overlay && e.target === overlay) {
            cerrarModal();
            return;
        }
        const el = e.target.closest('[data-action]');
        if (!el || el.disabled) return;
        manejarAccion(el.dataset.action, el, e);
    });

    document.addEventListener('submit', (e) => {
        const form = e.target;
        if (!form || !form.id) return;
        if (form.id === 'loginForm') { manejarLogin(e); return; }
        const manejadores = {
            passwordForm: guardarPassword,
            socioForm: guardarSocio,
            planForm: guardarPlan,
            pagoForm: guardarPago,
            gastoForm: guardarGasto,
            usuarioForm: guardarUsuario,
            configForm: guardarConfiguracion
        };
        const h = manejadores[form.id];
        if (!h) return;
        e.preventDefault();
        h(form, e);
    });

    document.addEventListener('input', (e) => {
        const t = e.target;
        if (!t || !t.id) return;
        if (t.id === 'cfgColorPersonalizado') {
            const radio = document.querySelector('input[name="cfgPaleta"][value="custom"]');
            if (radio) radio.checked = true;
            vistaPreviaApariencia();
            return;
        }
        if (['cfgFondoOpacidad', 'cfgLoginEtiqueta', 'cfgLoginTitulo', 'cfgLoginSubtitulo', 'cfgLoginFormTitulo', 'cfgLoginFormTexto', 'cfgMostrarDemo'].includes(t.id)) {
            vistaPreviaApariencia();
            return;
        }
        if (t.id === 'cfgNombreGym') {
            vistaPreviaApariencia();
            actualizarPreviewsPlantillas();
            return;
        }
        switch (t.id) {
            case 'sociosBuscar':
                state.sociosFiltro.buscar = t.value;
                pintarListaSocios();
                break;
            case 'asistenciaBuscar':
                state.asistenciaBuscar = t.value;
                pintarCheckin();
                break;
            case 'pagosBuscar':
                state.pagosFiltros.buscar = t.value;
                debounce('pagos', cargarPagos, 320);
                break;
            case 'analisisBuscar':
                state.analisis.buscar = t.value;
                debounce('analisis', cargarAnalisis, 320);
                break;
            case 'socioDUI':
                t.value = U.formatearDUI(t.value);
                break;
            case 'plantillaPorVencer':
            case 'plantillaVencido':
            case 'plantillaAdmin':
                actualizarPreviewsPlantillas();
                break;
            default: break;
        }
    });

    document.addEventListener('change', (e) => {
        const t = e.target;
        if (!t) return;
        if (t.name === 'cfgTema' || t.name === 'cfgPaleta') { vistaPreviaApariencia(); return; }
        if (t.id === 'cfgLogoArchivo') {
            const archivo = t.files && t.files[0];
            t.value = '';
            if (archivo) procesarLogo(archivo);
            return;
        }
        if (t.id === 'cfgFondoArchivo') {
            const archivo = t.files && t.files[0];
            t.value = '';
            if (archivo) procesarFondoLogin(archivo);
            return;
        }
        if (t.id === 'cfgMostrarDemo' || t.id === 'cfgFondoOpacidad' || t.id === 'cfgColorPersonalizado') {
            vistaPreviaApariencia();
            return;
        }
        if (!t.id) return;
        switch (t.id) {
            case 'asistenciaFecha':
                state.asistenciaFecha = t.value || U.hoyISO();
                cargarAsistencia();
                break;
            case 'pagosDesde':
            case 'pagosHasta': {
                state.pagosFiltros.desde = $('#pagosDesde') ? $('#pagosDesde').value : '';
                state.pagosFiltros.hasta = $('#pagosHasta') ? $('#pagosHasta').value : '';
                state.pagosFiltros.rango = '';
                marcarChipsRango('#pagosRangos', '');
                cargarPagos();
                break;
            }
            case 'gastosDesde':
            case 'gastosHasta': {
                state.gastosFiltros.desde = $('#gastosDesde') ? $('#gastosDesde').value : '';
                state.gastosFiltros.hasta = $('#gastosHasta') ? $('#gastosHasta').value : '';
                state.gastosFiltros.rango = '';
                marcarChipsRango('#gastosRangos', '');
                cargarGastos();
                break;
            }
            case 'analisisAnio':
                cambiarAnioAnalisis(t.value);
                break;
            case 'analisisDesde':
            case 'analisisHasta': {
                state.analisis.desde = $('#analisisDesde') ? $('#analisisDesde').value : '';
                state.analisis.hasta = $('#analisisHasta') ? $('#analisisHasta').value : '';
                state.analisis.rango = '';
                marcarChipsRangoAnalisis();
                cargarAnalisis();
                break;
            }
            case 'analisisTipo':
                state.analisis.tipo = t.value;
                if (state.analisis.tipo === 'ingreso') {
                    state.analisis.categoria = '';
                    const selCat = $('#analisisCategoria');
                    if (selCat) selCat.value = '';
                }
                cargarAnalisis();
                break;
            case 'analisisCategoria':
                state.analisis.categoria = t.value;
                if (state.analisis.categoria && state.analisis.tipo === 'ingreso') {
                    state.analisis.tipo = 'gastos';
                    const selTipo = $('#analisisTipo');
                    if (selTipo) selTipo.value = 'gastos';
                }
                cargarAnalisis();
                break;
            case 'pagoSocio':
            case 'pagoPlan':
            case 'pagoFecha':
            case 'pagoRenovar':
                cambiosFormularioPago(t);
                break;
            case 'socioPlan':
                actualizarPagoInicialSocio();
                break;
            case 'socioRegistrarPago':
                togglePagoInicialSocio();
                break;
            default: break;
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        const overlay = $('#modalOverlay');
        if (overlay && !overlay.classList.contains('hidden')) {
            cerrarModal();
            return;
        }
        cerrarDropdowns();
        const shell = $('#appShell');
        if (shell) shell.classList.remove('sidebar-abierta');
    });

    // ============================================================
    // Vistas (dashboard, socios, planes, pagos, gastos, asistencia,
    // recordatorios, usuarios y configuración) + inicialización
    // ============================================================

    // ==================== INICIO (DASHBOARD) ====================
    function statCard(icon, color, valorHTML, label, extra) {
        return `<div class="stat-card">
            <span class="stat-icon ${color}"><span class="material-symbols-outlined">${icon}</span></span>
            <div class="stat-info">
                <strong>${valorHTML}</strong>
                <div class="stat-label">${esc(label)}</div>
                ${extra ? `<div class="stat-extra">${esc(extra)}</div>` : ''}
            </div>
        </div>`;
    }

    // Encabezado de bloque para ordenar el contenido de una vista.
    function bloqueHTML(titulo, subtitulo, contenido, accion) {
        return `<section class="bloque">
            <div class="bloque-head">
                <div>
                    <h2>${esc(titulo)}</h2>
                    ${subtitulo ? `<p>${esc(subtitulo)}</p>` : ''}
                </div>
                ${accion ? `<div class="bloque-acciones">${accion}</div>` : ''}
            </div>
            ${contenido}
        </section>`;
    }

    // Tarjeta compacta para resúmenes de periodo (pagos, gastos).
    function miniStat(icon, tono, valorHTML, label, extra) {
        return `<div class="mini-stat">
            <span class="mini-icon ${tono}"><span class="material-symbols-outlined">${icon}</span></span>
            <div class="mini-info">
                <small>${esc(label)}</small>
                <strong>${valorHTML}</strong>
                ${extra ? `<span>${esc(extra)}</span>` : ''}
            </div>
        </div>`;
    }

    function chartHTML(serie) {
        if (!serie || !serie.length) return `<div class="vacio">Sin datos para graficar.</div>`;
        const max = Math.max(1, ...serie.map(s => Math.max(Number(s.ingresos) || 0, Number(s.gastos) || 0)));
        const cols = serie.map(s => {
            const hi = Math.round(((Number(s.ingresos) || 0) / max) * 100);
            const hg = Math.round(((Number(s.gastos) || 0) / max) * 100);
            return `<div class="chart-col" title="${esc(s.etiqueta)} · Ingresos: ${esc(dinero(s.ingresos))} · Gastos: ${esc(dinero(s.gastos))}">
                <div class="chart-bars">
                    <div class="bar bar-ingresos" style="height:${hi}%"></div>
                    <div class="bar bar-gastos" style="height:${hg}%"></div>
                </div>
                <span class="chart-label">${esc(s.etiqueta)}</span>
            </div>`;
        }).join('');
        return `<div class="chart">${cols}</div>`;
    }

    function listaPorVencerHTML(lista) {
        if (!lista || !lista.length) {
            return `<div class="vacio"><span class="material-symbols-outlined">event_available</span><strong>Todo al día</strong>No hay membresías por vencer próximamente.</div>`;
        }
        return `<div class="lista-simple">${lista.slice(0, 8).map(s => `
            <div class="lista-item">
                ${avatarHTML(s.Nombre)}
                <div class="lista-item-info">
                    <strong>${esc(s.Nombre)}</strong>
                    <small>${esc(s.PlanNombre || 'Sin plan')} · ${esc(U.textoDiasRestantes(s.DiasRestantes))} · ${esc(fmtFecha(s.FechaVencimiento))}</small>
                </div>
                ${esStaff()
                    ? `<button type="button" class="btn btn-sm btn-outline" data-action="pago-socio" data-id="${Number(s.Id)}">Cobrar</button>`
                    : `<span class="chip chip-por_vencer">${esc(U.textoDiasRestantes(s.DiasRestantes))}</span>`}
            </div>`).join('')}</div>`;
    }

    function ultimosPagosHTML(pagos) {
        if (!pagos || !pagos.length) {
            return `<div class="vacio"><span class="material-symbols-outlined">receipt_long</span><strong>Sin pagos registrados</strong>Los ingresos aparecerán aquí.</div>`;
        }
        return `<div class="lista-simple">${pagos.map(p => `
            <div class="lista-item">
                ${avatarHTML(p.SocioNombre)}
                <div class="lista-item-info">
                    <strong>${esc(p.SocioNombre)}</strong>
                    <small>${esc(p.Concepto)}${p.PlanNombre ? ' · ' + esc(p.PlanNombre) : ''} · ${esc(fmtFecha(p.FechaPago))} · ${esc(p.Metodo)}</small>
                </div>
                <span class="lista-item-monto ingreso">${fmtDinero(p.Monto)}</span>
            </div>`).join('')}</div>`;
    }

    function vencidosRecientesHTML(lista) {
        if (!lista || !lista.length) {
            return `<div class="vacio"><span class="material-symbols-outlined">verified</span><strong>Sin membresías vencidas</strong>Ningún socio activo tiene la membresía vencida.</div>`;
        }
        return `<div class="lista-simple">${lista.map(s => `
            <div class="lista-item">
                ${avatarHTML(s.Nombre)}
                <div class="lista-item-info">
                    <strong>${esc(s.Nombre)}</strong>
                    <small>Venció el ${esc(fmtFecha(s.FechaVencimiento))} · ${esc(s.Telefono || 'Sin teléfono')}</small>
                </div>
                ${esStaff() ? `<button type="button" class="btn btn-sm btn-outline" data-action="pago-socio" data-id="${Number(s.Id)}">Renovar</button>` : `<span class="chip chip-vencido">Vencido</span>`}
            </div>`).join('')}</div>`;
    }

    async function renderDashboard(token) {
        const root = $('#viewRoot');
        const u = state.usuario;
        const data = await api('/api/dashboard');
        if (token !== state.vistaToken) return;
        const d = data.data;
        state.dashboard = d;
        actualizarBadgeRecordatorios(d.recordatoriosPendientes);
        const c = d.conteo;
        const f = d.finanzas;
        const staff = esStaff();
        const diasAviso = Number((state.cfg && state.cfg.DiasAviso) ?? 3);
        const vencenHoy = (d.porVencer || []).filter(s => Number(s.DiasRestantes) === 0).length;

        const acciones = [];
        if (staff) {
            acciones.push(`<button type="button" class="btn btn-primary" data-action="nuevo-socio"><span class="material-symbols-outlined">person_add</span>Nuevo socio</button>`);
            acciones.push(`<button type="button" class="btn btn-outline" data-action="nuevo-pago"><span class="material-symbols-outlined">payments</span>Registrar pago</button>`);
        }
        acciones.push(`<button type="button" class="btn ${staff ? 'btn-outline' : 'btn-primary'}" data-action="nav" data-vista="asistencia"><span class="material-symbols-outlined">how_to_reg</span>Registrar ingreso</button>`);

        const bannerPendientes = staff && d.recordatoriosPendientes > 0
            ? `<div class="banner ambar">
                    <span class="material-symbols-outlined">notifications_active</span>
                    <div class="banner-txt"><strong>${fmtNumero(d.recordatoriosPendientes)} recordatorio(s) pendiente(s)</strong> de enviar por WhatsApp a socios por vencer o vencidos.</div>
                    <button type="button" class="btn btn-sm btn-outline" data-action="nav" data-vista="recordatorios">Ver recordatorios</button>
                </div>`
            : '';

        const cardPorVencer = `<div class="card">
            <div class="card-head">
                <h3><span class="material-symbols-outlined">upcoming</span>Próximos a vencer</h3>
                <span class="card-sub">${fmtNumero(c.porVencer)} en total</span>
            </div>
            ${listaPorVencerHTML(d.porVencer)}
        </div>`;

        const cardVencidos = `<div class="card">
            <div class="card-head">
                <h3><span class="material-symbols-outlined">event_busy</span>Vencidos recientes</h3>
                <span class="card-sub">${fmtNumero(c.vencidos)} en total</span>
            </div>
            ${vencidosRecientesHTML(d.vencidosRecientes)}
        </div>`;

        const bloques = [];

        bloques.push(bloqueHTML(
            'Socios',
            'Estado general de las membresías',
            `<div class="stat-grid">
                ${statCard('group', 'verde', fmtNumero(c.vigentes), 'Socios vigentes', `${fmtNumero(c.activos)} activos · ${fmtNumero(c.porVencer)} por vencer`)}
                ${statCard('schedule', 'ambar', fmtNumero(c.porVencer), 'Por vencer', `Aviso dentro de ${diasAviso} día(s)`)}
                ${statCard('error', 'rojo', fmtNumero(c.vencidos), 'Vencidos', `${fmtNumero(c.inactivos)} socio(s) inactivo(s)`)}
            </div>`,
            `<button type="button" class="btn btn-sm btn-outline" data-action="nav" data-vista="socios">Ver socios</button>`
        ));

        const cardsHoy = [
            statCard('how_to_reg', 'gris', fmtNumero(d.asistenciasHoy), 'Asistencias hoy', 'Ingresos registrados hoy'),
            staff
                ? statCard('trending_up', 'azul', fmtDinero(f.ingresosHoy), 'Ingresos de hoy', 'Pagos registrados hoy')
                : statCard('person_add', 'azul', fmtNumero(f.sociosNuevosMes), 'Socios nuevos del mes', 'Inscritos en el mes en curso'),
            statCard('event', 'ambar', fmtNumero(vencenHoy), 'Vencen hoy', 'Renovaciones para hoy')
        ].join('');
        bloques.push(bloqueHTML(
            'Hoy',
            `Movimiento del ${U.formatearFechaLarga(d.fecha)}`,
            `<div class="stat-grid">${cardsHoy}</div>`
        ));

        if (staff) {
            const cardsFinanzas = [
                statCard('trending_up', 'azul', fmtDinero(f.ingresosMes), 'Ingresos del mes', 'Pagos activos del mes'),
                statCard('receipt_long', 'rojo', fmtDinero(f.gastosMes), 'Gastos del mes', 'Gastos activos registrados'),
                statCard(f.gananciaMes >= 0 ? 'savings' : 'warning', f.gananciaMes >= 0 ? 'verde' : 'rojo', fmtDinero(f.gananciaMes), 'Ganancia del mes', `${fmtNumero(f.sociosNuevosMes)} socio(s) nuevo(s)`)
            ].join('');
            bloques.push(bloqueHTML(
                'Finanzas del mes',
                'Ingresos, gastos y ganancia acumulada',
                `<div class="stat-grid">${cardsFinanzas}</div>`,
                `<div class="bloque-acciones"><button type="button" class="btn btn-sm btn-outline" data-action="nav" data-vista="pagos">Ver pagos</button><button type="button" class="btn btn-sm btn-outline" data-action="nav" data-vista="analisis"><span class="material-symbols-outlined">monitoring</span>Ver análisis</button></div>`
            ));
        }

        bloques.push(bloqueHTML(
            'Requieren atención',
            'Socios por vencer o vencidos que necesitan seguimiento',
            `<div class="grid-2-igual">${cardPorVencer}${cardVencidos}</div>`,
            staff && d.recordatoriosPendientes > 0
                ? `<button type="button" class="btn btn-sm btn-outline" data-action="nav" data-vista="recordatorios"><span class="material-symbols-outlined">notifications_active</span>Avisar por WhatsApp</button>`
                : ''
        ));

        if (staff) {
            const cardChart = `<div class="card">
                <div class="card-head">
                    <h3><span class="material-symbols-outlined">bar_chart</span>Ingresos vs. gastos</h3>
                    <div class="chart-legend"><span><i class="legend-dot ingresos"></i>Ingresos</span><span><i class="legend-dot gastos"></i>Gastos</span></div>
                </div>
                ${chartHTML(d.serie)}
            </div>`;
            const cardUltimosPagos = `<div class="card">
                <div class="card-head"><h3><span class="material-symbols-outlined">payments</span>Últimos pagos</h3><button type="button" class="link-btn" data-action="nav" data-vista="pagos">Ver todos</button></div>
                ${ultimosPagosHTML(d.ultimosPagos)}
            </div>`;
            bloques.push(bloqueHTML(
                'Movimiento del mes',
                'Comparativo de los últimos 6 meses y pagos recientes',
                `<div class="grid-2">${cardChart}${cardUltimosPagos}</div>`
            ));
        }

        root.innerHTML = `
            <div class="page-head">
                <div>
                    <h1>Hola, ${esc(primerNombre(u.usuario))} 👋</h1>
                    <p>Resumen de ${esc(d.gym || 'tu gimnasio')} · ${esc(U.formatearFechaLarga(d.fecha))}</p>
                </div>
                <div class="page-actions">${acciones.join('')}</div>
            </div>
            ${bannerPendientes}
            ${bloques.join('')}`;
    }

    // ==================== SOCIOS ====================
    function enlaceWhatsAppSocio(socio, tipoForzado) {
        if (!socio || !socio.Telefono || !state.cfg) return '';
        const tipo = tipoForzado || (socio.ClaveEstado === 'vencido' ? 'Vencido' : 'Por vencer');
        const hoy = U.hoyISO();
        const dias = socio.FechaVencimiento ? Math.max(0, U.diferenciaDias(hoy, socio.FechaVencimiento) || 0) : 0;
        const plantilla = tipo === 'Vencido' ? state.cfg.PlantillaVencido : state.cfg.PlantillaPorVencer;
        const mensaje = U.aplicarPlantilla(plantilla, {
            nombre: primerNombre(socio.Nombre),
            gym: state.cfg.NombreGym,
            plan: socio.PlanNombre || 'del gimnasio',
            dias: String(dias),
            fecha: socio.FechaVencimiento ? U.formatearFecha(socio.FechaVencimiento) : ''
        });
        return U.enlaceWhatsApp(socio.Telefono, mensaje, state.cfg.CodigoPais || '503');
    }

    async function renderSocios(token) {
        const staff = esStaff();
        $('#viewRoot').innerHTML = `
            <div class="page-head">
                <div><h1>Socios</h1><p>Miembros del gimnasio, sus planes y fechas de vencimiento.</p></div>
                <div class="page-actions">
                    <button type="button" class="btn btn-outline" data-action="exportar-socios"><span class="material-symbols-outlined">download</span>Exportar CSV</button>
                    ${staff ? `<button type="button" class="btn btn-primary" data-action="nuevo-socio"><span class="material-symbols-outlined">person_add</span>Nuevo socio</button>` : ''}
                </div>
            </div>
            <div class="card">
                <div class="card-head">
                    <h3><span class="material-symbols-outlined">group</span>Directorio de socios</h3>
                    <span class="card-sub" id="sociosResumen"></span>
                </div>
                <div class="toolbar mb-2">
                    <div class="filtros" id="sociosChips"></div>
                    <div class="search-box">
                        <span class="material-symbols-outlined">search</span>
                        <input id="sociosBuscar" type="search" placeholder="Buscar por nombre, teléfono, correo o DUI..." value="${esc(state.sociosFiltro.buscar)}" aria-label="Buscar socios">
                    </div>
                </div>
                <div id="sociosLista">${skeleCargandoInline()}</div>
            </div>`;
        const data = await api('/api/socios?estado=todos');
        if (token !== state.vistaToken) return;
        state.sociosTodos = data.data || [];
        state.sociosConteo = data.conteo || {};
        pintarChipsSocios();
        pintarListaSocios();
    }

    function pintarChipsSocios() {
        const cont = $('#sociosChips');
        if (!cont) return;
        const c = state.sociosConteo || {};
        cont.innerHTML = FILTROS_SOCIOS.map(f => `
            <button type="button" class="filtro-chip ${state.sociosFiltro.estado === f.id ? 'active' : ''}" data-action="filtro-socios" data-estado="${f.id}">
                ${esc(f.label)}<span class="n">${fmtNumero(c[f.campo] || 0)}</span>
            </button>`).join('');
    }

    function pintarListaSocios() {
        const cont = $('#sociosLista');
        if (!cont) return;
        const { estado, buscar } = state.sociosFiltro;
        const staff = esStaff();
        const admin = esAdmin();
        let filas = (state.sociosTodos || []).slice();
        if (estado === 'vigente') filas = filas.filter(s => s.ClaveEstado === 'activo' || s.ClaveEstado === 'por_vencer');
        else if (estado !== 'todos') filas = filas.filter(s => s.ClaveEstado === estado);
        const q = U.normalizarTexto(buscar || '');
        if (q) {
            filas = filas.filter(s => U.normalizarTexto(
                [s.Nombre, s.Telefono, s.Email, s.DUI, s.PlanNombre].filter(Boolean).join(' ')
            ).includes(q));
        }
        const resumen = $('#sociosResumen');
        if (resumen) {
            resumen.textContent = `${fmtNumero(filas.length)} de ${fmtNumero((state.sociosTodos || []).length)} socio(s)`;
        }
        if (!filas.length) {
            cont.innerHTML = `<div class="tabla-vacia">
                <span class="material-symbols-outlined">group_off</span>
                <strong>No se encontraron socios</strong>
                ${state.sociosTodos.length ? 'Prueba con otro filtro o término de búsqueda.' : 'Registra el primer socio del gimnasio.'}
            </div>`;
            return;
        }
        const filasHTML = filas.map(s => {
            const acciones = [];
            acciones.push(`<button type="button" class="btn-tabla azul" data-action="ver-socio" data-id="${Number(s.Id)}" title="Ver ficha" aria-label="Ver ficha de ${esc(s.Nombre)}"><span class="material-symbols-outlined">visibility</span></button>`);
            if (staff) {
                acciones.push(`<button type="button" class="btn-tabla verde" data-action="pago-socio" data-id="${Number(s.Id)}" title="Registrar pago" aria-label="Registrar pago"><span class="material-symbols-outlined">payments</span></button>`);
                const linkWa = enlaceWhatsAppSocio(s);
                if (linkWa && (s.ClaveEstado === 'por_vencer' || s.ClaveEstado === 'vencido')) {
                    acciones.push(`<a class="btn-tabla whatsapp" href="${esc(linkWa)}" target="_blank" rel="noopener" title="Recordatorio por WhatsApp" aria-label="Recordatorio por WhatsApp"><span class="material-symbols-outlined">chat</span></a>`);
                }
                acciones.push(`<button type="button" class="btn-tabla" data-action="editar-socio" data-id="${Number(s.Id)}" title="Editar socio" aria-label="Editar socio"><span class="material-symbols-outlined">edit</span></button>`);
            }
            if (Number(s.Activo) === 0) {
                if (staff) acciones.push(`<button type="button" class="btn-tabla verde" data-action="reactivar-socio" data-id="${Number(s.Id)}" title="Reactivar socio" aria-label="Reactivar socio"><span class="material-symbols-outlined">restart_alt</span></button>`);
            } else if (admin) {
                acciones.push(`<button type="button" class="btn-tabla rojo" data-action="baja-socio" data-id="${Number(s.Id)}" title="Dar de baja" aria-label="Dar de baja"><span class="material-symbols-outlined">person_off</span></button>`);
            }
            const diasTxt = (s.DiasRestantes === null || s.DiasRestantes === undefined) ? '' : U.textoDiasRestantes(s.DiasRestantes);
            return `<tr>
                <td>
                    <div class="celda-principal">${avatarHTML(s.Nombre)}
                        <div><strong>${esc(s.Nombre)}</strong><small>${s.DUI ? 'DUI ' + esc(s.DUI) : 'Sin DUI'}</small></div>
                    </div>
                </td>
                <td>
                    <div><span class="mono" style="font-weight:600;font-size:13px">${esc(s.Telefono || '—')}</span><br><small class="muted">${esc(s.Email || 'Sin correo')}</small></div>
                </td>
                <td>${s.PlanNombre ? esc(s.PlanNombre) : '<span class="muted">Sin plan</span>'}</td>
                <td class="nowrap">${esc(fmtFecha(s.FechaVencimiento))}${diasTxt ? `<br><small class="muted">${esc(diasTxt)}</small>` : ''}</td>
                <td>${chipEstadoSocio(s)}</td>
                <td class="col-acciones"><div class="acciones">${acciones.join('')}</div></td>
            </tr>`;
        }).join('');
        cont.innerHTML = `<div class="table-wrap">
            <table class="tabla">
                <thead><tr><th>Socio</th><th>Contacto</th><th>Plan</th><th>Vencimiento</th><th>Estado</th><th class="col-acciones">Acciones</th></tr></thead>
                <tbody>${filasHTML}</tbody>
            </table>
        </div>`;
    }

    function exportarSociosCSV() {
        const filas = state.sociosTodos || [];
        if (!filas.length) {
            toast('No hay socios para exportar.', 'info');
            return;
        }
        const columnas = [
            { clave: 'Id', titulo: 'ID' },
            { clave: 'Nombre', titulo: 'Nombre' },
            { clave: 'DUI', titulo: 'DUI' },
            { clave: 'Telefono', titulo: 'Teléfono' },
            { clave: 'Email', titulo: 'Correo' },
            { clave: 'PlanNombre', titulo: 'Plan', valor: f => f.PlanNombre || '' },
            { clave: 'FechaInscripcion', titulo: 'Fecha de inscripción', valor: f => fmtFecha(f.FechaInscripcion) },
            { clave: 'FechaVencimiento', titulo: 'Fecha de vencimiento', valor: f => f.FechaVencimiento ? fmtFecha(f.FechaVencimiento) : '' },
            { clave: 'EstadoMembresia', titulo: 'Estado' },
            { clave: 'DiasRestantes', titulo: 'Días restantes', valor: f => (f.DiasRestantes === null || f.DiasRestantes === undefined) ? '' : f.DiasRestantes },
            { clave: 'Activo', titulo: 'Activo', valor: f => Number(f.Activo) === 1 ? 'Sí' : 'No' }
        ];
        const csv = U.generarCSV(filas, columnas);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'socios-gymmate-' + U.hoyISO() + '.csv';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        toast('Lista de socios exportada en CSV.', 'ok');
    }

    // ---------- Alta / edición de socio ----------
    function togglePagoInicialSocio() {
        const chk = $('#socioRegistrarPago');
        const campos = $('#socioPagoCampos');
        if (!chk || !campos) return;
        campos.classList.toggle('hidden', !chk.checked);
        if (chk.checked) actualizarPagoInicialSocio();
    }

    function actualizarPagoInicialSocio() {
        const chk = $('#socioRegistrarPago');
        const sel = $('#socioPlan');
        const monto = $('#socioMonto');
        if (!chk || !chk.checked || !sel || !monto) return;
        const plan = (state.planesCache || []).find(p => Number(p.Id) === Number(sel.value));
        if (plan) monto.value = Number(plan.Precio).toFixed(2);
    }

    async function modalSocio(id) {
        try {
            const [rp, rs] = await Promise.all([
                api('/api/planes'),
                id ? api('/api/socios/' + id) : Promise.resolve(null)
            ]);
            const planes = rp.data || [];
            state.planes = planes;
            const activos = planes.filter(p => Number(p.Activo) === 1);
            state.planesCache = activos;
            const socio = rs ? rs.data.socio : null;
            if (id && !socio) {
                toast('Socio no encontrado.', 'error');
                return;
            }
            const esNuevo = !socio;
            const s = socio || {};
            const planElegido = esNuevo
                ? ((activos.find(p => p.Nombre === 'Mensual') || activos[0] || {}).Id || '')
                : (s.IdPlan || '');
            const opcionesPlanes = activos.map(p => `<option value="${Number(p.Id)}" ${Number(planElegido) === Number(p.Id) ? 'selected' : ''}>${esc(p.Nombre)} · ${esc(dinero(p.Precio))} · ${Number(p.DuracionDias)} días</option>`).join('');
            const html = `
                <form id="socioForm" novalidate>
                    <input type="hidden" id="socioId" value="${esNuevo ? '' : Number(s.Id)}">
                    <div class="field">
                        <label for="socioNombre">Nombre completo *</label>
                        <input id="socioNombre" type="text" value="${esc(s.Nombre || '')}" maxlength="200" required autocomplete="off" placeholder="Ej. Ana María López">
                    </div>
                    <div class="field-row">
                        <div class="field">
                            <label for="socioDUI">DUI</label>
                            <input id="socioDUI" type="text" value="${esc(s.DUI || '')}" placeholder="00000000-0" maxlength="10" inputmode="numeric">
                        </div>
                        <div class="field">
                            <label for="socioTelefono">Teléfono / WhatsApp</label>
                            <input id="socioTelefono" type="tel" value="${esc(s.Telefono || '')}" placeholder="7100-0000" maxlength="30">
                        </div>
                    </div>
                    <div class="field">
                        <label for="socioEmail">Correo electrónico</label>
                        <input id="socioEmail" type="email" value="${esc(s.Email || '')}" placeholder="socio@correo.com" maxlength="120">
                    </div>
                    <div class="field">
                        <label for="socioDireccion">Dirección</label>
                        <input id="socioDireccion" type="text" value="${esc(s.Direccion || '')}" maxlength="300">
                    </div>
                    <div class="field-row">
                        <div class="field">
                            <label for="socioNacimiento">Fecha de nacimiento</label>
                            <input id="socioNacimiento" type="date" value="${esc(s.FechaNacimiento || '')}">
                        </div>
                        <div class="field">
                            <label for="socioPlan">Plan</label>
                            <select id="socioPlan">
                                <option value="">Sin plan</option>
                                ${opcionesPlanes}
                            </select>
                        </div>
                    </div>
                    <div class="field-row">
                        <div class="field">
                            <label for="socioInscripcion">Fecha de inscripción</label>
                            <input id="socioInscripcion" type="date" value="${esc(s.FechaInscripcion || U.hoyISO())}">
                        </div>
                        <div class="field">
                            <label for="socioVencimiento">Fecha de vencimiento</label>
                            <input id="socioVencimiento" type="date" value="${esc(s.FechaVencimiento || '')}">
                            <small>${esNuevo ? 'Si la dejas vacía y hay plan, se calcula desde la fecha de inscripción.' : 'Déjala vacía si el socio no tiene vencimiento.'}</small>
                        </div>
                    </div>
                    ${esNuevo ? `
                    <div class="card" style="padding:12px 14px;background:var(--gris-50);box-shadow:none;margin-bottom:14px">
                        <label class="check-row" for="socioRegistrarPago">
                            <input type="checkbox" id="socioRegistrarPago" checked>
                            <span>Registrar pago inicial de membresía<small>Se crea el pago y el vencimiento se calcula desde la fecha de pago.</small></span>
                        </label>
                        <div id="socioPagoCampos" class="mt-2">
                            <div class="field-row">
                                <div class="field">
                                    <label for="socioMonto">Monto</label>
                                    <input id="socioMonto" type="number" min="0" step="0.01" placeholder="0.00">
                                </div>
                                <div class="field">
                                    <label for="socioMetodo">Método</label>
                                    <select id="socioMetodo">${METODOS_PAGO.map(m => `<option>${m}</option>`).join('')}</select>
                                </div>
                            </div>
                            <div class="field" style="margin-bottom:0">
                                <label for="socioFechaPago">Fecha de pago</label>
                                <input id="socioFechaPago" type="date" value="${U.hoyISO()}">
                            </div>
                        </div>
                    </div>` : ''}
                    <div class="field-row">
                        <div class="field">
                            <label for="socioContactoEmergencia">Contacto de emergencia</label>
                            <input id="socioContactoEmergencia" type="text" value="${esc(s.ContactoEmergencia || '')}" maxlength="200">
                        </div>
                        <div class="field">
                            <label for="socioTelefonoEmergencia">Teléfono de emergencia</label>
                            <input id="socioTelefonoEmergencia" type="tel" value="${esc(s.TelefonoEmergencia || '')}" maxlength="30">
                        </div>
                    </div>
                    <div class="field">
                        <label for="socioNotas">Notas</label>
                        <textarea id="socioNotas" maxlength="500" placeholder="Observaciones, lesiones, preferencias...">${esc(s.Notas || '')}</textarea>
                    </div>
                    ${!esNuevo ? `<div class="form-info mb-2">Para renovar o cobrar la membresía usa <strong>Registrar pago</strong> desde la ficha o la lista de socios.</div>` : ''}
                    <div id="socioError" class="form-error hidden"></div>
                    <div class="modal-actions">
                        <button type="button" class="btn btn-outline" data-action="modal-close">Cancelar</button>
                        <button type="submit" class="btn btn-primary"><span class="material-symbols-outlined">save</span>${esNuevo ? 'Registrar socio' : 'Guardar cambios'}</button>
                    </div>
                </form>`;
            abrirModal({ titulo: esNuevo ? 'Nuevo socio' : 'Editar socio', html });
            if (esNuevo) togglePagoInicialSocio();
        } catch (err) {
            toast(err.message || 'No se pudo abrir el formulario del socio.', 'error');
        }
    }

    async function guardarSocio(form) {
        const errorBox = $('#socioError');
        const mostrarError = (msg) => {
            errorBox.textContent = msg;
            errorBox.classList.remove('hidden');
            errorBox.scrollIntoView({ block: 'nearest' });
        };
        errorBox.classList.add('hidden');
        const val = (sel) => { const el = $(sel); return el ? String(el.value).trim() : ''; };
        const id = val('#socioId') ? Number(val('#socioId')) : 0;
        const payload = {
            Nombre: val('#socioNombre'),
            DUI: val('#socioDUI'),
            Telefono: val('#socioTelefono'),
            Email: val('#socioEmail'),
            Direccion: val('#socioDireccion'),
            FechaNacimiento: val('#socioNacimiento'),
            ContactoEmergencia: val('#socioContactoEmergencia'),
            TelefonoEmergencia: val('#socioTelefonoEmergencia'),
            Notas: val('#socioNotas'),
            IdPlan: val('#socioPlan') ? Number(val('#socioPlan')) : null,
            FechaInscripcion: val('#socioInscripcion') || U.hoyISO(),
            FechaVencimiento: val('#socioVencimiento')
        };
        if (!payload.Nombre) return mostrarError('El nombre del socio es obligatorio.');
        if (payload.Email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.Email)) {
            return mostrarError('El correo electrónico no es válido.');
        }
        if (!id) {
            const chk = $('#socioRegistrarPago');
            if (chk && chk.checked) {
                if (!payload.IdPlan) return mostrarError('Selecciona un plan para registrar el pago inicial o desmarca la casilla.');
                const monto = U.parsearDecimal(val('#socioMonto'));
                if (!Number.isFinite(monto) || monto < 0) return mostrarError('El monto del pago inicial no es válido.');
                if (!val('#socioFechaPago')) return mostrarError('Indica la fecha del pago inicial.');
                payload.Pago = {
                    Monto: monto,
                    Metodo: val('#socioMetodo') || 'Efectivo',
                    FechaPago: val('#socioFechaPago')
                };
            }
        }
        const btn = form.querySelector('button[type="submit"]');
        await conBoton(btn, async () => {
            try {
                const data = id
                    ? await api('/api/socios/' + id, { method: 'PUT', body: payload })
                    : await api('/api/socios', { method: 'POST', body: payload });
                cerrarModal();
                toast(data.message || (id ? 'Socio actualizado correctamente.' : 'Socio registrado correctamente.'), 'ok');
                await recargarVistaActual();
                cargarNotificaciones(true);
            } catch (err) {
                mostrarError(err.message);
            }
        });
    }

    // ---------- Ficha del socio ----------
    async function modalDetalleSocio(id) {
        try {
            const resp = await api('/api/socios/' + id);
            const d = resp.data;
            const s = d.socio;
            const pagos = d.pagos || [];
            const asistencias = d.asistencias || [];
            const recordatorios = d.recordatorios || [];
            const staff = esStaff();

            const acciones = [];
            if (staff) {
                acciones.push(`<button type="button" class="btn btn-primary btn-sm" data-action="pago-socio" data-id="${Number(s.Id)}"><span class="material-symbols-outlined">payments</span>Registrar pago</button>`);
                acciones.push(`<button type="button" class="btn btn-outline btn-sm" data-action="editar-socio" data-id="${Number(s.Id)}"><span class="material-symbols-outlined">edit</span>Editar</button>`);
                const linkWa = enlaceWhatsAppSocio(s);
                if (linkWa) {
                    acciones.push(`<a class="btn btn-whatsapp btn-sm" href="${esc(linkWa)}" target="_blank" rel="noopener"><span class="material-symbols-outlined">chat</span>Abrir WhatsApp</a>`);
                }
            }
            if (Number(s.Activo) === 0 && staff) {
                acciones.push(`<button type="button" class="btn btn-outline btn-sm" data-action="reactivar-socio" data-id="${Number(s.Id)}"><span class="material-symbols-outlined">restart_alt</span>Reactivar</button>`);
            }

            const dato = (etiqueta, valor) => `<div class="detalle-dato"><small>${esc(etiqueta)}</small><span>${valor ? esc(valor) : '—'}</span></div>`;

            const pagosHTML = pagos.length
                ? `<div class="table-wrap"><table class="tabla">
                        <thead><tr><th>Fecha</th><th>Concepto</th><th>Plan</th><th class="col-num">Monto</th><th>Método</th><th>Estado</th></tr></thead>
                        <tbody>${pagos.map(p => `<tr class="${Number(p.Anulado) === 1 ? 'fila-anulada' : ''}">
                            <td class="nowrap">${esc(fmtFecha(p.FechaPago))}</td>
                            <td class="tachado">${esc(p.Concepto)}</td>
                            <td>${p.PlanNombre ? esc(p.PlanNombre) : '—'}</td>
                            <td class="col-num tachado"><strong>${fmtDinero(p.Monto)}</strong></td>
                            <td>${esc(p.Metodo)}</td>
                            <td>${Number(p.Anulado) === 1 ? '<span class="chip chip-anulado">Anulado</span>' : '<span class="chip chip-vigente">Aplicado</span>'}</td>
                        </tr>`).join('')}</tbody>
                    </table></div>`
                : `<div class="vacio">Sin pagos registrados.</div>`;

            const asistenciasHTML = asistencias.length
                ? `<div class="lista-simple">${asistencias.map(a => `<div class="lista-item"><span class="chip chip-neutral">${esc(fmtFecha(a.Fecha))}</span><div class="lista-item-info"><strong>${esc(fmtHora(a.Hora))}</strong>${a.Nota ? `<small>${esc(a.Nota)}</small>` : ''}</div></div>`).join('')}</div>`
                : `<div class="vacio">Sin asistencias registradas.</div>`;

            const recordatoriosHTML = recordatorios.length
                ? `<div class="lista-simple">${recordatorios.map(r => `<div class="lista-item">
                        <div class="lista-item-info"><strong>${esc(r.Tipo)} · ${r.Estado === 'Enviado' ? 'Enviado' : 'Pendiente'}</strong><small>${esc(fmtFechaHora(r.CreadoEn))}${r.FechaEnvio ? ' · Enviado: ' + esc(fmtFechaHora(r.FechaEnvio)) : ''}</small></div>
                        <span class="chip ${r.Estado === 'Enviado' ? 'chip-enviado' : 'chip-pendiente'}">${esc(r.Estado)}</span>
                    </div>`).join('')}</div>`
                : `<div class="vacio">Sin recordatorios generados.</div>`;

            abrirModal({
                titulo: 'Ficha del socio',
                ancho: 'lg',
                html: `
                    <div class="detalle-top">
                        ${avatarHTML(s.Nombre, 'avatar-lg')}
                        <div>
                            <h4>${esc(s.Nombre)}</h4>
                            <div class="chips">
                                ${chipEstadoSocio(s)}
                                <span class="chip chip-info">${esc(s.PlanNombre || 'Sin plan')}</span>
                                ${s.FechaVencimiento ? `<span class="chip chip-neutral">Vence: ${esc(fmtFecha(s.FechaVencimiento))}</span>` : ''}
                                ${s.DiasRestantes !== null && s.DiasRestantes !== undefined && Number(s.Activo) === 1 ? `<span class="chip chip-neutral">${esc(U.textoDiasRestantes(s.DiasRestantes))}</span>` : ''}
                            </div>
                        </div>
                    </div>
                    ${acciones.length ? `<div class="detalle-acciones">${acciones.join('')}</div>` : ''}
                    <div class="detalle-grid">
                        ${dato('Teléfono / WhatsApp', s.Telefono)}
                        ${dato('Correo electrónico', s.Email)}
                        ${dato('DUI', s.DUI)}
                        ${dato('Fecha de nacimiento', s.FechaNacimiento ? fmtFecha(s.FechaNacimiento) : '')}
                        ${dato('Dirección', s.Direccion)}
                        ${dato('Inscripción', fmtFecha(s.FechaInscripcion))}
                        ${dato('Contacto de emergencia', s.ContactoEmergencia)}
                        ${dato('Teléfono de emergencia', s.TelefonoEmergencia)}
                        ${dato('Notas', s.Notas)}
                    </div>
                    <div class="detalle-seccion">
                        <h4><span class="material-symbols-outlined">payments</span>Historial de pagos (${pagos.length})</h4>
                        ${pagosHTML}
                    </div>
                    <div class="grid-2-igual detalle-seccion">
                        <div>
                            <h4><span class="material-symbols-outlined">how_to_reg</span>Asistencias recientes</h4>
                            ${asistenciasHTML}
                        </div>
                        <div>
                            <h4><span class="material-symbols-outlined">notifications_active</span>Recordatorios</h4>
                            ${recordatoriosHTML}
                        </div>
                    </div>
                    <div class="modal-actions"><button type="button" class="btn btn-outline" data-action="modal-close">Cerrar</button></div>`
            });
        } catch (err) {
            toast(err.message || 'No se pudo cargar la ficha del socio.', 'error');
        }
    }

    async function bajaSocio(id) {
        const s = (state.sociosTodos || []).find(x => Number(x.Id) === Number(id));
        const nombre = s ? s.Nombre : 'este socio';
        const ok = await confirmar({
            titulo: 'Dar de baja al socio',
            mensaje: `¿Dar de baja a ${nombre}?\n\nSu membresía quedará inactiva y se eliminarán sus recordatorios pendientes. El historial de pagos, asistencias y la ficha se conservan, y puedes reactivarlo cuando quieras.`,
            textoOk: 'Sí, dar de baja',
            textoCancelar: 'Cancelar',
            peligro: true
        });
        if (!ok) return;
        try {
            const data = await api('/api/socios/' + id, { method: 'DELETE' });
            toast(data.message || 'Socio dado de baja.', 'ok');
            await recargarVistaActual();
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    async function reactivarSocio(id) {
        try {
            const data = await api('/api/socios/' + id + '/reactivar', { method: 'POST' });
            cerrarModal();
            toast(data.message || 'Socio reactivado.', 'ok');
            await recargarVistaActual();
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    // ==================== PLANES ====================
    async function renderPlanes(token) {
        const data = await api('/api/planes');
        if (token !== state.vistaToken) return;
        const planes = data.data || [];
        state.planes = planes;
        const admin = esAdmin();
        const simbolo = (state.cfg && state.cfg.SimboloMoneda) || '$';

        const planCardHTML = (p) => {
            const activo = Number(p.Activo) === 1;
            const acciones = [];
            if (admin) {
                acciones.push(`<button type="button" class="btn btn-sm btn-outline" data-action="editar-plan" data-id="${Number(p.Id)}"><span class="material-symbols-outlined">edit</span>Editar</button>`);
                acciones.push(`<button type="button" class="btn btn-sm btn-ghost" data-action="eliminar-plan" data-id="${Number(p.Id)}" title="Eliminar plan" aria-label="Eliminar plan ${esc(p.Nombre)}"><span class="material-symbols-outlined">delete</span></button>`);
            }
            return `<div class="card plan-card ${activo ? '' : 'inactivo'}">
                <div class="plan-card-top">
                    <h3>${esc(p.Nombre)}</h3>
                    ${activo ? '<span class="chip chip-activo">Activo</span>' : '<span class="chip chip-inactivo">Inactivo</span>'}
                </div>
                <div class="plan-precio"><span class="simbolo">${esc(simbolo)}</span>${Number(p.Precio).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}<small> / ${Number(p.DuracionDias)} días</small></div>
                <p class="plan-desc">${esc(p.Descripcion || 'Sin descripción.')}</p>
                <div class="plan-meta">
                    <span class="chip chip-info"><span class="material-symbols-outlined">group</span>${fmtNumero(p.SociosActivos || 0)} socio(s) activo(s)</span>
                </div>
                ${acciones.length ? `<div class="plan-actions">${acciones.join('')}</div>` : ''}
            </div>`;
        };

        const activos = planes.filter(p => Number(p.Activo) === 1);
        const inactivos = planes.filter(p => Number(p.Activo) !== 1);
        const seccionPlanes = (titulo, subtitulo, lista) => bloqueHTML(
            titulo,
            subtitulo,
            `<div class="plan-grid">${lista.map(planCardHTML).join('')}</div>`
        );

        let contenidoPlanes;
        if (!planes.length) {
            contenidoPlanes = `<div class="card"><div class="vacio"><span class="material-symbols-outlined">workspace_premium</span><strong>Sin planes registrados</strong>${admin ? 'Crea el primer plan de membresía del gimnasio.' : 'El administrador aún no ha creado planes.'}</div></div>`;
        } else {
            contenidoPlanes = [
                activos.length ? seccionPlanes('Planes activos', `${activos.length} plan(es) disponibles para nuevas membresías`, activos) : '',
                inactivos.length ? seccionPlanes('Planes inactivos', 'Se conservan en el historial, pero no se pueden elegir en pagos nuevos', inactivos) : ''
            ].join('');
        }

        $('#viewRoot').innerHTML = `
            <div class="page-head">
                <div><h1>Planes</h1><p>Membresías disponibles, precios y duración en días.</p></div>
                <div class="page-actions">
                    ${admin ? `<button type="button" class="btn btn-primary" data-action="nuevo-plan"><span class="material-symbols-outlined">add</span>Nuevo plan</button>` : ''}
                </div>
            </div>
            ${contenidoPlanes}`;
    }

    async function modalPlan(id) {
        let plan = null;
        try {
            if (id) {
                const rp = await api('/api/planes');
                state.planes = rp.data || [];
                plan = state.planes.find(p => Number(p.Id) === Number(id)) || null;
                if (!plan) { toast('Plan no encontrado.', 'error'); return; }
            }
        } catch (err) {
            toast(err.message, 'error');
            return;
        }
        const p = plan || {};
        abrirModal({
            titulo: id ? 'Editar plan' : 'Nuevo plan',
            ancho: 'sm',
            html: `<form id="planForm" novalidate>
                <input type="hidden" id="planId" value="${id ? Number(p.Id) : ''}">
                <div class="field">
                    <label for="planNombre">Nombre del plan *</label>
                    <input id="planNombre" type="text" value="${esc(p.Nombre || '')}" maxlength="80" required placeholder="Ej. Mensual">
                </div>
                <div class="field-row">
                    <div class="field">
                        <label for="planPrecio">Precio *</label>
                        <input id="planPrecio" type="number" min="0" step="0.01" value="${p.Precio !== undefined ? Number(p.Precio) : ''}" placeholder="0.00" required>
                    </div>
                    <div class="field">
                        <label for="planDuracion">Duración (días) *</label>
                        <input id="planDuracion" type="number" min="1" max="3650" step="1" value="${p.DuracionDias !== undefined ? Number(p.DuracionDias) : 30}" required>
                    </div>
                </div>
                <div class="field">
                    <label for="planDescripcion">Descripción</label>
                    <textarea id="planDescripcion" maxlength="300" placeholder="Opcional">${esc(p.Descripcion || '')}</textarea>
                </div>
                <div class="field">
                    <label class="check-row" for="planActivo"><input type="checkbox" id="planActivo" ${p.Activo === undefined || Number(p.Activo) === 1 ? 'checked' : ''}><span>Plan activo<small>Los planes inactivos no se pueden elegir para nuevas membresías.</small></span></label>
                </div>
                <div id="planError" class="form-error hidden"></div>
                <div class="modal-actions">
                    <button type="button" class="btn btn-outline" data-action="modal-close">Cancelar</button>
                    <button type="submit" class="btn btn-primary"><span class="material-symbols-outlined">save</span>${id ? 'Guardar cambios' : 'Crear plan'}</button>
                </div>
            </form>`
        });
    }

    async function guardarPlan(form) {
        const errBox = $('#planError');
        const fallo = (m) => { errBox.textContent = m; errBox.classList.remove('hidden'); };
        errBox.classList.add('hidden');
        const id = $('#planId').value ? Number($('#planId').value) : 0;
        const precio = U.parsearDecimal($('#planPrecio').value);
        const duracion = Number($('#planDuracion').value);
        const payload = {
            Nombre: $('#planNombre').value.trim(),
            Precio: precio,
            DuracionDias: duracion,
            Descripcion: $('#planDescripcion').value.trim(),
            Activo: $('#planActivo').checked
        };
        if (!payload.Nombre) return fallo('El nombre del plan es obligatorio.');
        if (!Number.isFinite(precio) || precio < 0) return fallo('El precio del plan no es válido.');
        if (!Number.isInteger(duracion) || duracion < 1 || duracion > 3650) return fallo('La duración debe ser un número entero de días (1 a 3650).');
        const btn = form.querySelector('button[type="submit"]');
        await conBoton(btn, async () => {
            try {
                const data = id
                    ? await api('/api/planes/' + id, { method: 'PUT', body: payload })
                    : await api('/api/planes', { method: 'POST', body: payload });
                cerrarModal();
                toast(data.message || 'Plan guardado correctamente.', 'ok');
                await recargarVistaActual();
            } catch (err) {
                fallo(err.message);
            }
        });
    }

    async function eliminarPlan(id) {
        const p = (state.planes || []).find(x => Number(x.Id) === Number(id));
        const nombre = p ? p.Nombre : 'este plan';
        const ok = await confirmar({
            titulo: 'Eliminar plan',
            mensaje: `¿Eliminar el plan "${nombre}"?\n\nSolo se puede eliminar si no tiene socios ni pagos asociados. Si ya se usó, desactívalo en su lugar.`,
            textoOk: 'Sí, eliminar',
            textoCancelar: 'Cancelar',
            peligro: true
        });
        if (!ok) return;
        try {
            const data = await api('/api/planes/' + id, { method: 'DELETE' });
            toast(data.message || 'Plan eliminado.', 'ok');
            await recargarVistaActual();
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    // ==================== RANGOS DE FECHA (PAGOS / GASTOS) ====================
    function rangoFechas(rango) {
        const hoy = U.hoyISO();
        if (rango === 'hoy') return { desde: hoy, hasta: hoy };
        if (rango === 'semana') {
            const d = U.parsearFechaISO(hoy);
            const dia = d ? d.getDay() : 1;
            const offset = (dia + 6) % 7; // lunes = 0
            return { desde: U.sumarDias(hoy, -offset), hasta: hoy };
        }
        if (rango === 'mes') return { desde: hoy.slice(0, 8) + '01', hasta: hoy };
        return { desde: '', hasta: '' };
    }

    function marcarChipsRango(contenedorSel, rango) {
        $$(contenedorSel + ' .filtro-chip').forEach(b => b.classList.toggle('active', !!rango && b.dataset.rango === rango));
    }

    async function aplicarRango(claveFiltros, rango) {
        const f = state[claveFiltros];
        if (!f) return;
        const r = rangoFechas(rango);
        f.desde = r.desde;
        f.hasta = r.hasta;
        f.rango = rango || '';
        if (claveFiltros === 'pagosFiltros') {
            const dd = $('#pagosDesde'), dh = $('#pagosHasta');
            if (dd) dd.value = f.desde;
            if (dh) dh.value = f.hasta;
            marcarChipsRango('#pagosRangos', f.rango);
            await cargarPagos();
        } else {
            const dd = $('#gastosDesde'), dh = $('#gastosHasta');
            if (dd) dd.value = f.desde;
            if (dh) dh.value = f.hasta;
            marcarChipsRango('#gastosRangos', f.rango);
            await cargarGastos();
        }
    }

    // ==================== PAGOS ====================
    async function renderPagos(token) {
        const f = state.pagosFiltros;
        $('#viewRoot').innerHTML = `
            <div class="page-head">
                <div><h1>Pagos</h1><p>Ingresos por membresías, inscripciones y otros conceptos.</p></div>
                <div class="page-actions">
                    <button type="button" class="btn btn-primary" data-action="nuevo-pago"><span class="material-symbols-outlined">add_card</span>Registrar pago</button>
                </div>
            </div>
            <div id="pagosResumen" class="resumen-grid"></div>
            <div class="card">
                <div class="toolbar mb-2">
                    <div class="filtros" id="pagosRangos">
                        ${[['hoy', 'Hoy'], ['semana', 'Esta semana'], ['mes', 'Este mes'], ['todo', 'Todo']].map(([id, lbl]) => `<button type="button" class="filtro-chip ${f.rango === id ? 'active' : ''}" data-action="rango-pagos" data-rango="${id}">${lbl}</button>`).join('')}
                    </div>
                    <div class="toolbar-right">
                        <input type="date" id="pagosDesde" value="${esc(f.desde)}" aria-label="Desde" style="width:auto">
                        <span class="muted">al</span>
                        <input type="date" id="pagosHasta" value="${esc(f.hasta)}" aria-label="Hasta" style="width:auto">
                        <div class="search-box">
                            <span class="material-symbols-outlined">search</span>
                            <input id="pagosBuscar" type="search" placeholder="Buscar socio, concepto..." value="${esc(f.buscar)}" style="min-width:190px" aria-label="Buscar pagos">
                        </div>
                    </div>
                </div>
                <div id="pagosLista">${skeleCargandoInline()}</div>
            </div>`;
        await cargarPagos();
    }

    async function cargarPagos() {
        const cont = $('#pagosLista');
        if (!cont) return;
        const f = state.pagosFiltros;
        const params = new URLSearchParams();
        if (f.desde) params.set('desde', f.desde);
        if (f.hasta) params.set('hasta', f.hasta);
        if (f.buscar) params.set('buscar', f.buscar);
        cont.innerHTML = skeleCargandoInline();
        try {
            const data = await api('/api/pagos?' + params.toString());
            const cont2 = $('#pagosLista');
            if (!cont2) return;
            const filas = data.data || [];
            state.pagosLista = filas;
            const tot = data.totales || {};
            const resumenCont = $('#pagosResumen');
            if (resumenCont) {
                resumenCont.innerHTML = [
                    miniStat('payments', 'verde', fmtDinero(tot.ingresos), 'Ingresos del periodo', `${fmtNumero(tot.cantidad)} pago(s) activo(s)`),
                    miniStat('receipt_long', 'azul', fmtNumero(tot.cantidad), 'Pagos registrados', 'En el periodo seleccionado'),
                    miniStat('block', 'rojo', fmtNumero(tot.anulados || 0), 'Pagos anulados', 'No suman a los ingresos')
                ].join('');
            }
            if (!filas.length) {
                cont2.innerHTML = `<div class="tabla-vacia"><span class="material-symbols-outlined">receipt_long</span><strong>Sin pagos en este periodo</strong>Cambia los filtros o registra un nuevo pago.</div>`;
                return;
            }
            const admin = esAdmin();
            cont2.innerHTML = `<div class="table-wrap"><table class="tabla">
                <thead><tr><th>Fecha</th><th>Socio</th><th>Concepto</th><th>Plan</th><th class="col-num">Monto</th><th>Método</th><th>Registró</th><th class="col-acciones">Acciones</th></tr></thead>
                <tbody>${filas.map(p => {
                    const anulado = Number(p.Anulado) === 1;
                    return `<tr class="${anulado ? 'fila-anulada' : ''}">
                        <td class="nowrap">${esc(fmtFecha(p.FechaPago))}</td>
                        <td><div class="celda-principal"><div><strong>${esc(p.SocioNombre)}</strong><small>${esc(p.SocioTelefono || '')}</small></div></div></td>
                        <td class="tachado">${esc(p.Concepto)}${p.Notas ? `<br><small class="muted">${esc(p.Notas)}</small>` : ''}</td>
                        <td>${p.PlanNombre ? esc(p.PlanNombre) : '<span class="muted">—</span>'}</td>
                        <td class="col-num tachado"><strong>${fmtDinero(p.Monto)}</strong></td>
                        <td>${esc(p.Metodo)}</td>
                        <td><small class="muted">${esc(p.UsuarioNombre || '—')}</small></td>
                        <td class="col-acciones"><div class="acciones">
                            ${anulado ? '<span class="chip chip-anulado">Anulado</span>' : ''}
                            ${admin && !anulado ? `<button type="button" class="btn-tabla rojo" data-action="anular-pago" data-id="${Number(p.Id)}" title="Anular pago" aria-label="Anular pago"><span class="material-symbols-outlined">block</span></button>` : ''}
                        </div></td>
                    </tr>`;
                }).join('')}</tbody>
            </table></div>`;
        } catch (err) {
            if (cont.isConnected) {
                cont.innerHTML = `<div class="tabla-vacia"><span class="material-symbols-outlined">error</span><strong>No se pudieron cargar los pagos</strong>${esc(err.message)}</div>`;
            }
        }
    }

    // ---------- Modal de pago / renovación ----------
    function socioSeleccionadoPago() {
        const sel = $('#pagoSocio');
        if (!sel || !sel.value) return null;
        return (state.sociosTodos || []).find(s => Number(s.Id) === Number(sel.value)) || null;
    }

    function planSeleccionadoPago() {
        const sel = $('#pagoPlan');
        if (!sel || !sel.value) return null;
        return (state.planes || []).find(p => Number(p.Id) === Number(sel.value)) || null;
    }

    function precargarMontoPlan() {
        const chk = $('#pagoRenovar');
        if (chk && !chk.checked) return;
        const plan = planSeleccionadoPago();
        const monto = $('#pagoMonto');
        if (plan && monto) monto.value = Number(plan.Precio).toFixed(2);
    }

    function actualizarPreviewPago() {
        const box = $('#pagoPreview');
        if (!box) return;
        const chk = $('#pagoRenovar');
        const renovar = chk ? chk.checked : true;
        if (!renovar) {
            box.innerHTML = 'Pago que <strong>no</strong> modifica la membresía ni la fecha de vencimiento del socio.';
            return;
        }
        const socio = socioSeleccionadoPago();
        if (!socio) {
            box.textContent = 'Selecciona un socio para calcular su nueva fecha de vencimiento.';
            return;
        }
        const plan = planSeleccionadoPago();
        if (!plan) {
            box.textContent = 'Selecciona un plan para calcular la nueva fecha de vencimiento.';
            return;
        }
        const fechaPago = ($('#pagoFecha') && $('#pagoFecha').value) || U.hoyISO();
        const calc = U.calcularRenovacion(socio.FechaVencimiento, plan.DuracionDias, fechaPago, U.hoyISO());
        const actual = socio.FechaVencimiento
            ? `Vencimiento actual: <span class="fecha-actual">${esc(fmtFecha(socio.FechaVencimiento))}</span><br>`
            : 'El socio no tiene fecha de vencimiento registrada.<br>';
        box.innerHTML = `${actual}Periodo: ${esc(fmtFecha(calc.periodoDesde))} al <strong>${esc(fmtFecha(calc.nuevoVencimiento))}</strong> (${Number(plan.DuracionDias)} días)`;
    }

    function actualizarFormularioPago() {
        const chk = $('#pagoRenovar');
        if (!chk) return;
        const renovar = chk.checked;
        const wrapPlan = $('#pagoPlanWrap');
        const wrapConcepto = $('#pagoConceptoWrap');
        if (wrapPlan) wrapPlan.classList.toggle('hidden', !renovar);
        if (wrapConcepto) wrapConcepto.classList.toggle('hidden', renovar);
        if (renovar) precargarMontoPlan();
        actualizarPreviewPago();
    }

    function inicializarFormularioPago(idSocioPreseleccionado) {
        const selSocio = $('#pagoSocio');
        if (!selSocio) return;
        const socio = idSocioPreseleccionado
            ? (state.sociosTodos || []).find(s => Number(s.Id) === Number(idSocioPreseleccionado))
            : null;
        if (socio) {
            selSocio.value = String(socio.Id);
            const pid = Number(socio.IdPlan) || 0;
            const selPlan = $('#pagoPlan');
            if (selPlan && pid && Array.from(selPlan.options).some(o => Number(o.value) === pid)) {
                selPlan.value = String(pid);
            }
            precargarMontoPlan();
        }
        actualizarFormularioPago();
    }

    function cambiosFormularioPago(t) {
        if (t.id === 'pagoSocio') {
            const socio = socioSeleccionadoPago();
            if (socio) {
                const pid = Number(socio.IdPlan) || 0;
                const selPlan = $('#pagoPlan');
                if (selPlan && pid && Array.from(selPlan.options).some(o => Number(o.value) === pid)) {
                    selPlan.value = String(pid);
                }
                precargarMontoPlan();
            }
            actualizarPreviewPago();
        } else if (t.id === 'pagoPlan') {
            precargarMontoPlan();
            actualizarPreviewPago();
        } else if (t.id === 'pagoFecha') {
            actualizarPreviewPago();
        } else if (t.id === 'pagoRenovar') {
            actualizarFormularioPago();
        }
    }

    async function modalPago(idSocioPreseleccionado) {
        try {
            const [sd, pd] = await Promise.all([api('/api/socios?estado=todos'), api('/api/planes')]);
            state.sociosTodos = sd.data || [];
            state.planes = pd.data || [];
            const activos = state.planes.filter(p => Number(p.Activo) === 1);
            if (!activos.length) {
                toast('No hay planes activos. Crea o activa un plan antes de registrar una membresía.', 'error');
                return;
            }
            const sociosOrdenados = state.sociosTodos.slice().sort((a, b) => (Number(b.Activo) - Number(a.Activo)) || a.Nombre.localeCompare(b.Nombre, 'es'));
            const opcionesSocios = `<option value="">Selecciona un socio...</option>` + sociosOrdenados.map(s => {
                const vence = s.FechaVencimiento ? ' · vence ' + fmtFecha(s.FechaVencimiento) : '';
                return `<option value="${Number(s.Id)}">${esc(s.Nombre)}${Number(s.Activo) === 0 ? ' (Inactivo)' : ''} · ${esc(s.PlanNombre || 'Sin plan')}${esc(vence)}</option>`;
            }).join('');
            const opcionesPlanes = activos.map(p => `<option value="${Number(p.Id)}">${esc(p.Nombre)} · ${esc(dinero(p.Precio))} · ${Number(p.DuracionDias)} días</option>`).join('');
            abrirModal({
                titulo: 'Registrar pago',
                html: `<form id="pagoForm" novalidate>
                    <div class="field">
                        <label for="pagoSocio">Socio *</label>
                        <select id="pagoSocio" required>${opcionesSocios}</select>
                    </div>
                    <div class="card" style="padding:12px 14px;background:var(--gris-50);box-shadow:none;margin-bottom:14px">
                        <label class="check-row" for="pagoRenovar">
                            <input type="checkbox" id="pagoRenovar" checked>
                            <span>Renovar membresía<small>Si la membresía sigue vigente, los días del plan se suman a la fecha de vencimiento actual.</small></span>
                        </label>
                    </div>
                    <div class="field-row">
                        <div class="field" id="pagoPlanWrap">
                            <label for="pagoPlan">Plan *</label>
                            <select id="pagoPlan">${opcionesPlanes}</select>
                        </div>
                        <div class="field hidden" id="pagoConceptoWrap">
                            <label for="pagoConcepto">Concepto</label>
                            <select id="pagoConcepto">${CONCEPTOS_OTROS.map(c => `<option>${esc(c)}</option>`).join('')}</select>
                        </div>
                    </div>
                    <div class="field-row">
                        <div class="field">
                            <label for="pagoMonto">Monto *</label>
                            <input id="pagoMonto" type="number" min="0" step="0.01" placeholder="0.00" required>
                        </div>
                        <div class="field">
                            <label for="pagoMetodo">Método de pago</label>
                            <select id="pagoMetodo">${METODOS_PAGO.map(m => `<option>${m}</option>`).join('')}</select>
                        </div>
                    </div>
                    <div class="field">
                        <label for="pagoFecha">Fecha de pago</label>
                        <input id="pagoFecha" type="date" value="${U.hoyISO()}">
                    </div>
                    <div class="pago-preview" id="pagoPreview"></div>
                    <div class="field">
                        <label for="pagoNotas">Notas</label>
                        <input id="pagoNotas" type="text" maxlength="300" placeholder="Opcional">
                    </div>
                    <div id="pagoError" class="form-error hidden"></div>
                    <div class="modal-actions">
                        <button type="button" class="btn btn-outline" data-action="modal-close">Cancelar</button>
                        <button type="submit" class="btn btn-primary"><span class="material-symbols-outlined">save</span>Registrar pago</button>
                    </div>
                </form>`
            });
            inicializarFormularioPago(idSocioPreseleccionado);
        } catch (err) {
            toast(err.message || 'No se pudo abrir el formulario de pago.', 'error');
        }
    }

    async function guardarPago(form) {
        const errBox = $('#pagoError');
        const mostrarError = (m) => { errBox.textContent = m; errBox.classList.remove('hidden'); };
        errBox.classList.add('hidden');
        const idSocio = Number($('#pagoSocio').value) || 0;
        if (!idSocio) return mostrarError('Selecciona el socio.');
        const renovar = $('#pagoRenovar').checked;
        const monto = U.parsearDecimal($('#pagoMonto').value);
        const metodo = $('#pagoMetodo').value;
        const fechaPago = $('#pagoFecha').value || U.hoyISO();
        const notas = $('#pagoNotas').value.trim();
        if (!Number.isFinite(monto) || monto < 0) return mostrarError('Ingresa un monto válido.');
        if (!renovar && monto <= 0) return mostrarError('El monto debe ser mayor a cero.');
        const payload = { IdSocio: idSocio, Monto: monto, Metodo: metodo, FechaPago: fechaPago, Notas: notas };
        if (renovar) {
            const plan = planSeleccionadoPago();
            if (!plan) return mostrarError('Selecciona el plan de la membresía.');
            payload.Renovar = true;
            payload.IdPlan = Number(plan.Id);
            payload.Concepto = 'Membresía';
        } else {
            payload.Renovar = false;
            payload.Concepto = $('#pagoConcepto').value;
        }
        const btn = form.querySelector('button[type="submit"]');
        await conBoton(btn, async () => {
            try {
                const data = await api('/api/pagos', { method: 'POST', body: payload });
                cerrarModal();
                toast(data.message || 'Pago registrado correctamente.', 'ok');
                await recargarVistaActual();
                cargarNotificaciones(true);
            } catch (err) {
                mostrarError(err.message);
            }
        });
    }

    async function anularPago(id) {
        const p = (state.pagosLista || []).find(x => Number(x.Id) === Number(id));
        const detalle = p ? `${p.SocioNombre || 'Socio'} · ${p.Concepto || 'Pago'} · ${dinero(p.Monto)}` : 'el pago seleccionado';
        const ok = await confirmar({
            titulo: 'Anular pago',
            mensaje: `¿Anular el pago de ${detalle}?\n\nEl pago se conserva en el historial marcado como anulado y deja de sumar en los ingresos. La fecha de vencimiento del socio no se modifica automáticamente; ajústala en su ficha si es necesario.`,
            textoOk: 'Sí, anular pago',
            textoCancelar: 'Cancelar',
            peligro: true
        });
        if (!ok) return;
        try {
            const data = await api(`/api/pagos/${id}/anular`, { method: 'POST' });
            toast(data.message || 'Pago anulado.', 'ok');
            await cargarPagos();
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    // ==================== GASTOS (solo Administrador) ====================
    async function renderGastos(token) {
        const f = state.gastosFiltros;
        $('#viewRoot').innerHTML = `
            <div class="page-head">
                <div><h1>Gastos</h1><p>Salidas de dinero del gimnasio para controlar la ganancia real.</p></div>
                <div class="page-actions">
                    <button type="button" class="btn btn-primary" data-action="nuevo-gasto"><span class="material-symbols-outlined">add</span>Registrar gasto</button>
                </div>
            </div>
            <div id="gastosResumen" class="resumen-grid"></div>
            <div class="card">
                <div class="toolbar mb-2">
                    <div class="filtros" id="gastosRangos">
                        ${[['hoy', 'Hoy'], ['semana', 'Esta semana'], ['mes', 'Este mes'], ['todo', 'Todo']].map(([id, lbl]) => `<button type="button" class="filtro-chip ${f.rango === id ? 'active' : ''}" data-action="rango-gastos" data-rango="${id}">${lbl}</button>`).join('')}
                    </div>
                    <div class="toolbar-right">
                        <input type="date" id="gastosDesde" value="${esc(f.desde)}" aria-label="Desde" style="width:auto">
                        <span class="muted">al</span>
                        <input type="date" id="gastosHasta" value="${esc(f.hasta)}" aria-label="Hasta" style="width:auto">
                    </div>
                </div>
                <div id="gastosLista">${skeleCargandoInline()}</div>
            </div>`;
        await cargarGastos();
    }

    async function cargarGastos() {
        const cont = $('#gastosLista');
        if (!cont) return;
        const f = state.gastosFiltros;
        const params = new URLSearchParams();
        if (f.desde) params.set('desde', f.desde);
        if (f.hasta) params.set('hasta', f.hasta);
        cont.innerHTML = skeleCargandoInline();
        try {
            const data = await api('/api/gastos?' + params.toString());
            const cont2 = $('#gastosLista');
            if (!cont2) return;
            const filas = data.data || [];
            state.gastosLista = filas;
            if (Array.isArray(data.categorias) && data.categorias.length) state.gastosCategorias = data.categorias;
            const tot = data.totales || {};
            const anulados = filas.filter(g => Number(g.Anulado) === 1).length;
            const resumenCont = $('#gastosResumen');
            if (resumenCont) {
                resumenCont.innerHTML = [
                    miniStat('receipt_long', 'rojo', fmtDinero(tot.gastos), 'Gastos del periodo', `${fmtNumero(tot.cantidad)} gasto(s) activo(s)`),
                    miniStat('list_alt', 'azul', fmtNumero(tot.cantidad), 'Gastos registrados', 'En el periodo seleccionado'),
                    miniStat('block', 'ambar', fmtNumero(anulados), 'Gastos anulados', 'No restan de la ganancia')
                ].join('');
            }
            if (!filas.length) {
                cont2.innerHTML = `<div class="tabla-vacia"><span class="material-symbols-outlined">receipt_long</span><strong>Sin gastos en este periodo</strong>Registra un gasto o cambia los filtros de fecha.</div>`;
                return;
            }
            cont2.innerHTML = `<div class="table-wrap"><table class="tabla">
                <thead><tr><th>Fecha</th><th>Descripción</th><th>Categoría</th><th class="col-num">Monto</th><th>Registró</th><th class="col-acciones">Acciones</th></tr></thead>
                <tbody>${filas.map(g => {
                    const anulado = Number(g.Anulado) === 1;
                    return `<tr class="${anulado ? 'fila-anulada' : ''}">
                        <td class="nowrap">${esc(fmtFecha(g.Fecha))}</td>
                        <td class="tachado"><strong>${esc(g.Descripcion)}</strong>${g.Notas ? `<br><small class="muted">${esc(g.Notas)}</small>` : ''}</td>
                        <td><span class="chip chip-neutral">${esc(g.Categoria)}</span></td>
                        <td class="col-num tachado"><strong>${fmtDinero(g.Monto)}</strong></td>
                        <td><small class="muted">${esc(g.UsuarioNombre || '—')}</small></td>
                        <td class="col-acciones"><div class="acciones">
                            ${anulado ? '<span class="chip chip-anulado">Anulado</span>' : `<button type="button" class="btn-tabla rojo" data-action="anular-gasto" data-id="${Number(g.Id)}" title="Anular gasto" aria-label="Anular gasto"><span class="material-symbols-outlined">block</span></button>`}
                        </div></td>
                    </tr>`;
                }).join('')}</tbody>
            </table></div>`;
        } catch (err) {
            if (cont.isConnected) {
                cont.innerHTML = `<div class="tabla-vacia"><span class="material-symbols-outlined">error</span><strong>No se pudieron cargar los gastos</strong>${esc(err.message)}</div>`;
            }
        }
    }

    function modalGasto() {
        const categorias = state.gastosCategorias && state.gastosCategorias.length ? state.gastosCategorias : CATEGORIAS_GASTO_BASE;
        abrirModal({
            titulo: 'Registrar gasto',
            html: `<form id="gastoForm" novalidate>
                <div class="field">
                    <label for="gastoDescripcion">Descripción *</label>
                    <input id="gastoDescripcion" type="text" maxlength="200" required placeholder="Ej. Alquiler, planilla, energía eléctrica..." autocomplete="off">
                </div>
                <div class="field-row">
                    <div class="field">
                        <label for="gastoCategoria">Categoría</label>
                        <select id="gastoCategoria">${categorias.map(c => `<option>${esc(c)}</option>`).join('')}</select>
                    </div>
                    <div class="field">
                        <label for="gastoMonto">Monto *</label>
                        <input id="gastoMonto" type="number" min="0.01" step="0.01" required placeholder="0.00">
                    </div>
                </div>
                <div class="field">
                    <label for="gastoFecha">Fecha</label>
                    <input id="gastoFecha" type="date" value="${U.hoyISO()}">
                </div>
                <div class="field">
                    <label for="gastoNotas">Notas</label>
                    <textarea id="gastoNotas" maxlength="300" placeholder="Opcional"></textarea>
                </div>
                <div id="gastoError" class="form-error hidden"></div>
                <div class="modal-actions">
                    <button type="button" class="btn btn-outline" data-action="modal-close">Cancelar</button>
                    <button type="submit" class="btn btn-primary"><span class="material-symbols-outlined">save</span>Registrar gasto</button>
                </div>
            </form>`
        });
    }

    async function guardarGasto(form) {
        const errBox = $('#gastoError');
        const fallo = (m) => { errBox.textContent = m; errBox.classList.remove('hidden'); };
        errBox.classList.add('hidden');
        const monto = U.parsearDecimal($('#gastoMonto').value);
        const payload = {
            Descripcion: $('#gastoDescripcion').value.trim(),
            Categoria: $('#gastoCategoria').value,
            Monto: monto,
            Fecha: $('#gastoFecha').value || U.hoyISO(),
            Notas: $('#gastoNotas').value.trim()
        };
        if (!payload.Descripcion) return fallo('La descripción del gasto es obligatoria.');
        if (!Number.isFinite(monto) || monto <= 0) return fallo('El monto del gasto debe ser mayor a cero.');
        const btn = form.querySelector('button[type="submit"]');
        await conBoton(btn, async () => {
            try {
                const data = await api('/api/gastos', { method: 'POST', body: payload });
                cerrarModal();
                toast(data.message || 'Gasto registrado correctamente.', 'ok');
                await recargarVistaActual();
            } catch (err) {
                fallo(err.message);
            }
        });
    }

    async function anularGasto(id) {
        const g = (state.gastosLista || []).find(x => Number(x.Id) === Number(id));
        const detalle = g ? `${g.Descripcion} · ${dinero(g.Monto)}` : 'el gasto seleccionado';
        const ok = await confirmar({
            titulo: 'Anular gasto',
            mensaje: `¿Anular el gasto "${detalle}"?\n\nEl gasto se conserva en el historial marcado como anulado y deja de restar en las ganancias.`,
            textoOk: 'Sí, anular gasto',
            textoCancelar: 'Cancelar',
            peligro: true
        });
        if (!ok) return;
        try {
            const data = await api(`/api/gastos/${id}/anular`, { method: 'POST' });
            toast(data.message || 'Gasto anulado.', 'ok');
            await cargarGastos();
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    // ==================== ANÁLISIS FINANCIERO ====================
    function capitalizar(texto) {
        const s = String(texto || '');
        return s.charAt(0).toUpperCase() + s.slice(1);
    }

    function fmtPorcentaje(valor) {
        const v = Number(valor) || 0;
        const abs = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
        return (v < 0 ? '-' : '') + abs + ' %';
    }

    // Variación porcentual frente al año anterior. En ingresos subir es bueno;
    // en gastos, subir es malo (se invierte el color).
    function variacionHTML(valor, subeEsBueno) {
        if (valor === null || valor === undefined) return `<span class="muted" title="Sin año anterior para comparar">—</span>`;
        const v = Number(valor) || 0;
        if (v === 0) return `<span class="var-badge var-neutra" title="Sin cambios frente al año anterior">0.0 %</span>`;
        const sube = v > 0;
        const buena = sube === !!subeEsBueno;
        return `<span class="var-badge ${buena ? 'var-buena' : 'var-mala'}" title="${sube ? 'Subió' : 'Bajó'} ${esc(fmtPorcentaje(Math.abs(v)))} frente al año anterior"><span class="material-symbols-outlined">${sube ? 'arrow_upward' : 'arrow_downward'}</span>${esc(fmtPorcentaje(Math.abs(v)))}</span>`;
    }

    function rangoActivoAnalisis() {
        const f = state.analisis;
        return (f.desde || f.hasta) ? f.rango : 'anio';
    }

    function chipsRangoAnalisisHTML() {
        const activo = rangoActivoAnalisis();
        const opciones = [
            ['anio', 'Todo el año'],
            ['semestre1', 'Enero–Junio'],
            ['semestre2', 'Julio–Diciembre']
        ];
        return opciones.map(([id, label]) => `<button type="button" class="filtro-chip ${activo === id ? 'active' : ''}" data-action="analisis-rango" data-rango="${id}">${label}</button>`).join('');
    }

    function marcarChipsRangoAnalisis() {
        const activo = rangoActivoAnalisis();
        $$('#analisisRangos .filtro-chip').forEach(b => b.classList.toggle('active', b.dataset.rango === activo));
    }

    function aplicarRangoAnalisis(rango) {
        const f = state.analisis;
        const y = Number(f.anio) || new Date().getFullYear();
        if (rango === 'semestre1') { f.desde = `${y}-01-01`; f.hasta = `${y}-06-30`; f.rango = 'semestre1'; }
        else if (rango === 'semestre2') { f.desde = `${y}-07-01`; f.hasta = `${y}-12-31`; f.rango = 'semestre2'; }
        else { f.desde = ''; f.hasta = ''; f.rango = 'anio'; }
        const dd = $('#analisisDesde');
        const dh = $('#analisisHasta');
        if (dd) dd.value = f.desde;
        if (dh) dh.value = f.hasta;
        marcarChipsRangoAnalisis();
        cargarAnalisis();
    }

    function cambiarAnioAnalisis(anio) {
        const f = state.analisis;
        f.anio = String(anio || f.anio || new Date().getFullYear());
        f.desde = ''; f.hasta = ''; f.rango = 'anio';
        const dd = $('#analisisDesde');
        const dh = $('#analisisHasta');
        if (dd) dd.value = '';
        if (dh) dh.value = '';
        marcarChipsRangoAnalisis();
        cargarAnalisis();
    }

    function verAnioAnalisis(anio) {
        const f = state.analisis;
        f.anio = String(anio || f.anio || new Date().getFullYear());
        f.desde = ''; f.hasta = ''; f.rango = 'anio';
        f.tipo = 'todos'; f.categoria = ''; f.buscar = '';
        const setVal = (sel, val) => { const el = $(sel); if (el) el.value = val; };
        setVal('#analisisAnio', f.anio);
        setVal('#analisisDesde', '');
        setVal('#analisisHasta', '');
        setVal('#analisisTipo', 'todos');
        setVal('#analisisCategoria', '');
        setVal('#analisisBuscar', '');
        marcarChipsRangoAnalisis();
        cargarAnalisis();
    }

    async function renderAnalisis(token) {
        const f = state.analisis;
        if (!f.anio) f.anio = String(new Date().getFullYear());
        const cats = state.analisisCategorias && state.analisisCategorias.length ? state.analisisCategorias : CATEGORIAS_GASTO_BASE;
        const opcionesCats = `<option value="">Todas las categorías</option>` + cats.map(c => `<option value="${esc(c)}" ${c === f.categoria ? 'selected' : ''}>${esc(c)}</option>`).join('');
        const tipoSel = (f.tipo === 'gastos' || f.tipo === 'gasto') ? 'gastos' : (f.tipo === 'ingreso' ? 'ingreso' : 'todos');
        $('#viewRoot').innerHTML = `
            <div class="page-head">
                <div><h1>Análisis financiero</h1><p>Ingresos, gastos, ganancias y pérdidas del gimnasio por año, mes y categoría.</p></div>
                <div class="page-actions">
                    <div class="analisis-anio" title="Año a analizar">
                        <span class="material-symbols-outlined">calendar_month</span>
                        <select id="analisisAnio" aria-label="Año a analizar"><option value="${esc(f.anio)}">${esc(f.anio)}</option></select>
                    </div>
                    <button type="button" class="btn btn-outline" data-action="exportar-analisis"><span class="material-symbols-outlined">download</span>Exportar CSV</button>
                </div>
            </div>
            <div class="card">
                <div class="card-head">
                    <h3><span class="material-symbols-outlined">filter_alt</span>Filtros de movimientos</h3>
                    <span class="card-sub">El año elegido arriba define el resumen anual; aquí filtras la lista de ingresos (EN) y gastos (SA).</span>
                </div>
                <div class="toolbar mb-2">
                    <div class="filtros" id="analisisRangos">${chipsRangoAnalisisHTML()}</div>
                    <div class="toolbar-right">
                        <input type="date" id="analisisDesde" value="${esc(f.desde)}" aria-label="Desde" style="width:auto">
                        <span class="muted">al</span>
                        <input type="date" id="analisisHasta" value="${esc(f.hasta)}" aria-label="Hasta" style="width:auto">
                    </div>
                </div>
                <div class="toolbar">
                    <div class="filtros">
                        <select id="analisisTipo" aria-label="Tipo de movimiento" style="width:auto">
                            <option value="todos" ${tipoSel === 'todos' ? 'selected' : ''}>Ingresos y gastos</option>
                            <option value="ingreso" ${tipoSel === 'ingreso' ? 'selected' : ''}>Solo ingresos</option>
                            <option value="gastos" ${tipoSel === 'gastos' ? 'selected' : ''}>Solo gastos</option>
                        </select>
                        <select id="analisisCategoria" aria-label="Categoría de gasto" style="width:auto">${opcionesCats}</select>
                    </div>
                    <div class="search-box">
                        <span class="material-symbols-outlined">search</span>
                        <input id="analisisBuscar" type="search" placeholder="Buscar descripción, socio, categoría..." value="${esc(f.buscar)}" style="min-width:230px" aria-label="Buscar movimientos">
                    </div>
                </div>
            </div>
            <div id="analisisResultados" class="analisis-resultados">${skeleCargandoInline('Calculando el análisis financiero...')}</div>`;
        await cargarAnalisis();
    }

    async function cargarAnalisis() {
        const cont = $('#analisisResultados');
        if (!cont) return;
        const f = state.analisis;
        if (!f.anio) f.anio = String(new Date().getFullYear());
        const params = new URLSearchParams();
        params.set('anio', f.anio);
        if (f.desde) params.set('desde', f.desde);
        if (f.hasta) params.set('hasta', f.hasta);
        if (f.tipo && f.tipo !== 'todos') params.set('tipo', f.tipo);
        if (f.categoria) params.set('categoria', f.categoria);
        if (f.buscar) params.set('buscar', f.buscar);
        try {
            const data = await api('/api/finanzas/analisis?' + params.toString());
            const cont2 = $('#analisisResultados');
            if (!cont2) return;
            const d = data.data;
            state.analisisData = d;
            state.analisis.anio = String(d.anio);
            if (Array.isArray(d.categoriasDisponibles) && d.categoriasDisponibles.length) {
                state.analisisCategorias = d.categoriasDisponibles;
            }
            const selAnio = $('#analisisAnio');
            if (selAnio) {
                selAnio.innerHTML = (d.anios || []).map(a => `<option value="${Number(a)}" ${Number(a) === Number(d.anio) ? 'selected' : ''}>${Number(a)}${Number(a) === Number(d.anioActual) ? ' · actual' : ''}</option>`).join('');
                selAnio.value = String(d.anio);
            }
            const selCat = $('#analisisCategoria');
            if (selCat) {
                const valor = f.categoria || '';
                selCat.innerHTML = `<option value="">Todas las categorías</option>` + state.analisisCategorias.map(c => `<option value="${esc(c)}" ${c === valor ? 'selected' : ''}>${esc(c)}</option>`).join('');
            }
            cont2.innerHTML = analisisHTML(d);
            marcarChipsRangoAnalisis();
        } catch (err) {
            if (cont.isConnected) {
                cont.innerHTML = `<div class="tabla-vacia card"><span class="material-symbols-outlined">error</span><strong>No se pudo cargar el análisis financiero</strong>${esc(err.message)}</div>`;
            }
        }
    }

    function analisisHTML(d) {
        const r = d.resumen || {};
        const anio = d.anio;
        const f = state.analisis;
        const sinDatos = !Number(r.ingresos) && !Number(r.gastos);
        const perdida = !!r.esPerdida;
        const margenTexto = Number(r.ingresos) > 0 ? fmtPorcentaje(r.margen) : '—';

        // 1) Tarjetas del año seleccionado
        const cards = [
            statCard('trending_up', 'azul', fmtDinero(r.ingresos), `Ingresos ${anio}`, `${fmtNumero(r.cantidadIngresos)} pago(s) activo(s)`),
            statCard('receipt_long', 'rojo', fmtDinero(r.gastos), `Gastos ${anio}`, `${fmtNumero(r.cantidadGastos)} gasto(s) activo(s)`),
            statCard(perdida ? 'warning' : 'savings', perdida ? 'rojo' : 'verde', fmtDinero(Math.abs(r.resultado)), perdida ? `Pérdida ${anio}` : `Ganancia ${anio}`, perdida ? 'Los gastos superan a los ingresos' : 'Ingresos menos gastos del año'),
            statCard(Number(r.margen) >= 0 ? 'percent' : 'trending_down', Number(r.margen) >= 0 ? 'verde' : 'rojo', esc(margenTexto), 'Margen de ganancia', 'Resultado / ingresos del año')
        ].join('');

        // 2) Serie mensual (gráfico + tabla)
        const mesActual = Number(String(d.fecha || '').slice(5, 7));
        const filasMeses = (d.mensual || []).map(m => {
            const vacio = !Number(m.ingresos) && !Number(m.gastos);
            const esMesActual = d.esAnioActual && Number(m.mes) === mesActual;
            const claseRes = m.resultado < 0 ? 'monto-gasto' : (m.resultado > 0 ? 'monto-ingreso' : '');
            const margen = Number(m.ingresos) > 0 ? fmtPorcentaje(m.margen) : '—';
            return `<tr class="${vacio ? 'fila-sin-datos' : ''} ${esMesActual ? 'fila-actual' : ''}">
                <td><strong>${esc(capitalizar(m.nombre))}</strong>${esMesActual ? ' <span class="chip chip-info">Mes actual</span>' : ''}</td>
                <td class="col-num">${Number(m.ingresos) ? fmtDinero(m.ingresos) : '<span class="muted">—</span>'}</td>
                <td class="col-num">${Number(m.gastos) ? fmtDinero(m.gastos) : '<span class="muted">—</span>'}</td>
                <td class="col-num ${vacio ? '' : claseRes}">${vacio ? '<span class="muted">—</span>' : `<strong>${fmtDinero(m.resultado)}</strong>`}</td>
                <td class="col-num">${esc(margen)}</td>
            </tr>`;
        }).join('');
        const filaTotal = `<tr class="fila-total">
            <td><strong>Total ${esc(anio)}</strong></td>
            <td class="col-num">${fmtDinero(r.ingresos)}</td>
            <td class="col-num">${fmtDinero(r.gastos)}</td>
            <td class="col-num ${perdida ? 'monto-gasto' : (Number(r.resultado) > 0 ? 'monto-ingreso' : '')}"><strong>${fmtDinero(r.resultado)}</strong></td>
            <td class="col-num">${esc(margenTexto)}</td>
        </tr>`;

        const cardMensual = `<div class="card">
            <div class="card-head">
                <h3><span class="material-symbols-outlined">bar_chart</span>Ingresos vs. gastos mes a mes</h3>
                <div class="chart-legend"><span><i class="legend-dot ingresos"></i>Ingresos</span><span><i class="legend-dot gastos"></i>Gastos</span></div>
            </div>
            <div class="chart-analisis">${chartHTML(d.mensual || [])}</div>
        </div>
        <div class="card tabla-card">
            <div class="table-wrap"><table class="tabla">
                <thead><tr><th>Mes</th><th class="col-num">Ingresos</th><th class="col-num">Gastos</th><th class="col-num">Resultado</th><th class="col-num">Margen</th></tr></thead>
                <tbody>${filasMeses}${filaTotal}</tbody>
            </table></div>
        </div>`;

        // 3) Gastos por categoría
        const cats = d.categorias || [];
        const maxCat = Math.max(1, ...cats.map(c => Number(c.total) || 0));
        const catsHTML = cats.length
            ? `<div class="cat-lista">${cats.map((c, i) => `
                <div class="cat-item">
                    <div class="cat-head">
                        <strong>${esc(c.categoria)}</strong>
                        <span>${fmtDinero(c.total)} <small class="muted">· ${esc(fmtPorcentaje(c.porcentaje))} · ${fmtNumero(c.cantidad)} gasto(s)</small></span>
                    </div>
                    <div class="cat-barra"><span class="cat-fill cat-${i % 7}" style="width:${Math.max(2, Math.round((Number(c.total) / maxCat) * 100))}%"></span></div>
                </div>`).join('')}</div>`
            : `<div class="vacio"><span class="material-symbols-outlined">donut_small</span><strong>Sin gastos registrados en ${esc(anio)}</strong>Los gastos activos del año se reparten aquí por categoría.</div>`;

        // 4) Comparativo entre años
        const filasAnios = (d.comparativo || []).map(c => {
            const esActual = Number(c.anio) === Number(anio);
            const esAnioEnCurso = Number(c.anio) === Number(d.anioActual);
            const claseRes = c.resultado < 0 ? 'monto-gasto' : (c.resultado > 0 ? 'monto-ingreso' : '');
            return `<tr class="${esActual ? 'fila-actual' : ''}">
                <td class="nowrap"><strong>${esc(c.anio)}</strong>${esAnioEnCurso ? ' <span class="chip chip-info">Actual</span>' : ''}${esActual ? ' <span class="chip chip-activo">Viendo</span>' : ''}</td>
                <td class="col-num">${fmtDinero(c.ingresos)}</td>
                <td class="col-num">${fmtDinero(c.gastos)}</td>
                <td class="col-num ${claseRes}"><strong>${fmtDinero(c.resultado)}</strong>${c.esPerdida ? ' <small class="muted">pérdida</small>' : ''}</td>
                <td class="col-num">${Number(c.ingresos) > 0 ? esc(fmtPorcentaje(c.margen)) : '<span class="muted">—</span>'}</td>
                <td class="col-num">${variacionHTML(c.variacionIngresos, true)}</td>
                <td class="col-num">${variacionHTML(c.variacionGastos, false)}</td>
                <td class="col-acciones">${esActual ? '' : `<button type="button" class="btn btn-sm btn-outline" data-action="analisis-ver-anio" data-anio="${esc(c.anio)}" title="Analizar ${esc(c.anio)}">Ver año</button>`}</td>
            </tr>`;
        }).join('');

        // 5) Movimientos del rango filtrado
        const tm = d.totalesMovimientos || {};
        const movs = d.movimientos || [];
        const perdidaRango = Number(tm.resultado) < 0;
        const miniMovs = [
            miniStat('payments', 'verde', fmtDinero(tm.ingresos), 'Ingresos del rango', `${fmtNumero(tm.cantidadIngresos)} movimiento(s)`),
            miniStat('receipt_long', 'rojo', fmtDinero(tm.gastos), 'Gastos del rango', `${fmtNumero(tm.cantidadGastos)} movimiento(s)`),
            miniStat(perdidaRango ? 'warning' : 'savings', perdidaRango ? 'rojo' : 'verde', fmtDinero(tm.resultado), perdidaRango ? 'Pérdida del rango' : 'Ganancia del rango', 'Ingresos menos gastos')
        ].join('');
        const filasMovs = movs.map(m => {
            const ingreso = m.Tipo === 'Ingreso';
            return `<tr>
                <td class="nowrap">${esc(fmtFecha(m.Fecha))}</td>
                <td class="nowrap"><span class="chip ${ingreso ? 'chip-ingreso' : 'chip-gasto'}">${ingreso ? 'Ingreso' : 'Gasto'}</span> <small class="muted">${esc(m.Naturaleza)}</small></td>
                <td><strong>${esc(m.Descripcion || '—')}</strong>${m.Notas ? `<br><small class="muted">${esc(m.Notas)}</small>` : ''}</td>
                <td>${m.Categoria ? `<span class="chip chip-neutral">${esc(m.Categoria)}</span>` : '<span class="muted">—</span>'}</td>
                <td>${m.Detalle ? esc(m.Detalle) : '<span class="muted">—</span>'}</td>
                <td>${m.SocioNombre ? esc(m.SocioNombre) : '<span class="muted">—</span>'}</td>
                <td class="col-num ${ingreso ? 'monto-ingreso' : 'monto-gasto'}"><strong>${ingreso ? '+' : '-'}${fmtDinero(m.Monto)}</strong></td>
            </tr>`;
        }).join('');
        const movsHTML = movs.length
            ? `<div class="table-wrap"><table class="tabla">
                    <thead><tr><th>Fecha</th><th>Movimiento</th><th>Descripción</th><th>Categoría / Plan</th><th>Detalle</th><th>Socio</th><th class="col-num">Monto</th></tr></thead>
                    <tbody>${filasMovs}</tbody>
                </table></div>`
            : `<div class="tabla-vacia"><span class="material-symbols-outlined">search_off</span><strong>Sin movimientos con estos filtros</strong>Prueba otro rango de fechas, tipo, categoría o búsqueda.</div>`;
        const subMovs = `${fmtFecha(d.rango.desde)} al ${fmtFecha(d.rango.hasta)} · ${d.movimientosTruncados ? `mostrando ${fmtNumero(movs.length)} de ${fmtNumero(d.movimientosTotal)}` : `${fmtNumero(movs.length)} movimiento(s)`}`;

        const bannerVacio = sinDatos
            ? `<div class="banner"><span class="material-symbols-outlined">info</span><div class="banner-txt">No hay pagos ni gastos activos registrados en <strong>${esc(anio)}</strong>. Elige otro año en el selector o revisa los movimientos de otro rango.</div></div>`
            : '';

        return `
            ${bannerVacio}
            ${bloqueHTML(`Resumen de ${anio}`, 'Ingresos, gastos, resultado y margen de todo el año', `<div class="stat-grid">${cards}</div>`)}
            ${bloqueHTML(`Evolución mensual de ${anio}`, 'Comparativa mes a mes de ingresos y gastos; los meses sin movimientos aparecen atenuados', cardMensual)}
            ${bloqueHTML(`Gastos por categoría · ${anio}`, 'Reparto porcentual de los gastos activos del año', `<div class="card">${catsHTML}</div>`)}
            ${bloqueHTML('Comparativo por año', 'Todos los años con actividad, ordenados del más reciente al más antiguo', `<div class="card tabla-card">
                <div class="table-wrap"><table class="tabla">
                    <thead><tr><th>Año</th><th class="col-num">Ingresos</th><th class="col-num">Gastos</th><th class="col-num">Resultado</th><th class="col-num">Margen</th><th class="col-num">Var. ingresos</th><th class="col-num">Var. gastos</th><th class="col-acciones"></th></tr></thead>
                    <tbody>${filasAnios}</tbody>
                </table></div>
            </div>`)}
            ${bloqueHTML('Movimientos', 'Pagos e ingresos (EN) y gastos (SA) activos del rango seleccionado', `<div class="card">
                <div class="card-head">
                    <h3><span class="material-symbols-outlined">list_alt</span>Listado de movimientos</h3>
                    <span class="card-sub">${esc(subMovs)}</span>
                </div>
                <div class="resumen-grid mb-2">${miniMovs}</div>
                ${movsHTML}
            </div>`)}`;
    }

    function exportarAnalisisCSV() {
        const d = state.analisisData;
        const filas = (d && d.movimientos) || [];
        if (!filas.length) {
            toast('No hay movimientos para exportar con los filtros actuales.', 'info');
            return;
        }
        const columnas = [
            { clave: 'Fecha', titulo: 'Fecha', valor: f => fmtFecha(f.Fecha) },
            { clave: 'Tipo', titulo: 'Tipo' },
            { clave: 'Naturaleza', titulo: 'Naturaleza' },
            { clave: 'Descripcion', titulo: 'Descripción' },
            { clave: 'Categoria', titulo: 'Categoría / Plan', valor: f => f.Categoria || '' },
            { clave: 'Detalle', titulo: 'Detalle', valor: f => f.Detalle || '' },
            { clave: 'SocioNombre', titulo: 'Socio', valor: f => f.SocioNombre || '' },
            { clave: 'Notas', titulo: 'Notas', valor: f => f.Notas || '' },
            { clave: 'Monto', titulo: 'Monto', valor: f => Number(f.Monto || 0).toFixed(2) }
        ];
        const csv = U.generarCSV(filas, columnas);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `analisis-financiero-${d.anio}-${U.hoyISO()}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        toast(`${fmtNumero(filas.length)} movimiento(s) exportado(s) en CSV.`, 'ok');
    }

    // ==================== ASISTENCIA ====================
    async function renderAsistencia(token) {
        const hoy = U.hoyISO();
        const fecha = state.asistenciaFecha || hoy;
        $('#viewRoot').innerHTML = `
            <div class="page-head">
                <div><h1>Asistencia</h1><p>Check-in diario de socios y registro de ingresos al gimnasio.</p></div>
                <div class="page-actions">
                    <div class="input-icon" style="min-width:190px">
                        <span class="material-symbols-outlined">calendar_today</span>
                        <input type="date" id="asistenciaFecha" value="${esc(fecha)}" max="${esc(hoy)}" aria-label="Fecha de asistencia" style="padding-left:38px">
                    </div>
                </div>
            </div>
            <div class="grid-2-igual">
                <div class="card">
                    <div class="card-head"><h3><span class="material-symbols-outlined">how_to_reg</span>Registrar ingreso</h3><span class="card-sub" id="asistenciaResumenCheckin"></span></div>
                    <div class="search-box mb-2">
                        <span class="material-symbols-outlined">search</span>
                        <input id="asistenciaBuscar" type="search" placeholder="Buscar socio activo por nombre, teléfono o DUI..." value="${esc(state.asistenciaBuscar)}" aria-label="Buscar socio para check-in" style="width:100%">
                    </div>
                    <div id="asistenciaCheckin">${skeleCargandoInline()}</div>
                </div>
                <div class="card">
                    <div class="card-head"><h3><span class="material-symbols-outlined">list_alt</span>Ingresos del día</h3><span class="card-sub" id="asistenciaTotal"></span></div>
                    <div id="asistenciaLista">${skeleCargandoInline()}</div>
                </div>
            </div>`;
        await cargarAsistencia();
    }

    async function cargarAsistencia() {
        const fecha = state.asistenciaFecha || U.hoyISO();
        try {
            const [ad, sd] = await Promise.all([
                api('/api/asistencias?fecha=' + encodeURIComponent(fecha)),
                api('/api/socios?estado=todos')
            ]);
            state.asistenciaData = {
                asistencias: ad.data || [],
                socios: sd.data || [],
                fecha: ad.fecha || fecha,
                hoy: ad.hoy || U.hoyISO()
            };
            pintarAsistencia();
        } catch (err) {
            const a = $('#asistenciaLista');
            const c = $('#asistenciaCheckin');
            if (a) a.innerHTML = `<div class="tabla-vacia"><span class="material-symbols-outlined">error</span><strong>No se pudo cargar la asistencia</strong>${esc(err.message)}</div>`;
            if (c) c.innerHTML = '';
        }
    }

    function pintarAsistencia() {
        const d = state.asistenciaData;
        const contLista = $('#asistenciaLista');
        const contChk = $('#asistenciaCheckin');
        if (!contLista || !contChk) return;
        const totalEl = $('#asistenciaTotal');
        if (totalEl) totalEl.textContent = `${fmtNumero(d.asistencias.length)} ingreso(s) · ${fmtFecha(d.fecha)}`;

        pintarCheckin();

        if (!d.asistencias.length) {
            contLista.innerHTML = `<div class="vacio"><span class="material-symbols-outlined">event_busy</span><strong>Sin ingresos registrados</strong>No hay asistencias para esta fecha.</div>`;
            return;
        }
        const puedeEliminar = esStaff();
        const diasAviso = Number((state.cfg && state.cfg.DiasAviso) ?? 3);
        contLista.innerHTML = `<div class="table-wrap"><table class="tabla">
            <thead><tr><th>Hora</th><th>Socio</th><th>Vencimiento</th>${puedeEliminar ? '<th class="col-acciones"></th>' : ''}</tr></thead>
            <tbody>${d.asistencias.map(a => {
                let chip = '';
                if (a.FechaVencimiento) {
                    const dias = U.diferenciaDias(d.hoy, a.FechaVencimiento);
                    if (dias !== null) {
                        if (dias < 0) chip = chipEstado('vencido', 'Vencido');
                        else if (dias <= diasAviso) chip = chipEstado('por_vencer', 'Por vencer');
                        else chip = chipEstado('activo', 'Activo');
                    }
                }
                return `<tr>
                    <td class="mono nowrap"><strong>${esc(fmtHora(a.Hora))}</strong></td>
                    <td><div class="celda-principal">${avatarHTML(a.SocioNombre)}<div><strong>${esc(a.SocioNombre)}</strong><small>${esc(a.PlanNombre || 'Sin plan')}${a.Nota ? ' · ' + esc(a.Nota) : ''}</small></div></div></td>
                    <td class="nowrap">${esc(fmtFecha(a.FechaVencimiento))}${chip ? '<br>' + chip : ''}</td>
                    ${puedeEliminar ? `<td class="col-acciones"><button type="button" class="btn-tabla rojo" data-action="eliminar-asistencia" data-id="${Number(a.Id)}" title="Eliminar registro" aria-label="Eliminar registro"><span class="material-symbols-outlined">delete</span></button></td>` : ''}
                </tr>`;
            }).join('')}</tbody>
        </table></div>`;
    }

    function pintarCheckin() {
        const cont = $('#asistenciaCheckin');
        if (!cont) return;
        const d = state.asistenciaData;
        const registrados = new Set((d.asistencias || []).map(a => Number(a.IdSocio)));
        const q = U.normalizarTexto(state.asistenciaBuscar || '');
        const activos = (d.socios || []).filter(s => Number(s.Activo) === 1);
        let lista = activos;
        if (q) {
            lista = activos.filter(s => U.normalizarTexto(
                [s.Nombre, s.Telefono, s.DUI, s.Email].filter(Boolean).join(' ')
            ).includes(q));
        }
        const resumen = $('#asistenciaResumenCheckin');
        if (resumen) resumen.textContent = `${fmtNumero(activos.length)} socio(s) activo(s)`;
        if (!lista.length) {
            cont.innerHTML = `<div class="vacio"><span class="material-symbols-outlined">person_search</span><strong>Sin resultados</strong>${activos.length ? 'Prueba con otro término de búsqueda.' : 'No hay socios activos registrados.'}</div>`;
            return;
        }
        const esHoy = d.fecha === d.hoy;
        const filas = lista.slice(0, 30).map(s => {
            const ya = registrados.has(Number(s.Id));
            const vencido = s.ClaveEstado === 'vencido';
            let accion;
            if (ya) accion = `<span class="chip chip-enviado"><span class="material-symbols-outlined">check_circle</span>Ya registrado</span>`;
            else if (vencido) accion = `<span class="chip chip-vencido" title="Debe renovar su membresía antes de ingresar">Vencido</span>`;
            else accion = `<button type="button" class="btn btn-sm btn-primary" data-action="registrar-asistencia" data-id="${Number(s.Id)}"><span class="material-symbols-outlined">login</span>Registrar</button>`;
            return `<div class="lista-item">${avatarHTML(s.Nombre)}<div class="lista-item-info"><strong>${esc(s.Nombre)}</strong><small>${esc(s.Telefono || 'Sin teléfono')} · ${esc(s.PlanNombre || 'Sin plan')} · ${esc(U.textoDiasRestantes(s.DiasRestantes))}</small></div>${accion}</div>`;
        }).join('');
        cont.innerHTML = `<div class="lista-simple">${filas}</div>
            ${lista.length > 30 ? `<p class="muted mt-2" style="font-size:12px">Mostrando 30 de ${fmtNumero(lista.length)} socios. Usa la búsqueda para encontrar a otro.</p>` : ''}
            ${esHoy ? '' : `<p class="muted mt-2" style="font-size:12px">Estás registrando asistencia para el ${esc(fmtFecha(d.fecha))}.</p>`}`;
    }

    async function registrarAsistencia(idSocio, btn) {
        await conBoton(btn, async () => {
            try {
                const data = await api('/api/asistencias', {
                    method: 'POST',
                    body: { IdSocio: Number(idSocio), Fecha: state.asistenciaFecha || U.hoyISO() }
                });
                toast(data.message || 'Ingreso registrado.', 'ok');
                await cargarAsistencia();
            } catch (err) {
                toast(err.message, 'error');
            }
        });
    }

    async function eliminarAsistencia(id) {
        const ok = await confirmar({
            titulo: 'Eliminar asistencia',
            mensaje: '¿Eliminar este registro de asistencia?\n\nEl socio podrá volver a registrarse ese día. Esta acción no se puede deshacer.',
            textoOk: 'Sí, eliminar',
            textoCancelar: 'Cancelar',
            peligro: true
        });
        if (!ok) return;
        try {
            const data = await api('/api/asistencias/' + id, { method: 'DELETE' });
            toast(data.message || 'Asistencia eliminada.', 'ok');
            await cargarAsistencia();
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    // ==================== RECORDATORIOS WHATSAPP ====================
    async function renderRecordatorios(token) {
        $('#viewRoot').innerHTML = `
            <div class="page-head">
                <div><h1>Recordatorios</h1><p>Avisos de vencimiento por WhatsApp a socios por vencer y vencidos.</p></div>
                <div class="page-actions">
                    <button type="button" class="btn btn-outline" data-action="aviso-admin"><span class="material-symbols-outlined">admin_panel_settings</span>Avisar al administrador</button>
                    <button type="button" class="btn btn-primary" data-action="generar-recordatorios"><span class="material-symbols-outlined">autorenew</span>Generar ahora</button>
                </div>
            </div>
            <div id="recordatoriosAviso"></div>
            <div class="card">
                <div class="toolbar mb-2">
                    <div class="filtros" id="recordatoriosTabs"></div>
                    <span id="recordatoriosInfoModo" class="muted" style="font-size:12px"></span>
                </div>
                <div id="recordatoriosLista">${skeleCargandoInline()}</div>
            </div>`;
        try { await cargarConfig(); } catch (err) { /* usar configuración previa */ }
        if (token !== state.vistaToken) return;
        await cargarRecordatorios();
    }

    function pintarAvisoRecordatorios() {
        const cont = $('#recordatoriosAviso');
        if (!cont) return;
        const cfg = state.cfg || {};
        if (!cfg.WhatsappAdmin) {
            cont.innerHTML = `<div class="banner ambar">
                <span class="material-symbols-outlined">warning</span>
                <div class="banner-txt"><strong>Falta el WhatsApp del administrador.</strong> Sin ese número no se puede enviar el resumen de vencimientos al administrador.${esAdmin() ? ' Configúralo en la sección Configuración.' : ' Pide al administrador que lo configure.'}</div>
                ${esAdmin() ? `<button type="button" class="btn btn-sm btn-outline" data-action="nav" data-vista="configuracion">Configurar</button>` : ''}
            </div>`;
        } else if (state.whatsappCloud && cfg.EnvioAutomatico === '1') {
            cont.innerHTML = `<div class="banner verde">
                <span class="material-symbols-outlined">verified</span>
                <div class="banner-txt"><strong>WhatsApp Cloud API activa.</strong> Los recordatorios pendientes se envían automáticamente y el administrador recibe su resumen una vez al día.</div>
            </div>`;
        } else {
            cont.innerHTML = `<div class="banner">
                <span class="material-symbols-outlined">info</span>
                <div class="banner-txt"><strong>Modo manual.</strong> Cada botón "Abrir WhatsApp" abre la conversación con el mensaje listo; luego confirma el envío para marcarlo. El resumen para el administrador está configurado en el número ${esc(cfg.WhatsappAdmin)}.</div>
            </div>`;
        }
    }

    function enlaceRecordatorio(r) {
        if (!r || !r.Telefono || !state.cfg) return '';
        return U.enlaceWhatsApp(r.Telefono, r.Mensaje, state.cfg.CodigoPais || '503');
    }

    function tarjetaRecordatorioHTML(r, tab) {
        const clave = r.Tipo === 'Vencido' ? 'vencido' : 'por_vencer';
        const tipoChip = chipEstado(clave, r.Tipo);
        const tel = r.Telefono || r.SocioTelefono || '';
        const url = enlaceRecordatorio(r);
        const diasTxt = (r.DiasRestantes === null || r.DiasRestantes === undefined) ? '' : U.textoDiasRestantes(r.DiasRestantes);
        const automatico = !!(state.whatsappCloud && state.cfg && state.cfg.EnvioAutomatico === '1');

        let acc = '';
        if (tab === 'Pendiente') {
            if (url) {
                acc += `<a class="btn btn-whatsapp btn-sm" href="${esc(url)}" target="_blank" rel="noopener" data-action="enviar-recordatorio" data-id="${Number(r.Id)}"><span class="material-symbols-outlined">chat</span>${automatico ? 'Enviar por WhatsApp' : 'Abrir WhatsApp'}</a>`;
            } else {
                acc += `<button type="button" class="btn btn-outline btn-sm" data-action="enviar-recordatorio" data-id="${Number(r.Id)}"><span class="material-symbols-outlined">chat_bubble</span>Enviar por WhatsApp</button>`;
            }
            acc += `<button type="button" class="btn btn-ghost btn-sm" data-action="marcar-enviado" data-id="${Number(r.Id)}"><span class="material-symbols-outlined">done_all</span>Marcar enviado</button>`;
        }

        const metaFecha = r.FechaVencimiento
            ? esc(fmtFecha(r.FechaVencimiento)) + (diasTxt ? ' · ' + esc(diasTxt) : '')
            : 'Sin vencimiento';
        const metaEnvio = (tab === 'Enviado' && r.FechaEnvio) ? ' · Enviado: ' + esc(fmtFechaHora(r.FechaEnvio)) : '';

        return `<div class="recordatorio-card">
            <div class="recordatorio-head">
                <div class="quien">
                    ${avatarHTML(r.SocioNombre)}
                    <strong>${esc(r.SocioNombre)}</strong>
                    ${tipoChip}
                    <span class="tel"><span class="material-symbols-outlined" style="font-size:14px;vertical-align:-2px">call</span> ${esc(tel || 'Sin teléfono')}</span>
                </div>
                ${tab === 'Enviado'
                    ? `<span class="chip chip-enviado"><span class="material-symbols-outlined">check_circle</span>Enviado</span>`
                    : `<span class="chip chip-pendiente"><span class="material-symbols-outlined">schedule</span>Pendiente</span>`}
            </div>
            <div class="recordatorio-msg">${esc(r.Mensaje)}</div>
            <div class="recordatorio-foot">
                <span class="meta"><span class="material-symbols-outlined">event</span>Vence: ${metaFecha}${metaEnvio}</span>
                ${acc ? `<div class="recordatorio-acciones">${acc}</div>` : ''}
            </div>
        </div>`;
    }

    async function cargarRecordatorios() {
        const cont = $('#recordatoriosLista');
        if (!cont) return;
        const tab = state.recordatoriosTab === 'Enviado' ? 'Enviado' : 'Pendiente';
        cont.innerHTML = skeleCargandoInline();
        try {
            const data = await api('/api/recordatorios?estado=' + tab);
            const cont2 = $('#recordatoriosLista');
            if (!cont2) return;
            state.recordatoriosLista = data.data || [];
            state.whatsappCloud = !!data.whatsappCloud;
            const c = data.conteo || {};
            actualizarBadgeRecordatorios(c.pendientes || 0);

            const tabs = $('#recordatoriosTabs');
            if (tabs) {
                tabs.innerHTML = `
                    <button type="button" class="filtro-chip ${tab === 'Pendiente' ? 'active' : ''}" data-action="tab-recordatorios" data-tab="Pendiente">Pendientes<span class="n">${fmtNumero(c.pendientes || 0)}</span></button>
                    <button type="button" class="filtro-chip ${tab === 'Enviado' ? 'active' : ''}" data-action="tab-recordatorios" data-tab="Enviado">Enviados<span class="n">${fmtNumero(c.enviados || 0)}</span></button>`;
            }
            const info = $('#recordatoriosInfoModo');
            if (info) {
                info.innerHTML = (state.whatsappCloud && state.cfg && state.cfg.EnvioAutomatico === '1')
                    ? `<span class="estado-cloud ok"><span class="material-symbols-outlined">verified</span>WhatsApp Cloud API: envío automático activo.</span>`
                    : `<span class="estado-cloud off"><span class="material-symbols-outlined">info</span>Modo manual: se abre WhatsApp con el mensaje listo (wa.me).</span>`;
            }
            pintarAvisoRecordatorios();

            if (!state.recordatoriosLista.length) {
                cont2.innerHTML = tab === 'Pendiente'
                    ? `<div class="tabla-vacia"><span class="material-symbols-outlined">task_alt</span><strong>No hay recordatorios pendientes</strong>Pulsa "Generar ahora" para revisar vencimientos y crear los avisos.</div>`
                    : `<div class="tabla-vacia"><span class="material-symbols-outlined">history</span><strong>Aún no se han enviado recordatorios</strong>Los envíos confirmados aparecerán aquí.</div>`;
                return;
            }
            cont2.innerHTML = `<div class="recordatorio-lista">${state.recordatoriosLista.map(r => tarjetaRecordatorioHTML(r, tab)).join('')}</div>`;
        } catch (err) {
            const cont2 = $('#recordatoriosLista');
            if (cont2) cont2.innerHTML = `<div class="tabla-vacia"><span class="material-symbols-outlined">error</span><strong>No se pudieron cargar los recordatorios</strong>${esc(err.message)}</div>`;
        }
    }

    async function generarRecordatorios(btn) {
        await conBoton(btn, async () => {
            try {
                const data = await api('/api/recordatorios/generar', { method: 'POST' });
                toast(data.message || 'Revisión de vencimientos completada.', 'ok');
                state.recordatoriosTab = 'Pendiente';
                await cargarNotificaciones(true);
                await recargarVistaActual();
            } catch (err) {
                toast(err.message, 'error');
            }
        });
    }

    async function avisarAdministrador(btn) {
        await conBoton(btn, async () => {
            try {
                const data = await api('/api/recordatorios/aviso-admin');
                abrirUrlConFallback(data.url, data.mensaje);
                toast('Se preparó el resumen para el administrador en WhatsApp.', 'ok');
            } catch (err) {
                toast(err.message, 'error');
            }
        });
    }

    async function marcarRecordatorioEnviado(id) {
        try {
            const data = await api(`/api/recordatorios/${id}/marcar-enviado`, { method: 'POST' });
            toast(data.message || 'Recordatorio marcado como enviado.', 'ok');
            await cargarNotificaciones(true);
            await cargarRecordatorios();
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    async function enviarRecordatorio(id, el, evento) {
        const r = (state.recordatoriosLista || []).find(x => Number(x.Id) === Number(id));
        if (!r) return;
        const url = enlaceRecordatorio(r);
        const automatico = !!(state.whatsappCloud && state.cfg && state.cfg.EnvioAutomatico === '1');

        if (!url) {
            evento.preventDefault();
            toast('El socio no tiene un teléfono válido. Corrige su número en la ficha antes de enviar.', 'error');
            return;
        }

        if (automatico) {
            evento.preventDefault();
            await conBoton(el, async () => {
                let data = null;
                try {
                    data = await api(`/api/recordatorios/${id}/enviar`, { method: 'POST' });
                } catch (err) {
                    toast(err.message, 'error');
                    return;
                }
                if (data.enviado) {
                    toast(data.message || 'Recordatorio enviado por WhatsApp.', 'ok');
                    await cargarNotificaciones(true);
                    await cargarRecordatorios();
                    return;
                }
                abrirUrlConFallback(data.url || url, data.message);
                const ok = await confirmar({
                    titulo: '¿Ya enviaste el mensaje?',
                    mensaje: `No se pudo enviar automáticamente (${data.message || 'sin conexión con la API'}).\n\nSe abrió WhatsApp con el mensaje listo para ${r.SocioNombre}. Cuando lo hayas enviado al socio, márcalo como enviado para llevar el control.`,
                    textoOk: 'Sí, marcar enviado',
                    textoCancelar: 'Dejarlo pendiente'
                });
                if (!ok) return;
                try {
                    await api(`/api/recordatorios/${id}/marcar-enviado`, { method: 'POST' });
                    toast('Recordatorio marcado como enviado.', 'ok');
                    await cargarRecordatorios();
                } catch (err) {
                    toast(err.message, 'error');
                }
            });
            return;
        }

        // Modo manual: el enlace abre WhatsApp (nueva pestaña del navegador o navegador externo en Electron)
        // y de inmediato preguntamos si el mensaje ya fue enviado.
        const ok = await confirmar({
            titulo: '¿Ya enviaste el mensaje?',
            mensaje: `Se abrió WhatsApp con el mensaje listo para ${r.SocioNombre} (${r.Telefono || r.SocioTelefono || 'sin teléfono'}).\n\nCuando lo hayas enviado al socio, márcalo como enviado para llevar el control.`,
            textoOk: 'Sí, marcar enviado',
            textoCancelar: 'Dejarlo pendiente'
        });
        if (!ok) return;
        try {
            await api(`/api/recordatorios/${id}/marcar-enviado`, { method: 'POST' });
            toast('Recordatorio marcado como enviado.', 'ok');
            await cargarNotificaciones(true);
            await cargarRecordatorios();
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    // ==================== USUARIOS (solo Administrador) ====================
    async function renderUsuarios(token) {
        const data = await api('/api/usuarios');
        if (token !== state.vistaToken) return;
        const usuarios = data.data || [];
        state.usuariosCache = usuarios;
        const yo = state.usuario ? state.usuario.id : null;
        const filas = usuarios.map(u => {
            const esYo = Number(u.Id) === Number(yo);
            const activo = String(u.Estado).toLowerCase() === 'activo';
            return `<tr>
                <td><div class="celda-principal">${avatarHTML(u.NombreCompleto)}<div><strong>${esc(u.NombreCompleto)}${esYo ? ' <span class="muted" style="font-weight:500">(tú)</span>' : ''}</strong><small>${esc(u.Email || 'Sin correo')}</small></div></div></td>
                <td class="mono">${esc(u.Usuario)}</td>
                <td><span class="chip chip-info">${esc(u.Rol || 'Administrador')}</span></td>
                <td>${activo ? '<span class="chip chip-activo">Activo</span>' : '<span class="chip chip-inactivo">Inactivo</span>'}</td>
                <td class="nowrap"><small class="muted">${u.UltimoAcceso ? esc(fmtFechaHora(u.UltimoAcceso)) : 'Nunca'}</small></td>
                <td class="col-acciones"><div class="acciones">
                    <button type="button" class="btn-tabla" data-action="editar-usuario" data-id="${Number(u.Id)}" title="Editar usuario" aria-label="Editar usuario"><span class="material-symbols-outlined">edit</span></button>
                    ${esYo ? '' : `<button type="button" class="btn-tabla rojo" data-action="eliminar-usuario" data-id="${Number(u.Id)}" title="Eliminar usuario" aria-label="Eliminar usuario"><span class="material-symbols-outlined">delete</span></button>`}
                </div></td>
            </tr>`;
        }).join('');
        $('#viewRoot').innerHTML = `
            <div class="page-head">
                <div><h1>Usuarios</h1><p>Cuentas de administrador con acceso completo a GYMMATE.</p></div>
                <div class="page-actions">
                    <button type="button" class="btn btn-primary" data-action="nuevo-usuario"><span class="material-symbols-outlined">person_add</span>Nuevo administrador</button>
                </div>
            </div>
            ${usuarios.length
                ? `<div class="card tabla-card"><div class="table-wrap"><table class="tabla">
                        <thead><tr><th>Usuario</th><th>Acceso</th><th>Rol</th><th>Estado</th><th>Último acceso</th><th class="col-acciones">Acciones</th></tr></thead>
                        <tbody>${filas}</tbody>
                    </table></div></div>`
                : `<div class="card"><div class="vacio"><span class="material-symbols-outlined">manage_accounts</span><strong>Sin usuarios</strong>Crea la primera cuenta de acceso.</div></div>`}`;
    }

    async function modalUsuario(id) {
        try {
            const ru = id ? await api('/api/usuarios') : null;
            let usuario = null;
            if (id) {
                usuario = (ru.data || []).find(u => Number(u.Id) === Number(id)) || null;
                if (!usuario) { toast('Usuario no encontrado.', 'error'); return; }
            }
            const esNuevo = !usuario;
            const u = usuario || {};
            const estado = esNuevo ? 'Activo' : u.Estado;
            abrirModal({
                titulo: esNuevo ? 'Nuevo administrador' : 'Editar administrador',
                html: `<form id="usuarioForm" novalidate>
                    <input type="hidden" id="usuarioId" value="${esNuevo ? '' : Number(u.Id)}">
                    <div class="field">
                        <label for="usuarioNombre">Nombre completo *</label>
                        <input id="usuarioNombre" type="text" maxlength="200" value="${esc(u.NombreCompleto || '')}" required autocomplete="off">
                    </div>
                    <div class="field-row">
                        <div class="field">
                            <label for="usuarioUsuario">Usuario de acceso *</label>
                            <input id="usuarioUsuario" type="text" maxlength="50" value="${esc(u.Usuario || '')}" ${esNuevo ? 'required autocomplete="off" placeholder="Ej. administrador"' : 'disabled'} pattern="[A-Za-z0-9._-]{3,50}">
                            <small>${esNuevo ? 'De 3 a 50 caracteres: letras, números, punto, guion o guion bajo. Sin espacios.' : 'El nombre de usuario no se puede cambiar.'}</small>
                        </div>
                        <div class="field">
                            <label for="usuarioEmail">Correo electrónico</label>
                            <input id="usuarioEmail" type="email" maxlength="120" value="${esc(u.Email || '')}" placeholder="correo@gimnasio.com">
                        </div>
                    </div>
                    <div class="field-row">
                        <div class="field">
                            <label>Rol</label>
                            <div class="form-info">Administrador · acceso completo al sistema</div>
                        </div>
                        <div class="field">
                            <label for="usuarioEstado">Estado</label>
                            <select id="usuarioEstado">
                                <option ${estado === 'Activo' ? 'selected' : ''}>Activo</option>
                                <option ${estado === 'Inactivo' ? 'selected' : ''}>Inactivo</option>
                            </select>
                        </div>
                    </div>
                    <div class="field">
                        <label for="usuarioContrasena">${esNuevo ? 'Contraseña *' : 'Restablecer contraseña (opcional)'}</label>
                        <input id="usuarioContrasena" type="password" minlength="6" autocomplete="new-password" placeholder="${esNuevo ? 'Mínimo 6 caracteres' : 'Dejar vacío para no cambiarla'}">
                        <small>GYMMATE es un sistema de uso exclusivo del Administrador. Todas las cuentas tienen acceso completo.</small>
                    </div>
                    <div id="usuarioError" class="form-error hidden"></div>
                    <div class="modal-actions">
                        <button type="button" class="btn btn-outline" data-action="modal-close">Cancelar</button>
                        <button type="submit" class="btn btn-primary"><span class="material-symbols-outlined">save</span>${esNuevo ? 'Crear administrador' : 'Guardar cambios'}</button>
                    </div>
                </form>`
            });
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    async function guardarUsuario(form) {
        const errBox = $('#usuarioError');
        const fallo = (m) => { errBox.textContent = m; errBox.classList.remove('hidden'); };
        errBox.classList.add('hidden');
        const id = $('#usuarioId').value ? Number($('#usuarioId').value) : 0;
        const nombre = $('#usuarioNombre').value.trim();
        const usuario = $('#usuarioUsuario').value.trim().toLowerCase();
        const email = $('#usuarioEmail').value.trim();
        const estado = $('#usuarioEstado').value;
        const contrasena = $('#usuarioContrasena').value;

        if (!nombre) return fallo('El nombre completo es obligatorio.');
        if (!id && !/^[a-z0-9._-]{3,50}$/.test(usuario)) return fallo('El usuario debe tener de 3 a 50 caracteres (letras, números, punto, guion o guion bajo), sin espacios.');
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fallo('El correo electrónico no es válido.');
        if (!id && contrasena.length < 6) return fallo('La contraseña debe tener al menos 6 caracteres.');
        if (id && contrasena && contrasena.length < 6) return fallo('La nueva contraseña debe tener al menos 6 caracteres.');

        const payload = { NombreCompleto: nombre, Email: email, Estado: estado };
        if (!id) {
            payload.Usuario = usuario;
            payload.Contrasena = contrasena;
        } else if (contrasena) {
            payload.Contrasena = contrasena;
        }
        const btn = form.querySelector('button[type="submit"]');
        await conBoton(btn, async () => {
            try {
                const data = id
                    ? await api('/api/usuarios/' + id, { method: 'PUT', body: payload })
                    : await api('/api/usuarios', { method: 'POST', body: payload });
                cerrarModal();
                toast(data.message || 'Usuario guardado correctamente.', 'ok');
                await recargarVistaActual();
            } catch (err) {
                fallo(err.message);
            }
        });
    }

    async function eliminarUsuario(id) {
        const u = (state.usuariosCache || []).find(x => Number(x.Id) === Number(id));
        const ok = await confirmar({
            titulo: 'Eliminar usuario',
            mensaje: `¿Eliminar la cuenta de ${u ? u.NombreCompleto : 'este usuario'}${u ? ' (' + u.Usuario + ')' : ''}?\n\nNo se puede eliminar tu propia cuenta ni al último administrador activo. Los pagos, gastos y asistencias registrados se conservan.`,
            textoOk: 'Sí, eliminar',
            textoCancelar: 'Cancelar',
            peligro: true
        });
        if (!ok) return;
        try {
            const data = await api('/api/usuarios/' + id, { method: 'DELETE' });
            toast(data.message || 'Usuario eliminado.', 'ok');
            await recargarVistaActual();
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    // ==================== CONFIGURACIÓN (solo Administrador) ====================
    function actualizarPreviewsPlantillas() {
        const cfg = state.cfg || {};
        const campoNombre = $('#cfgNombreGym');
        const gym = (campoNombre && campoNombre.value.trim()) || cfg.NombreGym || 'GYMMATE Fitness';
        const hoy = U.hoyISO();
        const set = (idPreview, idCampo, variables) => {
            const p = $('#' + idPreview);
            const c = $('#' + idCampo);
            if (!p || !c) return;
            p.textContent = U.aplicarPlantilla(c.value || '', variables);
        };
        set('previewPorVencer', 'plantillaPorVencer', {
            nombre: 'Ana', gym, plan: 'Mensual', dias: '2', fecha: U.formatearFecha(U.sumarDias(hoy, 2))
        });
        set('previewVencido', 'plantillaVencido', {
            nombre: 'Carlos', gym, plan: 'Mensual', fecha: U.formatearFecha(U.sumarDias(hoy, -1))
        });
        set('previewAdmin', 'plantillaAdmin', {
            gym,
            fecha: U.formatearFecha(hoy),
            por_vencer: '3',
            vencidos: '2',
            detalle: `\nPor vencer: Ana (en 2 día(s)), José (vence hoy), Carmen (en 3 día(s))\nVencidos: Carlos (${U.formatearFecha(U.sumarDias(hoy, -1))}), Luis (${U.formatearFecha(U.sumarDias(hoy, -12))})`
        });
    }

    function restaurarPlantillas() {
        const mapa = {
            plantillaPorVencer: PLANTILLAS_DEFECTO.PlantillaPorVencer,
            plantillaVencido: PLANTILLAS_DEFECTO.PlantillaVencido,
            plantillaAdmin: PLANTILLAS_DEFECTO.PlantillaAdmin
        };
        for (const id of Object.keys(mapa)) {
            const el = $('#' + id);
            if (el) el.value = mapa[id];
        }
        actualizarPreviewsPlantillas();
        toast('Plantillas restauradas. Guarda la configuración para aplicarlas.', 'info');
    }

    // ==================== APARIENCIA (CONFIGURACIÓN) ====================
    function opcionesTemaHTML(actual) {
        const opciones = [
            ['claro', 'light_mode', 'Claro', 'Fondo claro y letras oscuras'],
            ['oscuro', 'dark_mode', 'Oscuro', 'Fondo oscuro y letras claras'],
            ['auto', 'brightness_auto', 'Automático', 'Sigue la preferencia del dispositivo']
        ];
        return opciones.map(([valor, icono, titulo, desc]) => `
            <label class="tema-opcion">
                <input type="radio" name="cfgTema" value="${valor}" ${actual === valor ? 'checked' : ''}>
                <span class="tema-card">
                    <span class="material-symbols-outlined">${icono}</span>
                    <strong>${titulo}</strong>
                    <small>${desc}</small>
                </span>
            </label>`).join('');
    }

    function paletaOpcionesHTML(actual) {
        const hex = String(actual || '').toLowerCase();
        const preset = PALETAS.some(p => p.hex === hex);
        const custom = preset ? '#16a34a' : (/^#[0-9a-f]{6}$/.test(hex) ? hex : '#16a34a');
        const items = PALETAS.map(p => `
            <label class="paleta-opcion" title="${esc(p.nombre)} (${p.hex})">
                <input type="radio" name="cfgPaleta" value="${p.hex}" ${hex === p.hex ? 'checked' : ''}>
                <span class="paleta-muestra" style="background:${p.hex};color:${textoSobreColor(p.hex)}">Aa</span>
                <span class="paleta-nombre">${esc(p.nombre)}</span>
            </label>`).join('');
        return `${items}
            <label class="paleta-opcion paleta-custom" title="Elegir un color personalizado">
                <input type="radio" name="cfgPaleta" value="custom" ${preset ? '' : 'checked'}>
                <input type="color" id="cfgColorPersonalizado" value="${custom}" aria-label="Color personalizado">
                <span class="paleta-nombre">Otro color</span>
            </label>`;
    }

    function leerAparienciaFormulario() {
        const c = state.cfg || {};
        const form = $('#configForm');
        if (!form) return Object.assign({}, state.apariencia || APARIENCIA_DEFECTO);
        const temaSel = form.querySelector('input[name="cfgTema"]:checked');
        const paletaSel = form.querySelector('input[name="cfgPaleta"]:checked');
        const colorCustom = $('#cfgColorPersonalizado');
        let color = '#16a34a';
        if (paletaSel && paletaSel.value === 'custom') color = (colorCustom && colorCustom.value) || '#16a34a';
        else if (paletaSel) color = paletaSel.value;
        const ed = state.aparienciaEdicion || {};
        const valor = (sel, respaldo) => { const el = $(sel); return el ? el.value.trim() : respaldo; };
        return Object.assign({}, APARIENCIA_DEFECTO, state.apariencia, {
            NombreGym: valor('#cfgNombreGym', c.NombreGym || APARIENCIA_DEFECTO.NombreGym) || APARIENCIA_DEFECTO.NombreGym,
            Tema: temaSel ? temaSel.value : (c.Tema || 'claro'),
            ColorPrincipal: color,
            Logo: ed.logo !== undefined ? ed.logo : (c.Logo || ''),
            LoginFondo: ed.fondo !== undefined ? ed.fondo : (c.LoginFondo || ''),
            LoginFondoOpacidad: valor('#cfgFondoOpacidad', String(c.LoginFondoOpacidad ?? '28')),
            LoginEtiqueta: valor('#cfgLoginEtiqueta', c.LoginEtiqueta || ''),
            LoginTitulo: valor('#cfgLoginTitulo', c.LoginTitulo || ''),
            LoginSubtitulo: valor('#cfgLoginSubtitulo', c.LoginSubtitulo || ''),
            LoginFormTitulo: valor('#cfgLoginFormTitulo', c.LoginFormTitulo || ''),
            LoginFormTexto: valor('#cfgLoginFormTexto', c.LoginFormTexto || ''),
            MostrarDemo: $('#cfgMostrarDemo') ? ($('#cfgMostrarDemo').checked ? '1' : '0') : String(c.MostrarDemo ?? '1')
        });
    }

    function pintarPreviewFondo() {
        const estado = leerAparienciaFormulario();
        const bg = $('#cfgFondoPreviewBg');
        const op = Math.min(100, Math.max(0, Number(estado.LoginFondoOpacidad) || 0));
        if (bg) {
            bg.style.opacity = String(op / 100);
            if (estado.LoginFondo === 'ninguno') {
                bg.style.backgroundImage = 'none';
                bg.classList.add('sin-imagen');
            } else if (esImagenDataUrl(estado.LoginFondo)) {
                bg.style.backgroundImage = `url("${estado.LoginFondo}")`;
                bg.classList.remove('sin-imagen');
            } else {
                bg.style.backgroundImage = '';
                bg.classList.remove('sin-imagen');
            }
        }
        const t = $('#cfgFondoPreviewTitulo');
        if (t) t.textContent = estado.LoginTitulo || APARIENCIA_DEFECTO.LoginTitulo;
        const s = $('#cfgFondoPreviewSubtitulo');
        if (s) s.textContent = estado.LoginSubtitulo || APARIENCIA_DEFECTO.LoginSubtitulo;
        const e = $('#cfgFondoPreviewEtiqueta');
        if (e) e.textContent = estado.LoginEtiqueta || APARIENCIA_DEFECTO.LoginEtiqueta;
        const v = $('#cfgFondoOpacidadValor');
        if (v) v.textContent = op + '%';
    }

    function vistaPreviaApariencia() {
        if (!$('#configForm')) return;
        const prev = leerAparienciaFormulario();
        aplicarApariencia(prev);
        const topbarGym = $('#topbarGym');
        if (topbarGym) topbarGym.textContent = prev.NombreGym || 'GYMMATE';
        const preview = $('#cfgLogoPreview');
        if (preview) {
            const logo = esImagenDataUrl(prev.Logo) ? prev.Logo : '';
            preview.classList.toggle('con-logo', !!logo);
            preview.innerHTML = logo
                ? `<img src="${logo}" alt="Vista previa del logo">`
                : `<span class="material-symbols-outlined">fitness_center</span>`;
        }
        const btnQuitar = document.querySelector('#configForm [data-action="quitar-logo"]');
        if (btnQuitar) btnQuitar.disabled = !esImagenDataUrl(prev.Logo);
        pintarPreviewFondo();
    }

    function restaurarAparienciaFormulario() {
        const form = $('#configForm');
        if (!form) return;
        const d = APARIENCIA_DEFECTO;
        state.aparienciaEdicion = { logo: '', fondo: '' };
        const setRadio = (name, value) => { const r = form.querySelector(`input[name="${name}"][value="${value}"]`); if (r) r.checked = true; };
        const setVal = (sel, value) => { const el = $(sel); if (el) el.value = value; };
        setRadio('cfgTema', d.Tema);
        setRadio('cfgPaleta', d.ColorPrincipal);
        setVal('#cfgColorPersonalizado', d.ColorPrincipal);
        setVal('#cfgLoginEtiqueta', d.LoginEtiqueta);
        setVal('#cfgLoginTitulo', d.LoginTitulo);
        setVal('#cfgLoginSubtitulo', d.LoginSubtitulo);
        setVal('#cfgLoginFormTitulo', d.LoginFormTitulo);
        setVal('#cfgLoginFormTexto', d.LoginFormTexto);
        setVal('#cfgFondoOpacidad', d.LoginFondoOpacidad);
        const demo = $('#cfgMostrarDemo');
        if (demo) demo.checked = d.MostrarDemo === '1';
        vistaPreviaApariencia();
        toast('Apariencia restablecida. Guarda la configuración para aplicarla.', 'info');
    }

    function validarArchivoImagen(file) {
        if (!file) return 'Selecciona una imagen.';
        if (!/^image\/(png|jpeg|webp)$/i.test(file.type)) return 'Usa una imagen PNG, JPG o WebP.';
        if (file.size > 12 * 1024 * 1024) return 'La imagen es demasiado grande (máximo 12 MB).';
        return '';
    }

    function leerArchivoComoDataUrl(file) {
        return new Promise((resolve, reject) => {
            const lector = new FileReader();
            lector.onload = () => resolve(String(lector.result || ''));
            lector.onerror = () => reject(new Error('No se pudo leer la imagen.'));
            lector.readAsDataURL(file);
        });
    }

    function cargarImagen(dataUrl) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error('La imagen no es válida.'));
            img.src = dataUrl;
        });
    }

    function dibujarEnCanvas(img, maxLado) {
        const anchoOriginal = img.naturalWidth || img.width || 1;
        const altoOriginal = img.naturalHeight || img.height || 1;
        const escala = Math.min(1, maxLado / Math.max(anchoOriginal, altoOriginal));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(anchoOriginal * escala));
        canvas.height = Math.max(1, Math.round(altoOriginal * escala));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return canvas;
    }

    async function procesarLogo(file) {
        const err = validarArchivoImagen(file);
        if (err) { toast(err, 'error'); return; }
        try {
            const original = await leerArchivoComoDataUrl(file);
            const img = await cargarImagen(original);
            // PNG con transparencia a 256 px
            const anchoOriginal = img.naturalWidth || img.width || 1;
            const altoOriginal = img.naturalHeight || img.height || 1;
            const escala = Math.min(1, 256 / Math.max(anchoOriginal, altoOriginal));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(anchoOriginal * escala));
            canvas.height = Math.max(1, Math.round(altoOriginal * escala));
            const ctx = canvas.getContext('2d');
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            let dataUrl = canvas.toDataURL('image/png');
            const MAX = 320000;
            if (dataUrl.length > MAX) {
                // Si pesa demasiado, se optimiza en JPG con fondo blanco
                for (const dim of [256, 192, 128]) {
                    const c = dibujarEnCanvas(img, dim);
                    for (const q of [0.9, 0.8, 0.7, 0.55]) {
                        dataUrl = c.toDataURL('image/jpeg', q);
                        if (dataUrl.length <= MAX) break;
                    }
                    if (dataUrl.length <= MAX) break;
                }
            }
            if (dataUrl.length > MAX) {
                toast('No se pudo optimizar el logo. Prueba con una imagen más pequeña.', 'error');
                return;
            }
            state.aparienciaEdicion.logo = dataUrl;
            vistaPreviaApariencia();
            toast('Logo listo. Guarda la configuración para aplicarlo.', 'info');
        } catch (e) {
            toast(e.message || 'No se pudo procesar el logo.', 'error');
        }
    }

    async function procesarFondoLogin(file) {
        const err = validarArchivoImagen(file);
        if (err) { toast(err, 'error'); return; }
        try {
            const original = await leerArchivoComoDataUrl(file);
            const img = await cargarImagen(original);
            const MAX = 750000;
            let dataUrl = '';
            const intentos = [[1600, 0.82], [1600, 0.72], [1280, 0.78], [1280, 0.65], [1024, 0.72], [1024, 0.55], [800, 0.6]];
            for (const [dim, q] of intentos) {
                dataUrl = dibujarEnCanvas(img, dim).toDataURL('image/jpeg', q);
                if (dataUrl.length <= MAX) break;
            }
            if (!dataUrl || dataUrl.length > MAX) {
                toast('La imagen de fondo es demasiado grande. Prueba con una más ligera.', 'error');
                return;
            }
            state.aparienciaEdicion.fondo = dataUrl;
            vistaPreviaApariencia();
            toast('Fondo listo. Guarda la configuración para aplicarlo.', 'info');
        } catch (e) {
            toast(e.message || 'No se pudo procesar la imagen de fondo.', 'error');
        }
    }

    async function renderConfiguracion(token) {
        await cargarConfig();
        if (token !== state.vistaToken) return;
        state.aparienciaEdicion = { logo: undefined, fondo: undefined };
        const c = state.cfg || {};
        const cloud = !!state.whatsappCloud;
        const vars = (html) => `<div class="field-hint mt-1">Variables disponibles: ${html}</div>`;
        const logoInicial = esImagenDataUrl(c.Logo) ? c.Logo : '';
        const opacidadInicial = Math.min(100, Math.max(0, Number(c.LoginFondoOpacidad ?? 28) || 0));

        $('#viewRoot').innerHTML = `
            <div class="page-head">
                <div><h1>Configuración</h1><p>Apariencia, datos del gimnasio, avisos por WhatsApp y plantillas de mensajes.</p></div>
            </div>
            <form id="configForm" novalidate>
                <div class="config-grid">
                    <section class="card config-seccion config-apariencia">
                        <div class="config-seccion-head">
                            <div>
                                <h3><span class="material-symbols-outlined">palette</span>Apariencia del sistema</h3>
                                <p>Personaliza el tema, los colores, el logo, el fondo y los textos del inicio de sesión. Se aplica a todo el sistema.</p>
                            </div>
                            <button type="button" class="btn btn-sm btn-ghost" data-action="restaurar-apariencia"><span class="material-symbols-outlined">restart_alt</span>Restaurar apariencia</button>
                        </div>

                        <div class="apariencia-grupo">
                            <h4><span class="material-symbols-outlined">contrast</span>Tema de la interfaz</h4>
                            <div class="tema-opciones" role="radiogroup" aria-label="Tema de la interfaz">
                                ${opcionesTemaHTML(['claro', 'oscuro', 'auto'].includes(c.Tema) ? c.Tema : 'claro')}
                            </div>
                        </div>

                        <div class="apariencia-grupo">
                            <h4><span class="material-symbols-outlined">colors</span>Color principal</h4>
                            <p class="apariencia-ayuda">Elige una paleta que combine con las letras de botones, enlaces y menús. El color del texto se ajusta automáticamente para mantener el contraste.</p>
                            <div class="paleta-grid" role="radiogroup" aria-label="Color principal">
                                ${paletaOpcionesHTML(c.ColorPrincipal || APARIENCIA_DEFECTO.ColorPrincipal)}
                            </div>
                        </div>

                        <div class="apariencia-grupo">
                            <h4><span class="material-symbols-outlined">branding_watermark</span>Logo del gimnasio</h4>
                            <p class="apariencia-ayuda">Se muestra en el inicio de sesión, en la barra superior y como ícono de la pestaña. Si no subes uno, se usa el ícono de GYMMATE. El nombre del gimnasio se edita abajo, en "Datos del gimnasio".</p>
                            <div class="logo-editor">
                                <div id="cfgLogoPreview" class="logo-preview ${logoInicial ? 'con-logo' : ''}">
                                    ${logoInicial ? `<img src="${logoInicial}" alt="Vista previa del logo">` : `<span class="material-symbols-outlined">fitness_center</span>`}
                                </div>
                                <div class="logo-acciones">
                                    <input type="file" id="cfgLogoArchivo" class="hidden" accept="image/png,image/jpeg,image/webp">
                                    <button type="button" class="btn btn-sm btn-outline" data-action="subir-logo"><span class="material-symbols-outlined">upload</span>Subir logo</button>
                                    <button type="button" class="btn btn-sm btn-ghost" data-action="quitar-logo" ${logoInicial ? '' : 'disabled'}><span class="material-symbols-outlined">delete</span>Quitar logo</button>
                                    <small>PNG, JPG o WebP. Se ajusta automáticamente a 256 px (máx. 240 KB).</small>
                                </div>
                            </div>
                        </div>

                        <div class="apariencia-grupo">
                            <h4><span class="material-symbols-outlined">wallpaper</span>Fondo del inicio de sesión</h4>
                            <p class="apariencia-ayuda">Cambia la imagen del panel izquierdo de la pantalla de inicio de sesión y ajusta su intensidad.</p>
                            <div class="login-fondo-editor">
                                <div class="login-fondo-preview" aria-hidden="true">
                                    <div class="lf-bg" id="cfgFondoPreviewBg"></div>
                                    <div class="lf-contenido">
                                        <span class="lf-etiqueta" id="cfgFondoPreviewEtiqueta">${esc(c.LoginEtiqueta || APARIENCIA_DEFECTO.LoginEtiqueta)}</span>
                                        <strong id="cfgFondoPreviewTitulo">${esc(c.LoginTitulo || APARIENCIA_DEFECTO.LoginTitulo)}</strong>
                                        <small id="cfgFondoPreviewSubtitulo">${esc(c.LoginSubtitulo || APARIENCIA_DEFECTO.LoginSubtitulo)}</small>
                                    </div>
                                </div>
                                <div class="login-fondo-controles">
                                    <div class="login-fondo-botones">
                                        <input type="file" id="cfgFondoArchivo" class="hidden" accept="image/png,image/jpeg,image/webp">
                                        <button type="button" class="btn btn-sm btn-outline" data-action="subir-fondo"><span class="material-symbols-outlined">image</span>Subir imagen</button>
                                        <button type="button" class="btn btn-sm btn-ghost" data-action="usar-fondo-default"><span class="material-symbols-outlined">restart_alt</span>Imagen por defecto</button>
                                        <button type="button" class="btn btn-sm btn-ghost" data-action="quitar-fondo"><span class="material-symbols-outlined">hide_image</span>Sin imagen</button>
                                    </div>
                                    <label class="slider-field" for="cfgFondoOpacidad">
                                        <span>Opacidad de la imagen <strong id="cfgFondoOpacidadValor">${opacidadInicial}%</strong></span>
                                        <input type="range" id="cfgFondoOpacidad" min="0" max="100" step="1" value="${opacidadInicial}">
                                    </label>
                                    <small>JPG, PNG o WebP (se ajusta a 1600 px y máx. 550 KB). La vista previa cambia al instante.</small>
                                </div>
                            </div>
                        </div>

                        <div class="apariencia-grupo">
                            <h4><span class="material-symbols-outlined">edit_note</span>Textos del inicio de sesión</h4>
                            <p class="apariencia-ayuda">Personaliza los mensajes que ven tus socios y el personal antes de entrar. El nombre del gimnasio se toma de "Datos del gimnasio".</p>
                            <div class="field-row">
                                <div class="field">
                                    <label for="cfgLoginEtiqueta">Etiqueta superior</label>
                                    <input id="cfgLoginEtiqueta" type="text" maxlength="30" value="${esc(c.LoginEtiqueta || '')}" placeholder="${esc(APARIENCIA_DEFECTO.LoginEtiqueta)}">
                                </div>
                                <div class="field">
                                    <label for="cfgLoginTitulo">Título principal</label>
                                    <input id="cfgLoginTitulo" type="text" maxlength="90" value="${esc(c.LoginTitulo || '')}" placeholder="${esc(APARIENCIA_DEFECTO.LoginTitulo)}">
                                </div>
                            </div>
                            <div class="field">
                                <label for="cfgLoginSubtitulo">Subtítulo del panel</label>
                                <input id="cfgLoginSubtitulo" type="text" maxlength="220" value="${esc(c.LoginSubtitulo || '')}" placeholder="${esc(APARIENCIA_DEFECTO.LoginSubtitulo)}">
                            </div>
                            <div class="field-row">
                                <div class="field">
                                    <label for="cfgLoginFormTitulo">Título del formulario</label>
                                    <input id="cfgLoginFormTitulo" type="text" maxlength="60" value="${esc(c.LoginFormTitulo || '')}" placeholder="${esc(APARIENCIA_DEFECTO.LoginFormTitulo)}">
                                </div>
                                <div class="field">
                                    <label for="cfgLoginFormTexto">Texto del formulario</label>
                                    <input id="cfgLoginFormTexto" type="text" maxlength="160" value="${esc(c.LoginFormTexto || '')}" placeholder="${esc(APARIENCIA_DEFECTO.LoginFormTexto)}">
                                </div>
                            </div>
                            <div class="field">
                                <label class="check-row" for="cfgMostrarDemo">
                                    <input type="checkbox" id="cfgMostrarDemo" ${c.MostrarDemo === '0' ? '' : 'checked'}>
                                    <span>Mostrar cuenta de demostración en el inicio de sesión<small>Desactívalo en producción para ocultar las credenciales de prueba (admin / admin123).</small></span>
                                </label>
                            </div>
                        </div>
                    </section>

                    <section class="card config-seccion">
                        <h3><span class="material-symbols-outlined">fitness_center</span>Datos del gimnasio</h3>
                        <p>Se usan en el panel, en los mensajes de WhatsApp y en el formato de la moneda.</p>
                        <div class="field-row">
                            <div class="field">
                                <label for="cfgNombreGym">Nombre del gimnasio *</label>
                                <input id="cfgNombreGym" type="text" maxlength="80" value="${esc(c.NombreGym || '')}" required>
                            </div>
                            <div class="field">
                                <label for="cfgSimbolo">Símbolo de moneda *</label>
                                <input id="cfgSimbolo" type="text" maxlength="5" value="${esc(c.SimboloMoneda || '$')}" required>
                            </div>
                        </div>
                        <div class="field-row">
                            <div class="field">
                                <label for="cfgCodigoPais">Código de país para WhatsApp *</label>
                                <input id="cfgCodigoPais" type="text" inputmode="numeric" maxlength="4" value="${esc(c.CodigoPais || '503')}" required>
                                <small>Sin el signo +. El Salvador: 503. Se antepone a los teléfonos locales de 8 dígitos.</small>
                            </div>
                            <div class="field">
                                <label for="cfgDiasAviso">Días de aviso antes del vencimiento *</label>
                                <input id="cfgDiasAviso" type="number" min="0" max="60" step="1" value="${esc(c.DiasAviso ?? '3')}" required>
                                <small>Con 3, se avisa a los socios que vencen hoy o dentro de 3 días (0 a 60).</small>
                            </div>
                        </div>
                    </section>

                    <section class="card config-seccion">
                        <h3><span class="material-symbols-outlined">chat</span>WhatsApp y recordatorios</h3>
                        <p>Modo manual con enlaces wa.me o envío automático con WhatsApp Cloud API.</p>
                        <div class="form-info mb-2">
                            ${cloud
                                ? `<span class="estado-cloud ok"><span class="material-symbols-outlined">verified</span><strong>WhatsApp Cloud API conectada</strong></span> en el servidor (.env).`
                                : `<span class="estado-cloud off"><span class="material-symbols-outlined">info</span><strong>WhatsApp Cloud API no configurada.</strong></span> GYMMATE funciona en modo manual: los recordatorios se abren en WhatsApp con el mensaje listo.`}
                            <br>El envío automático es opcional y se habilita en el servidor con <code>WHATSAPP_TOKEN</code> y <code>WHATSAPP_PHONE_NUMBER_ID</code> en el archivo <code>.env</code>.
                        </div>
                        <div class="field">
                            <label for="cfgWhatsappAdmin">WhatsApp del administrador</label>
                            <input id="cfgWhatsappAdmin" type="tel" maxlength="30" value="${esc(c.WhatsappAdmin || '')}" placeholder="Ej. 7100-9999 o 50371009999">
                            <small>Recibe el resumen de vencimientos. Puedes escribirlo local o con código de país; se guarda completo con el código configurado.</small>
                        </div>
                        <div class="field">
                            <label class="check-row" for="cfgEnvioAuto">
                                <input type="checkbox" id="cfgEnvioAuto" ${c.EnvioAutomatico === '1' ? 'checked' : ''}>
                                <span>Enviar recordatorios automáticamente a los socios<small>Requiere WhatsApp Cloud API configurada en el servidor. En modo manual los recordatorios quedan pendientes hasta abrirlos en WhatsApp.</small></span>
                            </label>
                        </div>
                        <div class="field">
                            <label class="check-row" for="cfgAvisoAdminAuto">
                                <input type="checkbox" id="cfgAvisoAdminAuto" ${c.AvisoAdminAuto === '1' ? 'checked' : ''}>
                                <span>Avisar automáticamente al administrador (una vez al día)<small>Con WhatsApp Cloud API se envía el resumen diario. Sin ella, usa el botón "Avisar al administrador" en Recordatorios.</small></span>
                            </label>
                        </div>
                    </section>

                    <section class="card config-seccion">
                        <h3><span class="material-symbols-outlined">sms</span>Plantillas de mensajes</h3>
                        <p>Personaliza los textos. Las variables entre llaves se reemplazan con los datos de cada socio.</p>
                        <div class="field">
                            <label for="plantillaPorVencer">Recordatorio: membresía por vencer *</label>
                            <textarea id="plantillaPorVencer" maxlength="1000" required>${esc(c.PlantillaPorVencer || PLANTILLAS_DEFECTO.PlantillaPorVencer)}</textarea>
                            ${vars('<span class="variable-chip">{nombre}</span><span class="variable-chip">{gym}</span><span class="variable-chip">{plan}</span><span class="variable-chip">{dias}</span><span class="variable-chip">{fecha}</span>')}
                            <div class="plantilla-preview" id="previewPorVencer"></div>
                        </div>
                        <div class="field">
                            <label for="plantillaVencido">Recordatorio: membresía vencida *</label>
                            <textarea id="plantillaVencido" maxlength="1000" required>${esc(c.PlantillaVencido || PLANTILLAS_DEFECTO.PlantillaVencido)}</textarea>
                            ${vars('<span class="variable-chip">{nombre}</span><span class="variable-chip">{gym}</span><span class="variable-chip">{plan}</span><span class="variable-chip">{fecha}</span>')}
                            <div class="plantilla-preview" id="previewVencido"></div>
                        </div>
                        <div class="field">
                            <label for="plantillaAdmin">Resumen para el administrador *</label>
                            <textarea id="plantillaAdmin" maxlength="1000" required>${esc(c.PlantillaAdmin || PLANTILLAS_DEFECTO.PlantillaAdmin)}</textarea>
                            ${vars('<span class="variable-chip">{gym}</span><span class="variable-chip">{fecha}</span><span class="variable-chip">{por_vencer}</span><span class="variable-chip">{vencidos}</span><span class="variable-chip">{detalle}</span>')}
                            <div class="plantilla-preview" id="previewAdmin"></div>
                        </div>
                        <button type="button" class="btn btn-sm btn-ghost" data-action="restaurar-plantillas"><span class="material-symbols-outlined">restart_alt</span>Restaurar plantillas por defecto</button>
                    </section>
                </div>
                <div id="configError" class="form-error mt-2 hidden"></div>
                <div class="config-foot">
                    <button type="submit" class="btn btn-primary btn-lg"><span class="material-symbols-outlined">save</span>Guardar configuración</button>
                </div>
            </form>`;
        aplicarApariencia(c);
        actualizarPreviewsPlantillas();
        pintarPreviewFondo();
    }

    async function guardarConfiguracion(form) {
        const errBox = $('#configError');
        const fallo = (m) => {
            errBox.textContent = m;
            errBox.classList.remove('hidden');
            errBox.scrollIntoView({ block: 'nearest' });
        };
        errBox.classList.add('hidden');
        const apariencia = leerAparienciaFormulario();
        const payload = {
            NombreGym: $('#cfgNombreGym').value.trim(),
            SimboloMoneda: $('#cfgSimbolo').value.trim(),
            CodigoPais: $('#cfgCodigoPais').value.trim(),
            DiasAviso: Number($('#cfgDiasAviso').value),
            WhatsappAdmin: $('#cfgWhatsappAdmin').value.trim(),
            EnvioAutomatico: $('#cfgEnvioAuto').checked,
            AvisoAdminAuto: $('#cfgAvisoAdminAuto').checked,
            PlantillaPorVencer: $('#plantillaPorVencer').value.trim(),
            PlantillaVencido: $('#plantillaVencido').value.trim(),
            PlantillaAdmin: $('#plantillaAdmin').value.trim(),
            Tema: apariencia.Tema,
            ColorPrincipal: apariencia.ColorPrincipal,
            Logo: apariencia.Logo || '',
            LoginFondo: apariencia.LoginFondo || '',
            LoginFondoOpacidad: Number(apariencia.LoginFondoOpacidad),
            LoginEtiqueta: apariencia.LoginEtiqueta || '',
            LoginTitulo: apariencia.LoginTitulo || '',
            LoginSubtitulo: apariencia.LoginSubtitulo || '',
            LoginFormTitulo: apariencia.LoginFormTitulo || '',
            LoginFormTexto: apariencia.LoginFormTexto || '',
            MostrarDemo: apariencia.MostrarDemo === '1'
        };
        if (!payload.NombreGym) return fallo('El nombre del gimnasio es obligatorio.');
        if (!payload.SimboloMoneda) return fallo('El símbolo de moneda es obligatorio.');
        if (!/^\d{1,4}$/.test(payload.CodigoPais)) return fallo('El código de país debe tener de 1 a 4 dígitos (ej. 503).');
        if (!Number.isInteger(payload.DiasAviso) || payload.DiasAviso < 0 || payload.DiasAviso > 60) return fallo('Los días de aviso deben ser un número entero entre 0 y 60.');
        if (!payload.PlantillaPorVencer.includes('{nombre}')) return fallo('La plantilla de "por vencer" debe incluir la variable {nombre}.');
        if (!payload.PlantillaVencido.includes('{nombre}')) return fallo('La plantilla de "vencido" debe incluir la variable {nombre}.');
        if (!payload.PlantillaAdmin.includes('{por_vencer}')) return fallo('La plantilla del administrador debe incluir la variable {por_vencer}.');

        const btn = form.querySelector('button[type="submit"]');
        await conBoton(btn, async () => {
            try {
                const data = await api('/api/configuracion', { method: 'PUT', body: payload });
                state.cfg = data.data;
                state.whatsappCloud = !!data.whatsappCloud;
                state.aparienciaEdicion = {};
                aplicarApariencia(state.cfg);
                actualizarPerfilUI();
                toast(data.message || 'Configuración guardada correctamente.', 'ok');
                await recargarVistaActual();
            } catch (err) {
                fallo(err.message);
            }
        });
    }

    // ==================== INICIALIZACIÓN ====================
    VISTAS = {
        inicio: renderDashboard,
        socios: renderSocios,
        planes: renderPlanes,
        pagos: renderPagos,
        gastos: renderGastos,
        analisis: renderAnalisis,
        asistencia: renderAsistencia,
        recordatorios: renderRecordatorios,
        usuarios: renderUsuarios,
        configuracion: renderConfiguracion
    };

    // Apariencia instantánea desde la cache local (evita parpadeos) y luego
    // se refresca con los datos guardados en el servidor antes de restaurar la sesión.
    let cacheApariencia = {};
    try { cacheApariencia = JSON.parse(localStorage.getItem('gymmate_apariencia') || '{}') || {}; } catch (e) { cacheApariencia = {}; }
    aplicarApariencia(cacheApariencia);
    try {
        if (window.matchMedia) {
            const mq = window.matchMedia('(prefers-color-scheme: dark)');
            const alCambiarTema = () => {
                if (state.apariencia && state.apariencia.Tema === 'auto') aplicarApariencia(state.apariencia);
            };
            if (mq.addEventListener) mq.addEventListener('change', alCambiarTema);
            else if (mq.addListener) mq.addListener(alCambiarTema);
        }
    } catch (e) { /* sin matchMedia */ }

    (async function iniciar() {
        await cargarApariencia();
        restaurarSesion();
    })();

})();
