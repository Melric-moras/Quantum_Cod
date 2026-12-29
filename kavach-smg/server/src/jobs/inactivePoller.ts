import { db } from '../db';
import { env } from '../env';
import { audit } from '../services/audit';
import { emitInactive } from '../services/socket';

let busy = false;
let pollerTimer: NodeJS.Timeout | null = null;

async function pollInactiveCheckposts() {
  if (busy) return;
  busy = true;
  try {
    const { inactive_minutes } = await db.rules.findUniqueOrThrow({ where: { rule_id: 1 } });
    const cutoff = new Date(Date.now() - inactive_minutes * 60000);
    const stale = await db.checkposts.findMany({
      where: { status: 'active', last_update_at: { lt: cutoff } },
    });
    for (const p of stale) {
      const alert = await db.$transaction(async (tx) => {
        const { count } = await tx.checkposts.updateMany({
          where: { checkpost_id: p.checkpost_id, status: 'active', last_update_at: { lt: cutoff } },
          data: { status: 'inactive' },
        });
        if (!count) return null;
        const open = await tx.alerts.findFirst({
          where: { checkpost_id: p.checkpost_id, alert_type: 'inactive', resolved_at: null },
        });
        if (open) return null;
        const users = await tx.assignments.findMany({
          distinct: ['user_id'],
          where: {
            checkpost_id: p.checkpost_id,
            user: { role: 'checking', is_active: true },
            shift_end: { gte: new Date() },
          },
          select: { user_id: true },
        });
        return tx.alerts.create({
          data: {
            alert_type: 'inactive',
            checkpost_id: p.checkpost_id,
            targets: { create: users.map((u) => ({ user_id: u.user_id })) },
          },
        });
      });
      if (alert) {
        await emitInactive(p, alert);
        await audit(null, 'system', 'checkpost_inactive', 'checkposts', p.checkpost_id, {});
      }
    }
  } catch (e) {
    console.error('poller failed', (e as Error).message);
  } finally {
    busy = false;
  }
}

export function startInactivePoller(): void {
  if (pollerTimer) return;
  const intervalMs =
    (Number.isFinite(env.POLL_SECONDS) && env.POLL_SECONDS > 0 ? env.POLL_SECONDS : 15) * 1000;
  pollerTimer = setInterval(() => {
    void pollInactiveCheckposts();
  }, intervalMs);
}
