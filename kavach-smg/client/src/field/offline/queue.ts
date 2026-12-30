import type { EvidenceFields, InspectionBody } from '@shared/types';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

const DB_NAME = 'checkmitra';
const DB_VERSION = 1;
const STORE_NAME = 'queue';

export interface QueuedExtraPhoto {
  photo: Blob;
  photo_fields: EvidenceFields;
  photo_id?: string;
}

export interface QueuedInspection {
  client_ref: string;
  user_id: string;
  body: InspectionBody;
  photo?: Blob;
  photo_fields?: EvidenceFields;
  photo_id?: string;
  extra_photos?: QueuedExtraPhoto[];
  status: 'pending' | 'failed';
  error?: string;
}

interface CheckMitraDb extends DBSchema {
  queue: {
    key: string;
    value: QueuedInspection;
  };
}

let dbPromise: Promise<IDBPDatabase<CheckMitraDb>> | null = null;
const listeners = new Set<() => void>();

function getDb(): Promise<IDBPDatabase<CheckMitraDb>> {
  if (!dbPromise) {
    dbPromise = openDB<CheckMitraDb>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'client_ref' });
        }
      },
    });
  }
  return dbPromise;
}

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeQueueChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function getQueuedInspections(userId: string): Promise<QueuedInspection[]> {
  if (!userId) return [];
  const db = await getDb();
  const all = await db.getAll(STORE_NAME);
  return all.filter((item) => item.user_id === userId);
}

export async function enqueueInspection(item: QueuedInspection): Promise<void> {
  const db = await getDb();
  await db.put(STORE_NAME, item);
  notify();
}

export async function updateQueuedInspection(item: QueuedInspection): Promise<void> {
  const db = await getDb();
  await db.put(STORE_NAME, item);
  notify();
}

export async function removeQueuedInspection(clientRef: string): Promise<void> {
  const db = await getDb();
  await db.delete(STORE_NAME, clientRef);
  notify();
}

export async function resetFailedItemToPending(clientRef: string, userId: string): Promise<void> {
  const db = await getDb();
  const existing = await db.get(STORE_NAME, clientRef);
  if (!existing || existing.user_id !== userId) return;
  await db.put(STORE_NAME, {
    ...existing,
    status: 'pending',
    error: undefined,
  });
  notify();
}
