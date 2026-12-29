import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity, ArrowRight, Box, Clock3,
  Database, RefreshCw, Server, Sparkles, Users,
} from 'lucide-react';
import type { AnalysisSession, BackendSessionStatus, ModelCatalogItem } from '@/domain/entities/analysis';
import { authEnabled, authMode } from '@/infrastructure/auth/supabaseAuth';
import { appConfig } from '@/infrastructure/config/appConfig';
import { causalStreamRepository } from '@/infrastructure/di/container';
import { ApiError } from '@/infrastructure/http/HttpClient';
import { Button, Card, CardTitle, InfoRows, PageHeader, PageShell, Pill, StatCard } from '@/presentation/components';
import { useBackendOverview } from '@/presentation/hooks/useBackendOverview';

const AUTO_REFRESH_MS = 15_000;

const formatMs = (value: number | null | undefined): string =>
  value == null ? '—' : `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value)} ms`;

const formatDateTime = (value: string | null | undefined): string =>
  value ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)) : '—';

const sessionStatusTone = (status: BackendSessionStatus): 'green' | 'amber' | 'red' | 'gray' => {
  if (status === 'ACTIVE') return 'green';
  if (status === 'FAILED') return 'red';
  if (status === 'CREATED' || status === 'PAUSED') return 'amber';
  return 'gray';
};

const sessionSourceLabel = (source: AnalysisSession['source']): string => {
  if (source === 'VIDEO') return 'Video tệp';
  if (source === 'CAMERA') return 'Trực tiếp';
  return 'Demo';
};

const modelBadge = (item: ModelCatalogItem): { label: string; tone: 'green' | 'blue' | 'amber' | 'gray' } => {
  if (!item.available) return { label: 'Thiếu trọng số', tone: 'amber' };
  if (item.loaded) return { label: 'Đang nạp', tone: 'green' };
  if (!item.streaming_ready) return { label: 'Chưa hỗ trợ stream', tone: 'gray' };
  return { label: 'Sẵn sàng', tone: 'blue' };
};

