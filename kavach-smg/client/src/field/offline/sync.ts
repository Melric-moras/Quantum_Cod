import { ApiError, api } from '../../shared/api';
import {
  getQueuedInspections,
  removeQueuedInspection,
  resetFailedItemToPending,
  updateQueuedInspection,
  type QueuedInspection,
} from './queue';

const SYNC_INTERVAL_MS = 30_000;

export interface SyncStatus {
  syncing: boolean;
  authRequired: boolean;
  message: string | null;
}

let isSyncing = false;
let currentStatus: SyncStatus = {
  syncing: false,
  authRequired: false,
  message: null,
};
const statusListeners = new Set<(status: SyncStatus) => void>();

function setStatus(next: SyncStatus) {
  currentStatus = next;
  for (const listener of statusListeners) {
    listener(currentStatus);
  }
}

export function getSyncStatus(): SyncStatus {
  return currentStatus;
}

export function subscribeSyncStatus(listener: (status: SyncStatus) => void): () => void {
  statusListeners.add(listener);
  listener(currentStatus);
  return () => {
    statusListeners.delete(listener);
  };
}

function buildEvidenceFormData(
  blob: Blob,
  fields: QueuedInspection['photo_fields'],
  fallbackCheckpostId: string
): FormData {
  const formData = new FormData();
  const mime = blob.type === 'image/png' ? 'png' : 'jpg';
  formData.append('photo', blob, `evidence.${mime}`);

  formData.append('checkpost_id', fields?.checkpost_id ?? fallbackCheckpostId);
  if (fields?.latitude !== undefined) {
    formData.append('latitude', String(fields.latitude));
  }
  if (fields?.longitude !== undefined) {
    formData.append('longitude', String(fields.longitude));
  }
  if (fields?.captured_at) {
    formData.append('captured_at', fields.captured_at);
  }
  return formData;
}

export async function syncOfflineQueue(
  userId: string,
  options?: { includeFailed?: boolean }
): Promise<void> {
  if (!userId || isSyncing) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;

  isSyncing = true;
  setStatus({ syncing: true, authRequired: false, message: null });

  let syncedCount = 0;
  let failedCount = 0;

  try {
    const allItems = await getQueuedInspections(userId);
    const targets = options?.includeFailed
      ? allItems
      : allItems.filter((item) => item.status === 'pending');

    for (const rawItem of targets) {
      let item: QueuedInspection = rawItem;
      if (options?.includeFailed && item.status === 'failed') {
        item = { ...item, status: 'pending', error: undefined };
        await updateQueuedInspection(item);
      }

      try {
        // Step 1: Upload primary photo once and persist photo_id before POST /api/inspections
        if (item.photo && !item.photo_id) {
          const formData = buildEvidenceFormData(
            item.photo,
            item.photo_fields,
            item.body.checkpost_id
          );
          const uploaded = await api.post<{ photo_id: string }>('/api/evidence', formData);
          item = {
            ...item,
            photo_id: uploaded.photo_id,
            body: {
              ...item.body,
              photo_id: uploaded.photo_id,
            },
          };
          await updateQueuedInspection(item);
        }

        // Step 1b: Upload any queued additional evidence photos once and persist IDs
        let extraPhotoIds = item.body.extra_photo_ids ? [...item.body.extra_photo_ids] : [];
        if (item.extra_photos && item.extra_photos.length > 0) {
          const updatedExtras = [...item.extra_photos];
          for (let i = 0; i < updatedExtras.length; i += 1) {
            const extra = updatedExtras[i];
            if (!extra.photo_id) {
              const formData = buildEvidenceFormData(
                extra.photo,
                extra.photo_fields,
                item.body.checkpost_id
              );
              const uploaded = await api.post<{ photo_id: string }>('/api/evidence', formData);
              updatedExtras[i] = { ...extra, photo_id: uploaded.photo_id };
              if (!extraPhotoIds.includes(uploaded.photo_id)) {
                extraPhotoIds.push(uploaded.photo_id);
              }
              item = {
                ...item,
                extra_photos: [...updatedExtras],
                body: {
                  ...item.body,
                  extra_photo_ids: extraPhotoIds,
                },
              };
              await updateQueuedInspection(item);
            } else if (!extraPhotoIds.includes(extra.photo_id)) {
              extraPhotoIds.push(extra.photo_id);
            }
          }
        }

        // Step 2: Submit idempotent inspection record
        const payload = {
          ...item.body,
          ...(item.photo_id ? { photo_id: item.photo_id } : {}),
          ...(extraPhotoIds.length > 0 ? { extra_photo_ids: extraPhotoIds } : {}),
        };
        await api.post('/api/inspections', payload);

        // On 200/201, remove from 'checkmitra' queue
        await removeQueuedInspection(item.client_ref);
        syncedCount += 1;
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.status === 401) {
            // Keep queue intact and prompt officer to log in again
            setStatus({
              syncing: false,
              authRequired: true,
              message: 'Session expired. Please log in again — your offline queue is intact.',
            });
            return;
          }
          if (err.status === 400 || err.status === 403) {
            await updateQueuedInspection({
              ...item,
              status: 'failed',
              error: err.message,
            });
            failedCount += 1;
            continue;
          }
          // 5xx: keep pending for retry
          continue;
        }
        // Network error: keep pending for retry
        break;
      }
    }

    const message =
      failedCount > 0
        ? `Sync finished: ${syncedCount} synced, ${failedCount} failed (review in My Records).`
        : syncedCount > 0
          ? `Synced ${syncedCount} offline record${syncedCount === 1 ? '' : 's'}.`
          : null;
    setStatus({ syncing: false, authRequired: false, message });
  } finally {
    isSyncing = false;
    if (currentStatus.syncing) {
      setStatus({ ...currentStatus, syncing: false });
    }
  }
}

export async function retryFailedItem(userId: string, clientRef: string): Promise<void> {
  if (!userId || !clientRef) return;
  await resetFailedItemToPending(clientRef, userId);
  await syncOfflineQueue(userId);
}

export function startOfflineSyncLoop(userId: string): () => void {
  if (!userId) return () => {};

  const trigger = () => {
    void syncOfflineQueue(userId);
  };

  // Sync on app start
  trigger();

  // Sync on reconnect
  window.addEventListener('online', trigger);

  // Sync every 30 s
  const intervalId = window.setInterval(trigger, SYNC_INTERVAL_MS);

  return () => {
    window.removeEventListener('online', trigger);
    window.clearInterval(intervalId);
  };
}
