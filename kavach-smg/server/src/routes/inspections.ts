import type { RequestHandler } from 'express';
import { Router } from 'express';

// Mounted at /api/inspections in app.ts (Member 3)
const router = Router();

const notImplemented: RequestHandler = (_req, res) => {
  res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'Inspections route pending Stage 1' } });
};

router.get('/', notImplemented);
router.post('/', notImplemented);

export default router;
