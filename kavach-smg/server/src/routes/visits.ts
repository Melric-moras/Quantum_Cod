import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db';
import { env } from '../env';
import { allow } from '../middleware/auth';
import { HttpError } from '../middleware/error';
import { audit } from '../services/audit';
import { haversine } from '../services/geo';
import { readQr } from '../services/qr';
import { emitVisitVerified } from '../services/socket';
import { touch } from '../services/touch';

// Mounted at /api/visits in app.ts
const router = Router();

const checklistSchema = z
  .object({
    officers_present: z.boolean(),
    register_matches: z.boolean(),
    evidence_checked: z.boolean(),
    seized_items_secured: z.boolean(),
    device_working: z.boolean(),
  })
  .strict();

const visitSchema = z
  .object({
    qr_token: z.string().trim().min(1, 'qr_token is required'),
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
    checklist: checklistSchema,
    visit_remarks: z.string().trim().max(1000).optional(),
  })
  .strict();

const uuidSchema = z.string().uuid();

router.post('/', allow('checking'), async (req, res, next) => {
  try {
    const body = visitSchema.parse(req.body);
    const checkpost_id = readQr(body.qr_token);

    if (!checkpost_id || !uuidSchema.safeParse(checkpost_id).success) {
      await audit(req.user!.user_id, req.user!.role, 'visit_failed', 'visits', 'invalid_qr', {
        reason: 'invalid_or_expired_qr',
      });
      throw new HttpError(403, 'QR_INVALID', 'QR token is invalid or expired');
    }

    const now = new Date();
    const assignment = await db.assignments.findFirst({
      where: {
        user_id: req.user!.user_id,
        checkpost_id,
        shift_start: { lte: now },
        shift_end: { gte: now },
      },
      include: { checkpost: true },
    });

    if (!assignment) {
      await audit(req.user!.user_id, req.user!.role, 'visit_failed', 'visits', checkpost_id, {
        reason: 'unassigned_checkpost',
        checkpost_id,
      });
      throw new HttpError(403, 'NOT_ASSIGNED', 'Checking officer is not assigned to this checkpost');
    }

    const rawDistance = haversine(
      body.latitude,
      body.longitude,
      assignment.checkpost.latitude,
      assignment.checkpost.longitude
    );
    const distance_meters = Math.round(rawDistance);
    const maxDistance = env.QR_MAX_DISTANCE_M;

    if (!Number.isFinite(rawDistance) || rawDistance > maxDistance) {
      await audit(req.user!.user_id, req.user!.role, 'visit_failed', 'visits', checkpost_id, {
        reason: 'out_of_range',
        checkpost_id,
        distance_meters: Number.isFinite(distance_meters) ? distance_meters : null,
        max_distance_meters: maxDistance,
      });
      throw new HttpError(
        403,
        'OUT_OF_RANGE',
        `Officer is ${distance_meters}m from checkpost (maximum allowed is ${maxDistance}m)`
      );
    }

    const visit = await db.visits.create({
      data: {
        checkpost_id,
        officer_id: req.user!.user_id,
        visit_at: now,
        latitude: body.latitude,
        longitude: body.longitude,
        distance_meters,
        location_verified: true,
        checklist: body.checklist,
        visit_remarks: body.visit_remarks || null,
      },
    });

    await touch(checkpost_id);

    await audit(req.user!.user_id, req.user!.role, 'visit_verified', 'visits', visit.visit_id, {
      checkpost_id,
      distance_meters,
      location_verified: true,
    });

    emitVisitVerified({
      visit_id: visit.visit_id,
      checkpost_id: visit.checkpost_id,
      visit_at: visit.visit_at,
      distance_meters,
    });

    res.status(201).json({
      visit_id: visit.visit_id,
      checkpost_id: visit.checkpost_id,
      visit_at: visit.visit_at.toISOString(),
      distance_meters,
      location_verified: true,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
