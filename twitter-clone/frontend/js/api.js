// API_BASE_URL is the backend origin; local development uses the same origin.
const API_BASE = window.API_BASE_URL
  ? `${window.API_BASE_URL.replace(/\/+$/, '')}/api`
  : '/api';

function getToken() {
  return localStorage.getItem('token');
}

function setToken(token) {
  localStorage.setItem('token', token);
}

function clearToken() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
}

function getCurrentUser() {
  const raw = localStorage.getItem('user');
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    clearToken();
    return null;
  }
}

function setCurrentUser(user) {
  localStorage.setItem('user', JSON.stringify(user));
}

// Generic wrapper around fetch() that adds the JWT and handles errors
async function apiRequest(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  } catch (error) {
    console.error('[api network] Request failed', {
      method: (options.method || 'GET').toUpperCase(),
      path,
      apiBase: API_BASE,
      frontendOrigin: window.location.origin,
      errorName: error instanceof Error ? error.name : 'UnknownError',
    });
    throw new Error('Unable to reach the server. Check the backend URL and CORS settings.');
  }

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    if (res.status === 401 && token) clearToken();
    const logError = res.status >= 500 ? console.error : console.warn;
    logError(`[api ${res.status}] ${path}`);
    const serverMessage = data && (data.error || data.message);
    const message = data && data.details
      ? `${serverMessage || 'Request failed'}: ${data.details}`
      : serverMessage;
    const fallback = res.statusText
      ? `Request failed (${res.status} ${res.statusText}).`
      : `Request failed (HTTP ${res.status}).`;
    if (res.status >= 500) {
      throw new Error(message || 'The server could not complete that request. Please try again.');
    }
    if (res.status === 401) throw new Error(message || 'Your username or password is incorrect.');
    if (res.status === 409) throw new Error(message || 'That username is already taken.');
    throw new Error(message || fallback);
  }
  return data || {};
}
