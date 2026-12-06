import { dispatchWhatsAppPayload } from '../../server/whatsappHandler.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }
  try {
    const result = await dispatchWhatsAppPayload(req.body);
    res.status(result.status).json(result.json);
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to send WhatsApp message'
    });
  }
}
