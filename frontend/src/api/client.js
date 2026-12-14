import { clearWorkspaceCache } from './workspaceCache';
import axios from 'axios';

const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

function getCookie(name) {
  if (typeof document === 'undefined') return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

const api = axios.create({
  baseURL: BASE_URL,
  withCredentials: true,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
    'X-Requested-With': 'SpecPilot',
  },
});

api.interceptors.request.use((config) => {
  const csrfToken = getCookie('specpilot_csrf');
  if (csrfToken) {
    config.headers['X-CSRF-Token'] = csrfToken;
  }
  if (typeof window !== 'undefined') {
    config.headers['X-SpecPilot-Portal'] = window.location.pathname.startsWith('/client')
      ? 'client'
      : 'manager';
  }
  if (config.data instanceof FormData) {
    delete config.headers['Content-Type'];
  }
  return config;
});

api.interceptors.response.use(response => {
  if (response.config?.method !== 'get') clearWorkspaceCache();
  return response;
}, error => {
  if ([401, 403].includes(error.response?.status) || error.config?.method !== 'get') {
    clearWorkspaceCache();
  }
  return Promise.reject(error);
});

export function normalizeApiError(error) {
  if (!error) {
    return { message: 'An unexpected error occurred.', status: 0, code: 'UNKNOWN_ERROR', errors: [] };
  }

  if (error.response) {
    const { status, data } = error.response;
    return {
      status,
      code: data?.code || 'REQUEST_ERROR',
      message:
        data?.message ||
        (status >= 500
          ? 'The server encountered an unexpected error. Please try again later.'
          : 'Unable to process your request.'),
      field: data?.field || null,
      errors: Array.isArray(data?.errors) ? data.errors : [],
      retryAfterSeconds: data?.retryAfterSeconds,
      attemptsRemaining: data?.attemptsRemaining,
    };
  }

  if (error.code === 'ECONNABORTED') {
    return {
      status: 0,
      code: 'TIMEOUT',
      message: 'The request timed out. Please check your connection and try again.',
      errors: [],
    };
  }

  return {
    status: 0,
    code: 'NETWORK_ERROR',
    message: 'Unable to connect to the SpecPilot server. Please ensure the backend service is running.',
    errors: [],
  };
}

export default api;
