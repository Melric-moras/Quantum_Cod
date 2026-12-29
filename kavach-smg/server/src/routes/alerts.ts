import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db';
import { allow } from '../middleware/auth';
import { HttpError } from '../middleware/error';
import { audit } from '../services/audit';
import { emitLookout } from '../services/socket';

// Mounted at /api/alerts in app.ts
const router = Router();

const kindQuerySchema = z.enum(['alert', 'message']).default('alert');

const createLookoutSchema = z
  .object({
    kind: z.literal('alert'),
    alert_type: z.literal('lookout'),
    inspection_id: z.string().uuid('Invalid inspection_id'),
    target_posts: z.array(z.string().uuid('Invalid checkpost_id')).min(1, 'At least one target post is required'),
    expires_at: z.string().datetime({ offset: true }),
  })
  .strict();

const createMessageSchema = z
  .object({
    kind: z.literal('message'),
    message_text: z.string().trim().min(1, 'message_text is required').max(1000, 'message_text is too long'),
    target_posts: z.array(z.string().uuid('Invalid checkpost_id')).min(1, 'At least one target post is required'),
  })
  .strict();

const createAlertOrMessageSchema = z.discriminatedUnion('kind', [createLookoutSchema, createMessageSchema]);

const patchAlertSchema = z
  .object({
    kind: z.enum(['alert', 'message']).optional(),
    checkpost_id: z.string().uuid('Invalid checkpost_id').optional(),
    seen: z.literal(true).optional(),
    resolved: z.literal(true).optional(),
    resolution_note: z.string().trim().min(1, 'resolution_note cannot be empty').max(1000).optional(),
  })
  .strict();

async function getActivePostIds(user_id: string, now: Date): Promise<string[]> {
  const assignments = await db.assignments.findMany({
    where: { user_id, shift_end: { gte: now } },
    select: { checkpost_id: true },
  });
  return Array.from(new Set(assignments.map((a) => a.checkpost_id)));
}

function pickOwnSeenAt(
  targets: Array<{ checkpost_id: string | null; user_id: string | null; seen_at: Date | null }>,
  userId: string,
  myPostSet: Set<string>
): string | null {
  const mine = targets.filter(
    (t) => t.user_id === userId || (t.checkpost_id !== null && myPostSet.has(t.checkpost_id))
  );
  const seenDates = mine
    .map((t) => t.seen_at)
    .filter((d): d is Date => d !== null)
    .sort((a, b) => b.getTime() - a.getTime());
  return seenDates[0] ? seenDates[0].toISOString() : null;
}

function formatAlert(
  a: {
    alert_id: string;
    alert_type: 'lookout' | 'inactive';
    vehicle_no: string | null;
    reason: string | null;
    checkpost_id: string | null;
    created_at: Date;
    expires_at: Date | null;
    resolved_at: Date | null;
    resolution_note: string | null;
    targets: Array<{ checkpost_id: string | null; user_id: string | null; seen_at: Date | null }>;
  },
  isAdmin: boolean,
  userId: string,
  myPostSet: Set<string>
) {
  const target_posts = Array.from(
    new Set(a.targets.map((t) => t.checkpost_id).filter((id): id is string => id !== null))
  );
  return {
    alert_id: a.alert_id,
    alert_type: a.alert_type,
    vehicle_no: a.vehicle_no,
    reason: a.reason,
    checkpost_id: a.checkpost_id,
    created_at: a.created_at.toISOString(),
    expires_at: a.expires_at ? a.expires_at.toISOString() : null,
    resolved_at: a.resolved_at ? a.resolved_at.toISOString() : null,
    resolution_note: a.resolution_note,
    target_posts,
    seen_at: pickOwnSeenAt(a.targets, userId, myPostSet),
    ...(isAdmin
      ? {
          targets: a.targets.map((t) => ({
            checkpost_id: t.checkpost_id,
            user_id: t.user_id,
            seen_at: t.seen_at ? t.seen_at.toISOString() : null,
          })),
        }
      : {}),
  };
}

