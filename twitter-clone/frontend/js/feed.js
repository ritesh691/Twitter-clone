let bookmarkedIds = new Set();
let activeReplyTweetId = null;
let feedPage = 1;
let feedQuery = '';
let feedHasMore = false;
let feedLoading = false;
let activeRepostTweetId = null;
let activeProfileData = null;
let activeProfileTab = 'posts';
let feedLoadedIds = new Set();
const feedPageSize = 10;

let currentFeedType = 'for-you';

async function loadBookmarksState() {
  if (!getToken()) return;
  try { bookmarkedIds = new Set((await apiRequest('/tweets/bookmarks/list')).map((tweet) => tweet.id)); } catch (error) { showToast(error.message); }
}

async function loadFeed(searchTerm = '', feedType = currentFeedType) {
  feedQuery = searchTerm.trim();
  currentFeedType = feedType;
  feedPage = 1;
  const tweetList = document.getElementById('tweet-list');
  const loadMoreButton = document.getElementById('load-more-btn');
  const endState = document.getElementById('feed-end-state');
  tweetList.innerHTML = '<p class="loading">Loading your feed...</p>';
  loadMoreButton.classList.add('hidden');
  endState.classList.add('hidden');
  feedLoadedIds = new Set();
  try {
    await loadBookmarksState();
    const result = await apiRequest(`/tweets?page=${feedPage}&limit=${feedPageSize}&type=${encodeURIComponent(currentFeedType)}&q=${encodeURIComponent(feedQuery)}`);
    feedHasMore = result.pagination.hasMore;
    if (!feedQuery && currentFeedType === 'for-you' && result.tweets.length > 0) {
      window.latestFeedTweet = result.tweets[0];
    } else if (!window.latestFeedTweet && result.tweets.length > 0) {
      window.latestFeedTweet = result.tweets[0];
    }
    renderTweets(tweetList, result.tweets);
    if (!result.tweets.length) {
      if (currentFeedType === 'following') {
        tweetList.innerHTML = '<div class="empty-state"><span>👥</span><h3>No posts yet</h3><p>Follow people in the "Who to follow" section to see their posts here!</p></div>';
      } else {
        tweetList.innerHTML = '<p class="empty">No posts found. Be the first to share something.</p>';
      }
    }
    updateLoadMoreButton();
  } catch (error) { tweetList.innerHTML = `<p class="empty">${escapeHtml(error.message)}<br><button class="retry-btn" data-retry="feed">Retry</button></p>`; }
}

async function loadMoreFeed() {
  if (feedLoading || !feedHasMore) return;
  feedLoading = true;
  const button = document.getElementById('load-more-btn');
  button.disabled = true;
  button.textContent = 'Loading...';
  try {
    const result = await apiRequest(`/tweets?page=${feedPage + 1}&limit=${feedPageSize}&type=${encodeURIComponent(currentFeedType)}&q=${encodeURIComponent(feedQuery)}`);
    feedPage += 1;
    feedHasMore = result.pagination.hasMore;
    renderTweets(document.getElementById('tweet-list'), result.tweets, true);
    updateLoadMoreButton();
  } catch (error) {
    showToast(error.message);
    button.disabled = false;
    button.textContent = 'Load more';
  } finally {
    feedLoading = false;
  }
}

function updateLoadMoreButton() {
  const button = document.getElementById('load-more-btn');
  const endState = document.getElementById('feed-end-state');
  button.classList.toggle('hidden', !feedHasMore);
  endState.classList.toggle('hidden', feedHasMore);
  button.disabled = false;
  button.textContent = 'Load more';
}

document.getElementById('load-more-btn').addEventListener('click', loadMoreFeed);
window.addEventListener('scroll', () => {
  if (window.innerWidth > 767 || document.getElementById('home-view').classList.contains('hidden')) return;
  if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 500) loadMoreFeed();
}, { passive: true });

function avatarLetter(name) { return escapeHtml((name || 'U').trim().charAt(0).toUpperCase()); }
function avatarMarkup(user) {
  const name = user?.name || user?.username || 'User';
  const url = typeof user?.avatarUrl === 'string' ? user.avatarUrl.trim() : '';
  return url ? `<img src="${escapeHtml(url)}" alt="${escapeHtml(name)}'s profile photo" onerror="this.remove()">` : avatarLetter(name);
}

function formatTweetContent(content) {
  if (!content) return '';
  const escaped = escapeHtml(content);
  return escaped.replace(/(https?:\/\/[^\s<]+)/g, (url) => {
    return `<a href="${url}" target="_blank" rel="noopener noreferrer" class="tweet-link" onclick="event.stopPropagation();">${url}</a>`;
  });
}

function resolveMediaUrl(url) {
  const mediaUrl = typeof url === 'string' ? url.trim() : '';
  if (!mediaUrl) return '';
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(mediaUrl)) return mediaUrl;

  try {
    const backendOrigin = new URL(window.API_BASE_URL || window.location.href, window.location.href).origin;
    return new URL(mediaUrl, backendOrigin).href;
  } catch {
    return mediaUrl;
  }
}

