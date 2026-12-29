import { db } from '../db';
import { emitActive } from './socket';

export async function touch(checkpost_id: string) {
  const now = new Date();
  const post = await db.checkposts.findUniqueOrThrow({ where: { checkpost_id } });
  if (post.status === 'closed') return post;
  const updated = await db.checkposts.update({
    where: { checkpost_id },
    data: { status: 'active', last_update_at: now },
  });
  await db.alerts.updateMany({
    where: { checkpost_id, alert_type: 'inactive', resolved_at: null },
    data: { resolved_at: now },
  });
  if (post.status === 'inactive') {
    await emitActive(updated);
  }
  return updated;
}
