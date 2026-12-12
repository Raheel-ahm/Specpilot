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
  const { data } = await api.get('/client/auth/me');
  return data;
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
