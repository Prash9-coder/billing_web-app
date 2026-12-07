import { handleVercelSyncPull } from '../../server/vercelSyncStore.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }
  try {
    const result = await handleVercelSyncPull(req.query?.shopCode, req.query?.since, process.env);
    res.status(result.status).json(result.json);
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Sync pull failed'
    });
  }
}
