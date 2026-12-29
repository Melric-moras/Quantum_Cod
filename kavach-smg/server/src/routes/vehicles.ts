import { Router } from 'express';
import { db } from '../db';
import { allow } from '../middleware/auth';
import { HttpError } from '../middleware/error';
import { getPhotoUrl } from '../services/storage';

// Mounted at /api/vehicles in app.ts
const router = Router();

const VEHICLE_NO_RE = /^[A-Z0-9]{4,12}$/;

function normaliseVehicleNo(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]+/g, '');
}

router.get('/:vehicle_no/history', allow('admin', 'field', 'checking'), async (req, res, next) => {
  try {
    const vehicle_no = normaliseVehicleNo(req.params.vehicle_no ?? '');
    if (!VEHICLE_NO_RE.test(vehicle_no)) {
      throw new HttpError(400, 'VALIDATION', 'vehicle_no must be 4 to 12 letters or digits', [
        'vehicle_no',
      ]);
    }

    const now = new Date();
    const [rows, activeLookout] = await Promise.all([
      db.inspections.findMany({
        where: { vehicle_no },
        orderBy: { inspected_at: 'desc' },
        take: 20,
        // Strict PII-free allow-list select (Coding Law 6)
        select: {
          inspected_at: true,
          result: true,
          checkpost: { select: { checkpost_name: true } },
          photo: { select: { file_path: true } },
          cases: {
            orderBy: { case_no: 'desc' },
            take: 1,
            select: { reason: true },
          },
        },
      }),
      db.alerts.findFirst({
        where: {
          vehicle_no,
          alert_type: 'lookout',
          resolved_at: null,
          OR: [{ expires_at: null }, { expires_at: { gt: now } }],
        },
        select: { alert_id: true },
      }),
    ]);

    const records = await Promise.all(
      rows.map(async (r) => ({
        inspected_at: r.inspected_at.toISOString(),
        checkpost_name: r.checkpost.checkpost_name,
        photo_url: await getPhotoUrl(r.photo),
        result: r.result,
        reason: r.cases[0]?.reason ?? null,
      }))
    );

    res.json({
      vehicle_no,
      lookout: Boolean(activeLookout),
      records,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
