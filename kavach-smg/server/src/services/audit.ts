import type { Prisma } from '@prisma/client';
import { db } from '../db';

export async function audit(
  actor_user_id: string | null,
  actor_role: string,
  action_type: string,
  entity_table: string,
  entity_id: string,
  metadata_json: Prisma.InputJsonValue = {}
) {
  return db.audit_logs.create({
    data: {
      actor_user_id,
      actor_role,
      action_type,
      entity_table,
      entity_id,
      metadata_json,
    },
  });
}
