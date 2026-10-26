const http = require('http');

const PORT = 3000;
const BASE_URL = `http://localhost:${PORT}`;

function makeRequest(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: {
        'Content-Type': 'application/json',
      },
    };
    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        let parsed = null;
        try {
          parsed = JSON.parse(data);
        } catch {
          parsed = data;
        }
        resolve({ status: res.statusCode, data: parsed });
      });
    });
    req.on('error', reject);
    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

async function runTests() {
  console.log('=== STARTING POST ACTIONS TEST SUITE ===\n');
  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  ✅ PASS: ${message}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${message}`);
      failed++;
    }
  }

  try {
    // 1. Setup 2 test accounts
    const timestamp = Date.now();
    const userA_cred = {
      name: 'User Action Alpha',
      username: `alpha_${timestamp}`,
      email: `alpha_${timestamp}@test.com`,
      password: 'Password123!',
    };
    const userB_cred = {
      name: 'User Action Beta',
      username: `beta_${timestamp}`,
      email: `beta_${timestamp}@test.com`,
      password: 'Password123!',
    };

    console.log('1. Account Registration and Authentication:');
    const regA = await makeRequest('POST', '/api/auth/register', userA_cred);
    assert(regA.status === 201 && regA.data.token, 'User Alpha registered with token');
    const tokenA = regA.data.token;
    const userA_id = regA.data.user.id;

    const regB = await makeRequest('POST', '/api/auth/register', userB_cred);
    assert(regB.status === 201 && regB.data.token, 'User Beta registered with token');
    const tokenB = regB.data.token;
    const userB_id = regB.data.user.id;

    // 2. Post Creation with Video
    console.log('\n2. Post Creation (including Video):');
    const createPostRes = await makeRequest('POST', '/api/tweets', {
      content: 'Exploring deep learning and agentic workflows #AI',
      mediaUrl: 'https://www.w3schools.com/html/mov_bbb.mp4',
      mediaType: 'video',
    }, tokenA);
    assert(createPostRes.status === 201, 'Post created by User Alpha');
    const tweet = createPostRes.data;
    assert(tweet.mediaType === 'video', 'Video media type preserved');
    assert(tweet.likeCount === 0 && tweet.repostCount === 0 && tweet.replyCount === 0, 'Initial counts are zero');

    // 3. LIKE Tests
    console.log('\n3. Like / Unlike Actions & Persistence:');
    // Alpha likes the post
    const like1 = await makeRequest('POST', `/api/tweets/${tweet.id}/like`, {}, tokenA);
    assert(like1.status === 200, 'User Alpha liked post successfully');
    assert(like1.data.likeCount === 1, 'Like count updated to 1');
    assert(like1.data.likes.includes(userA_id), 'User Alpha ID is in likes array');

    // Beta likes the post (second user)
    const like2 = await makeRequest('POST', `/api/tweets/${tweet.id}/like`, {}, tokenB);
    assert(like2.status === 200, 'User Beta liked post successfully');
    assert(like2.data.likeCount === 2, 'Like count incremented to 2');
    assert(like2.data.likes.includes(userB_id) && like2.data.likes.includes(userA_id), 'Both users present in likes array');

    // Verify persistence after simulated page refresh (GET /api/tweets)
    const feedAfterLikes = await makeRequest('GET', '/api/tweets');
    const feedTweet = feedAfterLikes.data.find(t => t.id === tweet.id);
    assert(feedTweet && feedTweet.likeCount === 2, 'Like count of 2 persists across feed refreshes');

    // Alpha unlikes the post (toggles off)
    const unlike1 = await makeRequest('POST', `/api/tweets/${tweet.id}/like`, {}, tokenA);
    assert(unlike1.status === 200, 'User Alpha unlikes post successfully');
    assert(unlike1.data.likeCount === 1, 'Like count decremented to 1');
    assert(!unlike1.data.likes.includes(userA_id) && unlike1.data.likes.includes(userB_id), 'User Alpha removed, User Beta remains');

    // Beta unlikes the post
    const unlike2 = await makeRequest('POST', `/api/tweets/${tweet.id}/like`, {}, tokenB);
    assert(unlike2.status === 200 && unlike2.data.likeCount === 0, 'Like count decremented to 0 after all unlikes');

    // 4. COMMENT / REPLY Tests
    console.log('\n4. Comment / Reply Actions & Validations:');
    // Test empty comment validation
    const emptyReply = await makeRequest('POST', `/api/tweets/${tweet.id}/replies`, { content: '   ' }, tokenA);
    assert(emptyReply.status === 400, 'Empty reply rejected with 400 Bad Request');

    // Test reply length validation (> 280 chars)
    const longReply = await makeRequest('POST', `/api/tweets/${tweet.id}/replies`, { content: 'x'.repeat(281) }, tokenA);
    assert(longReply.status === 400, 'Oversized reply (>280 chars) rejected with 400');

    // User A posts valid reply
    const reply1 = await makeRequest('POST', `/api/tweets/${tweet.id}/replies`, { content: 'Insightful post!' }, tokenA);
    assert(reply1.status === 201, 'User Alpha posted reply successfully');
    assert(reply1.data.author.username === userA_cred.username, 'Reply author username matches User Alpha');

    // User B posts valid reply
    const reply2 = await makeRequest('POST', `/api/tweets/${tweet.id}/replies`, { content: 'Totally agreed!' }, tokenB);
    assert(reply2.status === 201, 'User Beta posted reply successfully');
    assert(reply2.data.author.username === userB_cred.username, 'Reply author username matches User Beta');

    // Verify reply list endpoint
    const repliesList = await makeRequest('GET', `/api/tweets/${tweet.id}/replies`);
    assert(repliesList.status === 200 && repliesList.data.length === 2, 'Both replies retrieved from /api/tweets/:id/replies');

    // Verify tweet counter after refresh
    const feedAfterReplies = await makeRequest('GET', '/api/tweets');
    const tweetAfterReplies = feedAfterReplies.data.find(t => t.id === tweet.id);
    assert(tweetAfterReplies && tweetAfterReplies.replyCount === 2, 'Reply counter accurately displays 2 on refreshed feed');

    // 5. REPOST Tests
    console.log('\n5. Repost & Undo-Repost Actions:');
    // User A reposts
    const repost1 = await makeRequest('POST', `/api/tweets/${tweet.id}/repost`, {}, tokenA);
    assert(repost1.status === 200 && repost1.data.reposted === true, 'User Alpha reposted successfully');
    assert(repost1.data.repostCount === 1, 'Repost counter incremented to 1');

    // User B reposts
    const repost2 = await makeRequest('POST', `/api/tweets/${tweet.id}/repost`, {}, tokenB);
    assert(repost2.status === 200 && repost2.data.reposted === true, 'User Beta reposted successfully');
    assert(repost2.data.repostCount === 2, 'Repost counter incremented to 2');

    // Prevent duplicate: User A triggers repost again (toggles undo-repost)
    const undoRepost1 = await makeRequest('POST', `/api/tweets/${tweet.id}/repost`, {}, tokenA);
    assert(undoRepost1.status === 200 && undoRepost1.data.reposted === false, 'User Alpha undo-repost succeeds');
    assert(undoRepost1.data.repostCount === 1, 'Repost counter decremented to 1');

    // User B undoes repost
    const undoRepost2 = await makeRequest('POST', `/api/tweets/${tweet.id}/repost`, {}, tokenB);
    assert(undoRepost2.status === 200 && undoRepost2.data.reposted === false, 'User Beta undo-repost succeeds');
    assert(undoRepost2.data.repostCount === 0, 'Repost counter decremented to 0');

    // 6. BOOKMARK Tests
    console.log('\n6. Bookmark Actions:');
    const bookmarkRes = await makeRequest('POST', `/api/tweets/${tweet.id}/bookmark`, {}, tokenB);
    assert(bookmarkRes.status === 200 && bookmarkRes.data.bookmarked === true, 'User Beta bookmarked tweet');
    const bookmarksList = await makeRequest('GET', '/api/tweets/bookmarks/list', null, tokenB);
    assert(bookmarksList.status === 200 && bookmarksList.data.some(t => t.id === tweet.id), 'Tweet appears in User Beta bookmarks list');

    // 7. USER PROFILE TABS (Posts, Likes, Media)
    console.log('\n7. User Profile Tabs & Tweet Enrichment:');
    // Alpha likes the tweet again so it shows in likes tab
    await makeRequest('POST', `/api/tweets/${tweet.id}/like`, {}, tokenA);
    const profileRes = await makeRequest('GET', `/api/users/${userA_cred.username}`, null, tokenA);
    assert(profileRes.status === 200, 'Profile fetched successfully');
    assert(profileRes.data.posts.length > 0, 'Profile posts array populated');
    assert(profileRes.data.posts[0].author && profileRes.data.posts[0].author.username, 'Profile post includes author object for renderTweets');
    assert(Array.isArray(profileRes.data.posts[0].likes), 'Profile post includes likes array');
    assert(Array.isArray(profileRes.data.posts[0].reposts), 'Profile post includes reposts array');
    assert(profileRes.data.media.length > 0, 'Profile media array contains the video tweet');
    assert(profileRes.data.likes.length > 0, 'Profile likes array contains liked tweet with full enrichment');

    // 8. MORE OPTIONS: DELETE OWNERSHIP VERIFICATION
    console.log('\n8. More Options: Delete Permissions:');
    // Non-owner (Beta) tries to delete Alpha's tweet -> MUST FAIL with 403
    const nonOwnerDelete = await makeRequest('DELETE', `/api/tweets/${tweet.id}`, null, tokenB);
    assert(nonOwnerDelete.status === 403, 'Non-owner delete rejected with 403 Forbidden');

    // Owner (Alpha) deletes their own tweet -> MUST SUCCEED with 200
    const ownerDelete = await makeRequest('DELETE', `/api/tweets/${tweet.id}`, null, tokenA);
    assert(ownerDelete.status === 200 && ownerDelete.data.success === true, 'Owner delete succeeded with 200 OK');

    // Verify tweet is gone from feed
    const feedAfterDelete = await makeRequest('GET', '/api/tweets');
    assert(!feedAfterDelete.data.some(t => t.id === tweet.id), 'Deleted tweet no longer exists in public feed');

    // Verify tweet was removed from Beta's bookmarks
    const bookmarksAfterDelete = await makeRequest('GET', '/api/tweets/bookmarks/list', null, tokenB);
    assert(!bookmarksAfterDelete.data.some(t => t.id === tweet.id), 'Deleted tweet automatically purged from bookmarks');

    console.log(`\n=== TEST RESULTS: ${passed} PASSED, ${failed} FAILED ===`);
    if (failed > 0) process.exit(1);
  } catch (err) {
    console.error('Test suite execution error:', err);
    process.exit(1);
  }
}

runTests();