function formatMessage(
  m: {
    message_id: string;
    message_text: string;
    created_at: Date;
    targets: Array<{ checkpost_id: string; seen_at: Date | null }>;
  },
  isAdmin: boolean,
  myPostSet: Set<string>
) {
  const target_posts = m.targets.map((t) => t.checkpost_id);
  const seenDates = m.targets
    .filter((t) => myPostSet.has(t.checkpost_id))
    .map((t) => t.seen_at)
    .filter((d): d is Date => d !== null)
    .sort((a, b) => b.getTime() - a.getTime());

  return {
    message_id: m.message_id,
    message_text: m.message_text,
    created_at: m.created_at.toISOString(),
    target_posts,
    seen_at: seenDates[0] ? seenDates[0].toISOString() : null,
    ...(isAdmin
      ? {
          targets: m.targets.map((t) => ({
            checkpost_id: t.checkpost_id,
            user_id: null,
            seen_at: t.seen_at ? t.seen_at.toISOString() : null,
          })),
        }
      : {}),
  };
}

router.get('/', allow('admin', 'field', 'checking'), async (req, res, next) => {
  try {
    const kind = kindQuerySchema.parse(req.query.kind);
    const isAdmin = req.user!.role === 'admin';
    const userId = req.user!.user_id;
    const now = new Date();
    const myPostIds = isAdmin ? [] : await getActivePostIds(userId, now);
    const myPostSet = new Set(myPostIds);

    if (kind === 'message') {
      if (!isAdmin && myPostIds.length === 0) {
        res.json([]);
        return;
      }
      const messages = await db.messages.findMany({
        where: isAdmin ? undefined : { targets: { some: { checkpost_id: { in: myPostIds } } } },
        include: { targets: true },
        orderBy: { created_at: 'desc' },
      });
      res.json(messages.map((m) => formatMessage(m, isAdmin, myPostSet)));
      return;
    }

    const alerts = await db.alerts.findMany({
      where: isAdmin
        ? undefined
        : {
            targets: {
              some: {
                OR: [
                  { user_id: userId },
                  ...(myPostIds.length > 0 ? [{ checkpost_id: { in: myPostIds } }] : []),
                ],
              },
            },
          },
      include: { targets: true },
      orderBy: { created_at: 'desc' },
    });

    res.json(alerts.map((a) => formatAlert(a, isAdmin, userId, myPostSet)));
  } catch (err) {
    next(err);
  }
});

router.post('/', allow('admin'), async (req, res, next) => {
  try {
    const body = createAlertOrMessageSchema.parse(req.body);
    const uniqueTargetPosts = Array.from(new Set(body.target_posts));

    const validPosts = await db.checkposts.findMany({
      where: { checkpost_id: { in: uniqueTargetPosts } },
      select: { checkpost_id: true },
    });
    if (validPosts.length !== uniqueTargetPosts.length) {
      throw new HttpError(400, 'VALIDATION', 'One or more target_posts do not exist', ['target_posts']);
    }

    if (body.kind === 'message') {
      const created = await db.messages.create({
        data: {
          message_text: body.message_text,
          created_by: req.user!.user_id,
          targets: {
            create: uniqueTargetPosts.map((checkpost_id) => ({ checkpost_id })),
          },
        },
        include: { targets: true },
      });

      await audit(req.user!.user_id, req.user!.role, 'message_created', 'messages', created.message_id, {
        target_posts: uniqueTargetPosts,
      });

      res.status(201).json(formatMessage(created, true, new Set()));
      return;
    }

    const expiresAt = new Date(body.expires_at);
    if (Number.isNaN(expiresAt.getTime()) || expiresAt <= new Date()) {
      throw new HttpError(400, 'VALIDATION', 'expires_at must be in the future', ['expires_at']);
    }

    const inspection = await db.inspections.findUnique({
      where: { inspection_id: body.inspection_id },
      include: { cases: { orderBy: { case_no: 'desc' }, take: 1 } },
    });
    if (!inspection) {
      throw new HttpError(404, 'NOT_FOUND', 'Inspection not found');
    }

    const vehicle_no = inspection.vehicle_no;
    const reason = inspection.cases[0]?.reason ?? null;

    const created = await db.alerts.create({
      data: {
        alert_type: 'lookout',
        inspection_id: inspection.inspection_id,
        checkpost_id: inspection.checkpost_id,
        vehicle_no,
        reason,
        created_by: req.user!.user_id,
        expires_at: expiresAt,
        targets: {
          create: uniqueTargetPosts.map((checkpost_id) => ({ checkpost_id })),
        },
      },
      include: { targets: true },
    });

    await audit(req.user!.user_id, req.user!.role, 'lookout_created', 'alerts', created.alert_id, {
      inspection_id: inspection.inspection_id,
      vehicle_no,
      reason,
      target_posts: uniqueTargetPosts,
      expires_at: expiresAt.toISOString(),
    });

    emitLookout(
      {
        alert_id: created.alert_id,
        vehicle_no,
        reason,
        expires_at: expiresAt,
      },
      uniqueTargetPosts
    );

    res.status(201).json(formatAlert(created, true, req.user!.user_id, new Set()));
  } catch (err) {
    next(err);
  }
});

