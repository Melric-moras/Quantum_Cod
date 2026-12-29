import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db';
import { allow } from '../middleware/auth';
import { requireDuty } from '../middleware/duty';
import { HttpError } from '../middleware/error';
import { audit } from '../services/audit';
import { makeQr } from '../services/qr';
import { emitActive } from '../services/socket';
import { touch } from '../services/touch';
import type { CheckpostView } from '../shared/types';

// Mounted at /api/checkposts in app.ts
const router = Router();

const createCheckpostSchema = z
  .object({
    checkpost_name: z.string().trim().min(1, 'checkpost_name is required'),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    road_name: z.string().trim().optional(),
    checkpost_type: z.enum(['border', 'highway', 'internal']).optional(),
    priority: z.enum(['high', 'medium', 'low']).optional(),
    station_name: z.string().trim().optional(),
  })
  .strict();

const patchCheckpostSchema = z
  .object({
    checkpost_name: z.string().trim().min(1, 'checkpost_name cannot be empty').optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    road_name: z.string().trim().optional(),
    checkpost_type: z.enum(['border', 'highway', 'internal']).optional(),
    priority: z.enum(['high', 'medium', 'low']).optional(),
    station_name: z.string().trim().optional(),
    status: z.enum(['active', 'closed']).optional(),
  })
  .strict();

const heartbeatSchema = z
  .object({
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
  })
  .strict();

function toView(
  post: {
    checkpost_id: string;
    checkpost_name: string;
    latitude: number;
    longitude: number;
    road_name: string | null;
    checkpost_type: CheckpostView['checkpost_type'];
    priority: CheckpostView['priority'];
    station_name: string | null;
    status: CheckpostView['status'];
    last_update_at: Date;
  },
  has_open_case: boolean
): CheckpostView {
  return {
    checkpost_id: post.checkpost_id,
    checkpost_name: post.checkpost_name,
    latitude: post.latitude,
    longitude: post.longitude,
    road_name: post.road_name,
    checkpost_type: post.checkpost_type,
    priority: post.priority,
    station_name: post.station_name,
    status: post.status,
    last_update_at: post.last_update_at.toISOString(),
    has_open_case,
  };
}

router.get('/', allow('admin', 'field', 'checking'), async (req, res, next) => {
  try {
    const isAdmin = req.user!.role === 'admin';
    const posts = await db.checkposts.findMany({
      where: isAdmin
        ? undefined
        : {
            assignments: {
              some: {
                user_id: req.user!.user_id,
                shift_end: { gte: new Date() },
              },
            },
          },
      orderBy: [{ priority: 'asc' }, { checkpost_name: 'asc' }],
    });

    const postIds = posts.map((p) => p.checkpost_id);
    const openCases = postIds.length
      ? await db.cases.findMany({
          where: {
            case_status: { not: 'closed' },
            inspection: { checkpost_id: { in: postIds } },
          },
          select: { inspection: { select: { checkpost_id: true } } },
        })
      : [];
    const openSet = new Set(openCases.map((c) => c.inspection.checkpost_id));

    res.json(posts.map((p) => toView(p, openSet.has(p.checkpost_id))));
  } catch (err) {
    next(err);
  }
});

router.post('/', allow('admin'), async (req, res, next) => {
  try {
    const body = createCheckpostSchema.parse(req.body);
    const post = await db.checkposts.create({
      data: {
        checkpost_name: body.checkpost_name,
        latitude: body.latitude,
        longitude: body.longitude,
        road_name: body.road_name || null,
        checkpost_type: body.checkpost_type ?? 'highway',
        priority: body.priority ?? 'medium',
        station_name: body.station_name || null,
        status: 'active',
        last_update_at: new Date(),
      },
    });

    await audit(req.user!.user_id, req.user!.role, 'checkpost_created', 'checkposts', post.checkpost_id, {
      checkpost_name: post.checkpost_name,
      status: post.status,
    });

    res.status(201).json(toView(post, false));
  } catch (err) {
    next(err);
  }
});

