export interface PendingEventRecord {
  id?: number;
  userId: string;
  attemptId: string;
  clientEventId: string;
  eventType: "answered" | "completed";
  payload: Record<string, unknown>;
  attemptToken: string;
  createdAt: number; // Local FIFO only, NEVER sent to API (Decision 37)
}

export interface PendingUploadRecord {
  // Un borrador del grabador no se sube en paralelo al envío directo; Entregar lo encola.
  isDraft?: boolean;
  attemptId: string;
  userId: string;
  blob: Blob;
  mimeType: string;
  durationMs: number;
  mediaId: string | null; // Reused if already uploaded to R2 (RF-13)
  attemptToken?: string;
  createdAt: number;
}

export interface OfflineStatus {
  isOffline: boolean;
  pendingCount: number;
  isFlushing: boolean;
  lastSyncedAt: number | null;
  justFlushed: boolean;
}

export const DB_NAME = "upward_english_offline";
export const DB_VERSION = 2;
export const EVENTS_STORE = "pendingEvents";
export const UPLOADS_STORE = "pendingUploads";

function createStoresIfMissing(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains(EVENTS_STORE)) {
    const eventStore = db.createObjectStore(EVENTS_STORE, {
      keyPath: "id",
      autoIncrement: true,
    });
    eventStore.createIndex("attemptId", "attemptId", { unique: false });
    eventStore.createIndex("userId", "userId", { unique: false });
  }
  if (!db.objectStoreNames.contains(UPLOADS_STORE)) {
    const uploadStore = db.createObjectStore(UPLOADS_STORE, {
      keyPath: "attemptId",
    });
    uploadStore.createIndex("userId", "userId", { unique: false });
  }
}

export function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      return reject(new Error("IndexedDB not supported"));
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      createStoresIfMissing(request.result);
    };
    request.onsuccess = () => {
      const db = request.result;
      if (
        !db.objectStoreNames.contains(EVENTS_STORE) ||
        !db.objectStoreNames.contains(UPLOADS_STORE)
      ) {
        // Self-heal: database was created without stores. Delete and recreate at DB_VERSION to avoid VersionError drift (ISSUE-04)
        db.close();
        const delReq = window.indexedDB.deleteDatabase(DB_NAME);
        delReq.onsuccess = () => {
          openOfflineDb().then(resolve, reject);
        };
        delReq.onerror = () => reject(delReq.error);
        delReq.onblocked = () => reject(new Error("IndexedDB delete blocked"));
        return;
      }
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("IndexedDB blocked"));
  });
}

