import type { Server as HttpServer } from 'node:http';
import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';
import { db } from '../db';
import { env } from '../env';

export let io: Server | null = null;

export function initSocket(httpServer: HttpServer) {
  io = new Server(httpServer, {
    cors: {
      origin: env.CLIENT_ORIGIN,
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const token = typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : '';
      if (!token) {
        next(new Error('Unauthorized'));
        return;
      }
      const decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] }) as { user_id: string };
      const user = await db.users.findUnique({ where: { user_id: decoded.user_id } });
      if (!user?.is_active) {
        next(new Error('Unauthorized'));
        return;
      }
      socket.data.user = { user_id: user.user_id, role: user.role };
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  io.on('connection', async (socket) => {
    const user = socket.data.user as { user_id: string; role: string } | undefined;
    if (!user) return;

    await socket.join(`user:${user.user_id}`);
    if (user.role === 'admin') {
      await socket.join('admin');
    }

    const now = new Date();
    const assignments = await db.assignments.findMany({
      where: { user_id: user.user_id, shift_end: { gte: now } },
      select: { checkpost_id: true },
    });
    for (const a of assignments) {
      await socket.join(`checkpost:${a.checkpost_id}`);
    }
  });

  return io;
}

export function emitSeizureNew(payload: {
  case_no: number;
  inspection_id: string;
  checkpost_id: string;
  vehicle_no: string;
  reason: string;
  result: string;
  inspected_at: Date | string;
}) {
  io?.to('admin').emit('seizure:new', {
    ...payload,
    inspected_at: payload.inspected_at instanceof Date ? payload.inspected_at.toISOString() : payload.inspected_at,
  });
}

export async function emitInactive(
  post: { checkpost_id: string; checkpost_name: string; last_update_at: Date | string },
  alert: { alert_id: string }
) {
  if (!io) return;
  const payload = {
    alert_id: alert.alert_id,
    checkpost_id: post.checkpost_id,
    checkpost_name: post.checkpost_name,
    last_update_at: post.last_update_at instanceof Date ? post.last_update_at.toISOString() : post.last_update_at,
  };
  let chain = io.to('admin');
  const checkingUsers = await db.assignments.findMany({
    distinct: ['user_id'],
    where: {
      checkpost_id: post.checkpost_id,
      user: { role: 'checking', is_active: true },
      shift_end: { gte: new Date() },
    },
    select: { user_id: true },
  });
  for (const u of checkingUsers) {
    chain = chain.to(`user:${u.user_id}`);
  }
  chain.emit('checkpost:inactive', payload);
}

export async function emitActive(post: { checkpost_id: string; last_update_at: Date | string }) {
  if (!io) return;
  const payload = {
    checkpost_id: post.checkpost_id,
    last_update_at: post.last_update_at instanceof Date ? post.last_update_at.toISOString() : post.last_update_at,
  };
  let chain = io.to('admin').to(`checkpost:${post.checkpost_id}`);
  const checkingUsers = await db.assignments.findMany({
    distinct: ['user_id'],
    where: {
      checkpost_id: post.checkpost_id,
      user: { role: 'checking', is_active: true },
      shift_end: { gte: new Date() },
    },
    select: { user_id: true },
  });
  for (const u of checkingUsers) {
    chain = chain.to(`user:${u.user_id}`);
  }
  chain.emit('checkpost:active', payload);
}

export function emitLookout(
  payload: { alert_id: string; vehicle_no: string; reason: string | null; expires_at: Date | string },
  targetPosts: string[]
) {
  if (!io) return;
  let chain = io.to('admin');
  for (const postId of targetPosts) {
    chain = chain.to(`checkpost:${postId}`);
  }
  chain.emit('alert:lookout', {
    ...payload,
    expires_at: payload.expires_at instanceof Date ? payload.expires_at.toISOString() : payload.expires_at,
  });
}

export function emitVisitVerified(payload: {
  visit_id: string;
  checkpost_id: string;
  visit_at: Date | string;
  distance_meters: number;
}) {
  io?.to('admin')
    .to(`checkpost:${payload.checkpost_id}`)
    .emit('visit:verified', {
      ...payload,
      visit_at: payload.visit_at instanceof Date ? payload.visit_at.toISOString() : payload.visit_at,
    });
}
