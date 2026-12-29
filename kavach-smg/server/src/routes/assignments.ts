import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db';
import { env } from '../env';
import { allow } from '../middleware/auth';
import { HttpError } from '../middleware/error';
import { audit } from '../services/audit';
import {
  generateWeeklyRoster,
  parseIstDayStartUtc,
  repairAfterManualOverride,
} from '../services/scheduler';
import { io } from '../services/socket';
import { touch } from '../services/touch';

// Mounted at /api/assignments in app.ts
const router = Router();

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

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

const autoScheduleSchema = z
  .object({
    shift_hours: z
      .number()
      .int()
      .refine((v) => v === 4 || v === 6 || v === 8 || v === 12, {
        message: 'shift_hours must be 4, 6, 8, or 12',
      })
      .default(8),
    start_date: z.string().trim().min(1, 'start_date is required'),
    week_number: z.number().int().min(1, 'week_number must be >= 1').max(52).default(1),
    replace_auto: z.boolean().default(true),
  })
  .strict();

const overrideSchema = z
  .object({
    assignment_id: z.string().uuid('Invalid assignment_id'),
    new_user_id: z.string().uuid('Invalid new_user_id'),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

function distanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const h =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(Math.min(1, h)));
}

function formatAssignment(
  a: {
    assignment_id: string;
    user_id: string;
    checkpost_id: string;
    shift_start: Date;
    shift_end: Date;
    is_incharge: boolean;
    is_manual: boolean;
    is_active: boolean;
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
    is_manual: a.is_manual,
    is_active: a.is_active,
    checkin_at: a.checkin_at ? a.checkin_at.toISOString() : null,
    location_verified,
  };
}

router.get('/', allow('admin', 'field', 'checking'), async (req, res, next) => {
  try {
    const isAdmin = req.user!.role === 'admin';
    const assignments = await db.assignments.findMany({
      where: isAdmin ? { is_active: true } : { user_id: req.user!.user_id, is_active: true },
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
      if (!assignment || !assignment.is_active) {
        throw new HttpError(404, 'NOT_FOUND', 'Active assignment not found');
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
          is_active: true,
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
        is_manual: true,
        is_active: true,
      },
      include: { checkpost: { select: { checkpost_name: true } } },
    });

    await audit(req.user!.user_id, req.user!.role, 'assignment_created', 'assignments', created.assignment_id, {
      user_id: created.user_id,
      checkpost_id: created.checkpost_id,
      shift_start: created.shift_start.toISOString(),
      shift_end: created.shift_end.toISOString(),
      is_incharge: created.is_incharge,
      is_manual: true,
    });

    io?.in(`user:${created.user_id}`).socketsJoin(`checkpost:${created.checkpost_id}`);

    res.status(201).json(formatAssignment(created, null));
  } catch (err) {
    next(err);
  }
});

