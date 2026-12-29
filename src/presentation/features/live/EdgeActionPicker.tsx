import { useEffect, useState } from 'react';
import { listVideoActions } from '@/adapters/api/videoJobs';

interface Props {
  value: string[];
  onChange: (actions: string[]) => void;
  disabled?: boolean;
  context?: 'live' | 'video';
}

export function EdgeActionPicker({ value, onChange, disabled = false, context = 'video' }: Props) {
  const [actions, setActions] = useState<Array<{ id: string; name: string }>>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void listVideoActions(controller.signal).then((response) => {
      if (!controller.signal.aborted) { setActions(response.items); setError(''); }
    }).catch(() => { if (!controller.signal.aborted) setError('Không tải được danh sách hành động Edge.'); });
    return () => controller.abort();
  }, []);

  return <details className="video-action-policy">
    <summary>Ảnh minh chứng: {value.length ? `${value.length} hành động đã chọn` : 'mọi hành động Edge xác định được'}</summary>
    <p>{context === 'live'
      ? 'Caption và mốc thời gian hiển thị trực tiếp. Ảnh minh chứng cho hành động đã chọn sẽ được lưu để xem lại trong Lịch sử.'
      : 'Caption và mốc thời gian vẫn được lưu. Chỉ hành động được chọn và có khung đúng người mới tạo ảnh minh chứng.'}</p>
    {error ? <small role="alert">{error}</small> : null}
    <div className="video-action-options">
      {actions.map((action) => <label key={action.id}>
        <input type="checkbox" disabled={disabled} checked={value.includes(action.id)}
          onChange={(event) => onChange(event.target.checked
            ? [...value, action.id] : value.filter((id) => id !== action.id))} />
        {action.name}
      </label>)}
    </div>
    <button type="button" className="inline-retry-btn" disabled={disabled}
      onClick={() => onChange([])}>Bỏ chọn: lưu mọi hành động xác định</button>
  </details>;
}