function renderTweetMedia(mediaUrl, mediaType, content = '') {
  let url = mediaUrl;
  let type = mediaType;
  if (!url && content) {
    const match = content.match(/https?:\/\/[^\s<]+\.(?:jpg|jpeg|png|gif|webp|svg)(?:\?[^\s<]*)?/i) ||
                  content.match(/https?:\/\/imgs\.search\.brave\.com\/[^\s<]+/i);
    if (match) {
      url = match[0];
      type = 'image';
    }
  }
  if (!url) return '';
  const safeUrl = escapeHtml(resolveMediaUrl(url));
  if (type === 'video' || /\.(mp4|webm|ogg|mov)$/i.test(url)) {
    return `<div class="tweet-media-wrapper"><video class="tweet-video" src="${safeUrl}" controls playsinline preload="metadata"></video></div>`;
  }
  return `<div class="tweet-media-wrapper"><img class="tweet-image" src="${safeUrl}" alt="Post media" loading="lazy" /></div>`;
}

function renderTweets(container, tweets, append = false) {
  const currentUser = getCurrentUser();
  if (!append) container.innerHTML = '';
  if (!tweets || !tweets.length) {
    if (!append) container.innerHTML = '<p class="empty">No posts found. Be the first to share something.</p>';
    return;
  }
  const isHomeFeed = container.id === 'tweet-list';
  const visibleTweets = tweets.filter((tweet) => {
    if (!tweet || !tweet.id) return false;
    if (isHomeFeed && append && feedLoadedIds.has(tweet.id)) return false;
    if (isHomeFeed) feedLoadedIds.add(tweet.id);
    return true;
  });
  visibleTweets.forEach((tweet) => {
    const authorUsername = tweet.author?.username || 'user';
    const authorName = tweet.author?.name || 'User';
    const liked = Boolean(currentUser && (tweet.likes || []).includes(currentUser.id));
    const reposted = Boolean(currentUser && (tweet.reposts || []).includes(currentUser.id));
    const bookmarked = bookmarkedIds.has(tweet.id);
    const isOwner = Boolean(currentUser && tweet.author && tweet.author.id === currentUser.id);
    const element = document.createElement('article');
    element.className = 'tweet';
    element.dataset.tweetId = tweet.id;
    const quoteMarkup = tweet.quotedTweet ? `<div class="quoted-post"><strong>${escapeHtml(tweet.quotedTweet.author?.name || 'User')}</strong><small>@${escapeHtml((tweet.quotedTweet.author?.username || '').replace(/^@/, ''))}</small><p>${formatTweetContent(tweet.quotedTweet.content)}</p>${renderTweetMedia(tweet.quotedTweet.mediaUrl, tweet.quotedTweet.mediaType, tweet.quotedTweet.content)}</div>` : '';
    const mediaMarkup = renderTweetMedia(tweet.mediaUrl, tweet.mediaType, tweet.content);
    element.innerHTML = `<div class="tweet-top"><button type="button" class="avatar profile-link" data-profile-username="${escapeHtml(authorUsername)}">${avatarLetter(authorName)}</button><div class="tweet-body"><div class="tweet-header"><button type="button" class="profile-link" data-profile-username="${escapeHtml(authorUsername)}"><strong class="tweet-name">${escapeHtml(authorName)}</strong><span class="tweet-username">@${escapeHtml(authorUsername.replace(/^@/, ''))}</span></button><span class="tweet-time">· ${timeAgo(tweet.createdAt)}</span></div><div class="tweet-content">${formatTweetContent(tweet.content)}</div>${mediaMarkup}${quoteMarkup}<div class="tweet-actions"><button type="button" class="tweet-action reply-action" data-id="${tweet.id}" title="Comment" aria-label="Comment"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.25 11.5a8.25 8.25 0 0 1-8.25 8.25 8.3 8.3 0 0 1-3.74-.89L4 20l1.14-3.72A8.25 8.25 0 1 1 20.25 11.5Z"/></svg><span class="reply-count">${tweet.replyCount || 0}</span></button><button type="button" class="tweet-action repost-action ${reposted ? 'active' : ''}" data-id="${tweet.id}" data-reposted="${reposted}" title="${reposted ? 'Undo repost' : 'Repost or quote'}" aria-label="${reposted ? 'Undo repost' : 'Repost or quote'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 3.88l4.432 4.14-1.364 1.46L5.5 7.55V16c0 1.1.896 2 2 2H13v2H7.5c-2.209 0-4-1.79-4-4V7.55L1.432 9.48.068 8.02 4.5 3.88zM16.5 6H11V4h5.5c2.209 0 4 1.79 4 4v8.45l2.068-1.93 1.364 1.46-4.432 4.14-4.432-4.14 1.364-1.46 2.068 1.93V8c0-1.1-.896-2-2-2z"/></svg><span class="repost-count">${tweet.repostCount || 0}</span></button><button type="button" class="tweet-action like ${liked ? 'liked' : ''}" data-id="${tweet.id}" data-liked="${liked}" data-pending="false" title="${liked ? 'Unlike' : 'Like'}" aria-label="${liked ? 'Unlike' : 'Like'}"><svg class="heart-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.25S4 15.75 4 9.5A4.5 4.5 0 0 1 12 6.06 4.5 4.5 0 0 1 20 9.5c0 6.25-8 10.75-8 10.75Z"/></svg><span class="like-count">${tweet.likeCount || 0}</span></button><button type="button" class="tweet-action share-action" data-id="${tweet.id}" title="Share" aria-label="Share"><svg viewBox="0 0 24 24" aria-hidden="true"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg></button>${isOwner ? `<button type="button" class="tweet-action more-action" data-id="${tweet.id}" data-owner="${isOwner}" title="More options" aria-label="More options"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></button><button type="button" class="tweet-action delete hidden" data-id="${tweet.id}" title="Delete post" aria-label="Delete post"><svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg></button>` : `<button type="button" class="tweet-action more-action" data-id="${tweet.id}" data-owner="${isOwner}" title="More options" aria-label="More options"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></button>`}<button type="button" class="tweet-action bookmark-action ${bookmarked ? 'active' : ''}" data-id="${tweet.id}" data-bookmarked="${bookmarked}" title="${bookmarked ? 'Remove bookmark' : 'Save'}" aria-label="${bookmarked ? 'Remove bookmark' : 'Save'}"><svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="20 21 12 13.44 4 21 4 3 20 3"/></svg></button></div><div class="replies" aria-live="polite"></div></div></div>`;
    const authorAvatar = element.querySelector('.avatar.profile-link');
    if (authorAvatar) authorAvatar.innerHTML = avatarMarkup(tweet.author);
    container.appendChild(element);
  });
}

