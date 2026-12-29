import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { db } from '../db';
import { env } from '../env';
import type { Role } from '../shared/types';

declare global {
  namespace Express {
    interface Request {
      user?: {
        user_id: string;
        role: Role;
      };
    }
  }
}

export const allow = (...roles: Role[]): RequestHandler => async (req, res, next) => {
  try {
    const header = req.headers.authorization ?? '';
    if (!header.startsWith('Bearer ')) {
      res.sendStatus(401);
      return;
    }
    const token = header.slice(7);
    const decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] }) as { user_id: string };
    const user = await db.users.findUnique({ where: { user_id: decoded.user_id } });
    if (!user?.is_active) {
      res.sendStatus(401);
      return;
    }
    if (!roles.includes(user.role)) {
      res.sendStatus(403);
      return;
    }
    req.user = { user_id: user.user_id, role: user.role };
    next();
  } catch {
    res.sendStatus(401);
  }
};
