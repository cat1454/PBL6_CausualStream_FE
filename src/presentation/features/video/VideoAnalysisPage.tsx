import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, CloudUpload, Film, FolderOpen, Play, X } from 'lucide-react';
import { getVideoJob, queueVideoJob, type VideoJob } from '@/adapters/api/videoJobs';
import { ApiError } from '@/infrastructure/http/HttpClient';
import { Button, Card, CardTitle, PageHeader, PageShell, Pill } from '@/presentation/components';
import { useIdentity } from '@/presentation/features/auth/AuthIdentity';
import { ModelPicker } from '@/presentation/features/live/ModelPicker';
import { EdgeActionPicker } from '@/presentation/features/live/EdgeActionPicker';
import { AnalysisWindows, useAnalysisWindows } from './AnalysisWindows';
import {
  cancelBackgroundUpload,
  getActiveUploadState,
  getCachedDraft,
  loadDraftFile,
  saveDraftFile,
  startBackgroundUpload,
  subscribeActiveUpload,
  updateDraftJobId,
} from './videoDraftStore';

const MAX_VIDEO_BYTES = 500 * 1024 * 1024;
const MAX_VIDEO_SECONDS = 30 * 60;
type SavedVideo = { jobId: string; modelId: string; fileName: string; fileSize: number };
const draftKey = (email: string) => `causalstream:video-draft:${email}`;

function savedVideo(email: string): SavedVideo | null {
  try {
    const raw = window.localStorage.getItem(draftKey(email)) ?? window.sessionStorage.getItem(draftKey(email));
    const value = JSON.parse(raw ?? 'null') as SavedVideo | null;
    return value && typeof value.jobId === 'string' && typeof value.fileName === 'string'
      && typeof value.fileSize === 'number' && typeof value.modelId === 'string' ? value : null;
  } catch { return null; }
}

function writeSavedVideo(email: string, nextJob: VideoJob, fallbackModelId: string, file?: File | null) {
  const previous = savedVideo(email);
  const serialized = JSON.stringify({
    jobId: nextJob.id,
    modelId: fallbackModelId || previous?.modelId || '',
    fileName: file?.name ?? previous?.fileName ?? '',
    fileSize: file?.size ?? previous?.fileSize ?? nextJob.total_bytes,
  } satisfies SavedVideo);
  window.localStorage.setItem(draftKey(email), serialized);
  window.sessionStorage.setItem(draftKey(email), serialized);
}

function clearSavedVideo(email: string) {
  window.localStorage.removeItem(draftKey(email));
  window.sessionStorage.removeItem(draftKey(email));
}

const formatFileSize = (bytes: number): string => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

const formatDuration = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) return 'Chưa xác định';
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.floor(seconds % 60);
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
};

