import { Router } from 'express';
import { db } from '../db';
import { allow } from '../middleware/auth';
import { HttpError } from '../middleware/error';
import { getPhotoUrl } from '../services/storage';
import type { VehiclePrefill } from '../shared/types';

// Mounted at /api/vehicles in app.ts
const router = Router();

const VEHICLE_NO_RE = /^[A-Z0-9]{4,12}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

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
    const since24h = new Date(now.getTime() - DAY_MS);

    const [rows, activeLookout, checkCount24h, latest24h] = await Promise.all([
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
      db.inspections.count({
        where: {
          vehicle_no,
          inspected_at: { gte: since24h },
        },
      }),
      db.inspections.findFirst({
        where: {
          vehicle_no,
          inspected_at: { gte: since24h },
        },
        orderBy: { inspected_at: 'desc' },
        // Operational pre-fill only — never returns driver_phone, licence_no, or passenger IDs
        select: {
          vehicle_type: true,
          source: true,
          destination: true,
          driver_name: true,
          inspected_at: true,
          result: true,
          checkpost: { select: { checkpost_name: true } },
        },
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

    const latest_prefill: VehiclePrefill | null = latest24h
      ? {
          vehicle_type: latest24h.vehicle_type,
          source: latest24h.source,
          destination: latest24h.destination,
          driver_name: latest24h.driver_name,
          last_checkpost_name: latest24h.checkpost.checkpost_name,
          last_inspected_at: latest24h.inspected_at.toISOString(),
          last_result: latest24h.result,
          check_count_24h: checkCount24h,
        }
      : null;

    res.json({
      vehicle_no,
      lookout: Boolean(activeLookout),
      records,
      latest_prefill,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
