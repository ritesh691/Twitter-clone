const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const mongoose = require('mongoose');

let BASE;
const TEST_USER = { username: `testbot_${Date.now()}`, password: 'TestPass@99', name: 'Test Bot', email: `testbot_${Date.now()}@test.com` };

// ─── helpers ────────────────────────────────────────────────────────────────
let pass = 0, fail = 0;
function ok(label)   { pass++; console.log(`  ✅ ${label}`); }
function ko(label, detail) { fail++; console.log(`  ❌ ${label}`); if (detail) console.log(`     ${detail}`); }

async function req(method, path, body, token) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (token) opts.headers['Authorization'] = `Bearer ${token}`;
  if (body)  opts.body = JSON.stringify(body);
  const r = await fetch(`${BASE}${path}`, opts);
  let json;
  try { json = await r.json(); } catch { json = null; }
  return { status: r.status, body: json };
}

// ─── main ────────────────────────────────────────────────────────────────────
async function run() {
  let recipientId;
  let token = null;
  let myId   = null;
  let tweetId = null;

  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('  Phase 6 — End-to-End API Test Suite');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  // ── 1. AUTH ──────────────────────────────────────────────────────────────
  console.log('▶ AUTH');

  // 1a. Reject incomplete login requests and unknown accounts
  {
    const empty = await req('POST', '/auth/login', {});
    if (empty.status === 400) ok('POST /auth/login rejects empty credentials');
    else ko('POST /auth/login should reject empty credentials', `status=${empty.status}`);

    const missingPassword = await req('POST', '/auth/login', { username: 'unknown_user' });
    if (missingPassword.status === 400) ok('POST /auth/login rejects a missing password');
    else ko('POST /auth/login should reject a missing password', `status=${missingPassword.status}`);

    const unknown = await req('POST', '/auth/login', {
      username: `unknown_${Date.now()}`,
      password: 'TestPass@99',
    });
    if (unknown.status === 401) ok('POST /auth/login rejects an unregistered account');
    else ko('POST /auth/login should reject an unregistered account', `status=${unknown.status}`);
  }

  // 1b. Register a fresh test user
  {
    const r = await req('POST', '/auth/register', TEST_USER);
    if ((r.status === 201 || r.status === 200) && r.body?.token) {
      token = r.body.token;
      myId  = r.body.user?._id || r.body.user?.id;
      ok(`POST /auth/register → user=${r.body.user?.username} id=${myId}`);
    } else {
      ko('POST /auth/register', `status=${r.status} body=${JSON.stringify(r.body)}`);
    }
  }

  // 1c. Login with the fresh user
  if (TEST_USER.username) {
    const r = await req('POST', '/auth/login', { username: TEST_USER.username, password: TEST_USER.password });
    if (r.status === 200 && r.body?.token) {
      token = r.body.token; // refresh token
      ok(`POST /auth/login → token obtained`);
    } else {
      ko('POST /auth/login', `status=${r.status} body=${JSON.stringify(r.body)}`);
    }
  }

  // 1d. Login with the registered email
  {
    const r = await req('POST', '/auth/login', { email: TEST_USER.email, password: TEST_USER.password });
    if (r.status === 200 && r.body?.token) ok('POST /auth/login accepts a registered email');
    else ko('POST /auth/login with email', `status=${r.status} body=${JSON.stringify(r.body)}`);
  }

  // 1e. Login with wrong password
  {
    const r = await req('POST', '/auth/login', { username: TEST_USER.username, password: 'WrongPassword!' });
    if (r.status === 401 || r.status === 400) ok('POST /auth/login rejects bad password');
    else ko('POST /auth/login should reject bad password', `status=${r.status}`);
  }

  // 1f. GET /auth/me with token
  if (token) {
    const r = await req('GET', '/auth/me', null, token);
    if (r.status === 200 && r.body?.username === TEST_USER.username) ok(`GET /auth/me → username=${r.body.username}`);
    else ko('GET /auth/me', `status=${r.status} body=${JSON.stringify(r.body)}`);
  }

  // 1g. GET /auth/me without token → 401
  {
    const r = await req('GET', '/auth/me');
    if (r.status === 401 || r.status === 403) ok('GET /auth/me without token → 401');
    else ko('GET /auth/me without token should be 401', `status=${r.status}`);
  }

  // ── 2. TWEETS ──────────────────────────────────────────────────────────────
  console.log('\n▶ TWEETS');

  // 2a. Public feed (unauthenticated)
  {
    const r = await req('GET', '/tweets');
    if (r.status === 200 && Array.isArray(r.body)) ok(`GET /tweets (public) → ${r.body.length} tweets`);
    else ko('GET /tweets', `status=${r.status} body=${JSON.stringify(r.body)?.slice(0,120)}`);
  }

  // 2b. Create tweet  (server returns {id:...} not {_id:...})
  if (token) {
    const r = await req('POST', '/tweets', { content: 'Phase 6 test tweet — MongoDB ✅ ' + Date.now() }, token);
    const tid = r.body?._id || r.body?.id;
    if ((r.status === 201 || r.status === 200) && tid) {
      tweetId = tid;
      ok(`POST /tweets → created id=${tweetId}`);
    } else {
      ko('POST /tweets', `status=${r.status} body=${JSON.stringify(r.body)}`);
    }
  }

  // 2c. Like tweet
  if (token && tweetId) {
    const r = await req('POST', `/tweets/${tweetId}/like`, {}, token);
    if (r.status === 200) ok('POST /tweets/:id/like → liked');
    else ko('POST /tweets/:id/like', `status=${r.status} body=${JSON.stringify(r.body)}`);
  }

  // 2d. Repost tweet
  if (token && tweetId) {
    const r = await req('POST', `/tweets/${tweetId}/repost`, {}, token);
    if (r.status === 200 || r.status === 201) ok('POST /tweets/:id/repost → reposted');
    else ko('POST /tweets/:id/repost', `status=${r.status} body=${JSON.stringify(r.body)}`);
  }

  // 2e. Bookmark tweet
  if (token && tweetId) {
    const r = await req('POST', `/tweets/${tweetId}/bookmark`, {}, token);
    if (r.status === 200) ok('POST /tweets/:id/bookmark → bookmarked');
    else ko('POST /tweets/:id/bookmark', `status=${r.status} body=${JSON.stringify(r.body)}`);
  }

  // 2f. Bookmarks list
  if (token) {
    const r = await req('GET', '/tweets/bookmarks/list', null, token);
    if (r.status === 200 && Array.isArray(r.body)) ok(`GET /tweets/bookmarks/list → ${r.body.length} bookmarks`);
    else ko('GET /tweets/bookmarks/list', `status=${r.status} body=${JSON.stringify(r.body)?.slice(0,120)}`);
  }

  // 2g. Replies to tweet
  if (token && tweetId) {
    const r = await req('GET', `/tweets/${tweetId}/replies`, null, token);
    if (r.status === 200 && Array.isArray(r.body)) ok(`GET /tweets/:id/replies → ${r.body.length} replies`);
    else ko('GET /tweets/:id/replies', `status=${r.status} body=${JSON.stringify(r.body)}`);
  }

  // 2h. Delete test tweet
  if (token && tweetId) {
    const r = await req('DELETE', `/tweets/${tweetId}`, {}, token);
    if (r.status === 200 || r.status === 204) ok('DELETE /tweets/:id → deleted');
    else ko('DELETE /tweets/:id', `status=${r.status} body=${JSON.stringify(r.body)}`);
  }

  // ── 3. USERS ───────────────────────────────────────────────────────────────
  console.log('\n▶ USERS');

  // 3a. Get own profile
  if (token) {
    const r = await req('GET', `/users/${TEST_USER.username}`, null, token);
    if (r.status === 200 && r.body?.username === TEST_USER.username) ok(`GET /users/:username → profile loaded`);
    else ko(`GET /users/${TEST_USER.username}`, `status=${r.status} body=${JSON.stringify(r.body)?.slice(0,120)}`);
  }

  // 3b. PATCH /users/me — update bio
  if (token) {
    const r = await req('PATCH', '/users/me', { bio: 'Phase 6 test bio' }, token);
    if (r.status === 200) ok('PATCH /users/me → updated bio');
    else ko('PATCH /users/me', `status=${r.status} body=${JSON.stringify(r.body)}`);
  }

  // Create a second account for the follow and message checks.
  if (token) {
    const peer = { ...TEST_USER, username: 'test_peer', email: 'peer@example.test' };
    const signup = await req('POST', '/auth/register', peer);
    recipientId = signup.body?.user?.id;
    if (!recipientId) throw new Error('Could not create the test recipient');
    const search = await req('GET', '/users?q=test_peer', null, token);
    if (search.status === 200 && search.body?.some?.(user => user.username === peer.username)) {
      ok('Search returns the test recipient');
    } else {
      ko('Search returns the test recipient', 'HTTP ' + search.status);
    }
    const r = await req('POST', '/users/test_peer/follow', {}, token);
    if (r.status === 200) ok('Follow test recipient');
    else ko('Follow test recipient', 'HTTP ' + r.status);
  }

  // 3e. Notifications
  if (token) {
    const r = await req('GET', '/users/me/notifications', null, token);
    if (r.status === 200 && Array.isArray(r.body)) ok(`GET /users/me/notifications → ${r.body.length} notifications`);
    else ko('GET /users/me/notifications', `status=${r.status} body=${JSON.stringify(r.body)}`);
  }

  // ── 4. MESSAGES ────────────────────────────────────────────────────────────
  console.log('\n▶ MESSAGES');

  // 4a. Conversations list
  if (token) {
    const r = await req('GET', '/messages/conversations', null, token);
    if (r.status === 200 && Array.isArray(r.body)) ok(`GET /messages/conversations → ${r.body.length} conversations`);
    else ko('GET /messages/conversations', `status=${r.status} body=${JSON.stringify(r.body)?.slice(0,120)}`);
  }

  if (token && recipientId) {
    const r = await req('POST', '/messages', { recipientId, content: 'Test message' }, token);
    if (r.status === 201 || r.status === 200) ok('Send a message to the test recipient');
    else ko('Send a message', 'HTTP ' + r.status);
  }

  // 4c. Unread count — route is /messages/unread-count
  if (token) {
    const r = await req('GET', '/messages/unread-count', null, token);
    const count = r.body?.count ?? r.body?.unreadCount;
    if (r.status === 200 && typeof count === 'number') ok(`GET /messages/unread-count → count=${count}`);
    else ko('GET /messages/unread-count', `status=${r.status} body=${JSON.stringify(r.body)}`);
  }

  // ── 5. COMMUNITIES ─────────────────────────────────────────────────────────
  console.log('\n▶ COMMUNITIES');

  let communityId = null;
  if (token) {
    const r = await req('GET', '/communities', null, token);
    // Response is { joined: [...], discover: [...] }
    if (r.status === 200 && (Array.isArray(r.body?.joined) || Array.isArray(r.body?.discover))) {
      communityId = r.body.discover?.[0]?._id || r.body.discover?.[0]?.id || r.body.joined?.[0]?._id || r.body.joined?.[0]?.id;
      const total = (r.body.joined?.length || 0) + (r.body.discover?.length || 0);
      ok(`GET /communities → ${r.body.joined?.length || 0} joined, ${r.body.discover?.length || 0} to discover (${total} total)`);
    } else {
      ko('GET /communities', `status=${r.status} body=${JSON.stringify(r.body)?.slice(0,120)}`);
    }
  }

  if (token && communityId) {
    const r = await req('POST', `/communities/${communityId}/join`, {}, token);
    if (r.status === 200) ok(`POST /communities/:id/join → joined`);
    else ko('POST /communities/:id/join', `status=${r.status} body=${JSON.stringify(r.body)}`);
  }

  // ── 6. CALLS ───────────────────────────────────────────────────────────────
  console.log('\n▶ CALLS');

  if (token) {
    const r = await req('GET', '/calls', null, token);
    if (r.status === 200 && Array.isArray(r.body)) ok(`GET /calls → ${r.body.length} calls`);
    else ko('GET /calls', `status=${r.status} body=${JSON.stringify(r.body)?.slice(0,120)}`);
  }

  // ── 7. HISTORY ─────────────────────────────────────────────────────────────
  console.log('\n▶ HISTORY');

  if (token) {
    // Record a history entry — requires type + title (not query)
    const rPost = await req('POST', '/history', { type: 'search', title: 'phase6 test', targetId: '', subtitle: '' }, token);
    if (rPost.status === 200 || rPost.status === 201) ok('POST /history → recorded');
    else ko('POST /history', `status=${rPost.status} body=${JSON.stringify(rPost.body)}`);

    const rGet = await req('GET', '/history', null, token);
    if (rGet.status === 200 && Array.isArray(rGet.body)) ok(`GET /history → ${rGet.body.length} items`);
    else ko('GET /history', `status=${rGet.status} body=${JSON.stringify(rGet.body)}`);
  }

  // ── LISTS ──────────────────────────────────────────────────────────────────
  console.log('\n▶ LISTS');

  if (token) {
    // Create a list
    const rCreate = await req('POST', '/lists', { name: 'Phase6 Test List', isPrivate: false }, token);
    if (rCreate.status === 201 || rCreate.status === 200) {
      const listId = rCreate.body?._id || rCreate.body?.id;
      ok(`POST /lists → created id=${listId}`);
      // Get lists — returns { myLists: [...], discoverLists: [...] }
      const rGet = await req('GET', '/lists', null, token);
      if (rGet.status === 200 && (Array.isArray(rGet.body?.myLists) || Array.isArray(rGet.body))) {
        const myLists = rGet.body?.myLists || rGet.body;
        ok(`GET /lists → ${myLists.length} my lists`);
      } else {
        ko('GET /lists', `status=${rGet.status} body=${JSON.stringify(rGet.body)?.slice(0,120)}`);
      }
      // Delete test list
      if (listId) {
        const rDel = await req('DELETE', `/lists/${listId}`, {}, token);
        if (rDel.status === 200 || rDel.status === 204) ok('DELETE /lists/:id → deleted');
        else ko('DELETE /lists/:id', `status=${rDel.status} body=${JSON.stringify(rDel.body)}`);
      }
    } else {
      ko('POST /lists', `status=${rCreate.status} body=${JSON.stringify(rCreate.body)}`);
    }
  }

  if (token) {
    const username = TEST_USER.username;
    const newPassword = 'UpdatedTestPass@99';
    const changed = await req('POST', '/auth/change-password', {
      username, currentPassword: TEST_USER.password, newPassword,
    });
    const login = await req('POST', '/auth/login', { username, password: newPassword });
    if (changed.status === 200 && login.body?.token) ok('Change password and sign in again');
    else ko('Change password and sign in again', 'HTTP ' + changed.status + ', ' + login.status);
    const denied = await req('POST', '/auth/forgot-password', {
      username, currentPassword: TEST_USER.password, newPassword: TEST_USER.password,
    });
    if (denied.status === 401) ok('Previous password is rejected by the legacy route');
    else ko('Previous password should be rejected', 'HTTP ' + denied.status);
  }

  // ── SUMMARY ────────────────────────────────────────────────────────────────
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(`  Results: ${pass} passed   ${fail} failed   (${pass+fail} total)`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  if (fail > 0) process.exitCode = 1;
}

async function runIsolated() {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  const app = require('./server');
  const dbName = 'twitter_test_' + randomBytes(12).toString('hex');
  const uri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017';
  let server;
  try {
    await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 15000 });
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    BASE = 'http://127.0.0.1:' + server.address().port + '/api';
    await run();
  } finally {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    try {
      if (mongoose.connection.name === dbName && mongoose.connection.readyState === 1) {
        await mongoose.connection.dropDatabase();
      }
    } finally {
      await mongoose.disconnect();
    }
  }
}

runIsolated().catch(error => {
  console.error('API suite failed:', error.message);
  process.exitCode = 1;
});