// Global delegated handler for all tweet action buttons to prevent dropped listeners
document.addEventListener('click', (event) => {
  const likeBtn = event.target.closest('.tweet-action.like');
  if (likeBtn) {
    event.preventDefault();
    event.stopPropagation();
    toggleLike(likeBtn);
    return;
  }
  const replyBtn = event.target.closest('.tweet-action.reply-action');
  if (replyBtn) {
    event.preventDefault();
    event.stopPropagation();
    openReplyModal(replyBtn.dataset.id);
    return;
  }
  const repostBtn = event.target.closest('.tweet-action.repost-action');
  if (repostBtn) {
    event.preventDefault();
    event.stopPropagation();
    openRepostMenu(repostBtn);
    return;
  }
  const bookmarkBtn = event.target.closest('.tweet-action.bookmark-action');
  if (bookmarkBtn) {
    event.preventDefault();
    event.stopPropagation();
    toggleBookmark(bookmarkBtn);
    return;
  }
  const shareBtn = event.target.closest('.tweet-action.share-action');
  if (shareBtn) {
    event.preventDefault();
    event.stopPropagation();
    openShareMenu(event, shareBtn.dataset.id);
    return;
  }
  const moreBtn = event.target.closest('.tweet-action.more-action');
  if (moreBtn) {
    event.preventDefault();
    event.stopPropagation();
    openPostMoreMenu(moreBtn);
    return;
  }
  const deleteBtn = event.target.closest('.tweet-action.delete');
  if (deleteBtn) {
    event.preventDefault();
    event.stopPropagation();
    deleteTweet(deleteBtn.dataset.id);
    return;
  }
});

// Double click on post body to like (ignores interactive elements like video, buttons, links)
document.addEventListener('dblclick', (event) => {
  if (event.target.closest('button, a, video, input, textarea, .tweet-media-wrapper')) return;
  const tweet = event.target.closest('.tweet');
  if (tweet) {
    const likeBtn = tweet.querySelector('.tweet-action.like');
    if (likeBtn && likeBtn.dataset.liked !== 'true') {
      toggleLike(likeBtn);
    }
  }
});

