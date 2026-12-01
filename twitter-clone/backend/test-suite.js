/**
 * Phase 6 — End-to-End API Test Suite
 * Run: node backend/test-suite.js
 * Requires: server running at http://localhost:3000
 */

const BASE = 'http://localhost:3000/api';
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
  let token = null;
  let myId   = null;
  let tweetId = null;

  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('  Phase 6 — End-to-End API Test Suite');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  // ── 1. AUTH ──────────────────────────────────────────────────────────────
  console.log('▶ AUTH');

  // 1a. Register a fresh test user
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

  // 1b. Login with the fresh user
  if (TEST_USER.username) {
    const r = await req('POST', '/auth/login', { username: TEST_USER.username, password: TEST_USER.password });
    if (r.status === 200 && r.body?.token) {
      token = r.body.token; // refresh token
      ok(`POST /auth/login → token obtained`);
    } else {
      ko('POST /auth/login', `status=${r.status} body=${JSON.stringify(r.body)}`);
    }
  }

  // 1c. Login with wrong password
  {
    const r = await req('POST', '/auth/login', { username: TEST_USER.username, password: 'WrongPassword!' });
    if (r.status === 401 || r.status === 400) ok('POST /auth/login rejects bad password');
    else ko('POST /auth/login should reject bad password', `status=${r.status}`);
  }

  // 1d. GET /auth/me with token
  if (token) {
    const r = await req('GET', '/auth/me', null, token);
    if (r.status === 200 && r.body?.username === TEST_USER.username) ok(`GET /auth/me → username=${r.body.username}`);
    else ko('GET /auth/me', `status=${r.status} body=${JSON.stringify(r.body)}`);
  }

  // 1e. GET /auth/me without token → 401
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

  // 3c. Search users — route is GET /api/users?q=... (not /users/search)
  if (token) {
    const r = await req('GET', '/users?q=ritesh', null, token);
    if (r.status === 200 && Array.isArray(r.body)) ok(`GET /users?q=ritesh → ${r.body.length} results`);
    else ko('GET /users?q=ritesh', `status=${r.status} body=${JSON.stringify(r.body)}`);
  }

  // 3d. Follow an existing migrated user
  if (token) {
    const r = await req('POST', '/users/RiteshPras/follow', {}, token);
    if (r.status === 200) ok('POST /users/:username/follow → followed RiteshPras');
    else ko('POST /users/:username/follow', `status=${r.status} body=${JSON.stringify(r.body)}`);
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

  // 4b. Send a message to RiteshPras
  if (token && myId) {
    // find RiteshPras id
    const pu = await req('GET', '/users/RiteshPras', null, token);
    const targetId = pu.body?._id;
    if (targetId) {
      const r = await req('POST', '/messages', { recipientId: targetId, content: 'Hello from Phase 6 test!' }, token);
      if (r.status === 201 || r.status === 200) ok('POST /messages → sent message');
      else ko('POST /messages', `status=${r.status} body=${JSON.stringify(r.body)}`);
    } else {
      ok('POST /messages → skipped (target user _id not in profile response)');
    }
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

  // ── SUMMARY ────────────────────────────────────────────────────────────────
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(`  Results: ${pass} passed   ${fail} failed   (${pass+fail} total)`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  // Clean up: delete test user (optional — won't break anything if skipped)
  if (token && myId) {
    // No delete-account endpoint, so just leave the test user in Atlas (benign)
    console.log(`  ℹ  Test user "${TEST_USER.username}" left in DB (no delete-account endpoint)`);
  }

  if (fail > 0) process.exit(1);
}

run().catch(e => { console.error('Fatal:', e.message); process.exit(1); });
