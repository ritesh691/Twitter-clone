const viewTitles = {
  home: 'Home',
  explore: 'Explore',
  notifications: 'Notifications',
  messages: 'Messages',
  bookmarks: 'Bookmarks',
  lists: 'Lists',
  communities: 'Communities',
  calls: 'Calls',
  history: 'History',
  profile: 'Profile',
  more: 'Settings',
  privacy: 'Privacy and safety',
  help: 'Help Center',
};
let activeConversationUser = null;
let activeProfileUsername = null;
let explorePage = 1;
let exploreQuery = '';
let exploreLoading = false;
let exploreHasMore = false;
let exploreTimer = null;

function setAvatar(id, user) {
  const element = document.getElementById(id);
  if (element) element.innerHTML = avatarMarkup(user);
}

function updateCurrentUserAvatars(user) {
  ['sidebar-avatar', 'composer-avatar', 'modal-composer-avatar', 'community-composer-avatar'].forEach((id) => setAvatar(id, user));
  if (activeProfileUsername && activeProfileUsername.replace(/^@/, '').toLowerCase() === String(user.username || '').replace(/^@/, '').toLowerCase()) setAvatar('profile-avatar', user);
}

function showToast(message) { const region = document.getElementById('toast-region'); const toast = document.createElement('div'); toast.className = 'toast'; toast.textContent = message; region.appendChild(toast); window.setTimeout(() => toast.remove(), 3000); }

function enterApp() {
  document.getElementById('auth-screen').classList.add('hidden'); document.getElementById('app-screen').classList.remove('hidden');
  document.querySelector('.mobile-nav')?.classList.remove('hidden');
  document.getElementById('mobile-compose-btn')?.classList.remove('hidden');
  const user = getCurrentUser(); const name = user.name || user.username;
  document.getElementById('sidebar-name').textContent = name; document.getElementById('sidebar-handle').textContent = `@${user.username.replace(/^@/, '')}`; updateCurrentUserAvatars(user);
  loadFeed(); loadSuggestions(); loadUnreadNotificationCount(); loadUnreadMessageCount(); startDMPolling();
}

window.addEventListener('auth:expired', () => {
  const appScreen = document.getElementById('app-screen');
  if (!appScreen || appScreen.classList.contains('hidden')) return;
  appScreen.classList.add('hidden');
  document.getElementById('auth-screen').classList.remove('hidden');
  document.querySelector('.mobile-nav')?.classList.add('hidden');
  document.getElementById('mobile-compose-btn')?.classList.add('hidden');
  showToast('Your session expired. Please sign in again.');
});

async function activateView(view) {
  const activeNavKey = (view === 'privacy' || view === 'help') ? 'more' : view;
  document.querySelectorAll('.nav-item').forEach((item) => item.classList.toggle('active', item.dataset.view === activeNavKey));
  document.querySelectorAll('.view-section').forEach((section) => section.classList.toggle('hidden', section.id !== `${view}-view`));
  document.getElementById('feed-title').textContent = viewTitles[view] || 'Home';
  if (view === 'profile') loadProfile(activeProfileUsername || getCurrentUser().username);
  if (view === 'explore') renderExplore();
  if (view === 'bookmarks') loadBookmarks();
  if (view === 'lists' && typeof loadLists === 'function') loadLists();
  if (view === 'communities' && typeof loadCommunities === 'function') loadCommunities();
  if (view === 'calls' && typeof loadCalls === 'function') loadCalls();
  if (view === 'history' && typeof loadHistory === 'function') loadHistory();
  if (view === 'notifications') loadNotifications();
  if (view === 'messages') loadConversations();
  if (view === 'privacy') loadPrivacySettings();
  if (view === 'help') renderHelpCenter();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

document.querySelectorAll('[data-view]').forEach((item) => item.addEventListener('click', (event) => { event.preventDefault(); if (item.dataset.view === 'profile') activeProfileUsername = getCurrentUser().username; activateView(item.dataset.view); }));

let homeMedia = null;
let modalMedia = null;

function setupMediaUploader(fileInputId, addBtnId, previewContainerId, getMedia, setMedia, inputEl, countEl, submitBtn) {
  const fileInput = document.getElementById(fileInputId);
  const addBtn = document.getElementById(addBtnId);
  const preview = document.getElementById(previewContainerId);

  if (addBtn && fileInput) {
    addBtn.addEventListener('click', () => fileInput.click());
  }

  if (fileInput) {
    fileInput.addEventListener('change', () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      if (file.size > 50 * 1024 * 1024) {
        showToast('File too large (max 50MB)');
        fileInput.value = '';
        return;
      }
      const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mov|ogg)$/i.test(file.name);
      const mediaType = isVideo ? 'video' : 'image';
      const reader = new FileReader();
      reader.onload = () => {
        setMedia({
          fileData: reader.result,
          fileName: file.name,
          mediaType: mediaType,
        });
        renderMediaPreview(preview, reader.result, mediaType, () => {
          setMedia(null);
          fileInput.value = '';
          preview.classList.add('hidden');
          preview.innerHTML = '';
          updateComposerState(inputEl, countEl, submitBtn);
        });
        updateComposerState(inputEl, countEl, submitBtn);
      };
      reader.readAsDataURL(file);
    });
  }
}

function renderMediaPreview(container, src, mediaType, onRemove) {
  if (!container) return;
  container.innerHTML = '';
  const card = document.createElement('div');
  card.className = 'preview-card';
  if (mediaType === 'video') {
    const video = document.createElement('video');
    video.src = src;
    video.controls = true;
    video.playsInline = true;
    card.appendChild(video);
  } else {
    const img = document.createElement('img');
    img.src = src;
    img.alt = 'Media preview';
    card.appendChild(img);
  }
  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'remove-media-btn';
  removeBtn.title = 'Remove media';
  removeBtn.innerHTML = '×';
  removeBtn.addEventListener('click', onRemove);
  card.appendChild(removeBtn);
  container.appendChild(card);
  container.classList.remove('hidden');
}

function clearComposerMedia(isModal = false) {
  if (isModal) {
    modalMedia = null;
    const fileInput = document.getElementById('modal-file-input');
    if (fileInput) fileInput.value = '';
    const preview = document.getElementById('modal-media-preview');
    if (preview) { preview.classList.add('hidden'); preview.innerHTML = ''; }
  } else {
    homeMedia = null;
    const fileInput = document.getElementById('composer-file-input');
    if (fileInput) fileInput.value = '';
    const preview = document.getElementById('composer-media-preview');
    if (preview) { preview.classList.add('hidden'); preview.innerHTML = ''; }
  }
}

function updateComposerState(input, count, button) {
  const isModal = input.id === 'compose-modal-input';
  const hasMedia = Boolean(isModal ? modalMedia : homeMedia);
  const remaining = 280 - input.value.length;
  count.textContent = remaining;
  button.disabled = (!input.value.trim() && !hasMedia) || remaining < 0;
}

async function submitPost(input, button, onSuccess) {
  const isModal = input.id === 'compose-modal-input';
  const attachedMedia = isModal ? modalMedia : homeMedia;
  const content = input.value.trim();
  if (!content && !attachedMedia) { showToast('Post cannot be empty.'); return; }
  if (content.length > 280) { showToast('Post cannot exceed 280 characters.'); return; }
  button.disabled = true;
  const originalLabel = button.textContent;
  button.textContent = attachedMedia ? 'Uploading...' : 'Posting...';
  try {
    let mediaUrl = null;
    let mediaType = null;
    if (attachedMedia) {
      const uploadRes = await apiRequest('/upload', {
        method: 'POST',
        body: JSON.stringify({
          fileData: attachedMedia.fileData,
          fileName: attachedMedia.fileName,
          mediaType: attachedMedia.mediaType,
        }),
      });
      mediaUrl = uploadRes.url;
      mediaType = uploadRes.mediaType;
    }
    const quoteTweetId = input.dataset.quoteTweetId || '';
    const bodyData = {
      content,
      ...(mediaUrl ? { mediaUrl, mediaType } : {}),
      ...(quoteTweetId ? { quoteTweetId } : {}),
    };
    const tweet = await apiRequest('/tweets', { method: 'POST', body: JSON.stringify(bodyData) });
    window.latestFeedTweet = tweet;
    input.value = '';
    delete input.dataset.quoteTweetId;
    clearComposerMedia(isModal);
    const temporaryList = document.createElement('div');
    renderTweets(temporaryList, [tweet]);
    document.getElementById('tweet-list').prepend(temporaryList.firstElementChild);
    showToast('Post published');
    if (onSuccess) onSuccess();
  } catch (error) {
    showToast(error.message);
  } finally {
    button.textContent = originalLabel;
    updateComposerState(input, button === document.getElementById('tweet-btn') ? document.getElementById('char-count') : document.getElementById('compose-modal-count'), button);
  }
}

document.getElementById('tweet-input').addEventListener('input', (event) => updateComposerState(event.target, document.getElementById('char-count'), document.getElementById('tweet-btn')));
document.getElementById('tweet-btn').addEventListener('click', () => submitPost(document.getElementById('tweet-input'), document.getElementById('tweet-btn')));

setupMediaUploader(
  'composer-file-input',
  'add-media-btn',
  'composer-media-preview',
  () => homeMedia,
  (m) => { homeMedia = m; },
  document.getElementById('tweet-input'),
  document.getElementById('char-count'),
  document.getElementById('tweet-btn')
);

setupMediaUploader(
  'modal-file-input',
  'modal-add-media-btn',
  'modal-media-preview',
  () => modalMedia,
  (m) => { modalMedia = m; },
  document.getElementById('compose-modal-input'),
  document.getElementById('compose-modal-count'),
  document.getElementById('compose-modal-submit')
);

