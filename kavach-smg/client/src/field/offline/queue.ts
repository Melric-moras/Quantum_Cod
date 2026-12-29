import type { EvidenceFields, InspectionBody } from '@shared/types';

export interface QueuedInspection {
  client_ref: string;
  user_id: string;
  body: InspectionBody;
  photo?: Blob;
  photo_fields?: EvidenceFields;
  photo_id?: string;
  status: 'pending' | 'failed';
  error?: string;
}

export async function getQueuedInspections(_userId: string): Promise<QueuedInspection[]> {
  return [];
}

export async function enqueueInspection(_item: QueuedInspection): Promise<void> {
  // Member 3 implements idb database 'kavach', store 'queue' in Stage 3
}
