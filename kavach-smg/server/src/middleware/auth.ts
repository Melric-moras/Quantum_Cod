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
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      return;
    }
    const token = header.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      return;
    }
    const decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] }) as { user_id?: unknown };
    if (typeof decoded?.user_id !== 'string') {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Invalid token' } });
      return;
    }
    const user = await db.users.findUnique({ where: { user_id: decoded.user_id } });
    if (!user) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'User not found' } });
      return;
    }
    if (!user.is_active) {
      res.status(403).json({
        error: {
          code: 'ACCOUNT_DEACTIVATED',
          message: 'Account is deactivated. Contact District Command Admin.',
        },
      });
      return;
    }
    if (!roles.includes(user.role)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role permissions' } });
      return;
    }
    req.user = { user_id: user.user_id, role: user.role };
    next();
  } catch {
    res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Invalid or expired token' } });
  }
};
