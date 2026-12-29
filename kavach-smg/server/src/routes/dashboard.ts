import type { RequestHandler } from 'express';
import { Router } from 'express';

// Mounted at /api/dashboard in app.ts (Member 2)
const router = Router();

const notImplemented: RequestHandler = (_req, res) => {
  res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'Dashboard route pending Stage 1' } });
};

router.get('/', notImplemented);

export default router;