export async function readAllOfflineStores(): Promise<{
  events: PendingEventRecord[];
  uploads: PendingUploadRecord[];
} | null> {
  const db = await openOfflineDb();
  const existingStores = [EVENTS_STORE, UPLOADS_STORE].filter((s) =>
    db.objectStoreNames.contains(s),
  );
  if (existingStores.length === 0) {
    db.close();
    return null;
  }

  const tx = db.transaction(existingStores, "readonly");
  let eventsReq: IDBRequest<PendingEventRecord[]> | undefined;
  let uploadsReq: IDBRequest<PendingUploadRecord[]> | undefined;

  if (existingStores.includes(EVENTS_STORE)) {
    eventsReq = tx.objectStore(EVENTS_STORE).getAll();
  }
  if (existingStores.includes(UPLOADS_STORE)) {
    uploadsReq = tx.objectStore(UPLOADS_STORE).getAll();
  }

  return new Promise((resolve, reject) => {
    tx.oncomplete = () => {
      db.close();
      resolve({
        events: eventsReq?.result || [],
        uploads: uploadsReq?.result || [],
      });
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function deleteEventRecordsBatch(batch: PendingEventRecord[]): Promise<void> {
  const delDb = await openOfflineDb();
  if (!delDb.objectStoreNames.contains(EVENTS_STORE)) {
    delDb.close();
    return;
  }
  const delTx = delDb.transaction(EVENTS_STORE, "readwrite");
  const delStore = delTx.objectStore(EVENTS_STORE);
  for (const ev of batch) {
    if (ev.id !== undefined) delStore.delete(ev.id);
  }
  await new Promise<void>((resDel) => {
    delTx.oncomplete = () => {
      delDb.close();
      resDel();
    };
    delTx.onerror = () => {
      delDb.close();
      resDel();
    };
  });
}

export async function saveUploadMediaIdInDb(
  attemptUpload: PendingUploadRecord,
  mediaId: string,
): Promise<void> {
  const updateDb = await openOfflineDb();
  const updateTx = updateDb.transaction(UPLOADS_STORE, "readwrite");
  updateTx.objectStore(UPLOADS_STORE).put({
    ...attemptUpload,
    mediaId,
  });
  await new Promise<void>((resUp) => {
    updateTx.oncomplete = () => {
      updateDb.close();
      resUp();
    };
    updateTx.onerror = () => {
      updateDb.close();
      resUp();
    };
  });
}

export async function purgeOtherUsersFromDb(
  currentUserId: string,
  isCurrent: () => boolean,
): Promise<void> {
  const db = await openOfflineDb();
  if (!isCurrent()) {
    db.close();
    return;
  }
  const existingStores = [EVENTS_STORE, UPLOADS_STORE].filter((s) =>
    db.objectStoreNames.contains(s),
  );
  if (existingStores.length === 0) {
    db.close();
    return;
  }
  try {
    const tx = db.transaction(existingStores, "readwrite");

    if (existingStores.includes(EVENTS_STORE)) {
      const eventsStore = tx.objectStore(EVENTS_STORE);
      const eventsReq = eventsStore.getAll();
      eventsReq.onsuccess = () => {
        if (!isCurrent()) return;
        const events: PendingEventRecord[] = eventsReq.result || [];
        for (const ev of events) {
          if ((!ev.userId || ev.userId !== currentUserId) && ev.id !== undefined) {
            eventsStore.delete(ev.id);
          }
        }
      };
    }

    if (existingStores.includes(UPLOADS_STORE)) {
      const uploadsStore = tx.objectStore(UPLOADS_STORE);
      const uploadsReq = uploadsStore.getAll();
      uploadsReq.onsuccess = () => {
        if (!isCurrent()) return;
        const uploads: PendingUploadRecord[] = uploadsReq.result || [];
        for (const up of uploads) {
          if (!up.userId || up.userId !== currentUserId) {
            uploadsStore.delete(up.attemptId);
          }
        }
      };
    }

    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error("OFFLINE_PURGE_ABORTED"));
    });
  } finally {
    db.close();
  }
}

export async function clearAllOfflineStoresFromDb(): Promise<void> {
  const db = await openOfflineDb();
  const existingStores = [EVENTS_STORE, UPLOADS_STORE].filter((s) =>
    db.objectStoreNames.contains(s),
  );
  if (existingStores.length === 0) {
    db.close();
    return;
  }
  const tx = db.transaction(existingStores, "readwrite");
  for (const store of existingStores) {
    tx.objectStore(store).clear();
  }
  await new Promise<void>((resolve) => {
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      resolve();
    };
  });
}

export async function purgeAttemptFromDb(attemptId: string): Promise<void> {
  const db = await openOfflineDb();
  const existingStores = [EVENTS_STORE, UPLOADS_STORE].filter((s) =>
    db.objectStoreNames.contains(s),
  );
  if (existingStores.length === 0) {
    db.close();
    return;
  }
  const tx = db.transaction(existingStores, "readwrite");

  if (existingStores.includes(EVENTS_STORE)) {
    const eventStore = tx.objectStore(EVENTS_STORE);
    const eventReq = eventStore.getAll();
    eventReq.onsuccess = () => {
      const events: PendingEventRecord[] = eventReq.result || [];
      for (const ev of events) {
        if (ev.attemptId === attemptId && ev.id !== undefined) {
          eventStore.delete(ev.id);
        }
      }
    };
  }

  if (existingStores.includes(UPLOADS_STORE)) {
    tx.objectStore(UPLOADS_STORE).delete(attemptId);
  }

  await new Promise<void>((resolve) => {
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      resolve();
    };
  });
}

export async function discardAudioBlobFromDb(attemptId: string): Promise<void> {
  const db = await openOfflineDb();
  if (!db.objectStoreNames.contains(UPLOADS_STORE)) {
    db.close();
    return;
  }
  const tx = db.transaction(UPLOADS_STORE, "readwrite");
  tx.objectStore(UPLOADS_STORE).delete(attemptId);
  await new Promise<void>((resolve) => {
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      resolve();
    };
  });
}