router.post('/auto-schedule', allow('admin'), async (req, res, next) => {
  try {
    const body = autoScheduleSchema.parse(req.body);
    let windowStart: Date;
    try {
      windowStart = parseIstDayStartUtc(body.start_date);
    } catch {
      throw new HttpError(400, 'VALIDATION', 'Invalid start_date', ['start_date']);
    }
    const windowEnd = new Date(windowStart.getTime() + WEEK_MS);
    const now = new Date();

    const [officers, checkposts] = await Promise.all([
      db.users.findMany({
        where: { role: 'field', is_active: true },
        select: { user_id: true, full_name: true },
        orderBy: { user_id: 'asc' },
      }),
      db.checkposts.findMany({
        where: { status: { not: 'closed' } },
        select: { checkpost_id: true, checkpost_name: true },
        orderBy: { checkpost_id: 'asc' },
      }),
    ]);

    if (officers.length === 0) {
      throw new HttpError(400, 'VALIDATION', 'No active field officers available to schedule');
    }
    if (checkposts.length === 0) {
      throw new HttpError(400, 'VALIDATION', 'No open checkposts available to schedule');
    }

    const result = await db.$transaction(async (tx) => {
      let deactivatedCount = 0;

      if (body.replace_auto) {
        // Soft-deactivate future auto-generated shifts (NEVER SQL DELETE)
        const deactivated = await tx.assignments.updateMany({
          where: {
            is_active: true,
            is_manual: false,
            shift_start: { gte: now, lt: windowEnd },
            shift_end: { gt: windowStart },
          },
          data: { is_active: false },
        });
        deactivatedCount = deactivated.count;
      }

      // Preserve locked manual shifts (and any kept active auto shifts in the window)
      const keptShifts = await tx.assignments.findMany({
        where: {
          is_active: true,
          shift_start: { lt: windowEnd },
          shift_end: { gt: windowStart },
        },
        select: {
          assignment_id: true,
          user_id: true,
          checkpost_id: true,
          shift_start: true,
          shift_end: true,
          is_manual: true,
        },
      });

      const roster = generateWeeklyRoster({
        officers,
        checkposts,
        shift_hours: body.shift_hours,
        start_date_iso: body.start_date,
        week_number: body.week_number,
        existing_manual_shifts: keptShifts,
      });

      if (roster.created_assignments.length > 0) {
        await tx.assignments.createMany({
          data: roster.created_assignments,
        });
      }

      return { roster, deactivatedCount };
    });

    const { roster, deactivatedCount } = result;

    // Best-effort socket room updates after DB commit
    const pairs = new Set(roster.created_assignments.map((a) => `${a.user_id}|${a.checkpost_id}`));
    for (const pair of pairs) {
      const [uid, pid] = pair.split('|');
      io?.in(`user:${uid}`).socketsJoin(`checkpost:${pid}`);
    }

    await audit(req.user!.user_id, req.user!.role, 'roster_auto_generated', 'assignments', `week-${body.week_number}`, {
      shift_hours: body.shift_hours,
      start_date: body.start_date,
      week_number: body.week_number,
      replace_auto: body.replace_auto,
      deactivated_count: deactivatedCount,
      created_count: roster.created_assignments.length,
      fairness_summary: { ...roster.fairness_summary },
    });

    res.status(201).json({
      created_count: roster.created_assignments.length,
      week_number: body.week_number,
      shift_hours: body.shift_hours,
      fairness_summary: roster.fairness_summary,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/override', allow('admin'), async (req, res, next) => {
  try {
    const body = overrideSchema.parse(req.body);

    const target = await db.assignments.findUnique({
      where: { assignment_id: body.assignment_id },
      select: {
        assignment_id: true,
        user_id: true,
        checkpost_id: true,
        shift_start: true,
        shift_end: true,
        is_manual: true,
        is_active: true,
      },
    });

    if (!target || !target.is_active) {
      throw new HttpError(404, 'NOT_FOUND', 'Active assignment not found');
    }

    const newUser = await db.users.findUnique({
      where: { user_id: body.new_user_id },
      select: { user_id: true, role: true, is_active: true, full_name: true },
    });

    if (!newUser) {
      throw new HttpError(404, 'NOT_FOUND', 'Replacement officer not found');
    }
    if (!newUser.is_active) {
      throw new HttpError(400, 'VALIDATION', 'Replacement officer is inactive', ['new_user_id']);
    }
    if (newUser.role === 'admin') {
      throw new HttpError(400, 'VALIDATION', 'Admin users cannot be assigned to shifts', ['new_user_id']);
    }

    const windowStart = new Date(target.shift_start.getTime() - WEEK_MS);
    const windowEnd = new Date(target.shift_end.getTime() + WEEK_MS);

    const repairOutput = await db.$transaction(async (tx) => {
      if (newUser.role === 'checking') {
        await tx.assignments.update({
          where: { assignment_id: target.assignment_id },
          data: { user_id: body.new_user_id, is_manual: true },
        });
        const totalOther = await tx.assignments.count({
          where: {
            is_active: true,
            assignment_id: { not: target.assignment_id },
            shift_start: { lt: windowEnd },
            shift_end: { gt: windowStart },
          },
        });
        return {
          updated_assignments: [
            { assignment_id: target.assignment_id, user_id: body.new_user_id, is_manual: true },
          ],
          repaired_count: 0,
          untouched_count: totalOther,
        };
      }

      const [officers, allActive] = await Promise.all([
        tx.users.findMany({
          where: { role: 'field', is_active: true },
          select: { user_id: true, full_name: true },
          orderBy: { user_id: 'asc' },
        }),
        tx.assignments.findMany({
          where: {
            is_active: true,
            user: { role: 'field' },
            shift_start: { lt: windowEnd },
            shift_end: { gt: windowStart },
          },
          select: {
            assignment_id: true,
            user_id: true,
            checkpost_id: true,
            shift_start: true,
            shift_end: true,
            is_manual: true,
          },
        }),
      ]);

      const plan = repairAfterManualOverride({
        target_assignment: target,
        new_user_id: body.new_user_id,
        all_active_assignments: allActive,
        officers,
      });

      for (const upd of plan.updated_assignments) {
        await tx.assignments.update({
          where: { assignment_id: upd.assignment_id },
          data: {
            user_id: upd.user_id,
            ...(upd.is_manual ? { is_manual: true } : {}),
          },
        });
      }

      return plan;
    });

    io?.in(`user:${body.new_user_id}`).socketsJoin(`checkpost:${target.checkpost_id}`);

    await audit(req.user!.user_id, req.user!.role, 'shift_manual_override', 'assignments', target.assignment_id, {
      previous_user_id: target.user_id,
      new_user_id: body.new_user_id,
      checkpost_id: target.checkpost_id,
      repaired_count: repairOutput.repaired_count,
      untouched_count: repairOutput.untouched_count,
      has_reason: Boolean(body.reason),
    });

    res.json({
      assignment_id: target.assignment_id,
      repaired_count: repairOutput.repaired_count,
      untouched_count: repairOutput.untouched_count,
      ...(repairOutput.warning ? { warning: repairOutput.warning } : {}),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
