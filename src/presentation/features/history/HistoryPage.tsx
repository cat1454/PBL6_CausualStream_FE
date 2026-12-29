import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft, ChevronRight, Clock3, FileText, Film, RefreshCw, RotateCcw, Search,
} from 'lucide-react';
import { Button, Card, CardTitle, PageHeader, PageShell, Pill } from '@/presentation/components';
import { SessionDetails } from './SessionDetails';
import { AnalysisEventDetails } from '@/presentation/components/AnalysisEventDetails';
import { AnalysisWindows, useAnalysisWindows } from '@/presentation/features/video/AnalysisWindows';
import type { AnalysisSession, BackendSessionStatus, ModelCatalogItem, PredictionEvent } from '@/domain/entities/analysis';
import { causalStreamRepository } from '@/infrastructure/di/container';
import { useSessionHistory } from './hooks/useSessionHistory';

const EVENT_PAGE_SIZE = 20;

const formatShortDate = (value: string | null | undefined): string => value
  ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))
  : 'Chưa rõ thời gian';

const sessionStatusTone = (status: BackendSessionStatus): 'green' | 'amber' | 'red' | 'gray' => {
  if (status === 'ACTIVE') return 'green';
  if (status === 'FAILED') return 'red';
  if (status === 'CREATED' || status === 'PAUSED') return 'amber';
  return 'gray';
};

const sessionSourceLabel = (source: AnalysisSession['source']): string =>
  source === 'VIDEO' ? 'Video tệp' : 'Trực tiếp';

const eventDecisionBadge = (event: PredictionEvent): { label: string; tone: 'green' | 'blue' | 'amber' | 'gray' } => {
  if (event.segmentStatus) return { label: event.action, tone: 'green' };
  if (event.captionDecision === 'WITHDRAW') return { label: 'Thu hồi', tone: 'amber' };
  if (event.captionDecision === 'REVISE' || event.decision === 'UPDATE') return { label: 'Cập nhật', tone: 'blue' };
  if (event.captionDecision === 'WAIT' || event.decision === 'WAIT') return { label: 'Đang quan sát', tone: 'gray' };
  return { label: 'Phát mô tả', tone: 'green' };
};

