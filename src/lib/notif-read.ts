export const NOTIF_READ_STORAGE_KEY = "citadel.notif.readIds";
export const NOTIF_SYNC_EVENT = "citadel:notif-sync";

export function loadReadIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(NOTIF_READ_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((v): v is string => typeof v === "string")) : new Set();
  } catch {
    return new Set();
  }
}

export function saveReadIds(ids: Set<string>): void {
  if (typeof window === "undefined") return;
  try {
    const arr = Array.from(ids).slice(-500);
    window.localStorage.setItem(NOTIF_READ_STORAGE_KEY, JSON.stringify(arr));
  } catch {
    // Ignore storage quota errors
  }
}

export function dispatchNotifSync(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(NOTIF_SYNC_EVENT));
}

export function markNotificationRead(ids: string | string[]): Set<string> {
  const next = loadReadIds();
  const list = Array.isArray(ids) ? ids : [ids];
  for (const id of list) {
    if (id) next.add(id);
  }
  saveReadIds(next);
  dispatchNotifSync();
  return next;
}
