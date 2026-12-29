import { useState, type FormEvent } from 'react';
import { KeyRound } from 'lucide-react';
import { localChangePassword } from '@/infrastructure/auth/localAuth';
import { Button, Card, CardTitle } from '@/presentation/components';

export function ChangePasswordForm() {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const form = event.currentTarget;
    const fields = new FormData(form);
    const currentPassword = String(fields.get('currentPassword') ?? '');
    const newPassword = String(fields.get('newPassword') ?? '');
    setError('');
    setSaved(false);

    if (newPassword !== fields.get('confirmPassword')) {
      setError('Mật khẩu nhập lại không khớp.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('Mật khẩu mới phải khác mật khẩu hiện tại.');
      return;
    }

    setSubmitting(true);
    try {
      await localChangePassword(currentPassword, newPassword);
      form.reset();
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof TypeError ? 'Không kết nối được tới Backend. Hãy thử lại.' :
        reason instanceof Error ? reason.message : 'Không thể đổi mật khẩu. Hãy thử lại.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardTitle icon={KeyRound} title="Đổi mật khẩu" />
      <form className="settings-password-form" onSubmit={(event) => { void submit(event); }}>
        <label>
          Mật khẩu hiện tại
          <input type="password" name="currentPassword" autoComplete="current-password"
            required maxLength={1024} disabled={submitting} />
        </label>
        <label>
          Mật khẩu mới
          <input type="password" name="newPassword" autoComplete="new-password" required minLength={12}
            maxLength={1024} disabled={submitting} aria-describedby="settings-password-hint" />
        </label>
        <small id="settings-password-hint">Dùng ít nhất 12 ký tự. Các phiên đăng nhập khác sẽ bị đăng xuất.</small>
        <label>
          Nhập lại mật khẩu mới
          <input type="password" name="confirmPassword" autoComplete="new-password" required minLength={12}
            maxLength={1024} disabled={submitting} />
        </label>
        {error ? <div className="notice" role="alert">{error}</div> : null}
        {saved ? <div className="notice success" role="status">Đã đổi mật khẩu.</div> : null}
        <div className="control-row">
          <Button type="submit" disabled={submitting}>{submitting ? 'Đang lưu…' : 'Đổi mật khẩu'}</Button>
        </div>
      </form>
    </Card>
  );
}
