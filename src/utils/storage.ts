import { attachmentDb, storageKeys } from "../config/app";
import type {
  AttachmentRecord,
  BusinessFeatureCollection,
  PersistedUiState,
  PersistedWorkspace,
} from "../types";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(attachmentDb.name, attachmentDb.version);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(attachmentDb.store)) {
        db.createObjectStore(attachmentDb.store, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(attachmentDb.store, mode);
    const store = tx.objectStore(attachmentDb.store);
    const request = run(store);

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export function loadStoredFeatureCollection(): BusinessFeatureCollection | null {
  const raw = localStorage.getItem(storageKeys.featureCollection);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as BusinessFeatureCollection;
  } catch {
    return null;
  }
}

export function saveStoredFeatureCollection(collection: BusinessFeatureCollection): void {
  localStorage.setItem(storageKeys.featureCollection, JSON.stringify(collection));
}

export function loadStoredWorkspace(): PersistedWorkspace | null {
  const raw = localStorage.getItem(storageKeys.workspace);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PersistedWorkspace;
  } catch {
    return null;
  }
}

export function saveStoredWorkspace(workspace: PersistedWorkspace): void {
  localStorage.setItem(storageKeys.workspace, JSON.stringify(workspace));
}

export function loadStoredUiState(): PersistedUiState | null {
  const raw = localStorage.getItem(storageKeys.uiState);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PersistedUiState;
  } catch {
    return null;
  }
}

export function saveStoredUiState(state: PersistedUiState): void {
  localStorage.setItem(storageKeys.uiState, JSON.stringify(state));
}

export async function putAttachment(record: AttachmentRecord): Promise<void> {
  await withStore("readwrite", (store) => store.put(record));
}

export async function getAttachment(id: string): Promise<AttachmentRecord | undefined> {
  return withStore("readonly", (store) => store.get(id));
}

export async function getAttachments(ids: string[]): Promise<AttachmentRecord[]> {
  const rows = await Promise.all(ids.map((id) => getAttachment(id)));
  return rows.filter(Boolean) as AttachmentRecord[];
}

export async function deleteAttachment(id: string): Promise<void> {
  await withStore("readwrite", (store) => store.delete(id));
}

export async function deleteAttachments(ids: string[]): Promise<void> {
  await Promise.all(ids.map((id) => deleteAttachment(id)));
}

export async function clearAttachments(): Promise<void> {
  await withStore("readwrite", (store) => store.clear());
}
