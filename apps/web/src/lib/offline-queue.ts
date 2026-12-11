/**
 * Upward English Offline Queue & Sync Service (SPEC-09 ENG-111, RF-5, RF-10 to RF-18)
 *
 * Implements persistent queue in IndexedDB (pendingEvents, pendingUploads),
 * automatic flush with single-tab concurrency lock, exponential backoff,
 * mediaId reuse, response handling (RF-15), and user queue isolation (RF-5).
 */

import { uploadAudioBlob } from "./audio-upload";
import { ApiError } from "./api";
import { isLogoutPending } from "./auth-session";
import {
  EVENTS_STORE,
  OfflineStatus,
  PendingEventRecord,
  PendingUploadRecord,
  UPLOADS_STORE,
  clearAllOfflineStoresFromDb,
  deleteEventRecordsBatch,
  discardAudioBlobFromDb,
  openOfflineDb,
  purgeAttemptFromDb,
  purgeOtherUsersFromDb,
  readAllOfflineStores,
  saveUploadMediaIdInDb,
} from "./offline-queue-db";

export type { PendingEventRecord, PendingUploadRecord, OfflineStatus };
export { openOfflineDb };

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

let isQueuePausedDueToAuth = false;
let isFlushingInternal = false;
let currentRetryTimeout: NodeJS.Timeout | null = null;
let flushDebounceTimer: NodeJS.Timeout | null = null;
let retryAttempt = 0; // 0 -> 10s, 1 -> 30s, 2 -> 60s, then 60s
let lastSyncedAt: number | null = null;
let justFlushed = false;
let justFlushedTimer: NodeJS.Timeout | null = null;
let hasBeenOffline = false;
export interface OfflineIdentity {
  readonly userId: string;
  readonly generation: number;
}

let activeIdentity: OfflineIdentity | null = null;
let pendingIdentity: { userId: string; ready: Promise<void> } | null = null;
let identityGeneration = 0;
let flushAbortController: AbortController | null = null;

export function getOfflineIdentity(): OfflineIdentity | null {
  return isLogoutPending() ? null : activeIdentity;
}

export function getOfflineUserId(): string | null {
  return getOfflineIdentity()?.userId ?? null;
}

export function isCurrentOfflineIdentity(identity: OfflineIdentity | null): identity is OfflineIdentity {
  const active = getOfflineIdentity();
  return identity !== null && identity.userId === active?.userId && identity.generation === active.generation;
}

export function suspendOfflineQueue(): void {
  flushAbortController?.abort();
  identityGeneration++;
  activeIdentity = null;
  pendingIdentity = null;
  isQueuePausedDueToAuth = true;
  resetBackoff();
  if (flushDebounceTimer) clearTimeout(flushDebounceTimer);
  flushDebounceTimer = null;
}

function hasActiveIdentity(userId: string): boolean {
  return Boolean(userId && userId === getOfflineUserId());
}

const statusListeners = new Set<(status: OfflineStatus) => void>();

function notifyStatus() {
  getPendingCount(getOfflineUserId() ?? "")
    .then((count) => {
      const isOffline = typeof navigator !== "undefined" ? !navigator.onLine : false;
      const status: OfflineStatus = {
        isOffline,
        pendingCount: count,
        isFlushing: isFlushingInternal,
        lastSyncedAt,
        justFlushed,
      };
      for (const listener of statusListeners) {
        try {
          listener(status);
        } catch {
          // Ignore subscriber error
        }
      }
    })
    .catch(() => {});
}

export function subscribeOfflineStatus(listener: (status: OfflineStatus) => void): () => void {
  statusListeners.add(listener);
  notifyStatus();
  return () => {
    statusListeners.delete(listener);
  };
}

