import type { RequestHandler } from 'express';
import { Router } from 'express';

// Mounted at /api/cases in app.ts (Member 2)
const router = Router();

const notImplemented: RequestHandler = (_req, res) => {
  res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'Cases route pending Stage 1' } });
};

router.get('/', notImplemented);
router.post('/', notImplemented);
router.patch('/:case_no', notImplemented);

export default router;
