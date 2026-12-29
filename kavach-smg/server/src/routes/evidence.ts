import type { RequestHandler } from 'express';
import { Router } from 'express';

// Mounted at /api/evidence in app.ts (Member 3)
const router = Router();

const notImplemented: RequestHandler = (_req, res) => {
  res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'Evidence route pending Stage 1' } });
};

router.post('/', notImplemented);

export default router;
