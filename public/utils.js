// ============================================================
// GYMMATE - Utilidades puras compartidas
// Se usan en el navegador (window.GymmateUtils) y en Node
// (require('./public/utils')). No dependen de Express ni del DOM.
// ============================================================
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        root.GymmateUtils = api;
        Object.assign(root, api);
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const MESES_LARGOS = [
        'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
        'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
    ];

    function redondear2(valor) {
        return Math.round((Number(valor) + Number.EPSILON) * 100) / 100;
    }

    function redondear4(valor) {
        return Math.round((Number(valor) + Number.EPSILON) * 10000) / 10000;
    }

    // Acepta numeros escritos como "1,234.56", "1.234,56", "25", "25.50".
    function parsearDecimal(texto) {
        if (texto === null || texto === undefined) return NaN;
        if (typeof texto === 'number') return texto;

        let limpio = String(texto).trim().replace(/[^\d.,-]/g, '');
        if (limpio === '' || limpio === '-' || limpio === '.' || limpio === ',') return NaN;

        const ultimaComa = limpio.lastIndexOf(',');
        const ultimoPunto = limpio.lastIndexOf('.');

        if (ultimaComa > -1 && ultimoPunto > -1) {
            if (ultimaComa > ultimoPunto) {
                limpio = limpio.replace(/\./g, '').replace(',', '.');
            } else {
                limpio = limpio.replace(/,/g, '');
            }
        } else if (ultimaComa > -1) {
            const partes = limpio.split(',');
            const ultimoGrupo = partes[partes.length - 1];
            const enteroSinSigno = partes.slice(0, -1).join('').replace(/^-/, '');
            const esMiles = (partes.length > 2) ||
                (ultimoGrupo.length === 3 && enteroSinSigno !== '' && enteroSinSigno !== '0');
            limpio = esMiles ? limpio.replace(/,/g, '') : limpio.replace(',', '.');
        } else if (ultimoPunto > -1) {
            const partes = limpio.split('.');
            const ultimoGrupo = partes[partes.length - 1];
            const enteroSinSigno = partes.slice(0, -1).join('').replace(/^-/, '');
            if (partes.length > 2) {
                const esDecimal = ultimoGrupo.length !== 3 || enteroSinSigno === '0';
                limpio = esDecimal
                    ? partes.slice(0, -1).join('') + '.' + ultimoGrupo
                    : limpio.replace(/\./g, '');
            } else if (partes.length === 2 && ultimoGrupo.length === 3 &&
                       enteroSinSigno !== '' && enteroSinSigno !== '0') {
                limpio = limpio.replace(/\./g, '');
            }
        }

        return parseFloat(limpio);
    }

    function escHTML(str) {
        return String(str === null || str === undefined ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // Texto sin acentos y en minusculas, para busquedas tolerantes.
    function normalizarTexto(texto) {
        return String(texto === null || texto === undefined ? '' : texto)
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .trim();
    }

    // Formatea un DUI salvadoreno: 8 digitos + guion + digito verificador.
    function formatearDUI(valor) {
        const digitos = String(valor === null || valor === undefined ? '' : valor)
            .replace(/\D/g, '')
            .slice(0, 9);
        if (digitos.length <= 8) return digitos;
        return digitos.slice(0, 8) + '-' + digitos.slice(8);
    }

    // ---------------- Fechas (siempre en hora local del equipo) ----------------

    function dosDigitos(n) {
        return String(n).padStart(2, '0');
    }

    // Date -> 'AAAA-MM-DD' usando la fecha local.
    function fechaAIso(fecha) {
        const d = fecha instanceof Date ? fecha : new Date(fecha);
        if (isNaN(d.getTime())) return '';
        return d.getFullYear() + '-' + dosDigitos(d.getMonth() + 1) + '-' + dosDigitos(d.getDate());
    }

    function hoyISO(fecha) {
        return fechaAIso(fecha || new Date());
    }

    // 'AAAA-MM-DD' -> Date local a medianoche. Devuelve null si es invalida.
    function parsearFechaISO(iso) {
        const m = String(iso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return null;
        const anio = Number(m[1]);
        const mes = Number(m[2]);
        const dia = Number(m[3]);
        const d = new Date(anio, mes - 1, dia);
        if (d.getFullYear() !== anio || d.getMonth() !== mes - 1 || d.getDate() !== dia) return null;
        return d;
    }

    function esFechaISOValida(iso) {
        return parsearFechaISO(iso) !== null;
    }

    function normalizarFechaISO(valor) {
        const texto = String(valor || '').trim();
        if (!texto) return '';
        if (esFechaISOValida(texto)) return texto;
        // Acepta tambien dd/mm/aaaa
        const m = texto.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
        if (m) {
            const iso = m[3] + '-' + dosDigitos(Number(m[2])) + '-' + dosDigitos(Number(m[1]));
            if (esFechaISOValida(iso)) return iso;
        }
        return '';
    }

    function sumarDias(iso, dias) {
        const d = parsearFechaISO(iso);
        if (!d) return '';
        d.setDate(d.getDate() + Number(dias || 0));
        return fechaAIso(d);
    }

    // Dias completos desde 'desde' hasta 'hasta' (hasta - desde).
    function diferenciaDias(desdeIso, hastaIso) {
        const a = parsearFechaISO(desdeIso);
        const b = parsearFechaISO(hastaIso);
        if (!a || !b) return null;
        const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
        const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
        return Math.round((utcB - utcA) / 86400000);
    }

    function formatearFecha(iso) {
        const d = parsearFechaISO(iso);
        if (!d) return '';
        return dosDigitos(d.getDate()) + '/' + dosDigitos(d.getMonth() + 1) + '/' + d.getFullYear();
    }

    function formatearFechaLarga(iso) {
        const d = parsearFechaISO(iso);
        if (!d) return '';
        return d.getDate() + ' ' + MESES_CORTOS[d.getMonth()] + ' ' + d.getFullYear();
    }

    function nombreMesCorto(anio, mes) {
        // mes: 1..12
        return MESES_CORTOS[Math.max(1, Math.min(12, Number(mes))) - 1] + ' ' + String(anio).slice(-2);
    }

    function nombreMesLargo(mes) {
        return MESES_LARGOS[Math.max(1, Math.min(12, Number(mes))) - 1] || '';
    }

    // 'AAAA-MM-DD HH:MM:SS' o Date -> 'HH:MM' (24 horas)
    function formatearHora(valor) {
        if (valor instanceof Date) {
            return dosDigitos(valor.getHours()) + ':' + dosDigitos(valor.getMinutes());
        }
        const m = String(valor || '').match(/(\d{1,2}):(\d{2})/);
        return m ? dosDigitos(Number(m[1])) + ':' + m[2] : '';
    }

    function ahoraLocal() {
        // Mismo formato que datetime('now','localtime') de SQLite.
        const d = new Date();
        return fechaAIso(d) + ' ' + dosDigitos(d.getHours()) + ':' + dosDigitos(d.getMinutes()) + ':' + dosDigitos(d.getSeconds());
    }

    // ---------------- Telefono / WhatsApp ----------------

    // Devuelve solo digitos con codigo de pais. Si el numero local tiene 8
    // digitos o menos, se le antepone el codigo de pais (por defecto 503).
    function normalizarTelefono(telefono, codigoPais) {
        let digitos = String(telefono === null || telefono === undefined ? '' : telefono).replace(/\D/g, '');
        if (!digitos) return '';
        if (digitos.startsWith('00')) digitos = digitos.slice(2);
        const cp = String(codigoPais === null || codigoPais === undefined ? '503' : codigoPais).replace(/\D/g, '');
        if (cp && digitos.length <= 8) digitos = cp + digitos;
        return digitos;
    }

    // Enlace oficial click-to-chat. Devuelve '' si no hay telefono valido.
    function enlaceWhatsApp(telefono, mensaje, codigoPais) {
        const numero = normalizarTelefono(telefono, codigoPais);
        if (!numero || numero.length < 8) return '';
        return 'https://wa.me/' + numero + '?text=' + encodeURIComponent(String(mensaje || ''));
    }

    // Reemplaza {clave} en una plantilla. Deja intacto lo que no tenga valor.
    function aplicarPlantilla(plantilla, variables) {
        return String(plantilla === null || plantilla === undefined ? '' : plantilla)
            .replace(/\{(\w+)\}/g, function (todo, clave) {
                if (variables && Object.prototype.hasOwnProperty.call(variables, clave) &&
                    variables[clave] !== null && variables[clave] !== undefined) {
                    return String(variables[clave]);
                }
                return todo;
            });
    }

    // ---------------- Membresias ----------------

    // Calcula el estado de la membresia de un socio frente a una fecha dada.
    // Devuelve { clave, estado, diasRestantes }.
    //   clave: 'inactivo' | 'vencido' | 'por_vencer' | 'activo'
    function estadoMembresia(socio, hoy, diasAviso) {
        const fechaHoy = hoy || hoyISO();
        const aviso = Number(diasAviso === undefined || diasAviso === null ? 3 : diasAviso);
        const activo = socio ? (socio.Activo === undefined ? true : (Number(socio.Activo) === 1 || socio.Activo === true)) : false;
        if (!activo) return { clave: 'inactivo', estado: 'Inactivo', diasRestantes: null };

        const vence = socio.FechaVencimiento ? normalizarFechaISO(socio.FechaVencimiento) : '';
        if (!vence) return { clave: 'activo', estado: 'Activo', diasRestantes: null };

        const dias = diferenciaDias(fechaHoy, vence);
        if (dias === null) return { clave: 'activo', estado: 'Activo', diasRestantes: null };
        if (dias < 0) return { clave: 'vencido', estado: 'Vencido', diasRestantes: dias };
        if (dias <= aviso) return { clave: 'por_vencer', estado: 'Por vencer', diasRestantes: dias };
        return { clave: 'activo', estado: 'Activo', diasRestantes: dias };
    }

    function textoDiasRestantes(dias) {
        if (dias === null || dias === undefined || isNaN(Number(dias))) return 'Sin vencimiento';
        const n = Number(dias);
        if (n === 0) return 'Vence hoy';
        if (n === 1) return 'Vence mañana';
        if (n > 1) return 'Vence en ' + n + ' días';
        if (n === -1) return 'Venció ayer';
        return 'Vencido hace ' + Math.abs(n) + ' días';
    }

    // Proximo vencimiento si el socio paga HOY (o en fechaPago) un plan.
    // Copia la regla del backend: si aun esta vigente, se suman los dias
    // al vencimiento actual; si ya vencio, se cuenta desde la fecha de pago.
    function calcularRenovacion(fechaVencimientoActual, duracionDias, fechaPagoIso, hoy) {
        const pago = normalizarFechaISO(fechaPagoIso) || hoy || hoyISO();
        const actual = normalizarFechaISO(fechaVencimientoActual);
        const duracion = Math.max(0, Number(duracionDias) || 0);
        let base = pago;
        let periodoDesde = pago;
        if (actual && actual > pago) {
            base = actual;
            periodoDesde = sumarDias(actual, 1);
        }
        return { base: base, periodoDesde: periodoDesde, nuevoVencimiento: sumarDias(base, duracion) };
    }

    // ---------------- Finanzas ----------------

    // Resultado y margen de un periodo. margen = resultado / ingresos * 100.
    // Si no hay ingresos, el margen es 0 (evita division por cero).
    function calcularResultado(ingresos, gastos) {
        const ing = redondear2(Number(ingresos) || 0);
        const gas = redondear2(Number(gastos) || 0);
        const resultado = redondear2(ing - gas);
        const margen = ing > 0 ? redondear2((resultado / ing) * 100) : 0;
        return { ingresos: ing, gastos: gas, resultado: resultado, margen: margen, esPerdida: resultado < 0 };
    }

    // Variacion porcentual de 'actual' frente a 'anterior'.
    // Devuelve null cuando no hay base de comparacion (anterior = 0 y actual != 0).
    function variacionPorcentual(actual, anterior) {
        const a = Number(actual) || 0;
        const b = Number(anterior) || 0;
        if (b === 0) return a === 0 ? 0 : null;
        return redondear2(((a - b) / Math.abs(b)) * 100);
    }

    // ---------------- CSV ----------------

    function celdaCSV(valor) {
        let texto = valor === null || valor === undefined ? '' : String(valor);
        // Evita inyeccion de formulas al abrir el CSV en Excel.
        if (/^[=+\-@]/.test(texto)) texto = "'" + texto;
        if (/[";\r\n]/.test(texto)) return '"' + texto.replace(/"/g, '""') + '"';
        return texto;
    }

    // columnas: [{ clave, titulo }]. Separador ';' (amigable con Excel en es-ES).
    function generarCSV(filas, columnas) {
        const encabezado = columnas.map(function (c) { return celdaCSV(c.titulo); }).join(';');
        const cuerpo = (filas || []).map(function (fila) {
            return columnas.map(function (c) {
                const valor = typeof c.valor === 'function' ? c.valor(fila) : fila[c.clave];
                return celdaCSV(valor);
            }).join(';');
        });
        return '\uFEFF' + [encabezado].concat(cuerpo).join('\r\n') + '\r\n';
    }

    return {
        MESES_CORTOS: MESES_CORTOS,
        MESES_LARGOS: MESES_LARGOS,
        redondear2: redondear2,
        redondear4: redondear4,
        parsearDecimal: parsearDecimal,
        escHTML: escHTML,
        normalizarTexto: normalizarTexto,
        formatearDUI: formatearDUI,
        fechaAIso: fechaAIso,
        hoyISO: hoyISO,
        parsearFechaISO: parsearFechaISO,
        esFechaISOValida: esFechaISOValida,
        normalizarFechaISO: normalizarFechaISO,
        sumarDias: sumarDias,
        diferenciaDias: diferenciaDias,
        formatearFecha: formatearFecha,
        formatearFechaLarga: formatearFechaLarga,
        nombreMesCorto: nombreMesCorto,
        nombreMesLargo: nombreMesLargo,
        formatearHora: formatearHora,
        ahoraLocal: ahoraLocal,
        normalizarTelefono: normalizarTelefono,
        enlaceWhatsApp: enlaceWhatsApp,
        aplicarPlantilla: aplicarPlantilla,
        estadoMembresia: estadoMembresia,
        textoDiasRestantes: textoDiasRestantes,
        calcularRenovacion: calcularRenovacion,
        calcularResultado: calcularResultado,
        variacionPorcentual: variacionPorcentual,
        generarCSV: generarCSV
    };
});
