import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db';
import { allow } from '../middleware/auth';
import { HttpError } from '../middleware/error';
import { audit } from '../services/audit';

// Mounted at /api/users in app.ts
const router = Router();

// Excludes ambiguous characters: 0, O, 1, I, l
const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

function generateSixCharPassword(): string {
  const maxValid = 256 - (256 % PASSWORD_ALPHABET.length);
  let out = '';
  while (out.length < 6) {
    const bytes = randomBytes(12);
    for (const b of bytes) {
      if (b < maxValid) {
        out += PASSWORD_ALPHABET[b % PASSWORD_ALPHABET.length];
        if (out.length === 6) break;
      }
    }
  }
  return out;
}

function normaliseBadge(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

const userSelect = {
  user_id: true,
  full_name: true,
  email: true,
  badge_no: true,
  rank: true,
  role: true,
  phone: true,
  login_id: true,
  station_name: true,
  is_active: true,
} as const;

const createUserSchema = z
  .object({
    full_name: z.string().trim().min(1, 'full_name is required'),
    email: z.string().trim().toLowerCase().email('valid email is required').optional(),
    badge_no: z.string().trim().min(1, 'badge_no is required'),
    role: z.enum(['admin', 'field', 'checking']),
    rank: z.string().trim().min(1, 'rank is required'),
    phone: z.string().trim().optional(),
    station_name: z.string().trim().optional(),
  })
  .strict();

const patchUserSchema = z
  .object({
    full_name: z.string().trim().min(1, 'full_name cannot be empty').optional(),
    email: z.string().trim().toLowerCase().email('valid email is required').optional(),
    badge_no: z.string().trim().min(1, 'badge_no cannot be empty').optional(),
    rank: z.string().trim().optional(),
    phone: z.string().trim().optional(),
    station_name: z.string().trim().optional(),
    role: z.enum(['admin', 'field', 'checking']).optional(),
    password: z.string().min(6, 'password must be at least 6 characters').optional(),
    is_active: z.boolean().optional(),
  })
  .strict();

const patchStatusSchema = z
  .object({
    is_active: z.boolean(),
  })
  .strict();

router.get('/', allow('admin'), async (_req, res, next) => {
  try {
    const users = await db.users.findMany({
      select: userSelect,
      orderBy: [{ is_active: 'desc' }, { role: 'asc' }, { full_name: 'asc' }],
    });
    res.json(users);
  } catch (err) {
    next(err);
  }
});

router.post('/', allow('admin'), async (req, res, next) => {
  try {
    const body = createUserSchema.parse(req.body);
    const normalisedBadge = normaliseBadge(body.badge_no);
    if (!normalisedBadge) {
      throw new HttpError(400, 'VALIDATION', 'badge_no is required', ['badge_no']);
    }

    const existing = await db.users.findFirst({
      where: {
        OR: [
          { login_id: { equals: normalisedBadge, mode: 'insensitive' } },
          { badge_no: { equals: normalisedBadge, mode: 'insensitive' } },
          ...(body.email ? [{ email: { equals: body.email, mode: 'insensitive' as const } }] : []),
        ],
      },
      select: { user_id: true },
    });
    if (existing) {
      throw new HttpError(
        409,
        'CONFLICT',
        'An official with this badge number or email already exists',
        ['badge_no']
      );
    }

    const generated_password = generateSixCharPassword();
    const password_hash = await bcrypt.hash(generated_password, 10);

    const user = await db.users.create({
      data: {
        full_name: body.full_name,
        email: body.email ?? null,
        role: body.role,
        login_id: normalisedBadge,
        badge_no: normalisedBadge,
        rank: body.rank,
        password_hash,
        phone: body.phone || null,
        station_name: body.station_name || null,
      },
      select: userSelect,
    });

    await audit(req.user!.user_id, req.user!.role, 'user_created', 'users', user.user_id, {
      email: user.email,
      badge_no: user.badge_no,
      rank: user.rank,
      role: user.role,
    });

    res.status(201).json({
      ...user,
      generated_password,
    });
  } catch (err) {
    next(err);
  }
});

// Dedicated Admin Activate / Deactivate endpoint
router.patch('/:user_id/status', allow('admin'), async (req, res, next) => {
  try {
    const user_id = z.string().uuid('Invalid user_id').parse(req.params.user_id);
    const body = patchStatusSchema.parse(req.body);

    if (user_id === req.user!.user_id && body.is_active === false) {
      throw new HttpError(
        400,
        'SELF_DEACTIVATION',
        'You cannot deactivate your own currently logged-in admin account.'
      );
    }

    const existing = await db.users.findUnique({ where: { user_id } });
    if (!existing) {
      throw new HttpError(404, 'NOT_FOUND', 'Official not found');
    }

    const updated = await db.users.update({
      where: { user_id },
      data: { is_active: body.is_active },
      select: userSelect,
    });

    await audit(
      req.user!.user_id,
      req.user!.role,
      body.is_active ? 'user_activated' : 'user_deactivated',
      'users',
      updated.user_id,
      {
        email: updated.email,
        badge_no: updated.badge_no,
        role: updated.role,
        previous_is_active: existing.is_active,
        is_active: updated.is_active,
      }
    );

    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.patch('/:user_id', allow('admin'), async (req, res, next) => {
  try {
    const user_id = z.string().uuid('Invalid user_id').parse(req.params.user_id);
    const body = patchUserSchema.parse(req.body);

    if (user_id === req.user!.user_id && body.is_active === false) {
      throw new HttpError(
        400,
        'SELF_DEACTIVATION',
        'You cannot deactivate your own currently logged-in admin account.'
      );
    }

    const existing = await db.users.findUnique({ where: { user_id } });
    if (!existing) {
      throw new HttpError(404, 'NOT_FOUND', 'User not found');
    }

    const data: Record<string, unknown> = {};
    if (body.full_name !== undefined) data.full_name = body.full_name;
    if (body.email !== undefined) data.email = body.email;
    if (body.badge_no !== undefined) data.badge_no = normaliseBadge(body.badge_no);
    if (body.rank !== undefined) data.rank = body.rank || null;
    if (body.phone !== undefined) data.phone = body.phone || null;
    if (body.station_name !== undefined) data.station_name = body.station_name || null;
    if (body.role !== undefined) data.role = body.role;
    if (body.is_active !== undefined) data.is_active = body.is_active;
    if (body.password !== undefined) {
      data.password_hash = await bcrypt.hash(body.password, 10);
    }

    const updated = await db.users.update({
      where: { user_id },
      data,
      select: userSelect,
    });

    const actionType =
      body.is_active !== undefined && Object.keys(data).length === 1
        ? body.is_active
          ? 'user_activated'
          : 'user_deactivated'
        : 'user_updated';

    await audit(req.user!.user_id, req.user!.role, actionType, 'users', updated.user_id, {
      fields: Object.keys(data).filter((k) => k !== 'password_hash'),
      ...(body.is_active !== undefined ? { is_active: body.is_active } : {}),
    });

    res.json(updated);
  } catch (err) {
    next(err);
  }
});

export default router;
