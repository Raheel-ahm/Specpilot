import { readOnce } from '../api/workspaceCache';
import api from '../api/client';

export async function getClientInvitation(token) {
  const { data } = await api.get(`/client/invitations/${encodeURIComponent(token)}`);
  return data;
}

export async function activateClientInvitation(token, payload = {}) {
  const { data } = await api.post(`/client/invitations/${encodeURIComponent(token)}/activate`, payload);
  return data;
}

export async function loginClient({ email, password, rememberMe = false }) {
  const { data } = await api.post('/client/auth/login', {
    email,
    password,
    rememberMe,
  });
  return data;
}

export async function fetchClientMe() {
  return readOnce('/client/auth/me', () => api.get('/client/auth/me').then(r => r.data));
}

export async function logoutClient() {
  const { data } = await api.post('/client/auth/logout');
  return data;
}

export async function changeClientPassword({ currentPassword, newPassword, confirmPassword }) {
  const { data } = await api.post('/client/auth/change-password', {
    currentPassword,
    newPassword,
    confirmPassword,
  });
  return data;
}

// --- Client OTP Password Recovery ---

export async function clientForgotPassword(email) {
  const { data } = await api.post('/client/auth/forgot-password', { email });
  return data;
}

export async function clientResendOtp(email) {
  const { data } = await api.post('/client/auth/resend-otp', { email });
  return data;
}

export async function clientVerifyOtp({ email, otp }) {
  const { data } = await api.post('/client/auth/verify-otp', { email, otp });
  return data;
}

export async function checkClientResetSession() {
  return readOnce('/client/auth/reset-session', () => api.get('/client/auth/reset-session').then(r => r.data));
}

export async function clientResetPassword({ newPassword, confirmPassword }) {
  const { data } = await api.post('/client/auth/reset-password', {
    newPassword,
    confirmPassword,
  });
  return data;
}

// --- Client Project Summary & Notifications ---

export async function fetchClientProjectSummary(projectId) {
  const url = `/client/projects/${encodeURIComponent(projectId)}/summary`;
  return readOnce(url, () => api.get(url).then(r => r.data), 12000);
}

export async function fetchClientSharedRequirements(projectId) {
  const url = `/client/projects/${encodeURIComponent(projectId)}/requirements`;
  return readOnce(url, () => api.get(url).then(r => r.data), 12000);
}

export async function fetchClientNotifications() {
  return readOnce('/client/notifications', () => api.get('/client/notifications').then(r => r.data), 12000);
}

export async function markClientNotificationRead(notificationId) {
  const { data } = await api.patch(`/client/notifications/${encodeURIComponent(notificationId)}/read`);
  return data;
}

export async function markAllClientNotificationsRead() {
  const { data } = await api.patch('/client/notifications/read-all');
  return data;
}

export async function sendClarification(req, text) {
  const { data } = await api.post(
    `/client/projects/${encodeURIComponent(req.projectId)}/requirements/${encodeURIComponent(req.id)}/clarification`,
    { text, sharedAt: req.sharedAt }
  );
  return data.reply;
}
