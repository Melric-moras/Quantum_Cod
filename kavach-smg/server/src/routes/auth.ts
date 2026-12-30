import bcrypt from 'bcryptjs';
import { Router, type RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { db } from '../db';
import { env } from '../env';
import { HttpError } from '../middleware/error';

// Mounted at /api in app.ts (POST /api/auth/login and alias POST /api/login)
const router = Router();

const loginSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('Enter a valid official email address'),
    password: z.string().min(1, 'password is required'),
  })
  .strict();

const handleLogin: RequestHandler = async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);

    const user = await db.users.findFirst({
      where: {
        email: { equals: body.email, mode: 'insensitive' },
      },
    });

    if (!user) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const passwordOk = await bcrypt.compare(body.password, user.password_hash);
    if (!passwordOk) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    if (!user.is_active) {
      throw new HttpError(
        403,
        'ACCOUNT_DEACTIVATED',
        'Account is deactivated. Contact District Command Admin.'
      );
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
        email: user.email,
        role: user.role,
        login_id: user.login_id,
      },
    });
  } catch (err) {
    next(err);
  }
};

router.post('/auth/login', handleLogin);
router.post('/login', handleLogin);

export default router;