export function HistoryPage() {
  const {
    sessions, total, modelFilter, setModelFilter, selectedId, selectedSession,
    events, sessionsLoading, eventsLoading, isLoadingMore, error, setSelectedId, loadMore, refresh,
  } = useSessionHistory();
  const [models, setModels] = useState<ModelCatalogItem[]>([]);
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'CAMERA' | 'VIDEO'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | BackendSessionStatus>('ALL');
  const [query, setQuery] = useState('');
  const [decision, setDecision] = useState<'ALL' | 'EMIT'>('ALL');
  const [eventType, setEventType] = useState('ALL');
  const [eventPage, setEventPage] = useState(1);

  const {
    results: analysisResults,
    error: analysisError,
    isLoading: analysisLoading,
    reload: reloadAnalysis,
  } = useAnalysisWindows(
    selectedSession?.mode === 'LIVE' ? selectedSession.id : undefined,
    selectedSession?.status === 'ACTIVE' || selectedSession?.status === 'CREATED',
  );

  useEffect(() => {
    const controller = new AbortController();
    causalStreamRepository.listModels(controller.signal)
      .then((items) => { if (!controller.signal.aborted) setModels(items); })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  // Reset event filters and pagination when switching sessions.
  useEffect(() => {
    setQuery('');
    setDecision('ALL');
    setEventType('ALL');
    setEventPage(1);
  }, [selectedId]);

  useEffect(() => {
    setEventPage(1);
  }, [query, decision, eventType]);

  const visibleSessions = useMemo(() => sessions.filter((item) => {
    if (sourceFilter !== 'ALL' && item.source !== sourceFilter) return false;
    if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
    return true;
  }), [sessions, sourceFilter, statusFilter]);

  useEffect(() => {
    if (!visibleSessions.length) return;
    if (!visibleSessions.some((item) => item.id === selectedId)) {
      setSelectedId(visibleSessions[0].id);
    }
  }, [visibleSessions, selectedId, setSelectedId]);

  const hasSessionFilter = Boolean(modelFilter) || sourceFilter !== 'ALL' || statusFilter !== 'ALL';
  const clearSessionFilters = () => {
    setModelFilter('');
    setSourceFilter('ALL');
    setStatusFilter('ALL');
  };

  const hasAnalysisWindows = Boolean(analysisResults?.job || analysisResults?.items.length);
  const showEventTable = !hasAnalysisWindows || events.length > 0;
  const analysisWindowCount = analysisResults?.items.length ?? 0;
  const analysisActionCount = analysisResults ? Object.keys(analysisResults.actions).length : 0;

  const hasEventFilter = Boolean(query.trim()) || decision !== 'ALL' || eventType !== 'ALL';
  const clearEventFilters = () => {
    setQuery('');
    setDecision('ALL');
    setEventType('ALL');
  };

  const filteredEvents = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('vi');
    return events.filter((event) => {
      const matchesQuery = !normalized
        || `${event.action} ${event.message} ${event.subjectTrackId ?? ''} ${event.timestamp}`
          .toLocaleLowerCase('vi')
          .includes(normalized);
      const matchesType = eventType === 'ALL' || (eventType === 'caption' ? !event.eventType : event.eventType === eventType);
      const matchesDecision = decision === 'ALL'
        || event.captionDecision === 'EMIT'
        || (!event.captionDecision && event.decision === 'SPEAK');
      return matchesQuery && matchesType && matchesDecision;
    });
  }, [decision, eventType, events, query]);

  const showProcessingDelayCol = useMemo(
    () => filteredEvents.some((event) => event.eventType === 'micro_step' && event.processingDelayMs != null),
    [filteredEvents],
  );
  const totalEventPages = Math.max(1, Math.ceil(filteredEvents.length / EVENT_PAGE_SIZE));
  const safeEventPage = Math.min(eventPage, totalEventPages);
  const eventPageStart = (safeEventPage - 1) * EVENT_PAGE_SIZE;
  const pagedEvents = useMemo(
    () => filteredEvents.slice(eventPageStart, eventPageStart + EVENT_PAGE_SIZE),
    [filteredEvents, eventPageStart],
  );

  const handleRefreshAll = () => {
    refresh();
    reloadAnalysis(false);
  };

  const handleRetryJob = () => {
    reloadAnalysis(true);
    refresh();
  };

  const activeSession = visibleSessions.find((item) => item.id === selectedId) ?? (hasSessionFilter ? null : selectedSession);

  return (
    <PageShell>
      <PageHeader
        title="Lịch sử phiên phân tích"
        action={(
          <Button icon={RefreshCw} variant="secondary" onClick={handleRefreshAll} disabled={sessionsLoading}>
            {sessionsLoading ? 'Đang tải...' : 'Làm mới'}
          </Button>
        )}
      />

      {error ? (
        <div className="notice warning inline-error-row" role="alert">
          <span>{error}</span>
          <button type="button" className="inline-retry-btn" onClick={handleRefreshAll}>
            <RefreshCw size={14} aria-hidden="true" /> Thử lại
          </button>
        </div>
      ) : null}

      {!sessionsLoading && sessions.length === 0 ? (
        <Card className="empty-cta-box">
          <Clock3 size={40} aria-hidden="true" />
          <h2>Chưa có phiên phân tích nào</h2>
          <p>
            {modelFilter
              ? 'Chưa có phiên nào sử dụng mô hình đang lọc. Bạn có thể chọn "Tất cả mô hình" hoặc bắt đầu phiên mới.'
              : 'Các phiên phân tích trực tiếp và video của bạn sẽ tự động được lưu tại đây.'}
          </p>
          <div className="control-row">
            {modelFilter ? <Button variant="secondary" onClick={() => setModelFilter('')}>Xem tất cả mô hình</Button> : null}
            <Link to="/live" className="btn primary">Bắt đầu phân tích trực tiếp</Link>
            <Link to="/video-analysis" className="btn secondary">Phân tích tệp video</Link>
          </div>
        </Card>
      ) : (
        <div className="history-studio-layout">
          <aside className="card history-sidebar" aria-label="Danh sách phiên phân tích">
            <div className="history-sidebar-header">
              <div className="history-sidebar-title">
                <Clock3 size={18} aria-hidden="true" />
                <strong>Danh sách phiên ({visibleSessions.length}{hasSessionFilter ? ` / ${sessions.length}` : ` / ${total}`})</strong>
              </div>
              {hasSessionFilter ? (
                <button type="button" className="inline-retry-btn" onClick={clearSessionFilters}>
                  <RotateCcw size={13} aria-hidden="true" /> Xóa lọc
                </button>
              ) : null}
            </div>

            <div className="history-sidebar-filters">
              <select aria-label="Lọc phiên theo mô hình" value={modelFilter} onChange={(event) => setModelFilter(event.target.value)}>
                <option value="">Tất cả mô hình</option>
                {models.map((model) => <option key={model.model_id} value={model.model_id}>{model.name}</option>)}
              </select>
              <div className="history-sidebar-filter-row">
                <select
                  aria-label="Lọc phiên theo nguồn"
                  value={sourceFilter}
                  onChange={(event) => setSourceFilter(event.target.value as 'ALL' | 'CAMERA' | 'VIDEO')}
                >
                  <option value="ALL">Mọi nguồn</option>
                  <option value="VIDEO">Video tệp</option>
                  <option value="CAMERA">Trực tiếp</option>
                </select>
                <select
                  aria-label="Lọc phiên theo trạng thái"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value as 'ALL' | BackendSessionStatus)}
                >
                  <option value="ALL">Mọi trạng thái</option>
                  <option value="ACTIVE">Đang chạy</option>
                  <option value="COMPLETED">Hoàn tất</option>
                  <option value="FAILED">Gặp lỗi</option>
                  <option value="PAUSED">Tạm dừng</option>
                </select>
              </div>
            </div>

            <div className="history-sidebar-list" role="listbox" aria-label="Chọn phiên phân tích">
              {sessionsLoading && sessions.length === 0 ? (
                <div className="system-empty-block">Đang tải danh sách phiên...</div>
              ) : visibleSessions.length > 0 ? (
                visibleSessions.map((session) => {
                  const active = session.id === selectedId;
                  return (
                    <button
                      key={session.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      className={`history-session-item ${active ? 'selected' : ''}`}
                      onClick={() => setSelectedId(session.id)}
                    >
                      <div className="history-session-head">
                        <strong>{formatShortDate(session.startedAt ?? session.createdAt)}</strong>
                        <Pill tone={sessionStatusTone(session.status)}>{session.status}</Pill>
                      </div>
                      <small>{sessionSourceLabel(session.source)} · {session.modelId ?? session.modelVersion} · #{session.id.slice(0, 8)}</small>
                    </button>
                  );
                })
              ) : (
                <div className="system-empty-block">
                  Không có phiên nào khớp bộ lọc hiện tại.
                </div>
              )}
            </div>

            {sessions.length < total ? (
              <div className="history-sidebar-footer">
                <Button variant="secondary" onClick={() => void loadMore()} disabled={isLoadingMore}>
                  {isLoadingMore ? 'Đang tải...' : `Tải thêm (${sessions.length}/${total})`}
                </Button>
              </div>
            ) : null}
          </aside>

          <div className="history-detail-pane">
            <SessionDetails
              session={activeSession}
              eventsCount={events.length}
              hasAnalysisWindows={hasAnalysisWindows}
              analysisWindowCount={analysisWindowCount}
              analysisActionCount={analysisActionCount}
            />

            {analysisError ? (
              <div className="notice warning inline-error-row" role="alert">
                <span>{analysisError}</span>
                <button type="button" className="inline-retry-btn" onClick={() => reloadAnalysis(false)}>
                  <RefreshCw size={14} aria-hidden="true" /> Thử lại
                </button>
              </div>
            ) : null}

            {activeSession && (hasAnalysisWindows || (activeSession.source === 'VIDEO' && analysisLoading)) ? (
              <Card>
                <CardTitle icon={Film} title="Kết quả phân tích & ảnh minh chứng" />
                {analysisLoading && !analysisResults ? (
                  <div className="notice">Đang tải kết quả phân tích của phiên...</div>
                ) : analysisResults ? (
                  <AnalysisWindows
                    key={activeSession.id}
                    sessionId={activeSession.id}
                    results={analysisResults}
                    onRetry={handleRetryJob}
                  />
                ) : null}
              </Card>
            ) : null}

            {activeSession && showEventTable ? (
              <Card className="table-card">
                <CardTitle
                  icon={FileText}
                  title={eventsLoading ? 'Đang tải sự kiện...' : `Sự kiện đã lưu (${filteredEvents.length}${hasEventFilter ? ` / ${events.length}` : ''})`}
                  action={hasEventFilter ? (
                    <button type="button" className="inline-retry-btn" onClick={clearEventFilters}>
                      <RotateCcw size={13} aria-hidden="true" /> Xóa bộ lọc
                    </button>
                  ) : null}
                />

                {events.length > 0 ? (
                  <div className="history-table-toolbar">
                    <label className="search-box">
                      <Search size={17} aria-hidden="true" />
                      <input
                        type="search"
                        aria-label="Tìm nội dung sự kiện"
                        placeholder="Tìm mô tả, hành động hoặc mã người..."
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                      />
                    </label>
                    <select
                      aria-label="Lọc theo trạng thái quyết định"
                      value={decision}
                      onChange={(event) => setDecision(event.target.value as 'ALL' | 'EMIT')}
                    >
                      <option value="ALL">Trạng thái: Tất cả</option>
                      <option value="EMIT">Đã phát mô tả</option>
                    </select>
                    <select aria-label="Lọc theo loại kết quả" value={eventType} onChange={(event) => setEventType(event.target.value)}>
                      <option value="ALL">Loại: Tất cả</option>
                      <option value="caption">Mô tả</option>
                      <option value="micro_step">Bước phân tích</option>
                      <option value="scene_popup">Cảnh mới</option>
                      <option value="chapter_summary">Tóm tắt chương</option>
                      <option value="person_caption">Mô tả người</option>
                      <option value="scene_caption">Mô tả cảnh</option>
                      <option value="action_event">Sự kiện hành động</option>
                    </select>
                  </div>
                ) : null}

                {eventsLoading ? (
                  <div className="system-empty-block">Đang tải danh sách sự kiện...</div>
                ) : pagedEvents.length > 0 ? (
                  <>
                    <div className="table-wrap">
                      <table className="history-table">
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>Thời gian</th>
                            <th>Người</th>
                            <th>Loại kết quả</th>
                            <th>Trạng thái</th>
                            <th>Nội dung</th>
                            <th>Suy luận</th>
                            {showProcessingDelayCol ? <th>Bước xử lý</th> : null}
                          </tr>
                        </thead>
                        <tbody>
                          {pagedEvents.map((event, index) => {
                            const badge = eventDecisionBadge(event);
                            return (
                              <tr key={event.id}>
                                <td>{eventPageStart + index + 1}</td>
                                <td>{event.timestamp}</td>
                                <td>{event.subjectTrackId ?? 'Toàn cảnh'}</td>
                                <td>{event.action}</td>
                                <td><Pill tone={badge.tone}>{badge.label}</Pill></td>
                                <td className="col-message">
                                  {event.message}
                                  {event.eventType ? <AnalysisEventDetails event={event} compact /> : null}
                                </td>
                                <td className="col-compact">{event.inferenceMs == null ? '—' : `${event.inferenceMs} ms`}</td>
                                {showProcessingDelayCol ? (
                                  <td className="col-compact">
                                    {event.eventType === 'micro_step' && event.processingDelayMs != null ? `${event.processingDelayMs} ms` : '—'}
                                  </td>
                                ) : null}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    {totalEventPages > 1 ? (
                      <nav className="aw-pagination history-table-pagination" aria-label="Phân trang sự kiện">
                        <span className="aw-pagination-info">
                          Hiển thị {eventPageStart + 1}–{Math.min(eventPageStart + EVENT_PAGE_SIZE, filteredEvents.length)} / {filteredEvents.length} sự kiện · Trang {safeEventPage}/{totalEventPages}
                        </span>
                        <div className="aw-pagination-actions">
                          <Button
                            icon={ChevronLeft}
                            variant="secondary"
                            disabled={safeEventPage <= 1}
                            onClick={() => setEventPage((current) => Math.max(1, current - 1))}
                          >
                            Trang trước
                          </Button>
                          <Button
                            icon={ChevronRight}
                            variant="secondary"
                            disabled={safeEventPage >= totalEventPages}
                            onClick={() => setEventPage((current) => Math.min(totalEventPages, current + 1))}
                          >
                            Trang sau
                          </Button>
                        </div>
                      </nav>
                    ) : null}
                  </>
                ) : (
                  <div className="table-empty">
                    <p>{hasEventFilter ? 'Không có sự kiện nào khớp với bộ lọc hiện tại.' : 'Phiên này chưa ghi nhận sự kiện nào.'}</p>
                    {hasEventFilter ? <Button icon={RotateCcw} variant="secondary" onClick={clearEventFilters}>Xóa bộ lọc</Button> : null}
                  </div>
                )}
              </Card>
            ) : null}
          </div>
        </div>
      )}
    </PageShell>
  );
}
