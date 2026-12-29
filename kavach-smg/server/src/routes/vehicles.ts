import type { RequestHandler } from 'express';
import { Router } from 'express';

// Mounted at /api/vehicles in app.ts (Member 3: GET /api/vehicles/:vehicle_no/history)
const router = Router();

const notImplemented: RequestHandler = (_req, res) => {
  res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'Vehicles route pending Stage 1' } });
};

router.get('/:vehicle_no/history', notImplemented);

export default router;
