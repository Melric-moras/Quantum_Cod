import type { RequestHandler } from 'express';
import { Router } from 'express';

// Mounted at /api/checkposts in app.ts
const router = Router();

const notImplemented: RequestHandler = (_req, res) => {
  res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'Checkposts route pending Stage 1' } });
};

router.get('/', notImplemented);
router.post('/', notImplemented);
router.patch('/:checkpost_id', notImplemented);
router.post('/:checkpost_id/heartbeat', notImplemented);
router.get('/:checkpost_id/qr-token', notImplemented);

export default router;
