import { uploadVideo, type VideoJob } from '@/adapters/api/videoJobs';

export interface StoredVideoDraft {
  email: string;
  jobId: string;
  fileName: string;
  fileSize: number;
  file: File;
}

const DB_NAME = 'causalstream-video-drafts';
const STORE_NAME = 'drafts';
const DB_VERSION = 1;

const memoryDrafts = new Map<string, StoredVideoDraft>();

type UploadState = {
  uploading: boolean;
  job?: VideoJob;
  error: string;
};

type ActiveUpload = {
  controller: AbortController;
  state: UploadState;
  listeners: Set<(state: UploadState) => void>;
};

const activeUploads = new Map<string, ActiveUpload>();

function openDraftDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'email' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function getCachedDraft(email: string): StoredVideoDraft | null {
  return memoryDrafts.get(email) ?? null;
}

export async function saveDraftFile(email: string, jobId: string, file: File): Promise<void> {
  const entry: StoredVideoDraft = {
    email,
    jobId,
    fileName: file.name,
    fileSize: file.size,
    file,
  };
  memoryDrafts.set(email, entry);
  const db = await openDraftDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(entry);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); resolve(); };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function updateDraftJobId(email: string, jobId: string): Promise<void> {
  const existing = memoryDrafts.get(email) ?? await loadDraftFile(email);
  if (!existing) return;
  if (existing.jobId === jobId) return;
  await saveDraftFile(email, jobId, existing.file);
}

export async function loadDraftFile(email: string): Promise<StoredVideoDraft | null> {
  const cached = memoryDrafts.get(email);
  if (cached) return cached;
  const db = await openDraftDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).get(email);
      request.onsuccess = () => {
        const result = request.result as (Omit<StoredVideoDraft, 'file'> & { file: Blob }) | undefined;
        db.close();
        if (result && result.file instanceof Blob) {
          const restoredFile = result.file instanceof File
            ? result.file
            : new File([result.file], result.fileName || 'video.mp4', { type: result.file.type || 'video/mp4' });
          const entry: StoredVideoDraft = { ...result, file: restoredFile };
          memoryDrafts.set(email, entry);
          resolve(entry);
          return;
        }
        resolve(null);
      };
      request.onerror = () => { db.close(); resolve(null); };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function clearDraftFile(email: string): Promise<void> {
  memoryDrafts.delete(email);
  const db = await openDraftDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(email);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); resolve(); };
    } catch {
      db.close();
      resolve();
    }
  });
}

function notifyUpload(email: string, next: UploadState) {
  const active = activeUploads.get(email);
  if (!active) return;
  active.state = next;
  for (const listener of active.listeners) {
    listener(next);
  }
}

export function getActiveUploadState(email: string): UploadState | null {
  return activeUploads.get(email)?.state ?? null;
}

export function subscribeActiveUpload(email: string, listener: (state: UploadState) => void): () => void {
  const active = activeUploads.get(email);
  if (!active) return () => undefined;
  active.listeners.add(listener);
  listener(active.state);
  return () => {
    active.listeners.delete(listener);
  };
}

export function startBackgroundUpload(params: {
  email: string;
  file: File;
  modelId: string;
  existingJob?: VideoJob;
  targetActions?: string[];
  onJobUpdate: (job: VideoJob) => void;
  onStateChange: (state: UploadState) => void;
}): () => void {
  const { email, file, modelId, existingJob, targetActions, onJobUpdate, onStateChange } = params;
  const previous = activeUploads.get(email);
  if (previous?.state.uploading) {
    return subscribeActiveUpload(email, onStateChange);
  }

  const controller = new AbortController();
  const entry: ActiveUpload = {
    controller,
    state: { uploading: true, job: existingJob, error: '' },
    listeners: new Set([onStateChange]),
  };
  activeUploads.set(email, entry);
  onStateChange(entry.state);

  const handleProgress = (nextJob: VideoJob) => {
    onJobUpdate(nextJob);
    void saveDraftFile(email, nextJob.id, file);
    notifyUpload(email, { uploading: true, job: nextJob, error: '' });
  };

  void uploadVideo(file, modelId, controller.signal, handleProgress, existingJob, targetActions)
    .then((completedJob) => {
      onJobUpdate(completedJob);
      void saveDraftFile(email, completedJob.id, file);
      notifyUpload(email, { uploading: false, job: completedJob, error: '' });
    })
    .catch((failure) => {
      const errorMessage = controller.signal.aborted
        ? 'Đã dừng tải lên. Bạn có thể tiếp tục bằng đúng tệp đã chọn.'
        : failure instanceof Error
          ? failure.message
          : 'Không thể tải video lên máy chủ.';
      notifyUpload(email, { uploading: false, job: entry.state.job, error: errorMessage });
    })
    .finally(() => {
      if (activeUploads.get(email) === entry) {
        activeUploads.delete(email);
      }
    });

  return () => {
    entry.listeners.delete(onStateChange);
  };
}

export function cancelBackgroundUpload(email: string): boolean {
  const active = activeUploads.get(email);
  if (!active) return false;
  active.controller.abort();
  return true;
}