function openComposeModal() { const user = getCurrentUser(); const input = document.getElementById('compose-modal-input'); delete input.dataset.quoteTweetId; document.getElementById('quote-preview').classList.add('hidden'); document.getElementById('quote-preview').innerHTML = ''; document.getElementById('modal-composer-avatar').textContent = (user?.name || user?.username || 'U').charAt(0).toUpperCase(); document.getElementById('compose-modal').classList.remove('hidden'); input.focus(); }
function closeComposeModal() { document.getElementById('compose-modal').classList.add('hidden'); document.getElementById('compose-modal').classList.remove('quote-compose'); document.getElementById('quote-preview').classList.add('hidden'); document.getElementById('quote-preview').innerHTML = ''; document.getElementById('compose-modal-error').textContent = ''; delete document.getElementById('compose-modal-input').dataset.quoteTweetId; clearComposerMedia(true); }
document.getElementById('mobile-compose-btn').addEventListener('click', openComposeModal);
document.getElementById('header-action').addEventListener('click', openComposeModal);
document.getElementById('sidebar-post-btn').addEventListener('click', openComposeModal);
['mobile-compose-btn', 'header-action', 'sidebar-post-btn'].forEach((id) => document.getElementById(id).addEventListener('click', () => setAvatar('modal-composer-avatar', getCurrentUser())));
document.getElementById('close-compose-btn').addEventListener('click', closeComposeModal);
document.getElementById('compose-modal').addEventListener('click', (event) => { if (event.target.id === 'compose-modal') closeComposeModal(); });
document.getElementById('compose-modal-input').addEventListener('input', (event) => updateComposerState(event.target, document.getElementById('compose-modal-count'), document.getElementById('compose-modal-submit')));
document.getElementById('compose-modal-form').addEventListener('submit', (event) => { event.preventDefault(); submitPost(document.getElementById('compose-modal-input'), document.getElementById('compose-modal-submit'), closeComposeModal); });
document.getElementById('repost-action-btn').addEventListener('click', repostActiveTweet);
document.getElementById('quote-post-action-btn').addEventListener('click', quoteActiveTweet);
document.getElementById('cancel-repost-btn').addEventListener('click', closeRepostMenu);
document.getElementById('close-repost-menu-btn').addEventListener('click', closeRepostMenu);
document.getElementById('repost-menu').addEventListener('click', (event) => { if (event.target.id === 'repost-menu') closeRepostMenu(); });
document.getElementById('close-post-more-btn')?.addEventListener('click', closePostMoreMenu);
document.getElementById('cancel-post-more-btn')?.addEventListener('click', closePostMoreMenu);
document.getElementById('post-more-menu')?.addEventListener('click', (event) => { if (event.target.id === 'post-more-menu') closePostMoreMenu(); });
document.getElementById('more-copy-btn')?.addEventListener('click', async () => { const tweetId = activeMoreTweetId; closePostMoreMenu(); if (tweetId) await copyPostLink(tweetId); });
document.getElementById('more-share-btn')?.addEventListener('click', async () => { const tweetId = activeMoreTweetId; closePostMoreMenu(); if (tweetId) await shareTweet('native', tweetId); });
document.getElementById('more-bookmark-btn')?.addEventListener('click', async () => { const tweetId = activeMoreTweetId; closePostMoreMenu(); if (tweetId) { const bookmarkBtn = document.querySelector(`.tweet[data-tweet-id="${tweetId}"] .bookmark-action`); if (bookmarkBtn) await toggleBookmark(bookmarkBtn); else await toggleBookmarkById(tweetId); } });
document.getElementById('more-delete-btn')?.addEventListener('click', async () => { const tweetId = activeMoreTweetId; closePostMoreMenu(); if (tweetId) await deleteTweet(tweetId); });

document.getElementById('feed-search').addEventListener('input', (event) => loadFeed(event.target.value));
document.getElementById('explore-search').addEventListener('input', (event) => { clearTimeout(exploreTimer); exploreTimer = setTimeout(() => { exploreQuery = event.target.value.trim(); renderExploreByCategory(exploreCategory); }, 250); });
document.getElementById('explore-load-more-btn').addEventListener('click', () => searchExplore(exploreQuery, true));
// Trending row click → search that hashtag in explore
document.addEventListener('click', (event) => { const row = event.target.closest('.explore-trend-row'); if (!row) return; const tag = row.dataset.trendTag || ''; if (!tag) return; const searchEl = document.getElementById('explore-search'); if (searchEl) searchEl.value = tag; exploreQuery = tag; renderExploreByCategory('all'); document.querySelectorAll('.topic').forEach(t => { t.classList.toggle('active', t.dataset.exploreCategory === 'all'); }); document.getElementById('explore-results').dataset.category = 'all'; exploreCategory = 'all'; showToast(`Showing results for ${tag}`); });
document.querySelector('.edit-profile').addEventListener('click', () => { const user = getCurrentUser(); document.getElementById('edit-profile-name').value = user.name || ''; document.getElementById('edit-profile-username').value = (user.username || '').replace(/^@/, ''); document.getElementById('edit-profile-bio').value = user.bio || ''; document.getElementById('edit-profile-count').textContent = 160 - document.getElementById('edit-profile-bio').value.length; document.getElementById('edit-profile-error').textContent = ''; document.getElementById('edit-profile-modal').classList.remove('hidden'); });
document.getElementById('close-edit-profile-btn').addEventListener('click', () => document.getElementById('edit-profile-modal').classList.add('hidden'));
document.getElementById('edit-profile-modal').addEventListener('click', (event) => { if (event.target.id === 'edit-profile-modal') event.currentTarget.classList.add('hidden'); });
document.getElementById('edit-profile-bio').addEventListener('input', (event) => { document.getElementById('edit-profile-count').textContent = 160 - event.target.value.length; });
document.getElementById('edit-profile-form').addEventListener('submit', async (event) => { event.preventDefault(); const name = document.getElementById('edit-profile-name').value.trim(); const username = document.getElementById('edit-profile-username').value.trim(); const bio = document.getElementById('edit-profile-bio').value.trim(); const error = document.getElementById('edit-profile-error'); const button = document.getElementById('save-profile-btn'); if (name.length < 2) { error.textContent = 'Name must be at least 2 characters.'; return; } if (!/^@?[a-zA-Z0-9_.]{2,30}$/.test(username)) { error.textContent = 'Use 2–30 letters, numbers, underscores, or dots.'; return; } if (bio.length > 160) { error.textContent = 'Bio cannot exceed 160 characters.'; return; } button.disabled = true; button.textContent = 'Saving...'; try { const updated = await apiRequest('/users/me', { method: 'PATCH', body: JSON.stringify({ name, username, bio }) }); const currentUser = { ...getCurrentUser(), ...updated }; setCurrentUser(currentUser); activeProfileUsername = updated.username; document.getElementById('sidebar-name').textContent = updated.name; document.getElementById('sidebar-handle').textContent = `@${updated.username}`; updateCurrentUserAvatars(currentUser); document.getElementById('edit-profile-modal').classList.add('hidden'); showToast('Profile updated'); loadProfile(updated.username); } catch (apiError) { error.textContent = apiError.message; } finally { button.disabled = false; button.textContent = 'Save changes'; } });
// Unified follow button click delegation for sidebar, explore, and profile view
document.addEventListener('click', (event) => { const follow = event.target.closest('.follow-btn, #profile-follow-btn'); if (follow) toggleFollow(follow); });
document.querySelectorAll('.tool-button:not(#add-media-btn):not(#modal-add-media-btn):not(.emoji-picker-trigger)').forEach((button) => button.addEventListener('click', () => showToast(`${button.title || 'This'} is not available in this demo yet.`)));
document.getElementById('more-display-btn')?.addEventListener('click', openDisplayModal);
document.getElementById('more-account-btn')?.addEventListener('click', () => {
  activeProfileUsername = getCurrentUser().username;
  activateView('profile');
});
document.getElementById('more-privacy-btn')?.addEventListener('click', () => activateView('privacy'));
document.getElementById('more-help-btn')?.addEventListener('click', () => activateView('help'));
let pendingAvatar = null;
function closeAvatarModal() {
  pendingAvatar = null;
  document.getElementById('avatar-file-input').value = '';
  document.getElementById('avatar-error').textContent = '';
  document.getElementById('avatar-modal').classList.add('hidden');
}
function openAvatarModal() {
  const user = getCurrentUser();
  document.getElementById('avatar-preview').innerHTML = avatarMarkup(user);
  document.getElementById('avatar-error').textContent = '';
  document.getElementById('save-avatar-btn').disabled = true;
  document.getElementById('avatar-modal').classList.remove('hidden');
}
document.getElementById('sidebar-avatar')?.addEventListener('click', openAvatarModal);
document.getElementById('close-avatar-btn')?.addEventListener('click', closeAvatarModal);
document.getElementById('cancel-avatar-btn')?.addEventListener('click', closeAvatarModal);
document.getElementById('avatar-modal')?.addEventListener('click', (event) => { if (event.target.id === 'avatar-modal') closeAvatarModal(); });
document.getElementById('choose-avatar-btn')?.addEventListener('click', () => document.getElementById('avatar-file-input').click());
document.getElementById('avatar-file-input')?.addEventListener('change', (event) => {
  const file = event.target.files?.[0];
  const error = document.getElementById('avatar-error');
  error.textContent = '';
  pendingAvatar = null;
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(file.type)) { error.textContent = 'Choose a JPG, PNG, GIF, or WebP image.'; return; }
  if (file.size > 5 * 1024 * 1024) { error.textContent = 'Profile photos must be 5 MB or smaller.'; return; }
  const reader = new FileReader();
  reader.onload = () => {
    pendingAvatar = { fileData: reader.result, fileName: file.name };
    document.getElementById('avatar-preview').innerHTML = `<img src="${reader.result}" alt="Selected profile photo preview">`;
    document.getElementById('save-avatar-btn').disabled = false;
  };
  reader.readAsDataURL(file);
});
document.getElementById('avatar-form')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!pendingAvatar) return;
  const button = document.getElementById('save-avatar-btn');
  const error = document.getElementById('avatar-error');
  button.disabled = true; button.textContent = 'Saving...'; error.textContent = '';
  try {
    const upload = await apiRequest('/upload', { method: 'POST', body: JSON.stringify({ ...pendingAvatar, mediaType: 'image' }) });
    const updated = await apiRequest('/users/me', { method: 'PATCH', body: JSON.stringify({ avatarUrl: upload.url }) });
    const user = { ...getCurrentUser(), ...updated };
    setCurrentUser(user);
    updateCurrentUserAvatars(user);
    closeAvatarModal();
    loadFeed(feedQuery, currentFeedType);
    showToast('Profile photo updated');
  } catch (apiError) {
    error.textContent = apiError.message;
  } finally {
    button.disabled = false; button.textContent = 'Save photo';
  }
});
document.getElementById('privacy-back-btn')?.addEventListener('click', () => activateView('more'));
document.getElementById('help-back-btn')?.addEventListener('click', () => activateView('more'));

document.getElementById('close-reply-btn').addEventListener('click', closeReplyModal);
document.getElementById('submit-reply-btn').addEventListener('click', submitReply);
document.getElementById('open-thread-btn').addEventListener('click', () => { const modal = document.getElementById('reply-modal'); const expanded = modal.classList.toggle('thread-expanded'); document.getElementById('open-thread-btn').textContent = expanded ? 'Close full thread' : 'Open full thread'; });
document.getElementById('reply-input').addEventListener('input', (event) => { document.getElementById('reply-count').textContent = 280 - event.target.value.length; });
document.getElementById('reply-modal').addEventListener('click', (event) => { if (event.target.id === 'reply-modal') closeReplyModal(); });
document.addEventListener('click', (event) => { const retry = event.target.closest('[data-retry-replies]'); if (retry) openReplyModal(retry.dataset.retryReplies); });
document.querySelectorAll('[data-share-action]').forEach((button) => button.addEventListener('click', () => shareTweet(button.dataset.shareAction, document.getElementById('share-menu').dataset.tweetId)));
document.addEventListener('click', (event) => { const menu = document.getElementById('share-menu'); if (!event.target.closest('.share-action') && !event.target.closest('#share-menu')) menu.classList.add('hidden'); });
document.addEventListener('click', (event) => { const retry = event.target.closest('[data-retry]'); if (retry) { if (retry.dataset.retry === 'feed') loadFeed(); else if (retry.dataset.retry === 'explore') searchExplore(exploreQuery); else if (retry.dataset.retry === 'notifications') loadNotifications(); else if (retry.dataset.retry === 'following') loadFollowingList(); else if (retry.dataset.retry === 'followers') loadFollowersList(); else loadBookmarks(); } });

