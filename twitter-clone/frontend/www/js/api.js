// API_BASE_URL is the server origin; all backend routes are mounted under /api.
const API_ORIGIN = (window.API_BASE_URL || '').replace(/\/+$/, '');
const API_BASE = /\/api$/i.test(API_ORIGIN) ? API_ORIGIN : `${API_ORIGIN}/api`;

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
    localStorage.removeItem('user');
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
    if (options.signal?.aborted || error?.name === 'AbortError') throw error;
    throw new Error('Unable to reach the server. Check the backend URL and CORS settings.');
  }

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    if (res.status === 401 && token && getToken() === token && data?.error === 'Invalid or expired token') {
      clearToken();
      window.dispatchEvent(new Event('auth:expired'));
    }
    const serverMessage = data && (data.error || data.message);
    const message = data && data.details
      ? `${serverMessage || 'Request failed'}: ${data.details}`
      : serverMessage;
    const fallback = res.statusText
      ? `Request failed (${res.status} ${res.statusText}).`
      : `Request failed (HTTP ${res.status}).`;
    if (res.status >= 500) {
      console.error(`[api ${res.status}] ${path}`);
      throw new Error(message || 'The server could not complete that request. Please try again.');
    }
    if (res.status === 401) throw new Error(message || 'Your username or password is incorrect.');
    if (res.status === 409) throw new Error(message || 'That username is already taken.');
    throw new Error(message || fallback);
  }
  if (data === null) {
    console.error(`[api invalid response] ${path}`);
    throw new Error('The server returned an unexpected response. Check that the API endpoint is available.');
  }
  return data;
}