async function toggleLike(button) {
  if (!getToken()) {
    showToast('Please log in to like posts.');
    return;
  }
  if (button.disabled || button.dataset.pending === 'true') return;
  const tweetId = button.dataset.id;
  const wasLiked = button.dataset.liked === 'true';
  const count = Number(button.querySelector('.like-count')?.textContent || 0);
  const nextLiked = !wasLiked;
  const nextCount = Math.max(0, wasLiked ? count - 1 : count + 1);

  // Sync optimistic update across all matching post cards on screen
  document.querySelectorAll(`.tweet[data-tweet-id="${tweetId}"] .like`).forEach((btn) => {
    updateLikeButton(btn, nextLiked, nextCount);
    btn.disabled = true;
    btn.dataset.pending = 'true';
    btn.setAttribute('aria-busy', 'true');
  });

  try {
    const updated = await apiRequest(`/tweets/${tweetId}/like`, { method: 'POST' });
    const user = getCurrentUser();
    const finalLiked = Boolean(user && (updated.likes || []).includes(user.id));
    const finalCount = updated.likeCount;
    document.querySelectorAll(`.tweet[data-tweet-id="${tweetId}"] .like`).forEach((btn) => {
      updateLikeButton(btn, finalLiked, finalCount);
    });
    showToast(finalLiked ? 'Post liked' : 'Like removed');
  } catch (error) {
    document.querySelectorAll(`.tweet[data-tweet-id="${tweetId}"] .like`).forEach((btn) => {
      updateLikeButton(btn, wasLiked, count);
    });
    showToast(error.message);
  } finally {
    document.querySelectorAll(`.tweet[data-tweet-id="${tweetId}"] .like`).forEach((btn) => {
      btn.disabled = false;
      btn.dataset.pending = 'false';
      btn.removeAttribute('aria-busy');
    });
  }
}

function updateLikeButton(button, liked, count) {
  button.dataset.liked = String(liked);
  button.classList.toggle('liked', liked);
  button.title = liked ? 'Unlike' : 'Like';
  button.setAttribute('aria-label', liked ? 'Unlike' : 'Like');
  const countSpan = button.querySelector('.like-count');
  if (countSpan) countSpan.textContent = Math.max(0, count);
  if (liked) {
    button.classList.remove('like-pop');
    void button.offsetWidth;
    button.classList.add('like-pop');
  }
}

function openRepostMenu(button) {
  if (!getToken()) {
    showToast('Please log in to repost.');
    return;
  }
  activeRepostTweetId = button.dataset.id;
  const menu = document.getElementById('repost-menu');
  const action = document.getElementById('repost-action-btn');
  const isReposted = button.dataset.reposted === 'true';
  action.textContent = isReposted ? 'Undo Repost' : 'Repost';
  menu.classList.remove('hidden');
}

function closeRepostMenu() {
  activeRepostTweetId = null;
  document.getElementById('repost-menu')?.classList.add('hidden');
}

async function toggleRepost(button) {
  if (!getToken()) {
    showToast('Please log in to repost.');
    return;
  }
  const tweetId = button.dataset.id;
  const wasReposted = button.dataset.reposted === 'true';
  const count = Number(button.querySelector('.repost-count')?.textContent || 0);
  const nextReposted = !wasReposted;
  const nextCount = Math.max(0, wasReposted ? count - 1 : count + 1);

  // Sync optimistic update across all matching post cards on screen
  document.querySelectorAll(`.tweet[data-tweet-id="${tweetId}"] .repost-action`).forEach((btn) => {
    btn.disabled = true;
    btn.dataset.reposted = String(nextReposted);
    btn.classList.toggle('active', nextReposted);
    btn.title = nextReposted ? 'Undo repost' : 'Repost or quote';
    btn.setAttribute('aria-label', nextReposted ? 'Undo repost' : 'Repost or quote');
    const countEl = btn.querySelector('.repost-count');
    if (countEl) countEl.textContent = nextCount;
  });

  try {
    const updated = await apiRequest(`/tweets/${tweetId}/repost`, { method: 'POST' });
    const finalReposted = Boolean(updated.reposted);
    const finalCount = updated.repostCount;
    document.querySelectorAll(`.tweet[data-tweet-id="${tweetId}"] .repost-action`).forEach((btn) => {
      btn.dataset.reposted = String(finalReposted);
      btn.classList.toggle('active', finalReposted);
      btn.title = finalReposted ? 'Undo repost' : 'Repost or quote';
      btn.setAttribute('aria-label', finalReposted ? 'Undo repost' : 'Repost or quote');
      const countEl = btn.querySelector('.repost-count');
      if (countEl) countEl.textContent = finalCount;
    });
    showToast(finalReposted ? 'Reposted' : 'Repost removed');
  } catch (error) {
    document.querySelectorAll(`.tweet[data-tweet-id="${tweetId}"] .repost-action`).forEach((btn) => {
      btn.dataset.reposted = String(wasReposted);
      btn.classList.toggle('active', wasReposted);
      btn.title = wasReposted ? 'Undo repost' : 'Repost or quote';
      btn.setAttribute('aria-label', wasReposted ? 'Undo repost' : 'Repost or quote');
      const countEl = btn.querySelector('.repost-count');
      if (countEl) countEl.textContent = count;
    });
    showToast(error.message);
  } finally {
    document.querySelectorAll(`.tweet[data-tweet-id="${tweetId}"] .repost-action`).forEach((btn) => {
      btn.disabled = false;
    });
  }
}

