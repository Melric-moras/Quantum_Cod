import type { RequestHandler } from 'express';
import { Router } from 'express';

// Mounted at /api/users in app.ts
const router = Router();

const notImplemented: RequestHandler = (_req, res) => {
  res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'Users route pending Stage 1' } });
};

router.get('/', notImplemented);
router.post('/', notImplemented);
router.patch('/:user_id', notImplemented);

export default router;