/** Enqueues an answered event. Local `createdAt` never travels to the API (Decision 37). */
export async function enqueueEvent(
  record: Omit<PendingEventRecord, "id" | "createdAt">,
): Promise<number> {
  if (!hasActiveIdentity(record.userId)) throw new Error("OFFLINE_IDENTITY_REQUIRED");
  const generation = identityGeneration;
  const db = await openOfflineDb();
  if (generation !== identityGeneration || !hasActiveIdentity(record.userId)) {
    db.close();
    throw new Error("OFFLINE_IDENTITY_REQUIRED");
  }
  let id: number;
  try {
    const tx = db.transaction(EVENTS_STORE, "readwrite");
    const item: PendingEventRecord = { ...record, createdAt: Date.now() };
    const request = tx.objectStore(EVENTS_STORE).add(item);
    id = await new Promise<number>((resolve, reject) => {
      tx.oncomplete = () => resolve(Number(request.result));
      tx.onabort = () => reject(tx.error ?? new Error("OFFLINE_EVENT_NOT_COMMITTED"));
    });
  } finally {
    db.close();
  }
  notifyStatus();
  scheduleDebouncedFlush(250, record.userId);
  return id;
}

/** Enqueues an audio recording for background upload. */
export async function enqueueUpload(
  record: Omit<PendingUploadRecord, "createdAt">,
): Promise<void> {
  if (!hasActiveIdentity(record.userId)) throw new Error("OFFLINE_IDENTITY_REQUIRED");
  const generation = identityGeneration;
  const db = await openOfflineDb();
  if (generation !== identityGeneration || !hasActiveIdentity(record.userId)) {
    db.close();
    throw new Error("OFFLINE_IDENTITY_REQUIRED");
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(UPLOADS_STORE, "readwrite");
    const store = tx.objectStore(UPLOADS_STORE);
    const item: PendingUploadRecord = { ...record, createdAt: Date.now() };
    store.put(item);
    tx.oncomplete = () => {
      db.close();
      notifyStatus();
      void triggerFlush(record.userId);
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

/** Recupera la última respuesta pendiente por ítem para el usuario y el intento activos. */
export async function getPendingAttemptAnswers(
  userId: string,
  attemptId: string,
): Promise<Record<string, unknown>> {
  if (!hasActiveIdentity(userId)) return {};
  const generation = identityGeneration;
  try {
    const db = await openOfflineDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(EVENTS_STORE, "readonly");
      const request = tx.objectStore(EVENTS_STORE).getAll();
      let answers: Record<string, unknown> = {};
      request.onsuccess = () => {
        const events: PendingEventRecord[] = request.result || [];
        for (const event of events) {
          if (event.userId !== userId || event.attemptId !== attemptId || event.eventType !== "answered") {
            continue;
          }
          const itemId = event.payload.itemId;
          if (typeof itemId === "string" && itemId.length > 0 && "answer" in event.payload) {
            answers[itemId] = event.payload.answer;
          }
        }
      };
      tx.oncomplete = () => {
        db.close();
        if (generation !== identityGeneration || !hasActiveIdentity(userId)) answers = {};
        resolve(answers);
      };
      tx.onerror = () => {
        db.close();
        resolve({});
      };
    });
  } catch {
    return {};
  }
}

export async function getPendingCount(userId: string): Promise<number> {
  if (!hasActiveIdentity(userId)) return 0;
  const generation = identityGeneration;
  try {
    const stores = await readAllOfflineStores();
    if (!stores || generation !== identityGeneration || !hasActiveIdentity(userId)) {
      return 0;
    }
    const userEvents = stores.events.filter((e) => e.userId === userId);
    const userUploads = stores.uploads.filter((u) => u.userId === userId);
    const completedAttemptIds = new Set(
      userEvents.filter((e) => e.eventType === "completed").map((e) => e.attemptId),
    );
    const syncableUploads = userUploads.filter(
      (u) => !u.isDraft || completedAttemptIds.has(u.attemptId),
    );
    return userEvents.length + syncableUploads.length;
  } catch {
    return 0;
  }
}

export async function hasPendingWork(userId: string): Promise<boolean> {
  return (await getPendingCount(userId)) > 0;
}

export async function purgeOtherUsersEntries(currentUserId: string): Promise<void> {
  if (!currentUserId || isLogoutPending()) return;
  if (activeIdentity?.userId === currentUserId) return;
  if (pendingIdentity?.userId === currentUserId) return pendingIdentity.ready;

  const generation = ++identityGeneration;
  const isCurrent = () => generation === identityGeneration && !isLogoutPending();
  flushAbortController?.abort();
  activeIdentity = null;
  const purge = typeof window !== "undefined" && window.indexedDB
    ? purgeOtherUsersFromDb(currentUserId, isCurrent)
    : Promise.resolve();
  const ready = purge
    .then(() => {
      if (!isCurrent()) return;
      activeIdentity = { userId: currentUserId, generation };
      isQueuePausedDueToAuth = false;
      notifyStatus();
    })
    .catch(() => {
      // Una purga fallida deja la cola inaccesible hasta que se valide de nuevo la sesión.
    })
    .finally(() => {
      if (generation === identityGeneration) pendingIdentity = null;
    });
  pendingIdentity = { userId: currentUserId, ready };
  return ready;
}

export async function clearOfflineQueue(): Promise<void> {
  suspendOfflineQueue();
  if (flushDebounceTimer) {
    clearTimeout(flushDebounceTimer);
    flushDebounceTimer = null;
  }
  try {
    await clearAllOfflineStoresFromDb();
    notifyStatus();
  } catch {
    // Ignore error
  }
}

async function purgeAttemptFromQueue(attemptId: string): Promise<void> {
  try {
    await purgeAttemptFromDb(attemptId);
    notifyStatus();
  } catch {
    // Ignore
  }
}

async function discardAudioBlob(attemptId: string): Promise<void> {
  try {
    await discardAudioBlobFromDb(attemptId);
    notifyStatus();
  } catch {
    // Ignore
  }
}

function scheduleBackoffRetry() {
  hasBeenOffline = true;
  if (currentRetryTimeout) {
    clearTimeout(currentRetryTimeout);
    currentRetryTimeout = null;
  }
  const delays = [10000, 30000, 60000];
  const delay = retryAttempt < delays.length ? delays[retryAttempt] : 60000;
  retryAttempt++;

  currentRetryTimeout = setTimeout(() => {
    void triggerFlush(getOfflineUserId() ?? "");
  }, delay);
}

export function resumeOfflineQueueAfterAuth(): void {
  if (!getOfflineUserId()) return;
  isQueuePausedDueToAuth = false;
  resetBackoff();
  void triggerFlush(getOfflineUserId() ?? "");
}

function resetBackoff() {
  retryAttempt = 0;
  if (currentRetryTimeout) {
    clearTimeout(currentRetryTimeout);
    currentRetryTimeout = null;
  }
}

export function scheduleDebouncedFlush(delayMs = 250, activeUserId: string): void {
  if (!hasActiveIdentity(activeUserId)) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  if (flushDebounceTimer) clearTimeout(flushDebounceTimer);
  flushDebounceTimer = setTimeout(() => {
    flushDebounceTimer = null;
    void triggerFlush(activeUserId);
  }, delayMs);
}

export async function triggerFlush(activeUserId: string): Promise<void> {
  if (!hasActiveIdentity(activeUserId)) return;
  if (flushDebounceTimer) {
    clearTimeout(flushDebounceTimer);
    flushDebounceTimer = null;
  }
  if (typeof window === "undefined") return;
  if (isQueuePausedDueToAuth) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    notifyStatus();
    return;
  }

  if (typeof navigator !== "undefined" && "locks" in navigator && navigator.locks.request) {
    try {
      await navigator.locks.request(
        "upward_english_offline_flush",
        { ifAvailable: true },
        async (lock) => {
          if (!lock) return;
          await executeFlush(activeUserId);
        },
      );
      return;
    } catch {
      // Fallback to internal mutex
    }
  }

  await executeFlush(activeUserId);
}

