import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity, ArrowRight, BarChart3, Box, Check, Clock3, Columns3,
  FileText, RefreshCw, Star,
} from 'lucide-react';
import type { ModelCatalogItem } from '@/domain/entities/analysis';
import { causalStreamRepository } from '@/infrastructure/di/container';
import { Button, Card, CardTitle, InfoRows, PageHeader, PageShell, Pill, StatCard } from '@/presentation/components';
import { DEFAULT_MODEL_STORAGE_KEY } from '@/presentation/features/live/ModelPicker';
import { useBackendOverview } from '@/presentation/hooks/useBackendOverview';
import { useModelActivity } from './useModelActivity';

const formatMs = (value: number | null | undefined): string => value == null
  ? 'Chưa có' : `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(value)} ms`;

const formatInterval = (value: number | null | undefined): string => {
  if (value == null) return 'Chưa có';
  if (value >= 1000) {
    return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(value / 1000)} giây`;
  }
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(value)} ms`;
};

const formatDate = (value: string | null | undefined): string => value
  ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))
  : 'Chưa có phiên';

const outputLabel: Record<string, string> = {
  caption: 'Caption', micro_step: 'Bước phân tích',
  scene_popup: 'Cảnh mới', chapter_summary: 'Tóm tắt chương',
  bbox: 'Khung người', person_caption: 'Mô tả người',
  scene_caption: 'Mô tả cảnh', action_event: 'Sự kiện hành động',
};

const modelBadge = (model: ModelCatalogItem): { label: string; tone: 'green' | 'blue' | 'amber' | 'gray' } => {
  if (!model.available) return { label: 'Thiếu trọng số', tone: 'amber' };
  if (model.loaded) return { label: 'Đang nạp', tone: 'green' };
  if (!model.streaming_ready) return { label: 'Chưa hỗ trợ stream', tone: 'gray' };
  return { label: 'Sẵn sàng', tone: 'blue' };
};

const metricLabel: Record<string, string> = {
  bleu1: 'BLEU-1', bleu2: 'BLEU-2', bleu3: 'BLEU-3', bleu4: 'BLEU-4',
  meteor: 'METEOR', rouge_l: 'ROUGE-L', cider: 'CIDEr',
  verb_acc: 'Verb accuracy', same_cam_grounding: 'Grounding · cùng camera',
  directional_rev_grounding: 'Grounding · đảo hướng',
  black_silence_rate: 'Tỷ lệ im lặng · frame đen',
  task1_bleu1: 'Task 1 · BLEU-1', task1_bleu2: 'Task 1 · BLEU-2',
  task1_bleu4: 'Task 1 · BLEU-4', task1_rouge_l: 'Task 1 · ROUGE-L',
  task1_cider: 'Task 1 · CIDEr', task2_avg_chapters: 'Task 2 · số chương trung bình',
  task2_loc_f1: 'Task 2 · Localization F1', task2_bleu4: 'Task 2 · BLEU-4',
  task2_meteor: 'Task 2 · METEOR', task2_cider: 'Task 2 · CIDEr',
  task2_soda_c: 'Task 2 · SODA-C',
  boundary_f1_4s: 'Boundary F1 @4s',
  boundary_f1_4s_uca: 'Boundary F1 @4s · UCA',
  boundary_f1_4s_charades: 'Boundary F1 @4s · Charades',
};

const formatScore = (value: number) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 }).format(value);

