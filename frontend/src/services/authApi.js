import { readOnce } from '../api/workspaceCache';
import api from '../api/client';

export async function ensureCsrfToken() {
  return readOnce('/auth/csrf-token', () => api.get('/auth/csrf-token').then(r => r.data));
}

export async function registerManager({ name, email, password, confirmPassword }) {
  const { data } = await api.post('/auth/register', {
    name,
    email,
    password,
    confirmPassword,
  });
  return data;
}

export async function loginManager({ email, password, rememberMe = false }) {
  const { data } = await api.post('/auth/login', {
    email,
    password,
    rememberMe,
  });
  return data;
}

export async function fetchCurrentUser() {
  const { data } = await api.get('/auth/me');
  return data;
}

export async function fetchSessionUser() {
  return readOnce('/auth/session', () => api.get('/auth/session').then(r => r.data));
}

export async function logoutManager() {
  const { data } = await api.post('/auth/logout');
  return data;
}

export async function requestPasswordReset(email) {
  const { data } = await api.post('/auth/forgot-password', { email });
  return data;
}

export async function verifyResetOtp({ email, otp }) {
  const { data } = await api.post('/auth/verify-otp', { email, otp });
  return data;
}

export async function resendResetOtp(email) {
  const { data } = await api.post('/auth/resend-otp', { email });
  return data;
}

export async function checkResetSession() {
  const { data } = await api.get('/auth/reset-session');
  return data;
}

export async function resetPassword({ password, confirmPassword }) {
  const { data } = await api.post('/auth/reset-password', {
    password,
    confirmPassword,
  });
  return data;
}

export async function fetchGoogleLinkSession() {
  const { data } = await api.get('/auth/google/link-session');
  return data;
}

export async function confirmGoogleLink(password) {
  const { data } = await api.post('/auth/google/link', { password });
  return data;
}

export async function cancelGoogleLink() {
  const { data } = await api.post('/auth/google/link/cancel');
  return data;
}