async function repostActiveTweet() {
  const tweetId = activeRepostTweetId;
  closeRepostMenu();
  if (!tweetId) return;
  const button = document.querySelector(`[data-tweet-id="${tweetId}"] .repost-action`);
  if (button) {
    await toggleRepost(button);
  } else {
    // If not visible in DOM directly, still toggle via API
    try {
      const updated = await apiRequest(`/tweets/${tweetId}/repost`, { method: 'POST' });
      showToast(updated.reposted ? 'Reposted' : 'Repost removed');
    } catch (err) {
      showToast(err.message);
    }
  }
}

function quoteActiveTweet() {
  const tweet = document.querySelector(`[data-tweet-id="${activeRepostTweetId}"]`);
  const input = document.getElementById('compose-modal-input');
  const quoteId = activeRepostTweetId;
  if (!tweet || !input) return;
  input.dataset.quoteTweetId = quoteId;
  document.getElementById('quote-preview').innerHTML = `<strong>${escapeHtml(tweet.querySelector('.tweet-name')?.textContent || 'Post')}</strong><small>${escapeHtml(tweet.querySelector('.tweet-username')?.textContent || '')}</small><p>${escapeHtml(tweet.querySelector('.tweet-content')?.textContent || '')}</p>`;
  document.getElementById('quote-preview').classList.remove('hidden');
  document.getElementById('compose-modal-error').textContent = '';
  document.getElementById('compose-modal').classList.remove('hidden');
  document.getElementById('compose-modal').classList.add('quote-compose');
  closeRepostMenu();
  input.focus();
}

async function toggleBookmark(button) {
  if (!getToken()) {
    showToast('Please log in to bookmark posts.');
    return;
  }
  const tweetId = button.dataset.id;
  const wasBookmarked = button.dataset.bookmarked === 'true';
  const nextBookmarked = !wasBookmarked;

  document.querySelectorAll(`.tweet[data-tweet-id="${tweetId}"] .bookmark-action`).forEach((btn) => {
    btn.disabled = true;
    btn.dataset.bookmarked = String(nextBookmarked);
    btn.classList.toggle('active', nextBookmarked);
    btn.title = nextBookmarked ? 'Remove bookmark' : 'Bookmark';
    btn.setAttribute('aria-label', nextBookmarked ? 'Remove bookmark' : 'Bookmark');
  });

  if (nextBookmarked) bookmarkedIds.add(tweetId);
  else bookmarkedIds.delete(tweetId);

  try {
    const updated = await apiRequest(`/tweets/${tweetId}/bookmark`, { method: 'POST' });
    const isBookmarked = Boolean(updated.bookmarked);
    document.querySelectorAll(`.tweet[data-tweet-id="${tweetId}"] .bookmark-action`).forEach((btn) => {
      btn.dataset.bookmarked = String(isBookmarked);
      btn.classList.toggle('active', isBookmarked);
      btn.title = isBookmarked ? 'Remove bookmark' : 'Bookmark';
      btn.setAttribute('aria-label', isBookmarked ? 'Remove bookmark' : 'Bookmark');
    });
    if (isBookmarked) bookmarkedIds.add(tweetId);
    else bookmarkedIds.delete(tweetId);

    if (!isBookmarked && button.closest('#bookmark-list')) {
      button.closest('.tweet')?.remove();
      if (!document.querySelector('#bookmark-list .tweet')) {
        document.getElementById('bookmark-list')?.insertAdjacentHTML('beforeend', '<p class="empty">No bookmarks yet.</p>');
      }
    }
    showToast(isBookmarked ? 'Saved to bookmarks' : 'Removed from bookmarks');
  } catch (error) {
    document.querySelectorAll(`.tweet[data-tweet-id="${tweetId}"] .bookmark-action`).forEach((btn) => {
      btn.dataset.bookmarked = String(wasBookmarked);
      btn.classList.toggle('active', wasBookmarked);
      btn.title = wasBookmarked ? 'Remove bookmark' : 'Bookmark';
      btn.setAttribute('aria-label', wasBookmarked ? 'Remove bookmark' : 'Bookmark');
    });
    if (wasBookmarked) bookmarkedIds.add(tweetId);
    else bookmarkedIds.delete(tweetId);
    showToast(error.message);
  } finally {
    document.querySelectorAll(`.tweet[data-tweet-id="${tweetId}"] .bookmark-action`).forEach((btn) => {
      btn.disabled = false;
    });
  }
}

async function toggleBookmarkById(tweetId) {
  if (!getToken()) {
    showToast('Please log in to bookmark posts.');
    return;
  }
  const wasBookmarked = bookmarkedIds.has(tweetId);
  try {
    const updated = await apiRequest(`/tweets/${tweetId}/bookmark`, { method: 'POST' });
    const isBookmarked = Boolean(updated.bookmarked);
    if (isBookmarked) bookmarkedIds.add(tweetId);
    else bookmarkedIds.delete(tweetId);
    document.querySelectorAll(`.tweet[data-tweet-id="${tweetId}"] .bookmark-action`).forEach((btn) => {
      btn.dataset.bookmarked = String(isBookmarked);
      btn.classList.toggle('active', isBookmarked);
      btn.title = isBookmarked ? 'Remove bookmark' : 'Bookmark';
      btn.setAttribute('aria-label', isBookmarked ? 'Remove bookmark' : 'Bookmark');
    });
    showToast(isBookmarked ? 'Saved to bookmarks' : 'Removed from bookmarks');
  } catch (error) {
    showToast(error.message);
  }
}

