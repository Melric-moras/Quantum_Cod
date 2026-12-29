import bcrypt from 'bcryptjs';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { db } from '../db';
import { env } from '../env';
import { HttpError } from '../middleware/error';

// Mounted at /api in app.ts (POST /api/login)
const router = Router();

const loginSchema = z
  .object({
    full_name: z.string().trim().min(1, 'full_name is required'),
    badge_no: z.string().trim().min(1).optional(),
    login_id: z.string().trim().min(1).optional(),
    password: z.string().min(1, 'password is required'),
  })
  .strict()
  .refine((d) => Boolean(d.badge_no || d.login_id), {
    message: 'badge_no is required',
    path: ['badge_no'],
  });

router.post('/login', async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);
    const rawId = (body.badge_no ?? body.login_id ?? '').trim();
    const compactId = rawId.replace(/\s+/g, '');

    const user = await db.users.findFirst({
      where: {
        is_active: true,
        OR: [
          { badge_no: { equals: rawId, mode: 'insensitive' } },
          { badge_no: { equals: compactId, mode: 'insensitive' } },
          { login_id: { equals: rawId, mode: 'insensitive' } },
          { login_id: { equals: compactId, mode: 'insensitive' } },
        ],
      },
    });

    if (!user || !user.is_active) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid credentials');
    }

    if (user.full_name.trim().toLowerCase() !== body.full_name.trim().toLowerCase()) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid credentials');
    }

    const passwordOk = await bcrypt.compare(body.password, user.password_hash);
    if (!passwordOk) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid credentials');
    }

    const token = jwt.sign({ user_id: user.user_id }, env.JWT_SECRET, {
      algorithm: 'HS256',
      expiresIn: '12h',
    });

    res.json({
      token,
      user: {
        user_id: user.user_id,
        full_name: user.full_name,
        role: user.role,
        login_id: user.login_id,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
