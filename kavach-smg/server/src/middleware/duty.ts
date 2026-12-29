import { db } from '../db';
import { HttpError } from './error';

export async function requireDuty(user_id: string, checkpost_id: string, at: Date = new Date()) {
  const assignment = await db.assignments.findFirst({
    where: {
      user_id,
      checkpost_id,
      shift_start: { lte: at },
      shift_end: { gte: at },
      checkin_at: { not: null },
    },
  });
  if (!assignment) {
    throw new HttpError(403, 'NOT_ON_DUTY', 'Officer is not checked in for an active shift at this checkpost');
  }
  return assignment;
}
