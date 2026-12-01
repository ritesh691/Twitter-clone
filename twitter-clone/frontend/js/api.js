// ─── API base URL ─────────────────────────────────────────────────────────────
// Local development  → '/api'  (same-origin; Express serves both frontend and backend)
// Production (Vercel + Render) → 'https://your-backend.onrender.com/api'
//
// To point the deployed frontend at the production backend, set
//   window.API_BASE_URL = 'https://your-backend.onrender.com'
// in a <script> tag in index.html BEFORE this file is loaded, e.g.:
//
//   <script>
//     window.API_BASE_URL = 'https://twitter-clone-backend.onrender.com';
//   </script>
//   <script src="js/api.js"></script>
//
// For local development, leave window.API_BASE_URL undefined and '/api' is used.
// ─────────────────────────────────────────────────────────────────────────────
const API_BASE = (window.API_BASE_URL ? window.API_BASE_URL.replace(/\/$/, '') : '') + '/api';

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
  } catch {
    throw new Error('Unable to reach the server. Make sure the backend is running.');
  }

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    if (res.status === 401 && token) clearToken();
    const message = data.details ? `${data.error || 'Request failed'}: ${data.details}` : data.error;
    if (res.status >= 500) {
      console.error(`[api ${res.status}] ${path}`, data);
      throw new Error(`HTTP ${res.status}: ${message || 'The server could not complete that request. Please try again.'}`);
    }
    if (res.status === 401) throw new Error(message || 'Your username or password is incorrect.');
    if (res.status === 409) throw new Error(message || 'That username is already taken.');
    throw new Error(message || 'Please check your information and try again.');
  }
  return data;
}