export function ModelComparisonPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlModelId = searchParams.get('model_id') ?? '';
  const { system, error: overviewError, isLoading: overviewLoading, refresh } = useBackendOverview();
  const [models, setModels] = useState<ModelCatalogItem[]>([]);
  const [selectedModelId, setSelectedModelId] = useState(urlModelId);
  const [viewMode, setViewMode] = useState<'detail' | 'compare'>('detail');
  const [defaultModelId, setDefaultModelId] = useState(() => window.localStorage.getItem(DEFAULT_MODEL_STORAGE_KEY) ?? '');
  const [catalogError, setCatalogError] = useState('');
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const { activity, isLoading: activityLoading, error: activityError } = useModelActivity(
    viewMode === 'detail' ? selectedModelId : undefined,
    revision,
  );

  const selectModel = (modelId: string) => {
    setSelectedModelId(modelId);
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (modelId) next.set('model_id', modelId);
      else next.delete('model_id');
      return next;
    }, { replace: true });
  };

  useEffect(() => {
    if (urlModelId && urlModelId !== selectedModelId) {
      setSelectedModelId(urlModelId);
    }
  }, [urlModelId, selectedModelId]);

  useEffect(() => {
    const controller = new AbortController();
    setCatalogLoading(true);
    setCatalogError('');
    causalStreamRepository.listModels(controller.signal)
      .then((items) => {
        if (controller.signal.aborted) return;
        setModels(items);
        setSelectedModelId((current) => items.some((item) => item.model_id === current)
          ? current : items[0]?.model_id ?? '');
      })
      .catch(() => { if (!controller.signal.aborted) setCatalogError('Không thể tải danh mục mô hình từ Backend.'); })
      .finally(() => { if (!controller.signal.aborted) setCatalogLoading(false); });
    return () => controller.abort();
  }, [revision]);

  const selected = models.find((item) => item.model_id === selectedModelId);
  const refreshAll = () => { refresh(); setRevision((value) => value + 1); };

  const setAsDefault = (modelId: string) => {
    window.localStorage.setItem(DEFAULT_MODEL_STORAGE_KEY, modelId);
    setDefaultModelId(modelId);
  };

  const combinedError = catalogError || overviewError || activityError;

  return (
    <PageShell>
      <PageHeader
        title="Báo cáo mô hình AI"
        action={(
          <div className="control-row">
            <Pill tone={system?.aiService.status === 'ONLINE' ? 'green' : 'amber'}>
              AI Service: {system?.aiService.status ?? 'Đang kiểm tra'}
            </Pill>
            <Button icon={RefreshCw} variant="secondary" onClick={refreshAll} disabled={overviewLoading || catalogLoading || activityLoading}>
              Làm mới
            </Button>
          </div>
        )}
      />

      {combinedError ? (
        <div className="notice warning inline-error-row" role="alert">
          <span>{combinedError}</span>
          <button type="button" className="inline-retry-btn" onClick={refreshAll}>
            <RefreshCw size={14} aria-hidden="true" /> Thử lại
          </button>
        </div>
      ) : null}

      {catalogLoading && models.length === 0 ? (
        <Card><p className="muted">Đang tải danh mục mô hình AI...</p></Card>
      ) : models.length > 0 ? (
        <>
          <div className="model-view-bar">
            <div className="segmented" role="tablist" aria-label="Chế độ xem báo cáo mô hình">
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'detail'}
                className={viewMode === 'detail' ? 'active' : ''}
                onClick={() => setViewMode('detail')}
              >
                <Box size={15} aria-hidden="true" /> Chi tiết mô hình
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'compare'}
                className={viewMode === 'compare' ? 'active' : ''}
                onClick={() => setViewMode('compare')}
              >
                <Columns3 size={15} aria-hidden="true" /> So sánh tất cả ({models.length})
              </button>
            </div>
          </div>

          {viewMode === 'compare' ? (
            <Card className="table-card">
              <CardTitle icon={Columns3} title="Bảng so sánh các mô hình AI" />
              <div className="table-wrap">
                <table className="model-compare-table">
                  <thead>
                    <tr>
                      <th>Mô hình</th>
                      <th>Trạng thái</th>
                      <th>Khung hình</th>
                      <th>Nhịp lấy ảnh</th>
                      <th>Cửa sổ</th>
                      <th>Loại kết quả</th>
                      <th>CPU · trung vị</th>
                      <th>MPS · trung vị</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {models.map((item) => {
                      const badge = modelBadge(item);
                      const isDefault = defaultModelId === item.model_id;
                      return (
                        <tr key={item.model_id}>
                          <td>
                            <strong>{item.name}</strong>
                            <div className="muted">{item.model_id}{isDefault ? ' · Mặc định' : ''}</div>
                          </td>
                          <td><Pill tone={badge.tone}>{badge.label}</Pill></td>
                          <td>{item.sample_frames} frame</td>
                          <td>{formatInterval(item.frame_interval_ms)}</td>
                          <td>{formatInterval(item.window_ms)}</td>
                          <td className="col-message">{item.output_types.map((type) => outputLabel[type] ?? type).join(', ')}</td>
                          <td>{item.latency_benchmark ? formatMs(item.latency_benchmark.cpu_median_ms) : '—'}</td>
                          <td>{item.latency_benchmark ? formatMs(item.latency_benchmark.mps_median_ms) : '—'}</td>
                          <td className="col-compact">
                            <button
                              type="button"
                              className="inline-retry-btn"
                              onClick={() => { selectModel(item.model_id); setViewMode('detail'); }}
                            >
                              Xem chi tiết
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : (
            <>
              <div className="model-catalog-grid">
                {models.map((item) => {
                  const badge = modelBadge(item);
                  const isDefault = defaultModelId === item.model_id;
                  return (
                    <button
                      type="button"
                      key={item.model_id}
                      className={`model-catalog-item ${selectedModelId === item.model_id ? 'selected' : ''}`}
                      aria-pressed={selectedModelId === item.model_id}
                      onClick={() => selectModel(item.model_id)}
                    >
                      <div className="model-catalog-item-top">
                        <strong>{item.name}</strong>
                        <div className="model-catalog-badges">
                          {isDefault ? <Pill tone="gray">Mặc định</Pill> : null}
                          <Pill tone={badge.tone}>{badge.label}</Pill>
                        </div>
                      </div>
                      <small>{item.model_id} · {item.sample_frames} frame · cửa sổ {formatInterval(item.window_ms)}</small>
                      <small>{item.output_types.map((type) => outputLabel[type] ?? type).join(', ')}</small>
                      {item.latency_benchmark ? (
                        <small>
                          CPU {formatMs(item.latency_benchmark.cpu_median_ms)} · MPS {formatMs(item.latency_benchmark.mps_median_ms)}
                          {item.latency_benchmark.mps_experimental ? ' (thử nghiệm)' : ''}
                        </small>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {selected ? (() => {
                const badge = modelBadge(selected);
                const isDefault = defaultModelId === selected.model_id;
                const canBeDefault = selected.available && selected.streaming_ready;
                return (
                  <>
                    <div className="model-detail-grid">
                      <Card className="model-overview-card">
                        <CardTitle
                          icon={Box}
                          title={selected.name}
                          action={<Pill tone={badge.tone}>{badge.label}</Pill>}
                        />
                        <InfoRows rows={[
                          ['Mã mô hình', selected.model_id],
                          ['Khung hình đầu vào', `${selected.sample_frames} frame`],
                          ['Nhịp lấy khung hình', formatInterval(selected.frame_interval_ms)],
                          ['Cửa sổ phân tích', formatInterval(selected.window_ms)],
                          ['Khoảng cách suy luận', formatInterval(selected.inference_interval_ms)],
                          ['Loại kết quả', selected.output_types.map((type) => outputLabel[type] ?? type).join(', ')],
                          ['Hỗ trợ trực tiếp', selected.streaming_ready ? 'Có' : 'Không'],
                          ['Phiên gần nhất', formatDate(activity?.lastSessionAt)],
                        ]} />
                        <div className="model-actions-bar">
                          {canBeDefault ? (
                            isDefault ? (
                              <Pill tone="green"><Check size={14} aria-hidden="true" /> Đang là mô hình mặc định</Pill>
                            ) : (
                              <Button icon={Star} variant="secondary" onClick={() => setAsDefault(selected.model_id)}>
                                Đặt làm mặc định
                              </Button>
                            )
                          ) : null}
                          <Link to={`/history?model_id=${encodeURIComponent(selected.model_id)}`} className="text-link home-models-link">
                            Xem lịch sử phiên <ArrowRight size={15} aria-hidden="true" />
                          </Link>
                        </div>
                      </Card>

                      {selected.latency_benchmark ? (
                        <Card className="model-benchmark-card">
                          <CardTitle icon={Clock3} title="Benchmark độ trễ" />
                          <div className="summary-grid model-benchmark-grid">
                            <StatCard icon={Clock3} label="CPU · trung vị" value={formatMs(selected.latency_benchmark.cpu_median_ms)} meta={`${selected.latency_benchmark.observations} lần đo`} tone="blue" />
                            <StatCard icon={Clock3} label={selected.latency_benchmark.mps_experimental ? 'MPS thử nghiệm · trung vị' : 'MPS · trung vị'} value={formatMs(selected.latency_benchmark.mps_median_ms)} meta={selected.latency_benchmark.input_description} tone="purple" />
                          </div>
                          <small>Đo trên {selected.latency_benchmark.hardware} ({selected.latency_benchmark.measured_at})</small>
                        </Card>
                      ) : selected.model_id === 'causal_edge_live' ? (
                        <Card className="model-benchmark-card">
                          <CardTitle icon={Clock3} title="Đo thử trên MacBook M4 Pro" />
                          <p>Với 6 giây đầu của video1.mp4 ở 640×360, pipeline lai MPS/CPU mất 10,57 giây khi phân tích tối đa 4 người.</p>
                        </Card>
                      ) : null}
                    </div>

                    {selected.training_evaluation?.length ? (
                      <Card className="model-training-card">
                        <CardTitle icon={BarChart3} title="Kết quả đánh giá huấn luyện" />
                        {selected.training_evaluation.map((snapshot) => (
                          <section key={snapshot.dataset}>
                            <h3>{snapshot.dataset}{snapshot.epoch != null ? ` · epoch ${snapshot.epoch}` : ''}</h3>
                            <div className="training-metrics">
                              {Object.entries(snapshot.metrics).map(([key, value]) => (
                                <div key={key}><span>{metricLabel[key] ?? key}</span><strong>{formatScore(value)}</strong></div>
                              ))}
                            </div>
                          </section>
                        ))}
                      </Card>
                    ) : null}

                    <div className="summary-grid model-activity-grid">
                      <StatCard icon={Activity} label="Phiên đã lưu" value={activityLoading ? '...' : String(activity?.sessionCount ?? 0)} meta={`Khảo sát ${activity?.sampledSessions ?? 0} phiên gần nhất`} />
                      <StatCard icon={FileText} label="Mô tả đã lưu" value={activityLoading ? '...' : String(activity?.captionCount ?? 0)} meta="Trong các phiên khảo sát" tone="green" />
                      <StatCard icon={Clock3} label="Suy luận P50" value={activityLoading ? '...' : formatMs(activity?.p50InferenceMs)} meta={`${activity?.inferenceSamples ?? 0} mẫu có thời gian`} tone="blue" />
                      <StatCard icon={BarChart3} label="Suy luận P95" value={activityLoading ? '...' : formatMs(activity?.p95InferenceMs)} meta="Thời gian suy luận" tone="purple" />
                    </div>
                  </>
                );
              })() : null}
            </>
          )}
        </>
      ) : !catalogError ? (
        <Card><p>Chưa có mô hình trong danh mục.</p></Card>
      ) : null}
    </PageShell>
  );
}
