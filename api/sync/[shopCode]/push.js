import { handleVercelSyncPush } from '../../../server/vercelSyncStore.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }
  try {
    const result = await handleVercelSyncPush(req.query?.shopCode, req.body, process.env);
    res.status(result.status).json(result.json);
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Sync push failed'
    });
  }
}
