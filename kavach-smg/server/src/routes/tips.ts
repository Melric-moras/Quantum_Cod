import type { RequestHandler } from 'express';
import { Router } from 'express';

// Mounted at /api/tips in app.ts (Member 4)
const router = Router();

const notImplemented: RequestHandler = (_req, res) => {
  res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'Tips route pending Stage 1' } });
};

router.post('/', notImplemented);
router.get('/', notImplemented);
router.patch('/:tip_id', notImplemented);

export default router;