async function deleteTweet(target) {
  if (!getToken()) {
    showToast('Please log in to manage posts.');
    return;
  }
  const tweetId = typeof target === 'string' ? target : (target?.dataset?.id || activeMoreTweetId);
  if (!tweetId) return;
  if (!window.confirm('Delete this post? This cannot be undone.')) return;
  try {
    await apiRequest(`/tweets/${tweetId}`, { method: 'DELETE' });
    document.querySelectorAll(`.tweet[data-tweet-id="${tweetId}"]`).forEach((el) => el.remove());
    bookmarkedIds.delete(tweetId);
    const tweetList = document.getElementById('tweet-list');
    if (tweetList && !tweetList.querySelector('.tweet')) {
      tweetList.innerHTML = '<p class="empty">No posts found. Be the first to share something.</p>';
    }
    const bookmarkList = document.getElementById('bookmark-list');
    if (bookmarkList && !bookmarkList.querySelector('.tweet')) {
      bookmarkList.innerHTML = '<p class="empty">No bookmarks yet.</p>';
    }
    const profileList = document.getElementById('profile-tweet-list');
    if (profileList && !profileList.querySelector('.tweet')) {
      profileList.innerHTML = '<p class="empty">No posts yet.</p>';
    }
    showToast('Post deleted');
  } catch (error) {
    showToast(error.message);
  }
}

let activeMoreTweetId = null;
function openPostMoreMenu(button) {
  activeMoreTweetId = button.dataset.id;
  const isOwner = button.dataset.owner === 'true';
  const deleteBtn = document.getElementById('more-delete-btn');
  const bookmarkBtn = document.getElementById('more-bookmark-btn');
  if (deleteBtn) deleteBtn.classList.toggle('hidden', !isOwner);
  if (bookmarkBtn) {
    const isBookmarked = bookmarkedIds.has(activeMoreTweetId);
    bookmarkBtn.textContent = isBookmarked ? 'Remove bookmark' : 'Bookmark';
  }
  document.getElementById('post-more-menu').classList.remove('hidden');
}

function closePostMoreMenu() {
  activeMoreTweetId = null;
  document.getElementById('post-more-menu')?.classList.add('hidden');
}

function activeMoreTweet() {
  return document.querySelector(`[data-tweet-id="${activeMoreTweetId}"]`);
}

async function copyPostLink(tweetId) {
  const id = tweetId || activeMoreTweetId;
  if (!id) return;
  const link = `${window.location.origin}${window.location.pathname}#tweet-${id}`;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(link);
    } else {
      const area = document.createElement('textarea');
      area.value = link;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.focus();
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    showToast('Link copied to clipboard');
  } catch (error) {
    showToast('Unable to copy link: ' + error.message);
  }
}

function replyMarkup(reply) {
  const username = reply.author?.username || 'user';
  return `<div class="reply"><strong>@${escapeHtml(username.replace(/^@/, ''))}</strong><span>${escapeHtml(reply.content)}</span><small>${timeAgo(reply.createdAt)}</small></div>`;
}

async function openReplyModal(tweetId) {
  activeReplyTweetId = tweetId;
  const modal = document.getElementById('reply-modal');
  const tweet = document.querySelector(`[data-tweet-id="${tweetId}"]`);
  const original = document.getElementById('reply-original');
  const thread = document.getElementById('reply-thread');
  document.getElementById('reply-input').value = '';
  document.getElementById('reply-error').textContent = '';
  document.getElementById('reply-count').textContent = '280';
  document.getElementById('open-thread-btn').textContent = 'Open full thread';
  modal.classList.remove('thread-expanded', 'hidden');
  original.innerHTML = tweet ? `<strong>${escapeHtml(tweet.querySelector('.tweet-name')?.textContent || 'Post')}</strong><small>${escapeHtml(tweet.querySelector('.tweet-username')?.textContent || '')} · ${escapeHtml(tweet.querySelector('.tweet-time')?.textContent || '')}</small><p>${escapeHtml(tweet.querySelector('.tweet-content')?.textContent || '')}</p>` : '<p class="empty">Original post is unavailable.</p>';
  thread.innerHTML = '<p id="reply-loading" class="loading">Loading replies...</p>';
  document.getElementById('reply-input').focus();
  try {
    const replies = await apiRequest(`/tweets/${tweetId}/replies`);
    thread.innerHTML = replies.length ? replies.map(replyMarkup).join('') : '<p class="empty">No replies yet. Start the conversation.</p>';
    if (tweet) {
      const inline = tweet.querySelector('.replies');
      if (inline) inline.innerHTML = replies.map(replyMarkup).join('');
    }
  } catch (error) {
    thread.innerHTML = `<p class="empty">${escapeHtml(error.message)}<br><button type="button" class="retry-btn" data-retry-replies="${escapeHtml(tweetId)}">Retry</button></p>`;
  }
}

