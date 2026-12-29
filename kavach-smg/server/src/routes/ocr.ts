import type { RequestHandler } from 'express';
import { Router } from 'express';

// Mounted at /api/ocr in app.ts (Member 3: POST /api/ocr/plate)
const router = Router();

const notImplemented: RequestHandler = (_req, res) => {
  res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'OCR route pending Stage 1' } });
};

router.post('/plate', notImplemented);

export default router;
