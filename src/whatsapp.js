// ============================================================
// GYMMATE - Transporte de WhatsApp
// - Modo manual (por defecto): enlaces wa.me con el mensaje listo.
// - Modo automatico (opcional): WhatsApp Cloud API de Meta,
//   configurando WHATSAPP_TOKEN y WHATSAPP_PHONE_NUMBER_ID en .env.
// ============================================================
const { normalizarTelefono } = require('../public/utils');

function whatsappCloudConfigurado() {
    return !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

async function enviarWhatsAppCloud(telefono, mensaje, codigoPais) {
    if (!whatsappCloudConfigurado()) {
        return { ok: false, error: 'WhatsApp Cloud API no está configurada.' };
    }

    const numero = normalizarTelefono(telefono, codigoPais);
    if (!numero || numero.length < 8) {
        return { ok: false, error: 'El número de teléfono no es válido.' };
    }

    const version = process.env.WHATSAPP_API_VERSION || 'v20.0';
    const url = `https://graph.facebook.com/${version}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;

    try {
        const respuesta = await fetch(url, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: numero,
                type: 'text',
                text: { preview_url: false, body: String(mensaje || '') }
            }),
            signal: AbortSignal.timeout(15000)
        });

        const datos = await respuesta.json().catch(() => ({}));
        if (!respuesta.ok) {
            const detalle = (datos && datos.error && datos.error.message) || `HTTP ${respuesta.status}`;
            return { ok: false, error: detalle };
        }
        const id = datos && datos.messages && datos.messages[0] && datos.messages[0].id;
        return { ok: true, id: id || null };
    } catch (err) {
        return { ok: false, error: err.message };
    }
}

module.exports = {
    whatsappCloudConfigurado,
    enviarWhatsAppCloud
};