function closeReplyModal() {
  activeReplyTweetId = null;
  document.getElementById('reply-modal')?.classList.add('hidden');
}

async function submitReply() {
  if (!getToken()) {
    showToast('Please log in to reply.');
    return;
  }
  const input = document.getElementById('reply-input');
  const content = input.value.trim();
  const error = document.getElementById('reply-error');
  if (!content) {
    error.textContent = 'Reply cannot be empty.';
    input.focus();
    return;
  }
  if (content.length > 280) {
    error.textContent = 'Reply cannot exceed 280 characters.';
    return;
  }
  const button = document.getElementById('submit-reply-btn');
  button.disabled = true;
  button.textContent = 'Replying...';
  try {
    const reply = await apiRequest(`/tweets/${activeReplyTweetId}/replies`, { method: 'POST', body: JSON.stringify({ content }) });
    // Update reply count across all tweet cards for this tweet
    document.querySelectorAll(`.tweet[data-tweet-id="${activeReplyTweetId}"] .reply-count`).forEach((countEl) => {
      countEl.textContent = Number(countEl.textContent || 0) + 1;
    });
    // Append to inline replies if present
    document.querySelectorAll(`.tweet[data-tweet-id="${activeReplyTweetId}"] .replies`).forEach((inlineEl) => {
      inlineEl.insertAdjacentHTML('beforeend', replyMarkup(reply));
    });
    // Append to thread in modal
    const thread = document.getElementById('reply-thread');
    if (thread.querySelector('.empty')) thread.innerHTML = '';
    thread.insertAdjacentHTML('beforeend', replyMarkup(reply));

    input.value = '';
    document.getElementById('reply-count').textContent = '280';
    error.textContent = '';
    showToast('Reply posted');
  } catch (apiError) {
    error.textContent = apiError.message;
  } finally {
    button.disabled = false;
    button.textContent = 'Reply';
  }
}

function openShareMenu(event, tweetId) {
  const menu = document.getElementById('share-menu');
  menu.dataset.tweetId = tweetId;
  menu.style.left = `${Math.min(event.clientX, window.innerWidth - 180)}px`;
  menu.style.top = `${Math.min(event.clientY, window.innerHeight - 100)}px`;
  menu.classList.remove('hidden');
}