export function VideoAnalysisPage() {
  const { email } = useIdentity();
  const [file, setFile] = useState<File | null>(() => getCachedDraft(email)?.file ?? null);
  const [modelId, setModelId] = useState(() => savedVideo(email)?.modelId ?? '');
  const [targetActions, setTargetActions] = useState<string[]>([]);
  const [url, setUrl] = useState('');
  const [durationSec, setDurationSec] = useState<number | null>(null);
  const [currentTimeMs, setCurrentTimeMs] = useState<number | undefined>(undefined);
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const [focusedActionId, setFocusedActionId] = useState<string | null>(null);
  const [job, setJob] = useState<VideoJob | undefined>(() => getActiveUploadState(email)?.job);
  const [uploading, setUploading] = useState(() => Boolean(getActiveUploadState(email)?.uploading));
  const [starting, setStarting] = useState(false);
  const [restoring, setRestoring] = useState(() => Boolean(savedVideo(email)) && !getActiveUploadState(email)?.uploading);
  const [error, setError] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceModeRef = useRef(false);
  const uploadUnsubRef = useRef<(() => void) | null>(null);
  const sessionId = job?.status !== 'UPLOADING' ? job?.session_id : undefined;
  const { results, error: resultsError, isLoading: resultsLoading, reload: reloadResults } = useAnalysisWindows(sessionId, true);
  const uploadingPercent = job?.total_bytes ? Math.min(100, Math.floor(100 * job.uploaded_bytes / job.total_bytes)) : 0;
  const durationExceeded = durationSec !== null && durationSec > MAX_VIDEO_SECONDS;
  const uploadComplete = job?.status === 'UPLOADING' && job.uploaded_bytes === job.total_bytes;

  const rememberJob = useCallback((nextJob: VideoJob, currentFile?: File | null) => {
    setJob(nextJob);
    const activeFile = currentFile ?? file;
    writeSavedVideo(email, nextJob, modelId, activeFile);
    if (activeFile) {
      void saveDraftFile(email, nextJob.id, activeFile);
    } else {
      void updateDraftJobId(email, nextJob.id);
    }
  }, [email, file, modelId]);

  // Re-attach to any in-progress background upload when returning to this route.
  useEffect(() => {
    const activeState = getActiveUploadState(email);
    if (!activeState) return;
    setUploading(activeState.uploading);
    if (activeState.job) setJob(activeState.job);
    const unsub = subscribeActiveUpload(email, (state) => {
      setUploading(state.uploading);
      if (state.job) setJob(state.job);
      if (state.error) setError(state.error);
    });
    uploadUnsubRef.current = unsub;
    return () => {
      unsub();
      if (uploadUnsubRef.current === unsub) uploadUnsubRef.current = null;
    };
  }, [email]);

  // Restore saved video job AND local File (from in-memory cache or IndexedDB).
  useEffect(() => {
    let active = true;
    const saved = savedVideo(email);
    const controller = new AbortController();

    const restoreDraftFile = async (expectedJobId?: string, expectedName?: string, expectedSize?: number) => {
      const draft = await loadDraftFile(email);
      if (!active || !draft) return;
      const matchesSaved = !expectedJobId
        || draft.jobId === expectedJobId
        || (expectedSize != null && draft.fileSize === expectedSize && (!expectedName || draft.fileName === expectedName));
      if (matchesSaved) {
        setFile(draft.file);
      }
    };

    if (!saved) {
      setRestoring(false);
      void restoreDraftFile();
      return () => {
        active = false;
        controller.abort();
      };
    }

    setRestoring(true);
    void Promise.all([
      getVideoJob(saved.jobId, controller.signal),
      loadDraftFile(email),
    ]).then(([restored, draft]) => {
      if (!active || controller.signal.aborted) return;
      setJob(restored);
      setModelId(saved.modelId);
      setTargetActions(restored.target_actions ?? []);
      if (draft && (
        draft.jobId === saved.jobId
        || (draft.fileSize === saved.fileSize && (!saved.fileName || draft.fileName === saved.fileName))
        || draft.fileSize === restored.total_bytes
      )) {
        setFile(draft.file);
      }
    }).catch((failure) => {
      if (!active || controller.signal.aborted) return;
      if (failure instanceof ApiError && failure.status === 404) {
        clearSavedVideo(email);
        return;
      }
      setError(failure instanceof Error ? failure.message : 'Không thể khôi phục phiên video.');
    }).finally(() => {
      if (active && !controller.signal.aborted) setRestoring(false);
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [email]);

  useEffect(() => {
    if (!file) {
      setUrl('');
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  useEffect(() => () => {
    uploadUnsubRef.current?.();
    uploadUnsubRef.current = null;
  }, []);

  useEffect(() => {
    if (!uploading) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [uploading]);

  const selectFile = (selected?: File, replaceExisting = false) => {
    if (!selected || uploading || restoring) return;
    if (!selected.size || selected.size > MAX_VIDEO_BYTES) {
      setError('Tệp video trống hoặc vượt quá giới hạn 500 MB.');
      return;
    }
    if (selected.type && !selected.type.startsWith('video/')) {
      setError('Vui lòng chọn tệp video hợp lệ (MP4, WebM hoặc MOV).');
      return;
    }
    if (replaceExisting) {
      clearSavedVideo(email);
      setJob(undefined);
      setTargetActions([]);
      void saveDraftFile(email, '', selected);
    } else if (job) {
      const saved = savedVideo(email);
      if (selected.size !== job.total_bytes || (saved?.fileName && selected.name !== saved.fileName)) {
        setError('Hãy chọn lại đúng tệp gốc để xem hoặc tiếp tục tải lên; bấm “Tải video khác” nếu muốn tạo phiên mới.');
        return;
      }
      void saveDraftFile(email, job.id, selected);
    } else {
      void saveDraftFile(email, '', selected);
    }
    setFile(selected);
    setDurationSec(null);
    setCurrentTimeMs(undefined);
    setIsVideoPlaying(false);
    setFocusedActionId(null);
    setError('');
  };

  function beginUpload() {
    if (!file || !modelId || uploading || restoring || durationExceeded || (job && job.status !== 'UPLOADING')) return;
    setUploading(true);
    setError('');
    const currentFile = file;
    const currentModelId = modelId;
    uploadUnsubRef.current?.();
    uploadUnsubRef.current = startBackgroundUpload({
      email,
      file: currentFile,
      modelId: currentModelId,
      existingJob: job,
      targetActions,
      onJobUpdate: (nextJob) => {
        writeSavedVideo(email, nextJob, currentModelId, currentFile);
      },
      onStateChange: (state) => {
        setUploading(state.uploading);
        if (state.job) setJob(state.job);
        if (state.error) setError(state.error);
      },
    });
  }

  async function start() {
    if (!job || !uploadComplete || starting) return;
    setStarting(true);
    setError('');
    try { rememberJob(await queueVideoJob(job.id)); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Không thể bắt đầu phân tích.'); }
    finally { setStarting(false); }
  }

  function cancelUpload() {
    if (!cancelBackgroundUpload(email)) {
      setUploading(false);
      setError('Đã dừng tải lên. Bạn có thể tiếp tục bằng đúng tệp đã chọn.');
    }
  }

  function pickAnotherVideo() {
    if (uploading || starting || restoring) return;
    replaceModeRef.current = true;
    fileInputRef.current?.click();
  }

  function openOriginalFile() {
    if (uploading || restoring) return;
    replaceModeRef.current = false;
    fileInputRef.current?.click();
  }

  const handleSeek = useCallback((ms: number, actionId?: string) => {
    const player = video.current;
    if (!player) return;
    setFocusedActionId(actionId ?? null);
    setCurrentTimeMs(ms);
    player.currentTime = ms / 1000;
    setIsVideoPlaying(true);
    void player.play().catch(() => {
      setIsVideoPlaying(false);
    });
  }, []);

  return (
    <PageShell>
      <PageHeader
        title={<>Phân tích <span>video</span></>}
        action={restoring || uploading || sessionId || uploadComplete ? (
          <Pill tone={sessionId ? 'green' : uploading || restoring ? 'amber' : 'blue'}>
            {restoring ? 'Đang khôi phục phiên' : uploading ? `Đang tải lên · ${uploadingPercent}%` : sessionId ? `Phiên #${sessionId.slice(0, 8)}` : 'Đã tải lên · Chờ bắt đầu'}
          </Pill>
        ) : undefined}
      />
      <input
        ref={fileInputRef}
        type="file"
        className="sr-only-input"
        accept=".mp4,.webm,.mov,video/mp4,video/webm,video/quicktime"
        disabled={uploading || restoring}
        onChange={(event) => {
          const isReplace = replaceModeRef.current;
          replaceModeRef.current = false;
          selectFile(event.currentTarget.files?.[0], isReplace);
          event.currentTarget.value = '';
        }}
      />
      <div className="video-main-grid video-studio-grid">
        <Card className="video-preview-card">
          {!file ? (
            <div
              className={`drop-zone ${job ? 'is-compact' : ''}`}
              role="button"
              tabIndex={0}
              aria-label={job ? 'Mở lại tệp gốc trên máy' : 'Chọn hoặc kéo thả video để phân tích'}
              onClick={openOriginalFile}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  openOriginalFile();
                }
              }}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                selectFile(event.dataTransfer.files[0], false);
              }}
            >
              <CloudUpload size={job ? 32 : 56} aria-hidden="true" />
              <div className="drop-zone-copy">
                <strong>{(job ? savedVideo(email)?.fileName : null) ?? 'Chọn hoặc kéo thả video để phân tích'}</strong>
                <span>
                  {job
                    ? 'Bấm để mở lại tệp gốc trên máy nếu muốn xem trước hoặc tiếp tục tải lên'
                    : 'Hỗ trợ MP4, WebM hoặc MOV · Tối đa 500 MB và 30 phút'}
                </span>
              </div>
            </div>
          ) : (
            <div className="video-file-summary">
              <strong title={file.name}>{file.name}</strong>
              <small>{formatFileSize(file.size)}{durationSec !== null ? ` · ${formatDuration(durationSec)}` : ''}</small>
            </div>
          )}
          {url ? (
            <div className="video-preview-stage">
              <video
                ref={video}
                src={url}
                controls
                playsInline
                onLoadedMetadata={(event) => setDurationSec(event.currentTarget.duration)}
                onPlay={() => setIsVideoPlaying(true)}
                onPause={() => setIsVideoPlaying(false)}
                onEnded={() => { setIsVideoPlaying(false); setFocusedActionId(null); }}
                onTimeUpdate={(event) => setCurrentTimeMs(Math.floor(event.currentTarget.currentTime * 1000))}
              />
            </div>
          ) : null}
          <ModelPicker value={modelId} onChange={setModelId} disabled={uploading || restoring || Boolean(job)} />
          {modelId === 'causal_edge_live' ? (
            <EdgeActionPicker
              value={targetActions}
              onChange={setTargetActions}
              disabled={uploading || restoring || Boolean(job)}
              context="video"
            />
          ) : null}
          {durationExceeded ? (
            <div className="notice warning" role="alert">
              Video dài {formatDuration(durationSec)} — vượt quá giới hạn tối đa 30 phút.
            </div>
          ) : null}
          {uploading ? (
            <div className="aw-upload-progress" role="status">
              <div className="aw-status-header">
                <strong>Đang tải video lên máy chủ · {uploadingPercent}%</strong>
                <small>Giữ tab trình duyệt mở cho đến khi tải xong.</small>
              </div>
              <div
                className="aw-progress-track"
                role="progressbar"
                aria-label="Tiến độ tải video lên"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={uploadingPercent}
              >
                <span style={{ width: `${uploadingPercent}%` }} />
              </div>
            </div>
          ) : null}
          <div className="control-row">
            <Button icon={CloudUpload} variant="secondary" onClick={beginUpload}
              disabled={!file || !modelId || uploading || restoring || durationExceeded || Boolean(job && (job.status !== 'UPLOADING' || uploadComplete))}>
              {uploading ? `Đang tải lên · ${uploadingPercent}%` : job?.status === 'UPLOADING' ? 'Tiếp tục tải lên' : 'Tải video lên'}
            </Button>
            <Button icon={Play} onClick={() => void start()} disabled={!uploadComplete || uploading || starting || restoring}>
              {starting ? 'Đang bắt đầu...' : 'Bắt đầu phân tích'}
            </Button>
            {(file || job) && !uploading && !starting ? (
              <Button icon={FolderOpen} variant="ghost" onClick={pickAnotherVideo}>Tải video khác</Button>
            ) : null}
            {uploading ? (
              <Button icon={X} variant="danger" onClick={cancelUpload}>Hủy tải lên</Button>
            ) : null}
          </div>
          {sessionId && (!results?.job || results.job.status === 'QUEUED' || results.job.status === 'PROCESSING') ? (
            <div className="notice success" role="status">
              <CheckCircle2 size={18} aria-hidden="true" />
              <span>Phiên đang được xử lý nền. Bạn có thể rời trang và xem lại tiến độ hoặc kết quả trong <Link to={`/history?session_id=${encodeURIComponent(sessionId)}`} className="text-link">Lịch sử</Link>.</span>
            </div>
          ) : null}
        </Card>
        <Card className="video-results-card">
          <CardTitle icon={Film} title="Kết quả phân tích & ảnh minh chứng" />
          {error || resultsError ? <div className="notice warning" role="alert">{error || resultsError}</div> : null}
          {sessionId && results ? (
            <AnalysisWindows
              key={sessionId}
              sessionId={sessionId}
              results={results}
              currentTimeMs={isVideoPlaying ? currentTimeMs : undefined}
              activeActionId={isVideoPlaying ? focusedActionId : null}
              onRetry={(nextJob) => {
                rememberJob(nextJob);
                reloadResults(true);
              }}
              onSeek={url ? handleSeek : undefined}
            />
          ) : sessionId && resultsLoading ? (
            <div className="notice" role="status">Đang kết nối để nhận tiến độ phân tích từ máy chủ...</div>
          ) : (
            <div className="empty-cta-box compact-empty">
              <Film size={36} aria-hidden="true" />
              <strong>Chưa có kết quả phân tích</strong>
              <p>Chọn tệp và mô hình, bấm “Tải video lên”, sau đó bấm “Bắt đầu phân tích”. Các mốc hành động và ảnh minh chứng sẽ hiển thị tại đây.</p>
            </div>
          )}
        </Card>
      </div>
    </PageShell>
  );
}
