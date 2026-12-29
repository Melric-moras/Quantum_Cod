import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db';
import { allow } from '../middleware/auth';
import { HttpError } from '../middleware/error';
import { audit } from '../services/audit';

// Mounted at /api/rules in app.ts
const router = Router();

const patchRulesSchema = z
  .object({
    cash_limit: z.number().finite().min(0, 'cash_limit must be >= 0').optional(),
    goods_limit: z.number().finite().min(0, 'goods_limit must be >= 0').optional(),
    photo_required: z.boolean().optional(),
    inactive_minutes: z
      .number()
      .int('inactive_minutes must be an integer')
      .min(1, 'inactive_minutes must be between 1 and 240')
      .max(240, 'inactive_minutes must be between 1 and 240')
      .optional(),
  })
  .strict();

function formatRules(r: {
  rule_id: number;
  cash_limit: { toString(): string } | number;
  goods_limit: { toString(): string } | number;
  photo_required: boolean;
  inactive_minutes: number;
  changed_by: string | null;
  changed_at: Date;
}) {
  return {
    rule_id: r.rule_id,
    cash_limit: Number(r.cash_limit),
    goods_limit: Number(r.goods_limit),
    photo_required: r.photo_required,
    inactive_minutes: r.inactive_minutes,
    changed_by: r.changed_by,
    changed_at: r.changed_at.toISOString(),
  };
}

router.get('/', allow('admin', 'field', 'checking'), async (_req, res, next) => {
  try {
    const rule = await db.rules.findUnique({ where: { rule_id: 1 } });
    if (!rule) {
      throw new HttpError(404, 'NOT_FOUND', 'Rules configuration not found');
    }
    res.json(formatRules(rule));
  } catch (err) {
    next(err);
  }
});

router.patch('/', allow('admin'), async (req, res, next) => {
  try {
    const body = patchRulesSchema.parse(req.body);
    const updates: {
      cash_limit?: number;
      goods_limit?: number;
      photo_required?: boolean;
      inactive_minutes?: number;
    } = {};

    if (body.cash_limit !== undefined) updates.cash_limit = body.cash_limit;
    if (body.goods_limit !== undefined) updates.goods_limit = body.goods_limit;
    if (body.photo_required !== undefined) updates.photo_required = body.photo_required;
    if (body.inactive_minutes !== undefined) updates.inactive_minutes = body.inactive_minutes;

    const changedFields = Object.keys(updates);
    if (changedFields.length === 0) {
      throw new HttpError(400, 'VALIDATION', 'Provide at least one rule field to update', [
        'cash_limit',
        'goods_limit',
        'photo_required',
        'inactive_minutes',
      ]);
    }

    const updated = await db.rules.update({
      where: { rule_id: 1 },
      data: {
        ...updates,
        changed_by: req.user!.user_id,
        changed_at: new Date(),
      },
    });

    await audit(req.user!.user_id, req.user!.role, 'rules_updated', 'rules', '1', {
      fields: changedFields,
      cash_limit: Number(updated.cash_limit),
      goods_limit: Number(updated.goods_limit),
      photo_required: updated.photo_required,
      inactive_minutes: updated.inactive_minutes,
    });

    res.json(formatRules(updated));
  } catch (err) {
    next(err);
  }
});

export default router;
