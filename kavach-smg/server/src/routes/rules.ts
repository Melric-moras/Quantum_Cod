import type { Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db';
import { allow } from '../middleware/auth';
import { HttpError } from '../middleware/error';
import { audit } from '../services/audit';
import type { CustomRule } from '../shared/types';

// Mounted at /api/rules in app.ts
const router = Router();

const customRuleSchema = z
  .object({
    id: z.string().trim().min(1, 'Rule id is required').max(128),
    category: z.enum(['prohibited_goods', 'item_limit', 'general_rule']),
    title: z.string().trim().min(1, 'Rule title is required').max(160),
    max_limit: z.string().trim().max(120).optional(),
    description: z.string().trim().max(1000).default(''),
    active: z.boolean(),
  })
  .strict();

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
    custom_rules: z.array(customRuleSchema).max(100, 'At most 100 custom rules allowed').optional(),
  })
  .strict();

function normaliseCustomRules(raw: unknown): CustomRule[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomRule[] = [];
  for (const item of raw) {
    const parsed = customRuleSchema.safeParse(item);
    if (parsed.success) {
      out.push(parsed.data);
    }
  }
  return out;
}

function formatRules(r: {
  rule_id: number;
  cash_limit: { toString(): string } | number;
  goods_limit: { toString(): string } | number;
  photo_required: boolean;
  inactive_minutes: number;
  custom_rules: unknown;
  changed_by: string | null;
  changed_at: Date;
}) {
  return {
    rule_id: r.rule_id,
    cash_limit: Number(r.cash_limit),
    goods_limit: Number(r.goods_limit),
    photo_required: r.photo_required,
    inactive_minutes: r.inactive_minutes,
    custom_rules: normaliseCustomRules(r.custom_rules),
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
      custom_rules?: Prisma.InputJsonValue;
    } = {};

    if (body.cash_limit !== undefined) updates.cash_limit = body.cash_limit;
    if (body.goods_limit !== undefined) updates.goods_limit = body.goods_limit;
    if (body.photo_required !== undefined) updates.photo_required = body.photo_required;
    if (body.inactive_minutes !== undefined) updates.inactive_minutes = body.inactive_minutes;
    if (body.custom_rules !== undefined) {
      updates.custom_rules = body.custom_rules.map((r) => ({
        id: r.id,
        category: r.category,
        title: r.title,
        ...(r.max_limit ? { max_limit: r.max_limit } : {}),
        description: r.description,
        active: r.active,
      })) as Prisma.InputJsonValue;
    }

    const changedFields = Object.keys(updates);
    if (changedFields.length === 0) {
      throw new HttpError(400, 'VALIDATION', 'Provide at least one rule field to update', [
        'cash_limit',
        'goods_limit',
        'photo_required',
        'inactive_minutes',
        'custom_rules',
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

    const formatted = formatRules(updated);

    await audit(req.user!.user_id, req.user!.role, 'rules_updated', 'rules', '1', {
      fields: changedFields,
      cash_limit: formatted.cash_limit,
      goods_limit: formatted.goods_limit,
      photo_required: formatted.photo_required,
      inactive_minutes: formatted.inactive_minutes,
      custom_rules_count: formatted.custom_rules.length,
    });

    res.json(formatted);
  } catch (err) {
    next(err);
  }
});

export default router;
