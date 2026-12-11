// Public, unauthenticated API client for the neighbor-mail landing page.
// Uses its own axios instance so no Authorization header is ever attached.
import axios from 'axios';
import { createMockApi } from './neighborMailMock';

const API_ROOT = (process.env.NEXT_PUBLIC_API_BASE_URL || 'https://ccbe.onrender.com').replace(/\/$/, '');

const http = axios.create({
  baseURL: `${API_ROOT}/api/neighbor-mail/public/home`,
  timeout: 20000,
  headers: { 'Content-Type': 'application/json' },
  withCredentials: false,
});

const path = (token, suffix = '') => `/${encodeURIComponent(token)}/${suffix}`;

export function createLiveApi(token) {
  return {
    getHome: () => http.get(path(token)).then((r) => r.data),
    render: (body) => http.post(path(token, 'render/'), body).then((r) => r.data),
    submitLead: (body) => http.post(path(token, 'lead/'), body).then((r) => r.data),
    // Fire-and-forget: never surfaces errors.
    event: (body) => {
      http.post(path(token, 'event/'), body).catch(() => {});
    },
  };
}

export function createApi(token, { mock = false } = {}) {
  return mock ? createMockApi() : createLiveApi(token);
}