router.patch('/:checkpost_id', allow('admin'), async (req, res, next) => {
  try {
    const checkpost_id = z.string().uuid('Invalid checkpost_id').parse(req.params.checkpost_id);
    const body = patchCheckpostSchema.parse(req.body);

    const existing = await db.checkposts.findUnique({ where: { checkpost_id } });
    if (!existing) {
      throw new HttpError(404, 'NOT_FOUND', 'Checkpost not found');
    }

    const now = new Date();
    const data: Record<string, unknown> = {};
    if (body.checkpost_name !== undefined) data.checkpost_name = body.checkpost_name;
    if (body.latitude !== undefined) data.latitude = body.latitude;
    if (body.longitude !== undefined) data.longitude = body.longitude;
    if (body.road_name !== undefined) data.road_name = body.road_name || null;
    if (body.checkpost_type !== undefined) data.checkpost_type = body.checkpost_type;
    if (body.priority !== undefined) data.priority = body.priority;
    if (body.station_name !== undefined) data.station_name = body.station_name || null;
    if (body.status !== undefined) {
      data.status = body.status;
      if (body.status === 'active') {
        data.last_update_at = now;
      }
    }

    const updated = await db.checkposts.update({
      where: { checkpost_id },
      data,
    });

    if (body.status === 'active' || body.status === 'closed') {
      await db.alerts.updateMany({
        where: { checkpost_id, alert_type: 'inactive', resolved_at: null },
        data: { resolved_at: now },
      });
      if (body.status === 'active' && existing.status !== 'active') {
        await emitActive(updated);
      }
    }

    await audit(req.user!.user_id, req.user!.role, 'checkpost_updated', 'checkposts', updated.checkpost_id, {
      fields: Object.keys(data),
      status: updated.status,
    });

    const openCase = await db.cases.findFirst({
      where: {
        case_status: { not: 'closed' },
        inspection: { checkpost_id },
      },
      select: { case_no: true },
    });

    res.json(toView(updated, Boolean(openCase)));
  } catch (err) {
    next(err);
  }
});

router.post('/:checkpost_id/heartbeat', allow('field'), async (req, res, next) => {
  try {
    const checkpost_id = z.string().uuid('Invalid checkpost_id').parse(req.params.checkpost_id);
    const body = heartbeatSchema.parse(req.body ?? {});

    await requireDuty(req.user!.user_id, checkpost_id);

    const existing = await db.checkposts.findUnique({ where: { checkpost_id } });
    if (!existing) {
      throw new HttpError(404, 'NOT_FOUND', 'Checkpost not found');
    }
    if (existing.status === 'closed') {
      throw new HttpError(409, 'CHECKPOST_CLOSED', 'Cannot send heartbeat for a closed checkpost');
    }

    const updated = await touch(checkpost_id);

    await audit(req.user!.user_id, req.user!.role, 'checkpost_heartbeat', 'checkposts', checkpost_id, {
      latitude: body.latitude ?? null,
      longitude: body.longitude ?? null,
    });

    res.json({
      checkpost_id: updated.checkpost_id,
      status: updated.status,
      last_update_at: updated.last_update_at.toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:checkpost_id/qr-token', allow('field'), async (req, res, next) => {
  try {
    const checkpost_id = z.string().uuid('Invalid checkpost_id').parse(req.params.checkpost_id);
    await requireDuty(req.user!.user_id, checkpost_id);

    const post = await db.checkposts.findUnique({ where: { checkpost_id } });
    if (!post) {
      throw new HttpError(404, 'NOT_FOUND', 'Checkpost not found');
    }
    if (post.status === 'closed') {
      throw new HttpError(409, 'CHECKPOST_CLOSED', 'Checkpost is closed');
    }

    res.json(makeQr(checkpost_id));
  } catch (err) {
    next(err);
  }
});

export default router;
