import { db } from '../db';
import { HttpError } from './error';

const MAX_OFFLINE_AGE_MS = 24 * 60 * 60 * 1000;

export async function requireDuty(user_id: string, checkpost_id: string, at?: Date) {
  const nowMs = Date.now();
  const target = at ?? new Date(nowMs);

  if (Number.isNaN(target.getTime())) {
    throw new HttpError(400, 'VALIDATION', 'Invalid device_time', ['device_time']);
  }
  if (at) {
    if (target.getTime() > nowMs) {
      throw new HttpError(400, 'VALIDATION', 'device_time cannot be in the future', ['device_time']);
    }
    if (nowMs - target.getTime() > MAX_OFFLINE_AGE_MS) {
      throw new HttpError(400, 'VALIDATION', 'device_time cannot be older than 24 hours', ['device_time']);
    }
  }

  const assignment = await db.assignments.findFirst({
    where: {
      user_id,
      checkpost_id,
      is_active: true,
      shift_start: { lte: target },
      shift_end: { gte: target },
      checkin_at: { not: null },
    },
  });
  if (!assignment) {
    throw new HttpError(403, 'NOT_ON_DUTY', 'Officer is not checked in for an active shift at this checkpost');
  }
  return assignment;
}