router.patch('/:alert_id', allow('admin', 'field', 'checking'), async (req, res, next) => {
  try {
    const id = z.string().uuid('Invalid alert_id').parse(req.params.alert_id);
    const body = patchAlertSchema.parse(req.body);
    if (!body.seen && !body.resolved && body.resolution_note === undefined) {
      throw new HttpError(
        400,
        'VALIDATION',
        'Provide at least one of seen, resolved, or resolution_note',
        ['seen', 'resolved', 'resolution_note']
      );
    }

    const kind = body.kind ?? 'alert';
    const isAdmin = req.user!.role === 'admin';
    const userId = req.user!.user_id;
    const now = new Date();
    const myPostIds = isAdmin ? [] : await getActivePostIds(userId, now);
    const myPostSet = new Set(myPostIds);

    if (kind === 'message') {
      if (body.resolved || body.resolution_note !== undefined) {
        throw new HttpError(400, 'VALIDATION', 'Messages can only be marked as seen', [
          'resolved',
          'resolution_note',
        ]);
      }

      const msg = await db.messages.findUnique({
        where: { message_id: id },
        include: { targets: true },
      });
      if (!msg) {
        throw new HttpError(404, 'NOT_FOUND', 'Message not found');
      }

      if (body.checkpost_id) {
        if (!isAdmin && !myPostSet.has(body.checkpost_id)) {
          throw new HttpError(403, 'FORBIDDEN', 'You are not assigned to this checkpost');
        }
        const target = msg.targets.find((t) => t.checkpost_id === body.checkpost_id);
        if (!target) {
          throw new HttpError(403, 'FORBIDDEN', 'Checkpost is not a target of this message');
        }
        await db.message_targets.updateMany({
          where: { message_id: id, checkpost_id: body.checkpost_id, seen_at: null },
          data: { seen_at: now },
        });
      } else {
        if (isAdmin) {
          throw new HttpError(400, 'VALIDATION', 'checkpost_id is required when marking a message target seen', [
            'checkpost_id',
          ]);
        }
        const matchingIds = msg.targets
          .filter((t) => myPostSet.has(t.checkpost_id))
          .map((t) => t.checkpost_id);
        if (matchingIds.length === 0) {
          throw new HttpError(403, 'FORBIDDEN', 'You are not a target of this message');
        }
        await db.message_targets.updateMany({
          where: { message_id: id, checkpost_id: { in: matchingIds }, seen_at: null },
          data: { seen_at: now },
        });
      }

      await audit(userId, req.user!.role, 'message_seen', 'messages', id, {
        checkpost_id: body.checkpost_id ?? null,
      });

      const updated = await db.messages.findUniqueOrThrow({
        where: { message_id: id },
        include: { targets: true },
      });
      res.json(formatMessage(updated, isAdmin, myPostSet));
      return;
    }

    const alert = await db.alerts.findUnique({
      where: { alert_id: id },
      include: { targets: true },
    });
    if (!alert) {
      throw new HttpError(404, 'NOT_FOUND', 'Alert not found');
    }

    const alertUpdateData: { resolved_at?: Date; resolution_note?: string } = {};
    if (body.resolved || body.resolution_note !== undefined) {
      if (req.user!.role === 'field') {
        throw new HttpError(403, 'FORBIDDEN', 'Only checking officers or admin can resolve alerts');
      }
      if (alert.alert_type !== 'inactive') {
        throw new HttpError(400, 'VALIDATION', 'Only inactive alerts can be resolved or annotated');
      }
      if (!isAdmin) {
        const isTargeted = alert.targets.some(
          (t) => t.user_id === userId || (t.checkpost_id !== null && myPostSet.has(t.checkpost_id))
        );
        const isAssignedToPost = alert.checkpost_id !== null && myPostSet.has(alert.checkpost_id);
        if (!isTargeted && !isAssignedToPost) {
          throw new HttpError(403, 'FORBIDDEN', 'You are not authorised to update this alert');
        }
      }

      if (body.resolved && !alert.resolved_at) {
        alertUpdateData.resolved_at = now;
      }
      if (body.resolution_note !== undefined) {
        alertUpdateData.resolution_note = body.resolution_note;
      }
    }

    let seenTargetIds: string[] = [];
    if (body.seen) {
      if (body.checkpost_id) {
        if (!isAdmin && !myPostSet.has(body.checkpost_id)) {
          throw new HttpError(403, 'FORBIDDEN', 'You are not assigned to this checkpost');
        }
        seenTargetIds = alert.targets
          .filter((t) => t.checkpost_id === body.checkpost_id)
          .map((t) => t.target_id);
        if (seenTargetIds.length === 0) {
          throw new HttpError(403, 'FORBIDDEN', 'Checkpost is not a target of this alert');
        }
      } else {
        if (isAdmin) {
          seenTargetIds = alert.targets
            .filter((t) => t.user_id === userId)
            .map((t) => t.target_id);
          if (seenTargetIds.length === 0) {
            throw new HttpError(400, 'VALIDATION', 'checkpost_id is required when marking an alert target seen', [
              'checkpost_id',
            ]);
          }
        } else {
          seenTargetIds = alert.targets
            .filter(
              (t) => t.user_id === userId || (t.checkpost_id !== null && myPostSet.has(t.checkpost_id))
            )
            .map((t) => t.target_id);
          if (seenTargetIds.length === 0) {
            throw new HttpError(403, 'FORBIDDEN', 'You are not a target of this alert');
          }
        }
      }
    }

    if (Object.keys(alertUpdateData).length > 0) {
      await db.alerts.update({
        where: { alert_id: id },
        data: alertUpdateData,
      });
    }

    if (seenTargetIds.length > 0) {
      await db.alert_targets.updateMany({
        where: { target_id: { in: seenTargetIds }, seen_at: null },
        data: { seen_at: now },
      });
    }

    await audit(userId, req.user!.role, 'alert_updated', 'alerts', id, {
      alert_type: alert.alert_type,
      seen: Boolean(body.seen),
      resolved: Boolean(body.resolved),
      has_note: body.resolution_note !== undefined,
      checkpost_id: body.checkpost_id ?? null,
    });

    const updated = await db.alerts.findUniqueOrThrow({
      where: { alert_id: id },
      include: { targets: true },
    });
    res.json(formatAlert(updated, isAdmin, userId, myPostSet));
  } catch (err) {
    next(err);
  }
});

export default router;
