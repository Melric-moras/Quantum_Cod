import type { RequestHandler } from 'express';
import { Router } from 'express';

// Mounted at /api in app.ts (POST /api/login)
const router = Router();

const notImplemented: RequestHandler = (_req, res) => {
  res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'Auth route pending Stage 1' } });
};

router.post('/login', notImplemented);

export default router;
