export function normalizeWhatsAppPhone(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length === 10 ? `91${digits}` : digits;
}

export async function dispatchWhatsAppPayload(body) {
  const mode = body?.mode || 'meta';
  const phone = normalizeWhatsAppPhone(body?.phone);
  const message = String(body?.message || '').trim();

  if (!phone || phone.length < 10) {
    return { status: 400, json: { ok: false, error: 'Valid customer mobile number is required.' } };
  }
  if (!message) {
    return { status: 400, json: { ok: false, error: 'Message content is empty.' } };
  }

  if (mode === 'webhook') {
    const webhookUrl = String(body?.webhookUrl || process.env.WHATSAPP_WEBHOOK_URL || '').trim();
    if (!webhookUrl) {
      return { status: 400, json: { ok: false, error: 'Webhook URL is not configured.' } };
    }
    const resp = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone,
        message,
        shopName: body?.shopName || '',
        billNumber: body?.billNumber || '',
        total: body?.total ?? 0,
        sentAt: Date.now()
      })
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      return {
        status: 502,
        json: { ok: false, error: `Webhook error (${resp.status}): ${errText.slice(0, 180)}` }
      };
    }
    return { status: 200, json: { ok: true, provider: 'webhook', to: phone } };
  }

  // Default: Official Meta WhatsApp Cloud API
  const phoneNumberId = String(
    body?.phoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID || ''
  ).trim();
  const token = String(body?.token || process.env.WHATSAPP_TOKEN || '').trim();
  const templateName = String(
    body?.templateName || process.env.WHATSAPP_TEMPLATE_NAME || ''
  ).trim();

  if (!phoneNumberId || !token) {
    return {
      status: 400,
      json: {
        ok: false,
        error: 'Meta WhatsApp Phone Number ID and Access Token are required in Setup.'
      }
    };
  }

  const graphUrl = `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`;
  const payload = templateName
    ? {
        messaging_product: 'whatsapp',
        to: phone,
        type: 'template',
        template: {
          name: templateName,
          language: { code: 'en' },
          ...(templateName === 'hello_world'
            ? {}
            : {
                components: [
                  {
                    type: 'body',
                    parameters: [{ type: 'text', text: message.replace(/\n+/g, ' | ').slice(0, 950) }]
                  }
                ]
              })
        }
      }
    : {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: phone,
        type: 'text',
        text: {
          preview_url: false,
          body: message
        }
      };

  const metaRes = await fetch(graphUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });
  const metaJson = await metaRes.json().catch(() => ({}));

  if (!metaRes.ok) {
    const errMsg = metaJson?.error?.message || `Meta API HTTP ${metaRes.status}`;
    return { status: 502, json: { ok: false, error: errMsg } };
  }

  return {
    status: 200,
    json: {
      ok: true,
      provider: 'meta',
      to: phone,
      messageId: metaJson?.messages?.[0]?.id || ''
    }
  };
}