async function shareTweet(action, tweetId) {
  const id = tweetId || activeMoreTweetId || document.getElementById('share-menu')?.dataset?.tweetId;
  if (!id) return;
  const link = `${window.location.origin}${window.location.pathname}#tweet-${id}`;
  try {
    if (action === 'native' && navigator.share) {
      await navigator.share({ title: 'Twittr post', text: 'Check out this post on Twittr', url: link });
    } else {
      await copyPostLink(id);
    }
  } catch (error) {
    if (error.name !== 'AbortError') {
      await copyPostLink(id);
    }
  }
  document.getElementById('share-menu')?.classList.add('hidden');
}
async function loadBookmarks() { const container = document.getElementById('bookmark-list'); container.innerHTML = '<p class="loading">Loading bookmarks...</p>'; try { const tweets = await apiRequest('/tweets/bookmarks/list'); bookmarkedIds = new Set(tweets.map((tweet) => tweet.id)); renderTweets(container, tweets); } catch (error) { container.innerHTML = `<p class="empty">${escapeHtml(error.message)}<br><button class="retry-btn" data-retry="bookmarks">Retry</button></p>`; } }
async function loadProfile(username = getCurrentUser().username) {
  const user = getCurrentUser();
  try {
    const profile = await apiRequest(`/users/${encodeURIComponent(username)}`);
    activeProfileData = profile;
    if (typeof recordHistory === 'function') {
      recordHistory('profile', profile.username, profile.name, `@${profile.username.replace(/^@/, '')}`);
    }
    document.getElementById('profile-name').textContent = profile.name;
    document.getElementById('profile-username').textContent = `@${profile.username.replace(/^@/, '')}`;
    document.getElementById('profile-bio').textContent = profile.bio || 'No bio yet.';
    document.getElementById('profile-avatar').innerHTML = avatarMarkup(profile);
    document.getElementById('profile-join-date').textContent = new Date(profile.createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    document.getElementById('profile-following-count').textContent = profile.followingCount;
    document.getElementById('profile-follower-count').textContent = profile.followerCount;
    const followerCountStatic = document.getElementById('profile-follower-count-static');
    followerCountStatic.querySelector('strong').textContent = profile.followerCount;
    const followButton = document.getElementById('profile-follow-btn');
    const isOwnProfile = profile.id === user.id;
    document.getElementById('profile-following-list-btn').classList.toggle('hidden', !isOwnProfile);
    document.getElementById('profile-followers-list-btn').classList.toggle('hidden', !isOwnProfile);
    followerCountStatic.classList.toggle('hidden', isOwnProfile);
    followButton.dataset.username = profile.username;

    if (profile.isBlockedByTarget) {
      followButton.classList.add('hidden');
      document.querySelector('.edit-profile')?.classList.add('hidden');
      document.querySelector('.profile-tabs')?.classList.add('hidden');
      document.getElementById('profile-tweet-list').innerHTML = `
        <div class="blocked-profile-banner">
          <span class="banner-block-icon">🚫</span>
          <h3>You are blocked</h3>
          <p>You are blocked from following @${escapeHtml(profile.username.replace(/^@/, ''))} and viewing their posts.</p>
        </div>
      `;
      return;
    }

    if (profile.isBlockedByActor) {
      followButton.textContent = 'Unblock';
      followButton.classList.remove('hidden', 'following');
      followButton.classList.add('btn-secondary');
      document.querySelector('.edit-profile')?.classList.toggle('hidden', !isOwnProfile);
      document.querySelector('.profile-tabs')?.classList.add('hidden');
      document.getElementById('profile-tweet-list').innerHTML = `
        <div class="blocked-profile-banner">
          <span class="banner-block-icon">🚫</span>
          <h3>You blocked @${escapeHtml(profile.username.replace(/^@/, ''))}</h3>
          <p>You cannot see their posts or notifications. Click Unblock in privacy settings or below to restore access.</p>
        </div>
      `;
      return;
    }

    document.querySelector('.edit-profile')?.classList.toggle('hidden', !isOwnProfile);
    document.querySelector('.profile-tabs')?.classList.remove('hidden');

    if (profile.isProtected) {
      followButton.textContent = profile.isFollowing ? 'Following' : 'Follow';
      followButton.classList.toggle('following', profile.isFollowing);
      followButton.classList.toggle('hidden', isOwnProfile);
      document.getElementById('profile-tweet-list').innerHTML = `
        <div class="protected-profile-banner">
          <span class="banner-lock-icon">🔒</span>
          <h3>These posts are protected</h3>
          <p>Only approved followers can see @${escapeHtml(profile.username.replace(/^@/, ''))}'s posts and media.</p>
        </div>
      `;
      return;
    }

    followButton.textContent = profile.isFollowing ? 'Following' : 'Follow';
    followButton.classList.toggle('following', profile.isFollowing);
    followButton.classList.toggle('hidden', isOwnProfile);
    renderProfileTab(activeProfileTab);
  } catch (error) {
    showToast(error.message);
  }
}
function renderProfileTab(tab = activeProfileTab) {
  activeProfileTab = tab;
  const profile = activeProfileData;
  if (!profile) return;
  const container = document.getElementById('profile-tweet-list');
  if (tab === 'media' && !(profile.media || []).length) {
    container.innerHTML = '<p class="empty">No media posts yet.</p>';
    return;
  }
  if (tab === 'replies') {
    container.innerHTML = (profile.replies || []).length
      ? profile.replies.map((reply) => `
        <article class="tweet">
          <div class="tweet-top">
            <div class="avatar">${avatarMarkup(profile)}</div>
            <div class="tweet-body">
              <div class="tweet-header">
                <strong class="tweet-name">${escapeHtml(profile.name)}</strong>
                <span class="tweet-username">@${escapeHtml(profile.username.replace(/^@/, ''))}</span>
                <span class="tweet-time">· ${timeAgo(reply.createdAt)}</span>
              </div>
              <div class="tweet-content">${formatTweetContent(reply.content)}</div>
              <small class="muted">Replying to post: ${formatTweetContent(reply.tweetContent)}</small>
            </div>
          </div>
        </article>
      `).join('')
      : '<p class="empty">No replies yet.</p>';
    return;
  }
  const posts = tab === 'likes' ? (profile.likes || []) : (tab === 'media' ? (profile.media || []) : (profile.posts || []));
  if (!posts || !posts.length) {
    container.innerHTML = `<p class="empty">No ${escapeHtml(tab)} yet.</p>`;
    return;
  }
  renderTweets(container, posts);
}
function escapeHtml(value) { const div = document.createElement('div'); div.textContent = value || ''; return div.innerHTML; }
function timeAgo(dateString) { const seconds = Math.max(0, Math.floor((Date.now() - new Date(dateString)) / 1000)); const units = [['y', 31536000], ['mo', 2592000], ['d', 86400], ['h', 3600], ['m', 60]]; for (const [label, size] of units) { const count = Math.floor(seconds / size); if (count) return `${count}${label}`; } return 'now'; }
