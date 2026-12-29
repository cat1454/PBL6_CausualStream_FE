import { appConfig } from '@/infrastructure/config/appConfig';

export interface LocalIdentity { email: string; csrf_token: string }
export interface LocalAuthConfig { registration_enabled: boolean; password_reset_enabled: boolean }

let csrfToken: string | null = null;

export const getLocalCsrfToken = () => csrfToken;
export function clearLocalCsrfToken(): void { csrfToken = null; }

interface ErrorEnvelope { error?: { code?: string; message?: string } }

const passwordChangeErrors: Record<string, string> = {
  INCORRECT_CURRENT_PASSWORD: 'Mật khẩu hiện tại không đúng.',
  PASSWORD_UNCHANGED: 'Mật khẩu mới phải khác mật khẩu hiện tại.',
  WEAK_PASSWORD: 'Mật khẩu mới cần ít nhất 12 ký tự và tối đa 1024 byte.',
  INVALID_PASSWORD_CHANGE: 'Kiểm tra lại mật khẩu hiện tại và mật khẩu mới.',
  PASSWORD_CHANGE_CONFLICT: 'Tài khoản vừa thay đổi. Hãy tải lại trang và thử lại.',
  TOO_MANY_REQUESTS: 'Bạn đã thử quá nhiều lần. Hãy thử lại sau.',
  CSRF_INVALID: 'Hãy tải lại trang rồi thử lại.',
};

async function authRequest<T>(path: string, method = 'GET', body?: object, csrf = false): Promise<T> {
  const response = await fetch(`${appConfig.apiBaseUrl}/api/v1/auth${path}`, {
    method,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(csrf && csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json().catch(() => null) as (T & ErrorEnvelope) | null;
  if (path === '/password-change' && !response.ok) {
    if (response.status === 401) {
      window.dispatchEvent(new Event('causalstream:auth-expired'));
    }
    throw new Error(passwordChangeErrors[result?.error?.code ?? ''] ?? 'Không thể đổi mật khẩu. Hãy thử lại.');
  }
  if (!result) throw new Error('Không thể kết nối tới Backend.');
  if (!response.ok) throw new Error(result.error?.message ?? 'Không thể kết nối tới Backend.');
  return result;
}

export async function localAuthConfig(): Promise<LocalAuthConfig> {
  return authRequest<LocalAuthConfig>('/config');
}

export async function localMe(): Promise<LocalIdentity> {
  const identity = await authRequest<LocalIdentity>('/me');
  csrfToken = identity.csrf_token;
  return identity;
}

export async function localLogin(email: string, password: string): Promise<LocalIdentity> {
  const identity = await authRequest<LocalIdentity>('/login', 'POST', { email, password });
  csrfToken = identity.csrf_token;
  return identity;
}

export async function localLogout(): Promise<void> {
  try { await authRequest('/logout', 'POST', undefined, true); }
  finally { csrfToken = null; }
}

export async function localRegister(email: string): Promise<void> {
  await authRequest('/register', 'POST', { email });
}

export async function localVerifyEmail(token: string, password: string): Promise<void> {
  await authRequest('/verify-email', 'POST', { token, password });
}

export async function localRequestPasswordReset(email: string): Promise<void> {
  await authRequest('/password-reset/request', 'POST', { email });
}

export async function localConfirmPasswordReset(token: string, password: string): Promise<void> {
  await authRequest('/password-reset/confirm', 'POST', { token, password });
}

export async function localChangePassword(currentPassword: string, newPassword: string): Promise<void> {
  await authRequest('/password-change', 'POST', {
    current_password: currentPassword,
    new_password: newPassword,
  }, true);
}
