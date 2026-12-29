import { Link } from 'react-router-dom';
import {
  Activity, AlertTriangle, ArrowRight, BarChart3, Box, CheckCircle2, RefreshCw, Video,
} from 'lucide-react';
import type { ModelCatalogItem } from '@/domain/entities/analysis';
import { PageShell, Pill } from '@/presentation/components';
import { useBackendOverview } from '@/presentation/hooks/useBackendOverview';

const outputLabel: Record<string, string> = {
  caption: 'Caption',
  micro_step: 'Bước phân tích',
  scene_popup: 'Cảnh mới',
  chapter_summary: 'Tóm tắt chương',
  bbox: 'Khung người',
  person_caption: 'Mô tả người',
  scene_caption: 'Mô tả cảnh',
  action_event: 'Sự kiện hành động',
};

const modelBadge = (item: ModelCatalogItem): { label: string; tone: 'green' | 'blue' | 'amber' | 'gray' } => {
  if (!item.available) return { label: 'Thiếu trọng số', tone: 'amber' };
  if (item.loaded) return { label: 'Đang nạp', tone: 'green' };
  if (!item.streaming_ready) return { label: 'Chưa hỗ trợ stream', tone: 'gray' };
  return { label: 'Sẵn sàng', tone: 'blue' };
};

export function HomePage() {
  const { model, models, system, error, isLoading, refresh } = useBackendOverview({ includeModels: true });
  const aiOnline = system?.aiService.status === 'ONLINE';
  const backendOnline = system?.backend.status === 'ONLINE';
  const ready = backendOnline && aiOnline;
  const readyModelsCount = models.filter((item) => item.available && item.streaming_ready).length;

  return (
    <PageShell>
      <section className="hero-section">
        <div className="hero-copy">
          <h1>
            Causal<span>Stream</span>
          </h1>
          <h2>Trợ lý thị giác thời gian thực với AI</h2>
          <p>
            Hệ thống nhận biết hành động từ camera và video, sinh mô tả theo thời gian thực và lưu ảnh minh chứng.
          </p>
        </div>
        <div className="action-card-grid">
          <Link to="/live" className="mode-card research">
            <div className="round-icon"><BarChart3 size={30} aria-hidden="true" /></div>
            <div>
              <strong>Phân tích trực tiếp</strong>
              <span>Kết nối camera, chia sẻ tab hoặc livestream YouTube để nhận mô tả hành động tức thì.</span>
              <em>Bắt đầu trực tiếp</em>
            </div>
          </Link>
          <Link to="/video-analysis" className="mode-card secondary-mode">
            <div className="round-icon"><Video size={30} aria-hidden="true" /></div>
            <div>
              <strong>Phân tích tệp video</strong>
              <span>Tải video MP4, WebM hoặc MOV lên để phân tích chạy nền và xem ảnh minh chứng trong Lịch sử.</span>
              <em>Tải video lên</em>
            </div>
          </Link>
        </div>
      </section>

      <section className="home-status-panel" aria-label="Trạng thái dịch vụ và danh sách mô hình AI">
        <div className="home-status-summary">
          <div className="home-status-metrics">
            <div className="home-status-item">
              <span className={`live-dot ${aiOnline ? '' : 'is-offline'}`} />
              <strong>AI Service: <b>{isLoading ? 'Đang kiểm tra...' : aiOnline ? 'Sẵn sàng' : 'Chưa kết nối'}</b></strong>
            </div>
            <div className="home-status-item">
              <Box size={18} aria-hidden="true" />
              <strong>
                Mô hình sẵn sàng: <b>{isLoading && !models.length ? '...' : `${readyModelsCount}/${models.length}`}</b>
              </strong>
            </div>
            <div className="home-status-item">
              <Activity size={18} aria-hidden="true" />
              <strong>Phiên đang hoạt động: <b>{system?.activeSessions ?? '—'}</b></strong>
            </div>
          </div>
          <div className="status-strip-action">
            {isLoading ? (
              <Pill tone="blue">Đang kiểm tra dịch vụ...</Pill>
            ) : ready ? (
              <Pill tone="green"><CheckCircle2 size={16} aria-hidden="true" /> Hệ thống sẵn sàng</Pill>
            ) : (
              <div className="inline-error-row">
                <Pill tone={error ? 'red' : 'amber'}>
                  <AlertTriangle size={16} aria-hidden="true" /> {error ? 'Mất kết nối dịch vụ' : 'Một số dịch vụ chưa sẵn sàng'}
                </Pill>
                <button type="button" className="inline-retry-btn" onClick={refresh}>
                  <RefreshCw size={14} aria-hidden="true" /> Thử lại
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="home-models-section">
          <div className="home-models-header">
            <span className="home-models-heading">
              <Box size={16} aria-hidden="true" />
              Tất cả mô hình AI ({models.length})
            </span>
            <Link to="/models" className="text-link home-models-link">
              Xem báo cáo mô hình <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
          {models.length > 0 ? (
            <div className="home-models-grid">
              {models.map((item) => {
                const badge = modelBadge(item);
                const outputs = item.output_types.map((type) => outputLabel[type] ?? type).join(', ');
                return (
                  <Link
                    key={item.model_id}
                    to={`/models?model_id=${encodeURIComponent(item.model_id)}`}
                    className={`home-model-card ${item.loaded ? 'is-loaded' : ''}`}
                  >
                    <div className="home-model-card-top">
                      <strong>{item.name}</strong>
                      <Pill tone={badge.tone}>{badge.label}</Pill>
                    </div>
                    <small className="home-model-meta">
                      {item.model_id} · {item.sample_frames} frame
                    </small>
                    <small className="home-model-outputs">{outputs}</small>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="home-models-empty">
              {isLoading
                ? 'Đang tải danh sách mô hình từ hệ thống...'
                : model?.modelVersion
                  ? `Mô hình mặc định hiện tại: ${model.modelVersion}.`
                  : 'Chưa có mô hình nào từ AI Service.'}
            </div>
          )}
        </div>
      </section>
    </PageShell>
  );
}
