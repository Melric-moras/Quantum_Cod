import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db';
import { allow } from '../middleware/auth';
import { HttpError } from '../middleware/error';
import { audit } from '../services/audit';

// Mounted at /api/users in app.ts
const router = Router();

const userSelect = {
  user_id: true,
  full_name: true,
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
    role: z.enum(['admin', 'field', 'checking']),
    login_id: z.string().trim().min(1, 'login_id is required'),
    password: z.string().min(8, 'password must be at least 8 characters'),
    badge_no: z.string().trim().optional(),
    rank: z.string().trim().optional(),
    phone: z.string().trim().optional(),
    station_name: z.string().trim().optional(),
  })
  .strict();

const patchUserSchema = z
  .object({
    full_name: z.string().trim().min(1, 'full_name cannot be empty').optional(),
    badge_no: z.string().trim().optional(),
    rank: z.string().trim().optional(),
    phone: z.string().trim().optional(),
    station_name: z.string().trim().optional(),
    role: z.enum(['admin', 'field', 'checking']).optional(),
    password: z.string().min(8, 'password must be at least 8 characters').optional(),
    is_active: z.boolean().optional(),
  })
  .strict();

router.get('/', allow('admin'), async (_req, res, next) => {
  try {
    const users = await db.users.findMany({
      select: userSelect,
      orderBy: [{ is_active: 'desc' }, { full_name: 'asc' }],
    });
    res.json(users);
  } catch (err) {
    next(err);
  }
});

router.post('/', allow('admin'), async (req, res, next) => {
  try {
    const body = createUserSchema.parse(req.body);
    const existing = await db.users.findUnique({ where: { login_id: body.login_id } });
    if (existing) {
      throw new HttpError(409, 'CONFLICT', 'login_id already exists', ['login_id']);
    }

    const password_hash = await bcrypt.hash(body.password, 10);
    const user = await db.users.create({
      data: {
        full_name: body.full_name,
        role: body.role,
        login_id: body.login_id,
        password_hash,
        badge_no: body.badge_no || null,
        rank: body.rank || null,
        phone: body.phone || null,
        station_name: body.station_name || null,
      },
      select: userSelect,
    });

    await audit(req.user!.user_id, req.user!.role, 'user_created', 'users', user.user_id, {
      login_id: user.login_id,
      role: user.role,
    });

    res.status(201).json(user);
  } catch (err) {
    next(err);
  }
});

router.patch('/:user_id', allow('admin'), async (req, res, next) => {
  try {
    const user_id = z.string().uuid('Invalid user_id').parse(req.params.user_id);
    const body = patchUserSchema.parse(req.body);

    const existing = await db.users.findUnique({ where: { user_id } });
    if (!existing) {
      throw new HttpError(404, 'NOT_FOUND', 'User not found');
    }

    const data: Record<string, unknown> = {};
    if (body.full_name !== undefined) data.full_name = body.full_name;
    if (body.badge_no !== undefined) data.badge_no = body.badge_no || null;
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

    await audit(req.user!.user_id, req.user!.role, 'user_updated', 'users', updated.user_id, {
      fields: Object.keys(data).filter((k) => k !== 'password_hash'),
      ...(body.is_active !== undefined ? { is_active: body.is_active } : {}),
    });

    res.json(updated);
  } catch (err) {
    next(err);
  }
});

export default router;