document.querySelectorAll('.tab:not(.feed-tabs .tab)').forEach((tab) => tab.addEventListener('click', () => { tab.parentElement.querySelectorAll('.tab').forEach((item) => item.classList.remove('active')); tab.classList.add('active'); }));
document.querySelectorAll('.feed-tabs .tab').forEach((tab) => tab.addEventListener('click', () => { tab.parentElement.querySelectorAll('.tab').forEach((item) => item.classList.remove('active')); tab.classList.add('active'); const feedType = tab.dataset.feedType || (tab.textContent.trim().toLowerCase() === 'following' ? 'following' : 'for-you'); loadFeed(feedQuery, feedType); }));
document.querySelectorAll('[data-profile-tab]').forEach((tab) => tab.addEventListener('click', () => { document.querySelectorAll('[data-profile-tab]').forEach((item) => item.classList.remove('active')); tab.classList.add('active'); renderProfileTab(tab.dataset.profileTab); }));
document.addEventListener('click', (event) => { const profileLink = event.target.closest('[data-profile-username]'); if (!profileLink) return; event.preventDefault(); document.getElementById('following-list-modal')?.classList.add('hidden'); activeProfileUsername = profileLink.dataset.profileUsername; activateView('profile'); });
document.getElementById('profile-following-list-btn').addEventListener('click', () => {
  openUserList('following');
});
document.getElementById('profile-followers-list-btn').addEventListener('click', () => {
  openUserList('followers');
});
document.getElementById('close-following-list-btn').addEventListener('click', () => {
  document.getElementById('following-list-modal').classList.add('hidden');
});
document.getElementById('following-list-modal').addEventListener('click', (event) => {
  if (event.target.id === 'following-list-modal') event.currentTarget.classList.add('hidden');
});
document.querySelectorAll('.topic').forEach((topic) => topic.addEventListener('click', () => { topic.parentElement.querySelectorAll('.topic').forEach((item) => item.classList.remove('active')); topic.classList.add('active'); const cat = topic.dataset.exploreCategory; document.getElementById('explore-results').dataset.category = cat; renderExploreByCategory(cat); }));
document.addEventListener('click', async (event) => { const button = event.target.closest('.show-more'); if (!button) return; const widget = button.closest('.widget'); const expanded = widget.classList.toggle('expanded'); if (expanded && !widget.querySelector('.extra-content')) { const extra = document.createElement('div'); extra.className = 'extra-content'; if (widget.classList.contains('trends-widget')) { extra.innerHTML = '<div class="trend" data-trend="Champions League"><small>Sports · Trending</small><strong>Champions League</strong><span>34.2K posts</span></div><div class="trend" data-trend="DeepMind"><small>AI · Trending</small><strong>DeepMind</strong><span>12.5K posts</span></div>'; } else { try { const current = getCurrentUser(); const users = await apiRequest('/users'); extra.innerHTML = users.filter((user) => user.id !== current.id).slice(4).map((user) => `<div class="suggestion"><div class="avatar">${avatarLetter(user.name)}</div><div><button class="profile-link" data-profile-username="${escapeHtml(user.username)}"><strong>${escapeHtml(user.name)}</strong><small>@${escapeHtml(user.username.replace(/^@/, ''))}</small></button></div><button class="follow-btn ${user.isFollowing ? 'following' : ''}" data-username="${escapeHtml(user.username)}">${user.isFollowing ? 'Following' : 'Follow'}</button></div>`).join('') || '<p class="empty">No more suggestions.</p>'; } catch (error) { extra.innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`; } } button.before(extra); } button.textContent = expanded ? 'Show less' : 'Show more'; showToast(expanded ? 'More content shown' : 'Content collapsed'); });
document.addEventListener('click', (event) => { const trend = event.target.closest('.trends-widget .trend'); if (!trend) return; const topic = trend.dataset.trend || trend.querySelector('strong')?.textContent?.trim() || ''; if (!topic) return; const feedSearch = document.getElementById('feed-search'); if (feedSearch) feedSearch.value = topic; activateView('home'); loadFeed(topic); showToast(`Showing posts for "${topic}"`); });

async function loadSuggestions(query = '') { try { const users = await apiRequest(`/users?q=${encodeURIComponent(query)}`); const current = getCurrentUser(); const widget = document.querySelector('.follow-widget'); const suggestions = users.filter((user) => user.id !== current.id).slice(0, 4); widget.innerHTML = `<div class="widget-heading"><div class="eyebrow">COMMUNITY</div><h3>Who to follow</h3></div>${suggestions.map((user) => `<div class="suggestion"><div class="avatar">${avatarLetter(user.name)}</div><div><button class="profile-link" data-profile-username="${escapeHtml(user.username)}"><strong>${escapeHtml(user.name)}</strong><small>@${escapeHtml(user.username.replace(/^@/, ''))}</small></button></div><button class="follow-btn ${user.isFollowing ? 'following' : ''}" data-username="${escapeHtml(user.username)}">${user.isFollowing ? 'Following' : 'Follow'}</button></div>`).join('') || '<p class="empty">No suggestions yet.</p>'}<button class="show-more">Show more</button>`; } catch (error) { showToast(error.message); } }
async function loadUnreadNotificationCount() {
  try {
    const result = await apiRequest('/users/me/notifications/unread-count');
    const badge = document.getElementById('notif-nav-badge') || document.querySelector('[data-view="notifications"] .nav-badge');
    if (!badge) return;
    badge.textContent = result.unreadCount > 99 ? '99+' : result.unreadCount || '';
    badge.classList.toggle('hidden', !result.unreadCount);
  } catch (error) {
    showToast(error.message);
  }
}
// =====================================================================
// Explore — per-tab loaders (For You / Trending / People / Posts)
// =====================================================================
let exploreCategory = 'all'; // tracks active tab

async function renderExploreByCategory(cat) {
  exploreCategory = cat || document.getElementById('explore-results').dataset.category || 'all';
  const q = exploreQuery;
  const resultsEl = document.getElementById('explore-results');
  const trendingEl = document.getElementById('explore-trending');
  const loadMoreBtn = document.getElementById('explore-load-more-btn');
  resultsEl.innerHTML = '<p class="loading">Loading...</p>';
  trendingEl.innerHTML = '';
  loadMoreBtn.classList.add('hidden');

  try {
    if (exploreCategory === 'trending') {
      // --- TRENDING: static curated topics + top-engagement posts ---
      const TRENDING_TOPICS = [
        { tag: '#JavaScript', cat: 'Technology', count: '124K posts' },
        { tag: '#AINews',     cat: 'Technology', count: '98.3K posts' },
        { tag: '#WorldCup',   cat: 'Sports',     count: '87.1K posts' },
        { tag: '#ClimateNow', cat: 'Environment',count: '74.6K posts' },
        { tag: '#GameDev',    cat: 'Gaming',     count: '61.2K posts' },
        { tag: '#OpenSource', cat: 'Technology', count: '55.8K posts' },
        { tag: '#BreakingNews', cat: 'News',     count: '49.4K posts' },
        { tag: '#HealthTech', cat: 'Health',     count: '38.9K posts' },
        { tag: '#StartupLife',cat: 'Business',   count: '32.5K posts' },
        { tag: '#MusicMonday',cat: 'Entertainment', count: '28.1K posts' },
      ].filter(t => !q || t.tag.toLowerCase().includes(q.toLowerCase()) || t.cat.toLowerCase().includes(q.toLowerCase()));

      trendingEl.innerHTML = `<div class="widget-heading"><span class="eyebrow">TRENDING NOW</span><h3>What's happening</h3></div>`;
      resultsEl.innerHTML = TRENDING_TOPICS.length
        ? TRENDING_TOPICS.map(t => `
          <div class="explore-card explore-trend-row" data-trend-tag="${escapeHtml(t.tag)}">
            <small>${escapeHtml(t.cat)} · Trending</small>
            <strong>${escapeHtml(t.tag)}</strong>
            <span>${escapeHtml(t.count)}</span>
          </div>`).join('')
        : '<p class="empty">No trending topics match your search.</p>';

    } else if (exploreCategory === 'people') {
      // --- PEOPLE: all users with follow button ---
      const userResponse = await apiRequest(`/users?page=1&limit=20&q=${encodeURIComponent(q)}`);
      const users = userResponse.users || userResponse;
      const current = getCurrentUser();
      exploreHasMore = (userResponse.pagination || {}).hasMore || false;
      resultsEl.innerHTML = users.length
        ? users.filter(u => u.id !== current.id).map(user => `
          <div class="explore-card explore-user explore-people-card">
            <div class="explore-people-row">
              <div class="avatar explore-avatar">${avatarLetter(user.name)}</div>
              <div class="explore-people-info">
                <button class="profile-link" data-profile-username="${escapeHtml(user.username)}">
                  <strong>${escapeHtml(user.name)}</strong>
                  <span class="explore-handle">@${escapeHtml(user.username.replace(/^@/, ''))}</span>
                </button>
                <span class="explore-meta">${user.followerCount || 0} followers · ${user.followingCount || 0} following</span>
                ${user.bio ? `<p class="explore-bio">${escapeHtml(user.bio)}</p>` : ''}
              </div>
              <button class="follow-btn ${user.isFollowing ? 'following' : ''}" data-username="${escapeHtml(user.username)}">${user.isFollowing ? 'Following' : 'Follow'}</button>
            </div>
          </div>`).join('')
        : '<p class="empty">No people found.</p>';
      updateExploreLoadMore();

    } else if (exploreCategory === 'posts') {
      // --- POSTS: tweet cards with like/reply counts ---
      const tweetResponse = await apiRequest(`/tweets?page=1&limit=20&q=${encodeURIComponent(q)}`);
      const tweets = tweetResponse.tweets || [];
      exploreHasMore = (tweetResponse.pagination || {}).hasMore || false;
      resultsEl.innerHTML = tweets.length
        ? tweets.map(tweet => `
          <div class="explore-card explore-post explore-post-card">
            <div class="explore-post-header">
              <div class="avatar explore-avatar">${avatarLetter(tweet.author.name)}</div>
              <div>
                <button class="profile-link" data-profile-username="${escapeHtml(tweet.author.username)}">
                  <strong>${escapeHtml(tweet.author.name)}</strong>
                  <span class="explore-handle">@${escapeHtml(tweet.author.username.replace(/^@/, ''))}</span>
                </button>
                <small class="explore-meta">${timeAgo(tweet.createdAt)}</small>
              </div>
            </div>
            <p class="explore-post-body">${escapeHtml(tweet.content)}</p>
            <div class="explore-post-stats">
              <span>♥ ${tweet.likeCount}</span>
              <span>↩ ${tweet.replyCount || 0}</span>
              <span>↻ ${tweet.repostCount || 0}</span>
            </div>
          </div>`).join('')
        : '<p class="empty">No posts found.</p>';
      updateExploreLoadMore();

    } else {
      // --- FOR YOU (all): mixed users + posts ---
      const [tweetResponse, userResponse] = await Promise.all([
        apiRequest(`/tweets?page=1&limit=10&q=${encodeURIComponent(q)}`),
        apiRequest(`/users?page=1&limit=6&q=${encodeURIComponent(q)}`),
      ]);
      const tweets = tweetResponse.tweets || [];
      const users  = (userResponse.users || userResponse) || [];
      const current = getCurrentUser();
      exploreHasMore = (tweetResponse.pagination || {}).hasMore || (userResponse.pagination || {}).hasMore || false;

      if (q && typeof recordHistory === 'function') recordHistory('search', q, q, 'Explore search');

      const peopleSection = users.filter(u => u.id !== current.id).length
        ? `<div class="explore-section-label">People</div>` +
          users.filter(u => u.id !== current.id).slice(0, 4).map(user => `
          <div class="explore-card explore-user explore-people-card">
            <div class="explore-people-row">
              <div class="avatar explore-avatar">${avatarLetter(user.name)}</div>
              <div class="explore-people-info">
                <button class="profile-link" data-profile-username="${escapeHtml(user.username)}">
                  <strong>${escapeHtml(user.name)}</strong>
                  <span class="explore-handle">@${escapeHtml(user.username.replace(/^@/, ''))}</span>
                </button>
                <span class="explore-meta">${user.followerCount || 0} followers</span>
              </div>
              <button class="follow-btn ${user.isFollowing ? 'following' : ''}" data-username="${escapeHtml(user.username)}">${user.isFollowing ? 'Following' : 'Follow'}</button>
            </div>
          </div>`).join('')
        : '';

      const postsSection = tweets.length
        ? `<div class="explore-section-label">Posts</div>` +
          tweets.map(tweet => `
          <div class="explore-card explore-post explore-post-card">
            <div class="explore-post-header">
              <div class="avatar explore-avatar">${avatarLetter(tweet.author.name)}</div>
              <div>
                <button class="profile-link" data-profile-username="${escapeHtml(tweet.author.username)}">
                  <strong>${escapeHtml(tweet.author.name)}</strong>
                  <span class="explore-handle">@${escapeHtml(tweet.author.username.replace(/^@/, ''))}</span>
                </button>
                <small class="explore-meta">${timeAgo(tweet.createdAt)}</small>
              </div>
            </div>
            <p class="explore-post-body">${escapeHtml(tweet.content)}</p>
            <div class="explore-post-stats">
              <span>♥ ${tweet.likeCount}</span>
              <span>↩ ${tweet.replyCount || 0}</span>
              <span>↻ ${tweet.repostCount || 0}</span>
            </div>
          </div>`).join('')
        : '';

      renderExploreTrending(tweets);
      resultsEl.innerHTML = (peopleSection + postsSection) || '<p class="empty">No results found. Try searching above.</p>';
      updateExploreLoadMore();
    }
  } catch (error) {
    resultsEl.innerHTML = `<p class="empty">${escapeHtml(error.message)}<br><button class="retry-btn" data-retry="explore">Retry</button></p>`;
  }
}

async function searchExplore(query = '', append = false) {
  if (exploreLoading) return;
  exploreQuery = append ? exploreQuery : query.trim();
  if (!append) {
    explorePage = 1;
    renderExploreByCategory(exploreCategory);
    return;
  }
  // append=true: load more for current tab (people/posts only)
  if (exploreLoading) return;
  exploreLoading = true;
  const button = document.getElementById('explore-load-more-btn');
  button.disabled = true;
  try {
    explorePage++;
    const tweetResponse = await apiRequest(`/tweets?page=${explorePage}&limit=10&q=${encodeURIComponent(exploreQuery)}`);
    const tweets = tweetResponse.tweets || [];
    exploreHasMore = (tweetResponse.pagination || {}).hasMore || false;
    const current = getCurrentUser();
    const markup = tweets.map(tweet => `
      <div class="explore-card explore-post explore-post-card">
        <div class="explore-post-header">
          <div class="avatar explore-avatar">${avatarLetter(tweet.author.name)}</div>
          <div>
            <button class="profile-link" data-profile-username="${escapeHtml(tweet.author.username)}">
              <strong>${escapeHtml(tweet.author.name)}</strong>
              <span class="explore-handle">@${escapeHtml(tweet.author.username.replace(/^@/, ''))}</span>
            </button>
            <small class="explore-meta">${timeAgo(tweet.createdAt)}</small>
          </div>
        </div>
        <p class="explore-post-body">${escapeHtml(tweet.content)}</p>
        <div class="explore-post-stats">
          <span>♥ ${tweet.likeCount}</span>
          <span>↩ ${tweet.replyCount || 0}</span>
          <span>↻ ${tweet.repostCount || 0}</span>
        </div>
      </div>`).join('');
    if (markup) document.getElementById('explore-results').insertAdjacentHTML('beforeend', markup);
    updateExploreLoadMore();
  } catch (error) {
    showToast(error.message);
  } finally {
    exploreLoading = false;
    button.disabled = false;
  }
}

function updateExploreLoadMore() { const button = document.getElementById('explore-load-more-btn'); button.classList.toggle('hidden', !exploreHasMore); button.textContent = 'Load more'; }
function renderExploreTrending(tweets) { const trends = [...tweets].sort((a, b) => (b.likeCount + (b.repostCount || 0)) - (a.likeCount + (a.repostCount || 0))).slice(0, 3); document.getElementById('explore-trending').innerHTML = trends.length ? `<div class="widget-heading"><span class="eyebrow">FROM THE COMMUNITY</span><h3>Trending posts</h3></div>${trends.map((tweet) => `<div class="trend"><small>@${escapeHtml(tweet.author.username.replace(/^@/, ''))}</small><strong>${escapeHtml(tweet.content)}</strong><span>${tweet.likeCount} likes · ${tweet.repostCount || 0} reposts</span></div>`).join('')}` : ''; }
function renderExplore() { exploreCategory = document.getElementById('explore-results').dataset.category || exploreCategory || 'all'; renderExploreByCategory(exploreCategory); }

async function toggleFollow(button) {
  const username = button.dataset.username;
  if (!username) {
    showToast('User not found.');
    return;
  }
  const wasFollowing = button.classList.contains('following') || button.textContent.trim() === 'Following';
  const relatedButtons = [...document.querySelectorAll('.follow-btn, #profile-follow-btn')]
    .filter((candidate) => candidate.dataset.username === username);
  const previousButtons = relatedButtons.map((candidate) => ({
    button: candidate,
    text: candidate.textContent,
    following: candidate.classList.contains('following'),
  }));
  const followerCount = document.getElementById('profile-follower-count');
  const followerCountStatic = document.getElementById('profile-follower-count-static')?.querySelector('strong');
  const previousCount = followerCount ? Number(followerCount.textContent || 0) : null;
  const followingCount = document.getElementById('profile-following-count');
  const currentUser = getCurrentUser();
  const isOwnProfileOpen = String(activeProfileUsername || '').replace(/^@/, '').toLowerCase() ===
    String(currentUser.username || '').replace(/^@/, '').toLowerCase();
  relatedButtons.forEach((candidate) => {
    candidate.disabled = true;
    candidate.textContent = wasFollowing ? 'Follow' : 'Following';
    candidate.classList.toggle('following', !wasFollowing);
  });
  if (followerCount && button.id === 'profile-follow-btn') {
    const optimisticCount = Math.max(0, previousCount + (wasFollowing ? -1 : 1));
    followerCount.textContent = optimisticCount;
    if (followerCountStatic) followerCountStatic.textContent = optimisticCount;
  }
  try {
    const result = await apiRequest(`/users/${encodeURIComponent(username)}/follow`, {
      method: 'POST',
      body: JSON.stringify({ following: !wasFollowing }),
    });
    relatedButtons.forEach((candidate) => {
      candidate.textContent = result.following ? 'Following' : 'Follow';
      candidate.classList.toggle('following', result.following);
    });
    if (followerCount && button.id === 'profile-follow-btn') {
      followerCount.textContent = result.followerCount;
      if (followerCountStatic) followerCountStatic.textContent = result.followerCount;
    }
    if (isOwnProfileOpen) followingCount.textContent = result.followingCount;
    if (currentFeedType === 'following') loadFeed(feedQuery, 'following');
    const listModal = document.getElementById('following-list-modal');
    if (!listModal.classList.contains('hidden')) {
      if (listModal.dataset.listType === 'followers') loadFollowersList();
      else loadFollowingList();
    }
    showToast(result.following ? `Following @${username.replace(/^@/, '')}` : 'Unfollowed');
  } catch (error) {
    previousButtons.forEach(({ button: candidate, text, following }) => {
      candidate.textContent = text;
      candidate.classList.toggle('following', following);
    });
    if (followerCount && button.id === 'profile-follow-btn') {
      followerCount.textContent = previousCount;
      if (followerCountStatic) followerCountStatic.textContent = previousCount;
    }
    showToast(error.message);
  } finally {
    relatedButtons.forEach((candidate) => { candidate.disabled = false; });
  }
}

function openUserList(type) {
  const modal = document.getElementById('following-list-modal');
  const title = type === 'followers' ? 'Followers' : 'Following';
  modal.dataset.listType = type;
  document.getElementById('following-list-title').textContent = title;
  document.getElementById('close-following-list-btn').setAttribute('aria-label', `Close ${title.toLowerCase()} list`);
  modal.classList.remove('hidden');
  if (type === 'followers') loadFollowersList();
  else loadFollowingList();
}

async function loadFollowingList() {
  const container = document.getElementById('following-list-content');
  container.innerHTML = '<p class="loading">Loading following list...</p>';
  try {
    const users = await apiRequest('/users/me/following');
    container.innerHTML = users.length
      ? users.map((user) => `<div class="suggestion"><div class="avatar">${avatarLetter(user.name)}</div><div><button class="profile-link" data-profile-username="${escapeHtml(user.username)}"><strong>${escapeHtml(user.name)}</strong><small>@${escapeHtml(user.username.replace(/^@/, ''))}</small></button></div><button type="button" class="follow-btn following" data-username="${escapeHtml(user.username)}">Following</button></div>`).join('')
      : '<div class="empty-state"><span>👥</span><h3>You are not following anyone yet</h3><p>Follow accounts to see them here.</p></div>';
  } catch (error) {
    container.innerHTML = `<p class="empty">${escapeHtml(error.message)}<br><button type="button" class="retry-btn" data-retry="following">Retry</button></p>`;
  }
}

async function loadFollowersList() {
  const container = document.getElementById('following-list-content');
  container.innerHTML = '<p class="loading">Loading followers...</p>';
  try {
    const users = await apiRequest('/users/me/followers');
    if (!Array.isArray(users) || users.some((user) =>
      !user || typeof user.name !== 'string' || typeof user.username !== 'string'
    )) {
      throw new Error('The server returned an invalid followers list. Please retry.');
    }
    container.innerHTML = users.length
      ? users.map((user) => `<div class="suggestion"><div class="avatar">${avatarLetter(user.name)}</div><div><button class="profile-link" data-profile-username="${escapeHtml(user.username)}"><strong>${escapeHtml(user.name)}</strong><small>@${escapeHtml(user.username.replace(/^@/, ''))}</small></button></div></div>`).join('')
      : '<p class="empty">No followers yet</p>';
  } catch (error) {
    container.innerHTML = `<p class="empty">${escapeHtml(error.message)}<br><button type="button" class="retry-btn" data-retry="followers">Retry</button></p>`;
  }
}

async function loadNotifications() { const list = document.getElementById('notification-list'); list.innerHTML = '<p class="loading">Loading notifications...</p>'; try { const items = await apiRequest('/users/me/notifications'); list.innerHTML = items.length ? items.map((item) => `<button type="button" class="notification ${item.read ? '' : 'unread'}" data-notification-tweet="${item.tweet?.id || ''}" data-notification-user="${item.actor?.username || ''}"><span class="notification-icon">${item.type === 'like' ? '♥' : item.type === 'follow' ? '◎' : item.type === 'reply' ? '↩' : '↻'}</span><span><strong>@${escapeHtml(item.actor?.username || 'user')} ${item.type === 'follow' ? 'followed you' : `${item.type}ed your post`}</strong><span>${escapeHtml(item.tweet?.content || '')}</span><small>${timeAgo(item.createdAt)}</small></span></button>`).join('') : '<div class="empty-state"><span>♧</span><h3>Nothing new yet</h3><p>Stay tuned for updates.</p></div>'; await apiRequest('/users/me/notifications/read', { method: 'POST' }); const badge = document.querySelector('.nav-badge'); badge.textContent = ''; badge.classList.add('hidden'); } catch (error) { list.innerHTML = `<p class="empty">${escapeHtml(error.message)}<br><button type="button" class="retry-btn" data-retry="notifications">Retry</button></p>`; } }
document.addEventListener('click', (event) => { const notification = event.target.closest('[data-notification-tweet]'); if (!notification) return; const tweetId = notification.dataset.notificationTweet; const username = notification.dataset.notificationUser; if (tweetId) { activeProfileUsername = null; activateView('home'); window.setTimeout(() => { const post = document.querySelector(`[data-tweet-id="${tweetId}"]`); if (post) { post.scrollIntoView({ behavior: 'smooth', block: 'center' }); post.classList.add('notification-target'); window.setTimeout(() => post.classList.remove('notification-target'), 1400); } }, 150); } else if (username) { activeProfileUsername = username; activateView('profile'); } });

// ==========================================================================
// Twitter/X Style Direct Messages (DM) Implementation
// ==========================================================================
let activeDMUserId = null;
let activeDMUser = null;
let cachedDMConversations = [];
let dmSearchQuery = '';
let dmPollInterval = null;
let isSendingMessage = false;
let dmUserSearchTimer = null;

function formatDMTime(dateString) {
  if (!dateString) return '';
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now - date;
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHours = Math.floor(diffMin / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffSec < 60) return 'now';
  if (diffMin < 60) return `${diffMin}m`;
  if (diffHours < 24) return `${diffHours}h`;
  if (diffDays < 7) return `${diffDays}d`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatDMBubbleTime(dateString) {
  if (!dateString) return '';
  const date = new Date(dateString);
  return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

async function loadUnreadMessageCount() {
  if (!getToken()) return;
  try {
    const result = await apiRequest('/messages/unread-count');
    const badge = document.getElementById('dm-nav-badge');
    if (badge) {
      badge.textContent = result.unreadCount > 99 ? '99+' : (result.unreadCount || '');
      badge.classList.toggle('hidden', !result.unreadCount);
    }
  } catch {}
}

async function loadConversations(searchTerm = dmSearchQuery) {
  dmSearchQuery = searchTerm.trim().toLowerCase();
  const listContainer = document.getElementById('dm-conversation-list');
  if (!listContainer) return;

  try {
    const conversations = await apiRequest('/messages/conversations');
    cachedDMConversations = conversations || [];
    renderConversationsList();
    loadUnreadMessageCount();
  } catch (error) {
    listContainer.innerHTML = `<p class="empty">${escapeHtml(error.message)}<br><button type="button" class="retry-btn" id="retry-dm-btn">Retry</button></p>`;
    document.getElementById('retry-dm-btn')?.addEventListener('click', () => loadConversations());
  }

  startDMPolling();
}

function renderConversationsList() {
  const listContainer = document.getElementById('dm-conversation-list');
  if (!listContainer) return;

  let filtered = cachedDMConversations;
  if (dmSearchQuery) {
    filtered = cachedDMConversations.filter((c) => {
      const name = (c.user?.name || '').toLowerCase();
      const username = (c.user?.username || '').toLowerCase();
      return name.includes(dmSearchQuery) || username.includes(dmSearchQuery);
    });
  }

  if (!filtered.length) {
    if (dmSearchQuery) {
      listContainer.innerHTML = `<p class="empty">No conversations found matching "${escapeHtml(dmSearchQuery)}".</p>`;
    } else {
      listContainer.innerHTML = `
        <div class="empty-state dm-inbox-empty">
          <span class="empty-icon" aria-hidden="true">✉</span>
          <h3>Welcome to your inbox!</h3>
          <p>Your private conversations will appear here. Start a conversation with someone to send a message.</p>
          <button type="button" class="btn-primary dm-empty-btn dm-open-compose-btn" id="dm-start-first-conv-btn">Write a message</button>
        </div>
      `;
    }
    return;
  }

  listContainer.innerHTML = filtered.map((c) => {
    const user = c.user;
    const isActive = activeDMUserId === user.id;
    const isUnread = Boolean(c.unreadCount > 0);
    const lastMsgContent = c.lastMessage ? escapeHtml(c.lastMessage.content) : 'No messages yet';
    const isMyLastMsg = c.lastMessage && c.lastMessage.senderId === getCurrentUser()?.id;
    const previewPrefix = isMyLastMsg ? 'You: ' : '';
    const lastTime = c.lastMessage ? formatDMTime(c.lastMessage.createdAt) : '';

    return `
      <button type="button" class="dm-conversation-row ${isActive ? 'active' : ''} ${isUnread ? 'unread' : ''}" data-conv-user-id="${escapeHtml(user.id)}">
        <div class="avatar dm-row-avatar">${avatarLetter(user.name)}</div>
        <div class="dm-row-content">
          <div class="dm-row-top">
            <div class="dm-row-names">
              <span class="dm-row-name">${escapeHtml(user.name)}</span>
              <span class="dm-row-handle">@${escapeHtml(user.username.replace(/^@/, ''))}</span>
            </div>
            ${lastTime ? `<span class="dm-row-time">· ${lastTime}</span>` : ''}
          </div>
          <div class="dm-row-bottom">
            <p class="dm-row-preview">${previewPrefix}${lastMsgContent}</p>
            ${isUnread ? `<span class="dm-unread-badge">${c.unreadCount}</span>` : ''}
          </div>
        </div>
      </button>
    `;
  }).join('');

  listContainer.querySelectorAll('[data-conv-user-id]').forEach((row) => {
    row.addEventListener('click', () => {
      openConversation(row.dataset.convUserId);
    });
  });
}

function renderChatHeaderAndIntro(partner) {
  if (!partner) return;
  activeDMUser = partner;

  const avatarEl = document.getElementById('dm-chat-user-avatar');
  const nameEl = document.getElementById('dm-chat-user-name');
  const handleEl = document.getElementById('dm-chat-user-handle');
  const viewProfileBtn = document.getElementById('dm-view-profile-btn');
  const intro = document.getElementById('dm-chat-intro');

  if (avatarEl) {
    avatarEl.textContent = avatarLetter(partner.name);
    avatarEl.dataset.profileUsername = partner.username || '';
  }
  if (nameEl) nameEl.textContent = partner.name || 'User';
  if (handleEl) handleEl.textContent = `@${(partner.username || 'user').replace(/^@/, '')}`;
  if (viewProfileBtn) viewProfileBtn.dataset.profileUsername = partner.username || '';

  if (intro) {
    const joinYear = partner.createdAt
      ? new Date(partner.createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
      : '';
    intro.innerHTML = `
      <div class="avatar dm-intro-avatar">${avatarLetter(partner.name)}</div>
      <div class="dm-intro-name">${escapeHtml(partner.name || 'User')}</div>
      <div class="dm-intro-handle">@${escapeHtml((partner.username || 'user').replace(/^@/, ''))}</div>
      ${partner.bio ? `<p class="dm-intro-bio">${escapeHtml(partner.bio)}</p>` : ''}
      <span class="dm-intro-meta">${joinYear ? `Joined ${joinYear} · ` : ''}${partner.followerCount || 0} Followers</span>
    `;
  }
}

async function openConversation(userId, partnerUser = null) {
  if (!userId) return;
  activeDMUserId = userId;
  activeConversationUser = userId;

  const container = document.getElementById('dm-container');
  const emptyView = document.getElementById('dm-empty-view');
  const activeChat = document.getElementById('dm-active-chat');
  const stream = document.getElementById('dm-messages-stream');
  const input = document.getElementById('dm-message-input');
  const sendBtn = document.getElementById('dm-send-btn');
  const errorBox = document.getElementById('dm-composer-error');

  document.querySelectorAll('.dm-conversation-row').forEach((row) => {
    row.classList.toggle('active', row.dataset.convUserId === userId);
  });

  if (container) container.classList.add('chat-active');
  if (emptyView) emptyView.classList.add('hidden');
  if (activeChat) activeChat.classList.remove('hidden');
  if (errorBox) { errorBox.textContent = ''; errorBox.classList.add('hidden'); }

  // Immediately render partner header & intro if provided or cached
  let partner = partnerUser || cachedDMConversations.find((c) => c.user?.id === userId)?.user;
  if (partner) {
    renderChatHeaderAndIntro(partner);
  }

  stream.innerHTML = '<div class="dm-loading"><span class="loading-spinner"></span>Loading messages...</div>';

  try {
    const fetchPromises = [apiRequest(`/messages/${userId}`)];
    if (!partner) {
      fetchPromises.push(apiRequest('/users'));
    }

    const [messages, usersResponse] = await Promise.all(fetchPromises);

    if (!partner && usersResponse) {
      const userList = Array.isArray(usersResponse) ? usersResponse : (usersResponse.users || []);
      partner = userList.find((u) => u.id === userId) || {
        id: userId,
        name: 'User',
        username: 'user',
        bio: '',
        createdAt: new Date().toISOString(),
      };
      renderChatHeaderAndIntro(partner);
    }
    activeDMUser = partner;

    renderMessagesStream(messages);

    const conv = cachedDMConversations.find((c) => c.user?.id === userId);
    if (conv) {
      conv.unreadCount = 0;
      renderConversationsList();
    }
    loadUnreadMessageCount();

    scrollChatToBottom(false);

    if (input) {
      input.value = '';
      input.style.height = 'auto';
      input.focus();
      if (sendBtn) sendBtn.disabled = true;
    }
  } catch (error) {
    stream.innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`;
  }
}

function renderMessagesStream(messages) {
  const stream = document.getElementById('dm-messages-stream');
  if (!stream) return;
  const current = getCurrentUser();

  if (!messages || !messages.length) {
    stream.innerHTML = '<p class="empty" style="padding: 1.5rem 0;">Say hello to start the conversation!</p>';
    return;
  }

  stream.innerHTML = messages.map((msg) => {
    const isMine = msg.senderId === current?.id;
    return `
      <div class="dm-bubble-group ${isMine ? 'mine' : 'theirs'}" data-msg-id="${msg.id}">
        <div class="dm-bubble">${escapeHtml(msg.content)}</div>
        <span class="dm-bubble-time">${formatDMBubbleTime(msg.createdAt)}</span>
      </div>
    `;
  }).join('');
}

function scrollChatToBottom(smooth = true) {
  const container = document.getElementById('dm-messages-container');
  if (!container) return;
  if (smooth) {
    container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
  } else {
    container.scrollTop = container.scrollHeight;
  }
}

function closeConversation() {
  activeDMUserId = null;
  activeConversationUser = null;
  const container = document.getElementById('dm-container');
  const emptyView = document.getElementById('dm-empty-view');
  const activeChat = document.getElementById('dm-active-chat');

  if (container) container.classList.remove('chat-active');
  if (emptyView) emptyView.classList.remove('hidden');
  if (activeChat) activeChat.classList.add('hidden');

  document.querySelectorAll('.dm-conversation-row').forEach((row) => {
    row.classList.remove('active');
  });

  loadConversations();
}

async function sendMessage(event) {
  if (event) event.preventDefault();
  if (isSendingMessage || !activeDMUserId) return;

  const input = document.getElementById('dm-message-input');
  const sendBtn = document.getElementById('dm-send-btn');
  const errorBox = document.getElementById('dm-composer-error');
  const content = input ? input.value.trim() : '';

  if (!content) return;
  if (content.length > 1000) {
    if (errorBox) {
      errorBox.textContent = 'Message exceeds 1000 characters.';
      errorBox.classList.remove('hidden');
    }
    return;
  }

  isSendingMessage = true;
  if (sendBtn) sendBtn.disabled = true;
  if (errorBox) { errorBox.textContent = ''; errorBox.classList.add('hidden'); }

  try {
    const sentMsg = await apiRequest('/messages', {
      method: 'POST',
      body: JSON.stringify({ recipientId: activeDMUserId, content }),
    });

    if (input) {
      input.value = '';
      input.style.height = 'auto';
    }

    const stream = document.getElementById('dm-messages-stream');
    if (stream) {
      if (stream.querySelector('.empty')) stream.innerHTML = '';
      const bubbleEl = document.createElement('div');
      bubbleEl.className = 'dm-bubble-group mine';
      bubbleEl.dataset.msgId = sentMsg.id;
      bubbleEl.innerHTML = `
        <div class="dm-bubble">${escapeHtml(sentMsg.content)}</div>
        <span class="dm-bubble-time">${formatDMBubbleTime(sentMsg.createdAt)}</span>
      `;
      stream.appendChild(bubbleEl);
      scrollChatToBottom(true);
    }

    let conv = cachedDMConversations.find((c) => c.user?.id === activeDMUserId);
    if (!conv && activeDMUser) {
      conv = {
        user: activeDMUser,
        lastMessage: sentMsg,
        unreadCount: 0,
      };
      cachedDMConversations.unshift(conv);
    } else if (conv) {
      conv.lastMessage = sentMsg;
      cachedDMConversations = [conv, ...cachedDMConversations.filter((c) => c.user?.id !== activeDMUserId)];
    }
    renderConversationsList();
  } catch (error) {
    if (errorBox) {
      errorBox.textContent = error.message || 'Failed to send message.';
      errorBox.classList.remove('hidden');
    } else {
      showToast(error.message);
    }
  } finally {
    isSendingMessage = false;
    if (input && input.value.trim()) {
      if (sendBtn) sendBtn.disabled = false;
    }
  }
}

function startDMPolling() {
  if (dmPollInterval) return;
  dmPollInterval = setInterval(async () => {
    if (!getToken()) return;
    loadUnreadMessageCount();

    const messagesView = document.getElementById('messages-view');
    if (!messagesView || messagesView.classList.contains('hidden')) {
      return;
    }

    try {
      const convs = await apiRequest('/messages/conversations');
      cachedDMConversations = convs || [];
      renderConversationsList();
    } catch {}

    if (activeDMUserId) {
      try {
        const messages = await apiRequest(`/messages/${activeDMUserId}`);
        const stream = document.getElementById('dm-messages-stream');
        if (stream) {
          const currentCount = stream.querySelectorAll('.dm-bubble-group').length;
          if (messages.length > currentCount) {
            renderMessagesStream(messages);
            scrollChatToBottom(true);
          }
        }
      } catch {}
    }
  }, 4000);
}

function openNewDMModal() {
  const modal = document.getElementById('dm-new-modal');
  const input = document.getElementById('dm-user-search-input');
  const results = document.getElementById('dm-user-search-results');
  if (!modal) return;
  modal.classList.remove('hidden');
  if (input) {
    input.value = '';
    input.focus();
  }
  if (results) {
    results.innerHTML = '<div class="dm-loading"><span class="loading-spinner"></span>Loading people...</div>';
    searchDMUsers('');
  }
}

function closeNewDMModal() {
  const modal = document.getElementById('dm-new-modal');
  if (modal) modal.classList.add('hidden');
}

async function searchDMUsers(query = '') {
  const results = document.getElementById('dm-user-search-results');
  if (!results) return;
  const current = getCurrentUser();
  const q = query.trim().toLowerCase();

  try {
    const rawUsers = await apiRequest(`/users${q ? `?q=${encodeURIComponent(q)}` : ''}`);
    const list = Array.isArray(rawUsers) ? rawUsers : (rawUsers?.users || []);
    let eligible = list.filter((u) => u.id !== current?.id);

    if (q) {
      eligible = eligible.filter((u) => {
        const name = (u.name || '').toLowerCase();
        const username = (u.username || '').toLowerCase();
        return name.includes(q) || username.includes(q);
      });
    }

    if (!eligible.length) {
      results.innerHTML = `<p class="empty">${q ? `No people found for "${escapeHtml(q)}". Try searching by their name or @username.` : 'No other registered users found to message.'}</p>`;
      return;
    }

    results.innerHTML = eligible.map((u) => `
      <button type="button" class="dm-user-item" data-select-user-id="${escapeHtml(u.id)}">
        <div class="avatar dm-row-avatar">${avatarLetter(u.name)}</div>
        <div class="dm-user-info">
          <strong class="dm-user-name">${escapeHtml(u.name)}</strong>
          <span class="dm-user-handle">@${escapeHtml(u.username.replace(/^@/, ''))}</span>
        </div>
      </button>
    `).join('');

    results.querySelectorAll('[data-select-user-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const selectedId = btn.dataset.selectUserId;
        const selectedUser = eligible.find((u) => u.id === selectedId);
        closeNewDMModal();
        openConversation(selectedId, selectedUser);
      });
    });
  } catch (error) {
    results.innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`;
  }
}

// Global delegated trigger for all three New Message controls:
// 1. "Write a message" button (#dm-start-first-conv-btn)
// 2. "New message" button (#dm-empty-new-btn)
// 3. Envelope icon in the Messages header (#dm-new-btn)
document.addEventListener('click', (event) => {
  const trigger = event.target.closest('#dm-new-btn, #dm-empty-new-btn, #dm-start-first-conv-btn, .dm-open-compose-btn');
  if (trigger) {
    event.preventDefault();
    openNewDMModal();
  }
});

// Modal close triggers
document.getElementById('dm-new-modal-close')?.addEventListener('click', closeNewDMModal);
document.getElementById('dm-new-modal')?.addEventListener('click', (event) => {
  if (event.target.id === 'dm-new-modal') closeNewDMModal();
});

document.getElementById('dm-user-search-input')?.addEventListener('input', (event) => {
  clearTimeout(dmUserSearchTimer);
  const q = event.target.value;
  dmUserSearchTimer = setTimeout(() => searchDMUsers(q), 200);
});

document.getElementById('dm-search-input')?.addEventListener('input', (event) => {
  const val = event.target.value;
  document.getElementById('dm-search-clear')?.classList.toggle('hidden', !val);
  loadConversations(val);
});

document.getElementById('dm-search-clear')?.addEventListener('click', () => {
  const input = document.getElementById('dm-search-input');
  if (input) {
    input.value = '';
    document.getElementById('dm-search-clear')?.classList.add('hidden');
    loadConversations('');
    input.focus();
  }
});

document.getElementById('dm-back-btn')?.addEventListener('click', closeConversation);

document.getElementById('dm-composer-form')?.addEventListener('submit', sendMessage);

const dmMsgInput = document.getElementById('dm-message-input');
if (dmMsgInput) {
  dmMsgInput.addEventListener('input', (event) => {
    const text = event.target.value;
    const sendBtn = document.getElementById('dm-send-btn');
    if (sendBtn) sendBtn.disabled = !text.trim();
    // Auto-expand height up to 120px
    event.target.style.height = 'auto';
    event.target.style.height = `${Math.min(event.target.scrollHeight, 120)}px`;
  });

  dmMsgInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  });
}


// ==========================================================================
// Display Settings Implementation
// ==========================================================================
const DEFAULT_DISPLAY = {
  theme: 'light',
  fontSize: 'medium',
  accent: 'blue',
};

const FONT_SIZE_META = {
  small: { label: 'Small', fill: '0%' },
  medium: { label: 'Default', fill: '50%' },
  large: { label: 'Large', fill: '100%' },
};

let currentDisplaySettings = { ...DEFAULT_DISPLAY };
let previewDisplaySettings = { ...DEFAULT_DISPLAY };

function normalizeFontSize(size) {
  return Object.prototype.hasOwnProperty.call(FONT_SIZE_META, size) ? size : DEFAULT_DISPLAY.fontSize;
}

function applyDisplayAttributes(settings) {
  const fontSize = normalizeFontSize(settings.fontSize);
  document.documentElement.setAttribute('data-theme', settings.theme);
  document.documentElement.setAttribute('data-font-size', fontSize);
  document.documentElement.setAttribute('data-accent', settings.accent);
}

function renderDisplayPreview(tweet) {
  const avatarEl = document.getElementById('display-preview-avatar');
  const nameEl = document.getElementById('display-preview-name');
  const usernameEl = document.getElementById('display-preview-username');
  const timeEl = document.getElementById('display-preview-time');
  const contentEl = document.getElementById('display-preview-content');
  const repliesEl = document.getElementById('display-preview-replies');
  const repostsEl = document.getElementById('display-preview-reposts');
  const likesEl = document.getElementById('display-preview-likes');
  if (!nameEl || !contentEl) return;

  if (tweet && tweet.author) {
    const cleanHandle = String(tweet.author.username || 'user').replace(/^@/, '');
    if (avatarEl) avatarEl.innerHTML = avatarMarkup(tweet.author);
    nameEl.textContent = tweet.author.name || cleanHandle;
    if (usernameEl) usernameEl.textContent = `@${cleanHandle}`;
    if (timeEl) timeEl.textContent = tweet.createdAt ? `· ${timeAgo(tweet.createdAt)}` : '· now';
    contentEl.innerHTML = tweet.content
      ? formatTweetContent(tweet.content)
      : (tweet.mediaUrl ? 'Shared a media post' : '');
    if (repliesEl) repliesEl.textContent = String(tweet.replyCount || 0);
    if (repostsEl) repostsEl.textContent = String(tweet.repostCount || 0);
    if (likesEl) likesEl.textContent = String(tweet.likeCount || 0);
    return;
  }

  const user = getCurrentUser();
  const cleanHandle = String(user?.username || 'user').replace(/^@/, '');
  if (avatarEl) avatarEl.innerHTML = user ? avatarMarkup(user) : 'U';
  nameEl.textContent = user?.name || cleanHandle;
  if (usernameEl) usernameEl.textContent = `@${cleanHandle}`;
  if (timeEl) timeEl.textContent = '· now';
  contentEl.textContent = user?.bio || 'No posts yet. Publish a post to preview your real feed appearance here.';
  if (repliesEl) repliesEl.textContent = '0';
  if (repostsEl) repostsEl.textContent = '0';
  if (likesEl) likesEl.textContent = '0';
}

function syncDisplayModalUI(settings) {
  const fontSize = normalizeFontSize(settings.fontSize);

  // Sync Theme Radios & Cards
  document.querySelectorAll('.theme-card').forEach((card) => {
    const isSelected = card.dataset.theme === settings.theme;
    card.classList.toggle('active', isSelected);
    const radio = card.querySelector('input[type="radio"]');
    if (radio) radio.checked = isSelected;
  });

  // Sync Font Size Steps, Labels & Fill
  document.querySelectorAll('.font-size-step').forEach((step) => {
    const isSelected = step.dataset.size === fontSize;
    step.classList.toggle('active', isSelected);
    step.setAttribute('aria-checked', String(isSelected));
  });
  document.querySelectorAll('.font-size-label[data-size]').forEach((label) => {
    label.classList.toggle('active', label.dataset.size === fontSize);
  });
  const valueLabel = document.getElementById('font-size-value-label');
  if (valueLabel) valueLabel.textContent = FONT_SIZE_META[fontSize].label;
  const fill = document.getElementById('font-size-fill');
  if (fill) fill.style.width = FONT_SIZE_META[fontSize].fill;

  // Sync Color Swatches
  document.querySelectorAll('.color-swatch').forEach((swatch) => {
    const isSelected = swatch.dataset.color === settings.accent;
    swatch.classList.toggle('active', isSelected);
    swatch.setAttribute('aria-checked', String(isSelected));
  });
}

function loadInitialDisplaySettings() {
  try {
    const raw = localStorage.getItem('twittr_display_settings');
    if (raw) {
      const parsed = JSON.parse(raw);
      currentDisplaySettings = {
        ...DEFAULT_DISPLAY,
        ...parsed,
        fontSize: normalizeFontSize(parsed?.fontSize),
      };
    }
  } catch {
    currentDisplaySettings = { ...DEFAULT_DISPLAY };
  }
  previewDisplaySettings = { ...currentDisplaySettings };
  applyDisplayAttributes(currentDisplaySettings);
}

async function openDisplayModal() {
  previewDisplaySettings = { ...currentDisplaySettings };
  syncDisplayModalUI(previewDisplaySettings);
  applyDisplayAttributes(previewDisplaySettings);
  renderDisplayPreview(window.latestFeedTweet || null);
  document.getElementById('display-modal')?.classList.remove('hidden');

  if (!getToken()) return;
  try {
    const data = await apiRequest('/tweets?page=1&limit=1&type=for-you');
    const latest = Array.isArray(data?.tweets) ? data.tweets[0] : (Array.isArray(data) ? data[0] : null);
    if (latest) {
      window.latestFeedTweet = latest;
      renderDisplayPreview(latest);
    }
  } catch {}
}

function closeDisplayModal(save = false) {
  if (save) {
    currentDisplaySettings = { ...previewDisplaySettings };
    try {
      localStorage.setItem('twittr_display_settings', JSON.stringify(currentDisplaySettings));
    } catch {}
    applyDisplayAttributes(currentDisplaySettings);
    showToast('Display settings saved');
  } else {
    // Revert to current saved settings
    previewDisplaySettings = { ...currentDisplaySettings };
    applyDisplayAttributes(currentDisplaySettings);
  }
  document.getElementById('display-modal')?.classList.add('hidden');
}

function setPreviewFontSize(size) {
  const nextSize = normalizeFontSize(size);
  previewDisplaySettings.fontSize = nextSize;
  syncDisplayModalUI(previewDisplaySettings);
  applyDisplayAttributes(previewDisplaySettings);
}

function setupDisplayEventListeners() {
  // Theme card selection
  document.querySelectorAll('.theme-card').forEach((card) => {
    card.addEventListener('click', () => {
      const theme = card.dataset.theme;
      if (!theme) return;
      previewDisplaySettings.theme = theme;
      syncDisplayModalUI(previewDisplaySettings);
      applyDisplayAttributes(previewDisplaySettings);
    });
  });

  // Font size step & Aa label selection
  document.querySelectorAll('.font-size-step, .font-size-label[data-size]').forEach((control) => {
    control.addEventListener('click', (event) => {
      event.stopPropagation();
      const size = control.dataset.size;
      if (!size) return;
      setPreviewFontSize(size);
    });
  });

  // Clicking anywhere along the font size track snaps to nearest size
  document.querySelector('.font-size-track')?.addEventListener('click', (event) => {
    if (event.target.closest('.font-size-step')) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const size = ratio < 0.33 ? 'small' : ratio < 0.67 ? 'medium' : 'large';
    setPreviewFontSize(size);
  });

  // Accent color swatch selection
  document.querySelectorAll('.color-swatch').forEach((swatch) => {
    swatch.addEventListener('click', () => {
      const color = swatch.dataset.color;
      if (!color) return;
      previewDisplaySettings.accent = color;
      syncDisplayModalUI(previewDisplaySettings);
      applyDisplayAttributes(previewDisplaySettings);
    });
  });

  // Modal actions
  document.getElementById('close-display-modal-btn')?.addEventListener('click', () => closeDisplayModal(false));
  document.getElementById('cancel-display-btn')?.addEventListener('click', () => closeDisplayModal(false));
  document.getElementById('apply-display-btn')?.addEventListener('click', () => closeDisplayModal(true));
  document.getElementById('display-modal')?.addEventListener('click', (event) => {
    if (event.target.id === 'display-modal') closeDisplayModal(false);
  });
}

// ==========================================================================
// Privacy and Safety Implementation
// ==========================================================================
let currentPrivacyData = null;

async function loadPrivacySettings() {
  const statusEl = document.getElementById('privacy-status');
  if (statusEl) statusEl.textContent = 'Loading settings...';
  try {
    const data = await apiRequest('/users/me/privacy');
    currentPrivacyData = data;
    const protectInput = document.getElementById('setting-protect-posts');
    const discoverableInput = document.getElementById('setting-discoverable');
    const allowDmInput = document.getElementById('setting-allow-dm');
    const emailNotifInput = document.getElementById('setting-email-notif');
    const qualityFilterInput = document.getElementById('setting-quality-filter');

    if (protectInput) protectInput.checked = Boolean(data.isPrivate);
    if (discoverableInput) discoverableInput.checked = Boolean(data.discoverable);
    if (allowDmInput) allowDmInput.checked = Boolean(data.allowDirectMessages);
    if (emailNotifInput) emailNotifInput.checked = Boolean(data.emailNotifications);
    if (qualityFilterInput) qualityFilterInput.checked = Boolean(data.qualityFilter);

    renderSafetyUserLists(data);
    if (statusEl) statusEl.textContent = '';
  } catch (error) {
    if (statusEl) statusEl.textContent = error.message;
    showToast(error.message);
  }
}

function renderSafetyUserLists(data) {
  const blockedUsers = data.blockedUsers || [];
  const mutedUsers = data.mutedUsers || [];

  const blockedCountEl = document.getElementById('blocked-count');
  const mutedCountEl = document.getElementById('muted-count');
  if (blockedCountEl) blockedCountEl.textContent = blockedUsers.length;
  if (mutedCountEl) mutedCountEl.textContent = mutedUsers.length;

  const blockedListEl = document.getElementById('blocked-users-list');
  if (blockedListEl) {
    blockedListEl.innerHTML = blockedUsers.length
      ? blockedUsers.map((u) => `
          <div class="safety-user-item">
            <div class="safety-user-info">
              <div class="avatar">${avatarLetter(u.name)}</div>
              <div>
                <strong>${escapeHtml(u.name)}</strong>
                <small>@${escapeHtml(u.username.replace(/^@/, ''))}</small>
              </div>
            </div>
            <button type="button" class="btn-secondary unblock-btn" data-username="${escapeHtml(u.username)}">Unblock</button>
          </div>
        `).join('')
      : '<p class="empty">No blocked accounts.</p>';
  }

  const mutedListEl = document.getElementById('muted-users-list');
  if (mutedListEl) {
    mutedListEl.innerHTML = mutedUsers.length
      ? mutedUsers.map((u) => `
          <div class="safety-user-item">
            <div class="safety-user-info">
              <div class="avatar">${avatarLetter(u.name)}</div>
              <div>
                <strong>${escapeHtml(u.name)}</strong>
                <small>@${escapeHtml(u.username.replace(/^@/, ''))}</small>
              </div>
            </div>
            <button type="button" class="btn-secondary unmute-btn" data-username="${escapeHtml(u.username)}">Unmute</button>
          </div>
        `).join('')
      : '<p class="empty">No muted accounts.</p>';
  }
}

function setupPrivacyEventListeners() {
  // Safety tabs (Blocked vs Muted)
  document.querySelectorAll('[data-safety-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('[data-safety-tab]').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      const isBlocked = tab.dataset.safetyTab === 'blocked';
      document.getElementById('safety-blocked-panel')?.classList.toggle('hidden', !isBlocked);
      document.getElementById('safety-muted-panel')?.classList.toggle('hidden', isBlocked);
    });
  });

  // Save privacy form
  document.getElementById('privacy-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const btn = document.getElementById('save-privacy-btn');
    const statusEl = document.getElementById('privacy-status');
    btn.disabled = true;
    btn.textContent = 'Saving...';
    if (statusEl) statusEl.textContent = '';

    const payload = {
      isPrivate: document.getElementById('setting-protect-posts').checked,
      discoverable: document.getElementById('setting-discoverable').checked,
      allowDirectMessages: document.getElementById('setting-allow-dm').checked,
      emailNotifications: document.getElementById('setting-email-notif').checked,
      qualityFilter: document.getElementById('setting-quality-filter').checked,
    };

    try {
      const updated = await apiRequest('/users/me/privacy', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      currentPrivacyData = updated;
      renderSafetyUserLists(updated);
      showToast('Privacy preferences updated');
      if (statusEl) statusEl.textContent = 'Saved!';
      setTimeout(() => { if (statusEl) statusEl.textContent = ''; }, 3000);
    } catch (error) {
      if (statusEl) statusEl.textContent = error.message;
      showToast(error.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Save privacy changes';
    }
  });

  // Block user action
  document.getElementById('block-user-btn')?.addEventListener('click', async () => {
    const input = document.getElementById('block-user-input');
    const username = (input?.value || '').trim().replace(/^@/, '');
    if (!username) { showToast('Please enter a username to block.'); return; }
    try {
      await apiRequest(`/users/${encodeURIComponent(username)}/block`, { method: 'POST' });
      input.value = '';
      showToast(`@${username} blocked`);
      await loadPrivacySettings();
    } catch (error) {
      showToast(error.message);
    }
  });

  // Mute user action
  document.getElementById('mute-user-btn')?.addEventListener('click', async () => {
    const input = document.getElementById('mute-user-input');
    const username = (input?.value || '').trim().replace(/^@/, '');
    if (!username) { showToast('Please enter a username to mute.'); return; }
    try {
      await apiRequest(`/users/${encodeURIComponent(username)}/mute`, { method: 'POST' });
      input.value = '';
      showToast(`@${username} muted`);
      await loadPrivacySettings();
    } catch (error) {
      showToast(error.message);
    }
  });

  // Unblock delegation
  document.addEventListener('click', async (event) => {
    const unblockBtn = event.target.closest('.unblock-btn');
    if (unblockBtn) {
      const username = unblockBtn.dataset.username;
      try {
        await apiRequest(`/users/${encodeURIComponent(username)}/unblock`, { method: 'POST' });
        showToast(`@${username} unblocked`);
        await loadPrivacySettings();
      } catch (error) {
        showToast(error.message);
      }
    }
  });

  // Unmute delegation
  document.addEventListener('click', async (event) => {
    const unmuteBtn = event.target.closest('.unmute-btn');
    if (unmuteBtn) {
      const username = unmuteBtn.dataset.username;
      try {
        await apiRequest(`/users/${encodeURIComponent(username)}/unmute`, { method: 'POST' });
        showToast(`@${username} unmuted`);
        await loadPrivacySettings();
      } catch (error) {
        showToast(error.message);
      }
    }
  });
}

// ==========================================================================
// Help Center Implementation
// ==========================================================================
const HELP_ARTICLES = [
  {
    category: 'faq',
    title: 'What is Twittr and how does it work?',
    body: 'Twittr is a modern social workspace designed for fast, real-time sharing. You can publish short posts up to 280 characters, upload videos and images, repost or quote what others say, and engage in threaded conversations with people across the globe.',
  },
  {
    category: 'faq',
    title: 'How do I customize how Twittr looks?',
    body: 'Open the More menu on the left sidebar and select "Display". From there, you can choose between Default (Light), Dim (Navy Blue), and Lights Out (Jet Black) themes, pick custom accent colors (Blue, Yellow, Pink, Purple, Orange, Green), and adjust the text font size with a real-time live preview.',
  },
  {
    category: 'faq',
    title: 'Is my data stored securely?',
    body: 'Yes. All authentication sessions use cryptographically verified JWT tokens, and sensitive account actions are verified and enforced directly by the server data layer.',
  },
  {
    category: 'account',
    title: 'How do I reset my password if I forget it?',
    body: 'On the sign-in screen, click "Forgot password?". Enter your username or registered email and your new password (at least 6 characters). After confirmation, you can immediately sign in with your updated password.',
  },
  {
    category: 'account',
    title: 'How do I edit my name, username, or bio?',
    body: 'Navigate to your Profile by clicking Profile on the sidebar or mobile bar. Click "Edit profile" to update your display name (2–80 characters), username handle (2–30 characters), and your bio (up to 160 characters).',
  },
  {
    category: 'account',
    title: 'How do I sign out safely?',
    body: 'On desktop, click your profile chip at the bottom of the sidebar and select Log out. On mobile, open More from the bottom navigation and select Log out. This removes all stored authentication tokens.',
  },
  {
    category: 'posting',
    title: 'What are the post character and file upload limits?',
    body: 'Each post supports up to 280 characters of text. You can attach high-definition photos or video files (MP4, WebM, MOV) up to 50MB directly using the media uploader icon.',
  },
  {
    category: 'posting',
    title: 'How do Reposts and Quote Posts work?',
    body: 'Click the repost icon (↻) under any post to open the share options. Selecting "Repost" shares the post directly to your followers. Selecting "Quote Post" allows you to add your own commentary and media alongside the original post.',
  },
  {
    category: 'posting',
    title: 'How do Bookmarks work?',
    body: 'Click the bookmark icon (▱) on any post to save it for later. Bookmarks are private to you and accessible anytime under the Bookmarks tab in your navigation.',
  },
  {
    category: 'posting',
    title: 'How do I follow or unfollow other accounts?',
    body: 'Click the "Follow" button on any user suggestion card, search result, or profile header. To unfollow, click "Following" to toggle the status. The following feed will update in real time.',
  },
  {
    category: 'privacy',
    title: 'How do I protect my posts and make my profile private?',
    body: 'Go to More > Privacy and safety, and toggle on "Protect your posts". When protected, only approved followers can see your posts, replies, and likes. Strangers viewing your profile will see a private account notice, and your posts will not appear in the public feed.',
  },
  {
    category: 'privacy',
    title: 'What happens when I block another account?',
    body: 'Blocking severs all connections: the blocked user can no longer view your posts, send you direct messages, or follow you. Furthermore, their posts are completely filtered out of your feed.',
  },
  {
    category: 'privacy',
    title: 'What is the difference between muting and blocking?',
    body: 'Muting hides a user\'s posts and notifications from your view without them knowing. Blocking strictly prohibits them from seeing your content or contacting you.',
  },
  {
    category: 'privacy',
    title: 'How can I control who can send me direct messages?',
    body: 'In More > Privacy and safety, toggle "Allow message requests from everyone". When turned off, only people you follow are permitted to start new direct message conversations with you.',
  },
  {
    category: 'troubleshooting',
    title: 'Why isn\'t my feed loading or showing new posts?',
    body: 'Ensure your network connection is active and that the backend service is running. You can click the "Retry" button on the feed or refresh the page to reload the latest posts.',
  },
  {
    category: 'troubleshooting',
    title: 'Why did my video or image fail to upload?',
    body: 'Verify that the file is in a supported image (PNG, JPG, GIF, WebP) or video (MP4, WebM, MOV) format and is under the 50MB maximum size limit.',
  },
  {
    category: 'troubleshooting',
    title: 'What should I do if I get a "Session expired" message?',
    body: 'For security reasons, login tokens expire after 7 days. Simply enter your credentials on the login screen to refresh your authentication session.',
  },
];

let activeHelpCategory = 'all';
let activeHelpSearchQuery = '';

function renderHelpCenter(category = activeHelpCategory, searchQuery = activeHelpSearchQuery) {
  activeHelpCategory = category;
  activeHelpSearchQuery = searchQuery;

  const container = document.getElementById('help-articles-list');
  if (!container) return;

  const q = searchQuery.trim().toLowerCase();
  const filtered = HELP_ARTICLES.filter((article) => {
    const matchesCat = category === 'all' || article.category === category;
    const matchesSearch = !q || article.title.toLowerCase().includes(q) || article.body.toLowerCase().includes(q);
    return matchesCat && matchesSearch;
  });

  if (!filtered.length) {
    container.innerHTML = '<p class="empty">No help articles match your search query. Try another keyword or category.</p>';
    return;
  }

  container.innerHTML = filtered.map((article, idx) => `
    <div class="help-accordion-item" data-help-index="${idx}">
      <button type="button" class="help-accordion-trigger" aria-expanded="false">
        <span>${escapeHtml(article.title)}</span>
        <span class="help-icon" aria-hidden="true">›</span>
      </button>
      <div class="help-accordion-content">
        <p>${escapeHtml(article.body)}</p>
      </div>
    </div>
  `).join('');
}

function setupHelpCenterEventListeners() {
  // Category tabs
  document.querySelectorAll('[data-help-cat]').forEach((pill) => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('[data-help-cat]').forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      renderHelpCenter(pill.dataset.helpCat, activeHelpSearchQuery);
    });
  });

  // Search input
  const searchInput = document.getElementById('help-search-input');
  if (searchInput) {
    searchInput.addEventListener('input', (event) => {
      renderHelpCenter(activeHelpCategory, event.target.value);
    });
  }

  // Accordion toggle delegation
  document.addEventListener('click', (event) => {
    const trigger = event.target.closest('.help-accordion-trigger');
    if (!trigger) return;
    const item = trigger.closest('.help-accordion-item');
    const wasOpen = item.classList.contains('open');
    item.classList.toggle('open', !wasOpen);
    trigger.setAttribute('aria-expanded', String(!wasOpen));
  });

  // Contact support form
  document.getElementById('help-contact-form')?.addEventListener('submit', (event) => {
    event.preventDefault();
    const feedback = document.getElementById('help-ticket-feedback');
    const submitBtn = document.getElementById('help-ticket-submit');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Submitting...';

    setTimeout(() => {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Submit request';
      if (feedback) feedback.classList.remove('hidden');
      document.getElementById('help-ticket-subject').value = '';
      document.getElementById('help-ticket-message').value = '';
      showToast('Support ticket submitted successfully');
      setTimeout(() => {
        if (feedback) feedback.classList.add('hidden');
      }, 5000);
    }, 700);
  });
}

window.addEventListener('DOMContentLoaded', async () => {
  loadInitialDisplaySettings();
  setupDisplayEventListeners();
  setupPrivacyEventListeners();
  setupHelpCenterEventListeners();

  if (!getToken()) return;
  try {
    const user = await apiRequest('/auth/me');
    setCurrentUser(user);
    enterApp();
  } catch (error) {
    // apiRequest clears the stored credentials only for a rejected (401) token.
    // A network/server outage must not sign a user out of their saved session.
    if (!getToken()) {
      showToast('Your session expired. Please sign in again.');
      return;
    }
    if (getCurrentUser()) {
      enterApp();
      showToast('Using your saved session. We will reconnect when the server is available.');
    } else {
      showToast('Unable to restore your saved session. Check your connection and try again.');
    }
  }
});