export function SystemDashboardPage() {
  const { system, model, models, error, isLoading, updatedAt, refresh } = useBackendOverview({ includeModels: true });
  const [recentSessions, setRecentSessions] = useState<AnalysisSession[]>([]);
  const [totalSessions, setTotalSessions] = useState(0);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsError, setSessionsError] = useState('');
  const [sessionsRevision, setSessionsRevision] = useState(0);
  const [autoRefresh, setAutoRefresh] = useState(false);

  const refreshAll = useCallback(() => {
    refresh();
    setSessionsRevision((value) => value + 1);
  }, [refresh]);

  useEffect(() => {
    const controller = new AbortController();
    setSessionsLoading(true);
    setSessionsError('');
    causalStreamRepository.listSessions({ limit: 5 }, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return;
        setRecentSessions(page.items);
        setTotalSessions(page.total);
      })
      .catch((failure) => {
        if (controller.signal.aborted) return;
        if (!(failure instanceof ApiError && failure.code === 'REQUEST_ABORTED')) {
          setSessionsError(failure instanceof ApiError ? failure.message : 'Không tải được danh sách phiên gần đây.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setSessionsLoading(false);
      });
    return () => controller.abort();
  }, [sessionsRevision]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(refreshAll, AUTO_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [autoRefresh, refreshAll]);

  const backendOnline = system?.backend.status === 'ONLINE';
  const aiOnline = system?.aiService.status === 'ONLINE';
  const ready = backendOnline && aiOnline;
  const updatedLabel = updatedAt ? updatedAt.toLocaleTimeString('vi-VN') : '--:--:--';
  const readyModelsCount = models.filter((item) => item.available && item.streaming_ready).length;
  const loadedModelsCount = models.filter((item) => item.loaded).length;
  const aiActiveSessions = typeof system?.aiService.active_inference_sessions === 'number'
    ? system.aiService.active_inference_sessions
    : null;
  const mockAvailable = typeof system?.aiService.details === 'object'
    && system.aiService.details !== null
    && (system.aiService.details as Record<string, unknown>).mock_available === true;
  const authLabel = authMode === 'local'
    ? 'Backend local (Cookie + CSRF)'
    : authEnabled
      ? 'Supabase Auth'
      : 'Cục bộ không xác thực';
  const apiHost = appConfig.apiBaseUrl.replace(/^https?:\/\//, '');

  return (
    <PageShell>
      <PageHeader
        title="Quản lý hệ thống"
        action={(
          <div className="control-row system-header-actions">
            <label className="auto-refresh-toggle">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(event) => setAutoRefresh(event.target.checked)}
              />
              <span>Tự động 15s</span>
            </label>
            <Pill tone="blue"><Clock3 size={16} aria-hidden="true" /> {updatedLabel}</Pill>
            <Button icon={RefreshCw} onClick={refreshAll} disabled={isLoading || sessionsLoading}>
              {isLoading ? 'Đang kiểm tra...' : 'Làm mới'}
            </Button>
          </div>
        )}
      />

      {error ? (
        <div className="notice warning inline-error-row" role="alert">
          <span>{error}</span>
          <button type="button" className="inline-retry-btn" onClick={refreshAll}>
            <RefreshCw size={14} aria-hidden="true" /> Thử lại
          </button>
        </div>
      ) : null}

      <div className="summary-grid system-cards">
        <StatCard
          icon={Database}
          label="Máy chủ API"
          value={isLoading && !system ? 'Đang kiểm tra' : backendOnline ? 'ONLINE' : 'OFFLINE'}
          meta={apiHost}
          tone={backendOnline ? 'green' : 'red'}
        />
        <StatCard
          icon={Sparkles}
          label="Dịch vụ AI"
          value={isLoading && !system ? 'Đang kiểm tra' : aiOnline ? 'ONLINE' : 'OFFLINE'}
          meta={model?.provider ? `${model.provider}${mockAvailable ? ' (Mock)' : ''}` : 'Chưa kết nối'}
          tone={aiOnline ? 'green' : 'red'}
        />
        <StatCard
          icon={Users}
          label="Phiên đang hoạt động"
          value={String(system?.activeSessions ?? 0)}
          meta={aiActiveSessions !== null ? `AI đang suy luận: ${aiActiveSessions}` : 'Đếm từ cơ sở dữ liệu'}
          tone="blue"
        />
        <StatCard
          icon={Box}
          label="Mô hình AI"
          value={isLoading && !models.length ? '...' : `${readyModelsCount}/${models.length} sẵn sàng`}
          meta={loadedModelsCount > 0 ? `${loadedModelsCount} mô hình đã nạp vào bộ nhớ` : 'Chưa nạp sẵn trong bộ nhớ'}
          tone={readyModelsCount > 0 ? 'green' : 'amber'}
        />
      </div>

      <div className="system-overview-grid">
        <Card className="system-detail-card">
          <CardTitle
            icon={Server}
            title="Dịch vụ & cấu hình kết nối"
            action={<Pill tone={ready ? 'green' : 'amber'}>{ready ? 'Kết nối tốt' : 'Cần kiểm tra'}</Pill>}
          />
          <InfoRows
            rows={[
              ['Backend REST API', appConfig.apiBaseUrl],
              ['Kênh WebSocket', appConfig.wsBaseUrl],
              ['Chế độ xác thực', authLabel],
              ['AI Provider', model ? `${model.provider} (${model.providerType})` : 'Chưa kết nối'],
              ['Mô hình mặc định', model?.modelVersion ?? 'Chưa nạp'],
              ['Đồng bộ phiên DB / AI', `${system?.activeSessions ?? 0} phiên DB · ${aiActiveSessions ?? '—'} phiên AI`],
            ]}
          />
          {ready && aiActiveSessions !== null && system && system.activeSessions !== aiActiveSessions ? (
            <p className="system-inline-note">
              Số phiên DB ({system.activeSessions}) khác số luồng suy luận trực tiếp trên AI ({aiActiveSessions}) có thể do phiên phân tích video chạy nền hoặc phiên đang chờ đóng.
            </p>
          ) : null}
        </Card>

        <Card className="system-models-card">
          <CardTitle
            icon={Box}
            title={`Trạng thái mô hình AI (${models.length})`}
            action={(
              <Link to="/models" className="text-link home-models-link">
                Chi tiết <ArrowRight size={15} aria-hidden="true" />
              </Link>
            )}
          />
          {models.length > 0 ? (
            <div className="system-model-list">
              {models.map((item) => {
                const badge = modelBadge(item);
                return (
                  <Link
                    key={item.model_id}
                    to={`/models?model_id=${encodeURIComponent(item.model_id)}`}
                    className="system-model-row"
                  >
                    <div className="system-model-row-main">
                      <strong>{item.name}</strong>
                      <small>
                        {item.model_id} · {item.sample_frames} frame · cửa sổ {formatMs(item.window_ms)}
                        {item.latency_benchmark ? ` · CPU ${formatMs(item.latency_benchmark.cpu_median_ms)}` : ''}
                      </small>
                    </div>
                    <Pill tone={badge.tone}>{badge.label}</Pill>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="system-empty-block">
              {isLoading ? 'Đang tải danh sách mô hình...' : 'Chưa nhận được danh mục mô hình từ AI Service.'}
            </div>
          )}
        </Card>
      </div>

      <Card className="system-sessions-card">
        <CardTitle
          icon={Activity}
          title={`Phiên phân tích gần đây (${totalSessions})`}
          action={(
            <Link to="/history" className="text-link home-models-link">
              Xem tất cả lịch sử <ArrowRight size={15} aria-hidden="true" />
            </Link>
          )}
        />
        {sessionsError ? (
          <div className="notice warning inline-error-row" role="alert">
            <span>{sessionsError}</span>
            <button type="button" className="inline-retry-btn" onClick={refreshAll}>
              <RefreshCw size={14} aria-hidden="true" /> Thử lại
            </button>
          </div>
        ) : recentSessions.length > 0 ? (
          <div className="table-wrap">
            <table className="system-sessions-table">
              <thead>
                <tr>
                  <th>Mã phiên</th>
                  <th>Nguồn</th>
                  <th>Mô hình</th>
                  <th>Trạng thái</th>
                  <th>Thời gian tạo</th>
                </tr>
              </thead>
              <tbody>
                {recentSessions.map((item) => (
                  <tr key={item.id}>
                    <td className="linkish">
                      <Link to={`/history?session_id=${encodeURIComponent(item.id)}`} className="text-link">
                        #{item.id.slice(0, 8)}
                      </Link>
                    </td>
                    <td>{sessionSourceLabel(item.source)}</td>
                    <td>{item.modelId ?? item.modelVersion}</td>
                    <td><Pill tone={sessionStatusTone(item.status)}>{item.status}</Pill></td>
                    <td>{formatDateTime(item.startedAt ?? item.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="system-empty-block">
            {sessionsLoading ? 'Đang tải hoạt động phiên gần đây...' : 'Chưa có phiên phân tích nào được ghi nhận.'}
          </div>
        )}
      </Card>
    </PageShell>
  );
}
