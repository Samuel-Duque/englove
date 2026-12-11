import { FillBlankConfig, GameAnswers, GamePublicConfig } from '@upward-english/shared';
import { isCurrentOfflineIdentity, openOfflineDb, type OfflineIdentity } from '../../../../../lib/offline-queue';

export function formatClock(seconds: number): string {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0');
  return minutes + ':' + (seconds % 60).toString().padStart(2, '0');
}

export function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export function getNumberProp(obj: unknown, prop: string): number | undefined {
  if (obj !== null && typeof obj === 'object') {
    const val = Reflect.get(obj, prop);
    if (typeof val === 'number') return val;
  }
  return undefined;
}

export function getStringRecord(val: unknown): Record<string, string> {
  if (!isRecord(val)) return {};
  const res: Record<string, string> = {};
  for (const [k, v] of Object.entries(val)) {
    if (typeof v === 'string') {
      res[k] = v;
    }
  }
  return res;
}

export function isGamePublicConfig(config: unknown): config is GamePublicConfig {
  if (!isRecord(config)) return false;
  return 'mechanic' in config && 'settings' in config;
}

export function isGameAnswers(val: unknown): val is GameAnswers {
  return isRecord(val);
}

export function isFillBlankConfigLike(config: unknown): config is FillBlankConfig {
  if (!isRecord(config)) return false;
  return 'items' in config && Array.isArray(config.items);
}

export function getSupportedMimeType(): string {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return 'audio/webm';
  const types = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  return types.find((t) => MediaRecorder.isTypeSupported(t)) || '';
}

export async function loadLocalRecordingFromIdb(
  id: string,
  identity: OfflineIdentity,
): Promise<{ blob: Blob; durationMs: number; mediaId: string | null } | null> {
  if (!isCurrentOfflineIdentity(identity)) return null;
  try {
    const db = await openOfflineDb();
    if (!isCurrentOfflineIdentity(identity) || !db.objectStoreNames.contains('pendingUploads')) {
      db.close();
      return null;
    }
    return new Promise<{ blob: Blob; durationMs: number; mediaId: string | null } | null>(
      (resolve) => {
        const tx = db.transaction('pendingUploads', 'readonly');
        const getReq = tx.objectStore('pendingUploads').get(id);
        getReq.onsuccess = () => {
          db.close();
          const rec = getReq.result;
          if (rec && rec.blob instanceof Blob) {
            if (rec.userId !== identity.userId || !isCurrentOfflineIdentity(identity)) {
              resolve(null);
            } else {
              resolve({
                blob: rec.blob,
                durationMs:
                  typeof rec.durationMs === 'number' && rec.durationMs > 0 ? rec.durationMs : 0,
                mediaId: typeof rec.mediaId === 'string' ? rec.mediaId : null,
              });
            }
          } else {
            resolve(null);
          }
        };
        getReq.onerror = () => {
          db.close();
          resolve(null);
        };
      },
    );
  } catch {
    return null;
  }
}

export async function clearLocalRecordingFromIdb(
  id: string,
  identity: OfflineIdentity,
): Promise<void> {
  if (!isCurrentOfflineIdentity(identity)) return;
  try {
    const db = await openOfflineDb();
    if (!isCurrentOfflineIdentity(identity) || !db.objectStoreNames.contains('pendingUploads')) {
      db.close();
      return;
    }
    return new Promise<void>((resolve) => {
      const tx = db.transaction('pendingUploads', 'readwrite');
      const store = tx.objectStore('pendingUploads');
      const request = store.get(id);
      request.onsuccess = () => {
        if (isCurrentOfflineIdentity(identity) && request.result?.userId === identity.userId) {
          store.delete(id);
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore
  }
}
