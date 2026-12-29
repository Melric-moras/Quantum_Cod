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
    login_id: z.string().trim().min(1, 'login_id is required'),
    password: z.string().min(1, 'password is required'),
  })
  .strict();

router.post('/login', async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);
    const user = await db.users.findUnique({ where: { login_id: body.login_id } });
    if (!user || !user.is_active) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid login credentials');
    }

    const passwordOk = await bcrypt.compare(body.password, user.password_hash);
    if (!passwordOk) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid login credentials');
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