async function fetchWithSharedRefresh(
  url: string,
  token: string,
  bodyPayload: string,
  signal: AbortSignal,
  isCurrent: () => boolean,
): Promise<Response> {
  const buildInit = (): RequestInit => ({
    signal,
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-attempt-token": token,
      Origin: (typeof window !== "undefined" && window.location?.origin) || "http://localhost:3000",
    },
    credentials: "include",
    body: bodyPayload,
  });

  let res = await fetch(url, buildInit());
  if (!isCurrent()) return res;

  if (!res.ok && res.status === 401) {
    try {
      const { requestSharedRefresh } = await import("./auth-session");
      const refreshed = await requestSharedRefresh();
      if (refreshed && isCurrent()) {
        res = await fetch(url, buildInit());
      }
    } catch {
      // Ignore refresh error
    }
  }
  return res;
}

export async function executeFlush(activeUserId: string): Promise<void> {
  if (!hasActiveIdentity(activeUserId) || isQueuePausedDueToAuth) return;
  const generation = identityGeneration;
  const isCurrent = () => generation === identityGeneration && hasActiveIdentity(activeUserId);
  if (isFlushingInternal) return;
  const controller = new AbortController();
  flushAbortController = controller;
  isFlushingInternal = true;
  notifyStatus();

  try {
    const stores = await readAllOfflineStores();
    if (!stores) {
      isFlushingInternal = false;
      notifyStatus();
      return;
    }

    if (!isCurrent()) return;
    const events = stores.events.filter((e) => e.userId === activeUserId);
    const uploads = stores.uploads.filter(
      (u) =>
        u.userId === activeUserId &&
        (!u.isDraft ||
          events.some((event) => event.attemptId === u.attemptId && event.eventType === "completed")),
    );

    if (events.length === 0 && uploads.length === 0) {
      isFlushingInternal = false;
      notifyStatus();
      return;
    }

    const attemptIds = Array.from(
      new Set([...events.map((e) => e.attemptId), ...uploads.map((u) => u.attemptId)]),
    );
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

    let hadSuccess = false;
    let hadError = false;

    for (const attemptId of attemptIds) {
      if (!isCurrent()) return;
      const attemptEvents = events
        .filter((e) => e.attemptId === attemptId)
        .sort((a, b) => a.createdAt - b.createdAt);
      const attemptUpload = uploads.find((u) => u.attemptId === attemptId);
      const answeredEvents = attemptEvents.filter((e) => e.eventType === "answered");
      const completionEvent = attemptEvents.find((e) => e.eventType === "completed");

      while (answeredEvents.length > 0) {
        if (!isCurrent()) return;
        const batch = answeredEvents.splice(0, 50);
        const first = batch[0];
        if (!first) break;

        try {
          const res = await fetchWithSharedRefresh(
            `${apiUrl}/api/v1/attempts/${attemptId}/events`,
            first.attemptToken,
            JSON.stringify({
              events: batch.map((ev) => ({
                clientEventId: ev.clientEventId,
                eventType: "answer_changed",
                ...ev.payload,
              })),
            }),
            controller.signal,
            isCurrent,
          );
          if (!isCurrent()) return;

          if (res.ok) {
            await deleteEventRecordsBatch(batch);
            hadSuccess = true;
          } else if (res.status === 401) {
            isQueuePausedDueToAuth = true;
            return;
          } else if (res.status === 409) {
            const errBody = await res.json().catch(() => ({}));
            if (errBody.code === "ATTEMPT_CLOSED") {
              await purgeAttemptFromQueue(attemptId);
            } else {
              await deleteEventRecordsBatch(batch);
            }
          } else if ([400, 404, 413, 422].includes(res.status)) {
            await deleteEventRecordsBatch(batch);
          } else if (res.status >= 500 || res.status === 429) {
            hadError = true;
            if (isCurrent()) scheduleBackoffRetry();
            return;
          }
        } catch {
          hadError = true;
          if (isCurrent()) scheduleBackoffRetry();
          return;
        }
      }

      let resolvedMediaId: string | null = attemptUpload?.mediaId || null;
      if (attemptUpload && !resolvedMediaId) {
        if (!isCurrent()) return;
        try {
          resolvedMediaId = await uploadAudioBlob({
            signal: controller.signal,
            attemptToken: attemptUpload.attemptToken ?? completionEvent?.attemptToken,
            apiUrl,
            origin: window.location.origin,
            attemptId,
            blob: attemptUpload.blob,
          });
          if (!isCurrent()) return;
          await saveUploadMediaIdInDb(attemptUpload, resolvedMediaId);
          hadSuccess = true;
        } catch (uploadErr: unknown) {
          if (!isCurrent()) return;
          const status = uploadErr instanceof ApiError ? uploadErr.statusCode : undefined;
          if (status === 401) {
            isQueuePausedDueToAuth = true;
            return;
          } else if (status === 400 || status === 413 || status === 422) {
            await discardAudioBlob(attemptId);
            continue;
          } else if (status === 404 || status === 409) {
            await purgeAttemptFromQueue(attemptId);
            continue;
          } else {
            hadError = true;
            if (isCurrent()) scheduleBackoffRetry();
            return;
          }
        }
      }

      if (attemptUpload && resolvedMediaId) {
        if (!isCurrent()) return;
        const token = attemptUpload.attemptToken ?? completionEvent?.attemptToken;
        const confirm = await fetch(`${apiUrl}/api/v1/media/${resolvedMediaId}/confirm`, {
          method: "POST",
          credentials: "include",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            "x-attempt-token": token ?? "",
          },
        });
        if (!isCurrent()) return;
        if (!confirm.ok) {
          if (confirm.status === 401) isQueuePausedDueToAuth = true;
          else if (confirm.status >= 500 || confirm.status === 429) scheduleBackoffRetry();
          else if (confirm.status === 409) await purgeAttemptFromQueue(attemptId);
          else if ([400, 404, 413, 422].includes(confirm.status)) await discardAudioBlob(attemptId);
          return;
        }
      }

      if (completionEvent) {
        if (!isCurrent()) return;
        if (attemptUpload && !resolvedMediaId) continue;

        try {
          const compPayload = isRecord(completionEvent.payload) ? completionEvent.payload : {};
          const answersVal = compPayload.answers;
          const compAnswers = isRecord(answersVal) ? answersVal : undefined;
          const completeBody: Record<string, unknown> = {
            ...(resolvedMediaId ? { mediaId: resolvedMediaId } : {}),
            ...(compAnswers && Object.keys(compAnswers).length > 0 ? { answers: compAnswers } : {}),
          };

          const completeRes = await fetchWithSharedRefresh(
            `${apiUrl}/api/v1/attempts/${attemptId}/complete`,
            completionEvent.attemptToken,
            JSON.stringify(completeBody),
            controller.signal,
            isCurrent,
          );
          if (!isCurrent()) return;

          if (completeRes.ok) {
            await purgeAttemptFromQueue(attemptId);
            hadSuccess = true;
          } else if (completeRes.status === 401) {
            isQueuePausedDueToAuth = true;
            return;
          } else if ([409, 400, 404, 413, 422].includes(completeRes.status)) {
            await purgeAttemptFromQueue(attemptId);
          } else if (completeRes.status >= 500 || completeRes.status === 429) {
            hadError = true;
            if (isCurrent()) scheduleBackoffRetry();
            return;
          }
        } catch {
          hadError = true;
          if (isCurrent()) scheduleBackoffRetry();
          return;
        }
      }
    }

    if (hadSuccess && !hadError) {
      resetBackoff();
      lastSyncedAt = Date.now();
      const remaining = await getPendingCount(activeUserId);
      if (remaining === 0 && hasBeenOffline) {
        hasBeenOffline = false;
        justFlushed = true;
        if (justFlushedTimer) clearTimeout(justFlushedTimer);
        justFlushedTimer = setTimeout(() => {
          justFlushed = false;
          notifyStatus();
        }, 4000);
      }
    }
  } catch {
    scheduleBackoffRetry();
  } finally {
    if (flushAbortController === controller) flushAbortController = null;
    isFlushingInternal = false;
    notifyStatus();
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    isQueuePausedDueToAuth = false;
    resetBackoff();
    void triggerFlush(getOfflineUserId() ?? "");
  });
  window.addEventListener("offline", () => {
    notifyStatus();
  });
}
