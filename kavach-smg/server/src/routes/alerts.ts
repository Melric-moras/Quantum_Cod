import type { RequestHandler } from 'express';
import { Router } from 'express';

// Mounted at /api/alerts in app.ts (Member 4)
const router = Router();

const notImplemented: RequestHandler = (_req, res) => {
  res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'Alerts route pending Stage 1' } });
};

router.get('/', notImplemented);
router.post('/', notImplemented);
router.patch('/:alert_id', notImplemented);

export default router;
