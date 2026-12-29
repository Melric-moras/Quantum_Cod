import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db';
import { env } from '../env';
import { allow } from '../middleware/auth';
import { HttpError } from '../middleware/error';
import { audit } from '../services/audit';
import { io } from '../services/socket';
import { touch } from '../services/touch';

// Mounted at /api/assignments in app.ts
const router = Router();

const createAssignmentSchema = z
  .object({
    user_id: z.string().uuid('Invalid user_id'),
    checkpost_id: z.string().uuid('Invalid checkpost_id'),
    shift_start: z.string().datetime({ offset: true }),
    shift_end: z.string().datetime({ offset: true }),
    is_incharge: z.boolean().optional(),
  })
  .strict();

const checkInSchema = z
  .object({
    action: z.literal('check_in'),
    assignment_id: z.string().uuid('Invalid assignment_id'),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
  })
  .strict();

function distanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const h =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

function formatAssignment(
  a: {
    assignment_id: string;
    user_id: string;
    checkpost_id: string;
    shift_start: Date;
    shift_end: Date;
    is_incharge: boolean;
    checkin_at: Date | null;
    checkpost: { checkpost_name: string };
  },
  location_verified: boolean | null = null
) {
  return {
    assignment_id: a.assignment_id,
    user_id: a.user_id,
    checkpost_id: a.checkpost_id,
    checkpost_name: a.checkpost.checkpost_name,
    shift_start: a.shift_start.toISOString(),
    shift_end: a.shift_end.toISOString(),
    is_incharge: a.is_incharge,
    checkin_at: a.checkin_at ? a.checkin_at.toISOString() : null,
    location_verified,
  };
}

router.get('/', allow('admin', 'field', 'checking'), async (req, res, next) => {
  try {
    const isAdmin = req.user!.role === 'admin';
    const assignments = await db.assignments.findMany({
      where: isAdmin ? undefined : { user_id: req.user!.user_id },
      include: {
        checkpost: { select: { checkpost_name: true } },
      },
      orderBy: { shift_start: 'desc' },
    });

    res.json(assignments.map((a) => formatAssignment(a, null)));
  } catch (err) {
    next(err);
  }
});

router.post('/', allow('admin', 'field'), async (req, res, next) => {
  try {
    if (req.body && typeof req.body === 'object' && 'action' in req.body && req.body.action === 'check_in') {
      if (req.user!.role !== 'field') {
        throw new HttpError(403, 'FORBIDDEN', 'Only field officers can check in');
      }

      const body = checkInSchema.parse(req.body);
      if ((body.latitude == null) !== (body.longitude == null)) {
        throw new HttpError(
          400,
          'VALIDATION',
          'Both latitude and longitude are required when providing GPS coordinates',
          ['latitude', 'longitude']
        );
      }

      const assignment = await db.assignments.findUnique({
        where: { assignment_id: body.assignment_id },
        include: { checkpost: true },
      });
      if (!assignment) {
        throw new HttpError(404, 'NOT_FOUND', 'Assignment not found');
      }
      if (assignment.user_id !== req.user!.user_id) {
        throw new HttpError(403, 'FORBIDDEN', 'Assignment belongs to another officer');
      }

      const now = new Date();
      if (now < assignment.shift_start || now > assignment.shift_end) {
        throw new HttpError(403, 'OUTSIDE_SHIFT', 'Check-in is outside the assigned shift window');
      }

      const gpsPresent = body.latitude != null && body.longitude != null;
      const distance = gpsPresent
        ? distanceMeters(
            body.latitude!,
            body.longitude!,
            assignment.checkpost.latitude,
            assignment.checkpost.longitude
          )
        : null;
      const location_verified = gpsPresent && distance !== null && distance <= env.CHECKIN_MAX_DISTANCE_M;

      const updated = await db.assignments.update({
        where: { assignment_id: assignment.assignment_id },
        data: { checkin_at: now },
        include: { checkpost: { select: { checkpost_name: true } } },
      });

      await audit(req.user!.user_id, req.user!.role, 'assignment_checkin', 'assignments', updated.assignment_id, {
        checkpost_id: updated.checkpost_id,
        gps_present: gpsPresent,
        distance_meters: distance !== null ? Math.round(distance) : null,
        location_verified,
      });

      await touch(updated.checkpost_id);

      res.json(formatAssignment(updated, location_verified));
      return;
    }

    if (req.user!.role !== 'admin') {
      throw new HttpError(403, 'FORBIDDEN', 'Only admin can create assignments');
    }

    const body = createAssignmentSchema.parse(req.body);
    const shift_start = new Date(body.shift_start);
    const shift_end = new Date(body.shift_end);
    if (shift_start >= shift_end) {
      throw new HttpError(400, 'VALIDATION', 'shift_end must be after shift_start', ['shift_start', 'shift_end']);
    }

    const [user, checkpost] = await Promise.all([
      db.users.findUnique({ where: { user_id: body.user_id } }),
      db.checkposts.findUnique({ where: { checkpost_id: body.checkpost_id } }),
    ]);

    if (!user) {
      throw new HttpError(404, 'NOT_FOUND', 'User not found');
    }
    if (!user.is_active) {
      throw new HttpError(400, 'VALIDATION', 'Cannot assign an inactive user', ['user_id']);
    }
    if (user.role === 'admin') {
      throw new HttpError(400, 'VALIDATION', 'Admin users cannot be assigned to checkpost shifts', ['user_id']);
    }
    if (!checkpost) {
      throw new HttpError(404, 'NOT_FOUND', 'Checkpost not found');
    }

    if (user.role === 'field') {
      const overlap = await db.assignments.findFirst({
        where: {
          user_id: body.user_id,
          shift_start: { lt: shift_end },
          shift_end: { gt: shift_start },
        },
      });
      if (overlap) {
        throw new HttpError(409, 'SHIFT_OVERLAP', 'Field officer already has an overlapping shift', [
          'shift_start',
          'shift_end',
        ]);
      }
    }

    const created = await db.assignments.create({
      data: {
        user_id: body.user_id,
        checkpost_id: body.checkpost_id,
        shift_start,
        shift_end,
        is_incharge: body.is_incharge ?? false,
      },
      include: { checkpost: { select: { checkpost_name: true } } },
    });

    await audit(req.user!.user_id, req.user!.role, 'assignment_created', 'assignments', created.assignment_id, {
      user_id: created.user_id,
      checkpost_id: created.checkpost_id,
      shift_start: created.shift_start.toISOString(),
      shift_end: created.shift_end.toISOString(),
      is_incharge: created.is_incharge,
    });

    io?.in(`user:${created.user_id}`).socketsJoin(`checkpost:${created.checkpost_id}`);

    res.status(201).json(formatAssignment(created, null));
  } catch (err) {
    next(err);
  }
});

export default router;
