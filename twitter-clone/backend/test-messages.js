const http = require('http');

const BASE_URL = 'http://localhost:3000';

function request(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const postData = body ? JSON.stringify(body) : null;
    const headers = {
      'Content-Type': 'application/json'
    };
    if (postData) {
      headers['Content-Length'] = Buffer.byteLength(postData);
    }
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        method,
        headers
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          try {
            const parsed = data ? JSON.parse(data) : {};
            resolve({ status: res.statusCode, data: parsed });
          } catch (e) {
            resolve({ status: res.statusCode, raw: data });
          }
        });
      }
    );

    req.on('error', reject);
    if (postData) {
      req.write(postData);
    }
    req.end();
  });
}

async function runTests() {
  console.log('🚀 Starting Twitter/X Direct Messaging Test Suite...\n');
  let passed = 0;
  let failed = 0;

  function assert(condition, testName, detail = '') {
    if (condition) {
      console.log(`  ✅ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${testName} ${detail ? '(' + detail + ')' : ''}`);
      failed++;
    }
  }

  const timestamp = Date.now();
  const userA_username = `alice_${timestamp}`;
  const userB_username = `bob_${timestamp}`;
  const userC_username = `charlie_${timestamp}`;

  console.log('--- 1. User Registration & Setup ---');
  const regA = await request('POST', '/api/auth/register', {
    name: 'Alice DM',
    username: userA_username,
    email: `alice_${timestamp}@example.com`,
    password: 'Password123!'
  });
  assert(regA.status === 201 && regA.data.token, 'Register User A (Alice)');
  const tokenA = regA.data.token;
  const userA = regA.data.user;

  const regB = await request('POST', '/api/auth/register', {
    name: 'Bob DM',
    username: userB_username,
    email: `bob_${timestamp}@example.com`,
    password: 'Password123!'
  });
  assert(regB.status === 201 && regB.data.token, 'Register User B (Bob)');
  const tokenB = regB.data.token;
  const userB = regB.data.user;

  const regC = await request('POST', '/api/auth/register', {
    name: 'Charlie DM',
    username: userC_username,
    email: `charlie_${timestamp}@example.com`,
    password: 'Password123!'
  });
  assert(regC.status === 201 && regC.data.token, 'Register User C (Charlie)');
  const tokenC = regC.data.token;
  const userC = regC.data.user;

  console.log('\n--- 2. Validation & Security Checks ---');
  // Messaging without authentication
  const unauthRes = await request('POST', '/api/messages', {
    recipientId: userB.id,
    content: 'Hello unauth'
  });
  assert(unauthRes.status === 401, 'Unauthorized request rejected with 401');

  // Self-messaging rejection
  const selfMsg = await request('POST', '/api/messages', {
    recipientId: userA.id,
    content: 'Talking to myself'
  }, tokenA);
  assert(selfMsg.status === 400, 'Self-messaging rejected with 400 Bad Request', JSON.stringify(selfMsg.data));

  // Empty message rejection
  const emptyMsg = await request('POST', '/api/messages', {
    recipientId: userB.id,
    content: '   '
  }, tokenA);
  assert(emptyMsg.status === 400, 'Empty message rejected with 400 Bad Request');

  // Oversized message rejection (>1000 chars)
  const longMsg = await request('POST', '/api/messages', {
    recipientId: userB.id,
    content: 'a'.repeat(1001)
  }, tokenA);
  assert(longMsg.status === 400, 'Oversized message (>1000 chars) rejected with 400');

  // Non-existent recipient
  const fakeRecipient = await request('POST', '/api/messages', {
    recipientId: 'non-existent-user-id-999999',
    content: 'Hello phantom'
  }, tokenA);
  assert(fakeRecipient.status === 404, 'Sending to non-existent user returns 404');

  console.log('\n--- 3. Sending & Receiving Direct Messages ---');
  // Alice sends message to Bob
  const send1 = await request('POST', '/api/messages', {
    recipientId: userB.id,
    content: 'Hey Bob, how is the project going?'
  }, tokenA);
  assert(send1.status === 201 && send1.data.id, 'Alice sends message to Bob (201 Created)');
  assert(send1.data.content === 'Hey Bob, how is the project going?', 'Message content matches');
  assert(send1.data.senderId === userA.id && send1.data.recipientId === userB.id, 'Sender and recipient IDs correct');
  assert(send1.data.read === false, 'New message has read: false');

  // Alice sends another message to Bob
  const send2 = await request('POST', '/api/messages', {
    recipientId: userB.id,
    content: 'Let me know when you see this!'
  }, tokenA);
  assert(send2.status === 201, 'Alice sends second message to Bob');

  // Alice sends a message to Charlie
  const send3 = await request('POST', '/api/messages', {
    recipientId: userC.id,
    content: 'Hello Charlie! Welcome to Twittr.'
  }, tokenA);
  assert(send3.status === 201, 'Alice sends message to Charlie');

  console.log('\n--- 4. Unread Count & Conversations Aggregation ---');
  // Bob's unread count should be 2
  const bobUnread = await request('GET', '/api/messages/unread-count', null, tokenB);
  assert(bobUnread.status === 200 && bobUnread.data.unreadCount === 2, `Bob unread count is 2 (got ${bobUnread.data.unreadCount})`);

  // Charlie's unread count should be 1
  const charlieUnread = await request('GET', '/api/messages/unread-count', null, tokenC);
  assert(charlieUnread.status === 200 && charlieUnread.data.unreadCount === 1, `Charlie unread count is 1 (got ${charlieUnread.data.unreadCount})`);

  // Alice's conversations list (should contain Bob and Charlie)
  const aliceConvs = await request('GET', '/api/messages/conversations', null, tokenA);
  assert(aliceConvs.status === 200 && Array.isArray(aliceConvs.data), 'Alice GET /conversations returns 200 Array');
  assert(aliceConvs.data.length === 2, `Alice has exactly 2 conversations (got ${aliceConvs.data.length})`);

  // Verify conversation properties
  const convWithBob = aliceConvs.data.find(c => c.partner && c.partner.id === userB.id);
  assert(convWithBob !== undefined, 'Alice conversations include Bob');
  assert(convWithBob && convWithBob.lastMessage.content === 'Let me know when you see this!', 'Last message for Bob matches latest message');
  assert(convWithBob && convWithBob.unreadCount === 0, 'Alice has 0 unread messages from Bob');
  assert(convWithBob && convWithBob.partner.username === userB_username, 'Partner username is populated');

  // Bob's conversations list (should contain 1 conversation with Alice, unreadCount = 2)
  const bobConvs = await request('GET', '/api/messages/conversations', null, tokenB);
  assert(bobConvs.status === 200 && bobConvs.data.length === 1, `Bob has 1 conversation (got ${bobConvs.data.length})`);
  const bobConvWithAlice = bobConvs.data[0];
  assert(bobConvWithAlice.unreadCount === 2, `Bob sees 2 unread messages from Alice (got ${bobConvWithAlice.unreadCount})`);
  assert(bobConvWithAlice.partner.id === userA.id, 'Partner is Alice');

  console.log('\n--- 5. Chat History & Read Marking ---');
  // Bob opens conversation with Alice (GET /api/messages/:userId)
  const chatHistory = await request('GET', `/api/messages/${userA.id}`, null, tokenB);
  assert(chatHistory.status === 200 && Array.isArray(chatHistory.data), 'Bob fetches chat history with Alice');
  assert(chatHistory.data.length === 2, `Bob received 2 messages in history (got ${chatHistory.data.length})`);
  assert(chatHistory.data[0].content === 'Hey Bob, how is the project going?', 'First message content in chronological order');
  assert(chatHistory.data[1].content === 'Let me know when you see this!', 'Second message content in chronological order');

  // Check that opening the conversation marked messages as read
  const bobUnreadAfter = await request('GET', '/api/messages/unread-count', null, tokenB);
  assert(bobUnreadAfter.status === 200 && bobUnreadAfter.data.unreadCount === 0, `Bob unread count is now 0 after reading (got ${bobUnreadAfter.data.unreadCount})`);

  // Bob replies to Alice
  const bobReply = await request('POST', '/api/messages', {
    recipientId: userA.id,
    content: 'Just saw this! It is going great. Twitter DMs look amazing!'
  }, tokenB);
  assert(bobReply.status === 201, 'Bob replies to Alice');

  // Alice now has 1 unread message
  const aliceUnreadAfterReply = await request('GET', '/api/messages/unread-count', null, tokenA);
  assert(aliceUnreadAfterReply.status === 200 && aliceUnreadAfterReply.data.unreadCount === 1, `Alice unread count is 1 after Bob replies (got ${aliceUnreadAfterReply.data.unreadCount})`);

  // Alice conversations list should have Bob at the top (most recent)
  const aliceConvsUpdated = await request('GET', '/api/messages/conversations', null, tokenA);
  assert(aliceConvsUpdated.data[0].partner.id === userB.id, 'Bob is now top of Alice conversation list due to most recent message');
  assert(aliceConvsUpdated.data[0].unreadCount === 1, 'Alice sees 1 unread message from Bob');

  // Alice marks conversation with Bob as read via POST /:userId/read
  const markRead = await request('POST', `/api/messages/${userB.id}/read`, {}, tokenA);
  assert(markRead.status === 200 && markRead.data.success, 'Alice marks conversation as read via POST /:userId/read');

  const aliceUnreadFinal = await request('GET', '/api/messages/unread-count', null, tokenA);
  assert(aliceUnreadFinal.status === 200 && aliceUnreadFinal.data.unreadCount === 0, 'Alice unread count is now 0');

  console.log('\n--- 6. Deduplication & Chronological Ordering Verification ---');
  // Send multiple back-and-forth messages
  await request('POST', '/api/messages', { recipientId: userB.id, content: 'Awesome!' }, tokenA);
  await request('POST', '/api/messages', { recipientId: userA.id, content: 'Yeah!' }, tokenB);
  await request('POST', '/api/messages', { recipientId: userB.id, content: 'See you soon.' }, tokenA);

  const fullHistory = await request('GET', `/api/messages/${userB.id}`, null, tokenA);
  assert(fullHistory.status === 200 && fullHistory.data.length === 6, `Total messages between Alice & Bob is 6 (got ${fullHistory.data.length})`);

  // Verify timestamps are non-decreasing
  let chronological = true;
  for (let i = 1; i < fullHistory.data.length; i++) {
    if (new Date(fullHistory.data[i].createdAt) < new Date(fullHistory.data[i - 1].createdAt)) {
      chronological = false;
      break;
    }
  }
  assert(chronological, 'Message history is strictly chronological');

  // Verify Alice still only has 2 conversations (Bob and Charlie) - no duplicates
  const finalConvs = await request('GET', '/api/messages/conversations', null, tokenA);
  assert(finalConvs.data.length === 2, `Alice still has exactly 2 deduplicated conversations (got ${finalConvs.data.length})`);

  console.log('\n=======================================');
  console.log(`Test Results: ${passed} Passed, ${failed} Failed`);
  console.log('=======================================\n');

  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests().catch((err) => {
  console.error('Fatal error during test run:', err);
  process.exit(1);
});
