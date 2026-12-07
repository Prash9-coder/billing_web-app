import { handleVercelHealth } from '../server/vercelSyncStore.js';

export default async function handler(_req, res) {
  try {
    const result = await handleVercelHealth(process.env);
    res.status(result.status).json(result.json);
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Health check failed'
    });
  }
}
