import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { AnalysisSession, BackendSessionStatus } from '@/domain/entities/analysis';
import { Card, Pill } from '@/presentation/components';

interface SessionDetailsProps {
  session: AnalysisSession | null;
  eventsCount: number;
  hasAnalysisWindows?: boolean;
  analysisWindowCount?: number;
  analysisActionCount?: number;
}

const formatDateTime = (value: string | null): string =>
  value ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'medium' }).format(new Date(value)) : 'Chưa kết thúc';

const statusTone = (status: BackendSessionStatus): 'green' | 'amber' | 'red' | 'gray' => {
  if (status === 'ACTIVE') return 'green';
  if (status === 'FAILED') return 'red';
  if (status === 'CREATED' || status === 'PAUSED') return 'amber';
  return 'gray';
};

export function SessionDetails({
  session,
  eventsCount,
  hasAnalysisWindows = false,
  analysisWindowCount = 0,
  analysisActionCount = 0,
}: SessionDetailsProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [session?.id]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  if (!session) {
    return (
      <Card className="session-summary-strip">
        <p className="muted">Chọn một phiên ở danh sách bên trái để xem chi tiết.</p>
      </Card>
    );
  }

  const copyId = () => {
    void navigator.clipboard?.writeText(session.id)
      .then(() => setCopied(true))
      .catch(() => undefined);
  };

  return (
    <Card className="session-summary-strip">
      <div className="session-summary-top">
        <div className="session-summary-heading">
          <h2>{session.source === 'VIDEO' ? 'Phiên video tệp' : 'Phiên trực tiếp'} · {session.modelId ?? session.modelVersion}</h2>
          <Pill tone={statusTone(session.status)}>{session.status}</Pill>
        </div>
        <button
          type="button"
          className="inline-retry-btn"
          onClick={copyId}
          title={session.id}
          aria-label={`Sao chép mã phiên ${session.id}`}
        >
          {copied ? <><Check size={14} aria-hidden="true" /> Đã chép</> : <><Copy size={14} aria-hidden="true" /> #{session.id.slice(0, 8)}</>}
        </button>
      </div>
      <dl className="session-meta-grid">
        <div>
          <dt>Bắt đầu</dt>
          <dd>{formatDateTime(session.startedAt ?? session.createdAt)}</dd>
        </div>
        <div>
          <dt>Kết thúc</dt>
          <dd>{formatDateTime(session.endedAt)}</dd>
        </div>
        <div>
          <dt>Phiên bản mô hình</dt>
          <dd>{session.modelVersion}</dd>
        </div>
        <div>
          <dt>{hasAnalysisWindows ? 'Kết quả phân tích' : 'Sự kiện đã lưu'}</dt>
          <dd>
            {hasAnalysisWindows
              ? `${analysisActionCount} hành động · ${analysisWindowCount} cụm`
              : `${eventsCount} sự kiện`}
          </dd>
        </div>
        {session.finalizationPending ? (
          <div>
            <dt>Tóm tắt cuối</dt>
            <dd>Đang chờ AI kết nối lại</dd>
          </div>
        ) : null}
      </dl>
    </Card>
  );
}
