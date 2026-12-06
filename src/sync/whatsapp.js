export async function deliverWhatsAppMessage({
  phone,
  message,
  settings,
  billNumber = '',
  total = 0
}) {
  const mode = settings?.whatsappMode || 'link';
  const cleanDigits = String(phone || '').replace(/\D/g, '');

  if (mode === 'meta' || mode === 'webhook') {
    if (!cleanDigits || cleanDigits.length < 10) {
      return {
        ok: false,
        needsPhone: true,
        error: 'Enter customer 10-digit mobile number to send directly without opening WhatsApp.'
      };
    }

    const base = settings?.serverUrl?.trim().replace(/\/+$/, '') || '';
    const endpoint = `${base}/api/whatsapp/send`;

    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          phone: cleanDigits,
          message,
          phoneNumberId: settings.whatsappPhoneNumberId,
          token: settings.whatsappToken,
          templateName: settings.whatsappTemplateName,
          webhookUrl: settings.whatsappWebhookUrl,
          shopName: settings.shopName,
          billNumber,
          total
        })
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !json.ok) {
        return {
          ok: false,
          error: json.error || `Failed (${resp.status})`
        };
      }
      return { ok: true, method: 'api', to: json.to || cleanDigits };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Network error sending WhatsApp message'
      };
    }
  }

  // Default free wa.me browser link (opens WhatsApp with prefilled bill)
  const msg = encodeURIComponent(message);
  const waPhone = cleanDigits.length === 10 ? `91${cleanDigits}` : cleanDigits;
  const url = waPhone ? `https://wa.me/${waPhone}?text=${msg}` : `https://wa.me/?text=${msg}`;
  window.open(url, '_blank', 'noopener,noreferrer');
  return { ok: true, method: 'link' };
}
