// ==========================================================================
// Lists, Communities, Calls, and History Features
// ==========================================================================

let activeListId = null;
let activeCommunityId = null;
let activeCallFilter = 'all';
let activeHistoryFilter = 'all';
let activeCallSession = null;
let activeCallTimerInterval = null;
let activeCallSeconds = 0;
let callUserSearchTimer = null;
let communitySearchTimer = null;

function formatCallDuration(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

async function recordHistory(type, targetId, title, subtitle = '') {
  if (!getToken() || !type || !title) return;
  try {
    await apiRequest('/history', {
      method: 'POST',
      body: JSON.stringify({ type, targetId: String(targetId || ''), title, subtitle }),
    });
  } catch {}
}

// ==========================================================================
// 1. Lists
// ==========================================================================
function renderListCard(list) {
  const visibilityBadge = list.isPrivate ? '<span class="feature-badge">Private</span>' : '';
  const pinnedBadge = list.isPinned ? '<span class="feature-badge">Pinned</span>' : '';
  const actionButtons = list.isOwner
    ? `<button type="button" class="btn-secondary btn-sm list-pin-btn" data-list-id="${escapeHtml(list.id)}">${list.isPinned ? 'Unpin' : 'Pin'}</button>`
    : `<button type="button" class="btn-secondary btn-sm list-follow-btn" data-list-id="${escapeHtml(list.id)}">${list.isFollowing ? 'Following' : 'Follow'}</button>`;

  return `
    <div class="feature-card list-card" data-open-list="${escapeHtml(list.id)}">
      <div class="feature-card-main" style="cursor:pointer;">
        <div class="feature-icon-tile" aria-hidden="true">▤</div>
        <div class="feature-card-copy">
          <div class="feature-card-title">
            <strong>${escapeHtml(list.name)}</strong>
            ${visibilityBadge}${pinnedBadge}
          </div>
          ${list.description ? `<p>${escapeHtml(list.description)}</p>` : ''}
          <small>${list.memberCount} members · ${list.followerCount} followers · by @${escapeHtml((list.owner?.username || 'user').replace(/^@/, ''))}</small>
        </div>
      </div>
      <div class="feature-card-actions">${actionButtons}</div>
    </div>
  `;
}

async function loadLists() {
  const overview = document.getElementById('lists-overview-panel');
  const detail = document.getElementById('list-detail-panel');
  if (overview) overview.classList.remove('hidden');
  if (detail) detail.classList.add('hidden');
  activeListId = null;

  const myContainer = document.getElementById('my-lists-container');
  const discoverContainer = document.getElementById('discover-lists-container');
  if (myContainer) myContainer.innerHTML = '<p class="loading">Loading lists...</p>';

  try {
    const data = await apiRequest('/lists');
    const myLists = data.myLists || [];
    const discoverLists = data.discoverLists || [];

    if (myContainer) {
      myContainer.innerHTML = myLists.length
        ? myLists.map(renderListCard).join('')
        : '<p class="empty">You haven\'t created or followed any lists yet.</p>';
    }
    if (discoverContainer) {
      discoverContainer.innerHTML = discoverLists.length
        ? discoverLists.map(renderListCard).join('')
        : '<p class="empty">No other public lists to discover right now.</p>';
    }
  } catch (error) {
    if (myContainer) myContainer.innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`;
  }
}

async function openListDetail(listId) {
  if (!listId) return;
  activeListId = listId;
  const overview = document.getElementById('lists-overview-panel');
  const detail = document.getElementById('list-detail-panel');
  const tweetList = document.getElementById('list-tweet-list');
  if (overview) overview.classList.add('hidden');
  if (detail) detail.classList.remove('hidden');
  if (tweetList) tweetList.innerHTML = '<p class="loading">Loading list timeline...</p>';

  try {
    const data = await apiRequest(`/lists/${encodeURIComponent(listId)}`);
    const list = data.list;
    document.getElementById('list-detail-visibility').textContent = list.isPrivate ? 'PRIVATE LIST' : 'PUBLIC LIST';
    document.getElementById('list-detail-name').textContent = list.name;
    document.getElementById('list-detail-desc').textContent = list.description || `${list.memberCount} members · ${list.followerCount} followers`;

    const controls = document.getElementById('list-detail-controls');
    if (controls) {
      controls.innerHTML = `
        <span class="muted" style="font-size:0.84rem;">${list.memberCount} members · ${list.followerCount} followers</span>
        <div class="feature-card-actions">
          <button type="button" class="btn-secondary btn-sm list-pin-btn" data-list-id="${escapeHtml(list.id)}">${list.isPinned ? 'Unpin' : 'Pin'}</button>
          ${list.isOwner
            ? `<button type="button" class="btn-danger btn-sm" id="delete-list-btn" data-list-id="${escapeHtml(list.id)}">Delete List</button>`
            : `<button type="button" class="btn-primary btn-sm list-follow-btn" data-list-id="${escapeHtml(list.id)}">${list.isFollowing ? 'Following' : 'Follow'}</button>`}
        </div>
      `;
    }

    const memberManage = document.getElementById('list-member-manage');
    if (memberManage) memberManage.classList.toggle('hidden', !list.isOwner);

    const chips = document.getElementById('list-members-chips');
    if (chips) {
      chips.innerHTML = (list.members || []).map((m) => `
        <span class="member-chip">
          <span>${escapeHtml(m.name)} (@${escapeHtml(m.username.replace(/^@/, ''))})</span>
          ${list.isOwner ? `<button type="button" class="remove-list-member-btn" data-username="${escapeHtml(m.username)}" title="Remove member" aria-label="Remove member">×</button>` : ''}
        </span>
      `).join('');
    }

    if (tweetList) {
      if (data.tweets && data.tweets.length) {
        renderTweets(tweetList, data.tweets);
      } else {
        tweetList.innerHTML = '<p class="empty">No posts from list members yet. Add members to populate this timeline.</p>';
      }
    }

    recordHistory('list', list.id, list.name, `${list.memberCount} members`);
  } catch (error) {
    if (tweetList) tweetList.innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`;
  }
}

async function handleToggleListMember(usernameInput) {
  const username = (usernameInput || '').trim().replace(/^@/, '');
  if (!username || !activeListId) {
    showToast('Enter a username.');
    return;
  }
  try {
    const res = await apiRequest(`/lists/${encodeURIComponent(activeListId)}/members`, {
      method: 'POST',
      body: JSON.stringify({ username }),
    });
    const inputEl = document.getElementById('list-add-member-input');
    if (inputEl) inputEl.value = '';
    showToast(res.action === 'added' ? `@${username} added to list` : `@${username} removed from list`);
    openListDetail(activeListId);
  } catch (error) {
    showToast(error.message);
  }
}

// ==========================================================================
// 2. Communities
// ==========================================================================
function renderCommunityCard(comm) {
  return `
    <div class="feature-card community-card" data-open-community="${escapeHtml(comm.id)}">
      <div class="feature-card-main" style="cursor:pointer;">
        <div class="feature-icon-tile" aria-hidden="true">⌘</div>
        <div class="feature-card-copy">
          <div class="feature-card-title">
            <strong>${escapeHtml(comm.name)}</strong>
            <span class="feature-badge">${escapeHtml(comm.topic || 'General')}</span>
          </div>
          ${comm.description ? `<p>${escapeHtml(comm.description)}</p>` : ''}
          <small>${comm.memberCount} members · ${comm.postCount} posts</small>
        </div>
      </div>
      <div class="feature-card-actions">
        <button type="button" class="${comm.isJoined ? 'btn-secondary' : 'btn-primary'} btn-sm community-join-btn" data-community-id="${escapeHtml(comm.id)}">${comm.isJoined ? 'Joined' : 'Join'}</button>
      </div>
    </div>
  `;
}

async function loadCommunities(query = '') {
  const overview = document.getElementById('communities-overview-panel');
  const detail = document.getElementById('community-detail-panel');
  if (overview) overview.classList.remove('hidden');
  if (detail) detail.classList.add('hidden');
  activeCommunityId = null;

  const joinedEl = document.getElementById('joined-communities-list');
  const discoverEl = document.getElementById('discover-communities-list');
  if (joinedEl) joinedEl.innerHTML = '<p class="loading">Loading communities...</p>';

  try {
    const data = await apiRequest(`/communities${query ? `?q=${encodeURIComponent(query.trim())}` : ''}`);
    const joined = data.joined || [];
    const discover = data.discover || [];

    if (joinedEl) {
      joinedEl.innerHTML = joined.length
        ? joined.map(renderCommunityCard).join('')
        : '<p class="empty">Join a community below or create your own.</p>';
    }
    if (discoverEl) {
      discoverEl.innerHTML = discover.length
        ? discover.map(renderCommunityCard).join('')
        : '<p class="empty">No more communities to discover.</p>';
    }
  } catch (error) {
    if (joinedEl) joinedEl.innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`;
  }
}

async function openCommunityDetail(communityId) {
  if (!communityId) return;
  activeCommunityId = communityId;
  const overview = document.getElementById('communities-overview-panel');
  const detail = document.getElementById('community-detail-panel');
  const tweetList = document.getElementById('community-tweet-list');
  const postForm = document.getElementById('community-post-form');
  if (overview) overview.classList.add('hidden');
  if (detail) detail.classList.remove('hidden');
  if (tweetList) tweetList.innerHTML = '<p class="loading">Loading community posts...</p>';

  const user = getCurrentUser();
  const avatarEl = document.getElementById('community-composer-avatar');
  if (avatarEl && user) avatarEl.textContent = (user.name || user.username || 'U').charAt(0).toUpperCase();

  try {
    const data = await apiRequest(`/communities/${encodeURIComponent(communityId)}`);
    const comm = data.community;
    document.getElementById('community-detail-topic').textContent = (comm.topic || 'COMMUNITY').toUpperCase();
    document.getElementById('community-detail-name').textContent = comm.name;
    document.getElementById('community-detail-desc').textContent = comm.description || '';

    const controls = document.getElementById('community-detail-controls');
    if (controls) {
      controls.innerHTML = `
        <span class="muted" style="font-size:0.84rem;">${comm.memberCount} members · ${comm.postCount} posts</span>
        <button type="button" class="${comm.isJoined ? 'btn-secondary' : 'btn-primary'} btn-sm community-join-btn" data-community-id="${escapeHtml(comm.id)}">${comm.isJoined ? 'Leave Community' : 'Join Community'}</button>
      `;
    }

    if (postForm) postForm.classList.toggle('hidden', !comm.isJoined);

    if (tweetList) {
      if (data.tweets && data.tweets.length) {
        renderTweets(tweetList, data.tweets);
      } else {
        tweetList.innerHTML = '<p class="empty">No posts in this community yet. Start the discussion!</p>';
      }
    }

    recordHistory('community', comm.id, comm.name, `${comm.topic || 'Community'} · ${comm.memberCount} members`);
  } catch (error) {
    if (tweetList) tweetList.innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`;
  }
}

// ==========================================================================
// 3. Calls
// ==========================================================================
async function loadCalls(filter = activeCallFilter) {
  activeCallFilter = filter;
  const listEl = document.getElementById('calls-list');
  if (!listEl) return;
  listEl.innerHTML = '<p class="loading">Loading call history...</p>';

  try {
    const calls = await apiRequest(`/calls?type=${encodeURIComponent(filter)}`);
    if (!calls.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <span>✆</span>
          <h3>No calls yet</h3>
          <p>Start an audio or video call with anyone on Twittr.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = calls.map((c) => {
      const partner = c.partner || { id: '', name: 'User', username: 'user' };
      const dirLabel = c.direction === 'outgoing' ? '↗ Outgoing' : '↙ Incoming';
      const typeLabel = c.type === 'video' ? 'Video' : 'Audio';
      const statusLabel = c.status === 'missed' ? 'Missed' : formatCallDuration(c.durationSeconds || 0);
      return `
        <div class="feature-card">
          <div class="feature-card-main">
            <button type="button" class="avatar profile-link" data-profile-username="${escapeHtml(partner.username)}">${avatarLetter(partner.name)}</button>
            <div class="feature-card-copy">
              <div class="feature-card-title">
                <strong>${escapeHtml(partner.name)}</strong>
                <span class="muted" style="font-size:0.82rem;">@${escapeHtml(partner.username.replace(/^@/, ''))}</span>
                <span class="feature-badge">${typeLabel}</span>
              </div>
              <small>${dirLabel} · ${statusLabel} · ${timeAgo(c.createdAt)}</small>
            </div>
          </div>
          <div class="feature-card-actions">
            <button type="button" class="icon-action-pill start-call-btn" data-user-id="${escapeHtml(partner.id)}" data-user-name="${escapeHtml(partner.name)}" data-user-username="${escapeHtml(partner.username)}" data-call-type="audio" title="Audio call" aria-label="Audio call">✆</button>
            <button type="button" class="icon-action-pill start-call-btn" data-user-id="${escapeHtml(partner.id)}" data-user-name="${escapeHtml(partner.name)}" data-user-username="${escapeHtml(partner.username)}" data-call-type="video" title="Video call" aria-label="Video call">🎥</button>
            <button type="button" class="icon-action-pill danger delete-call-btn" data-call-id="${escapeHtml(c.id)}" title="Delete call log" aria-label="Delete call log">×</button>
          </div>
        </div>
      `;
    }).join('');
  } catch (error) {
    listEl.innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`;
  }
}

function openNewCallModal() {
  const modal = document.getElementById('new-call-modal');
  const input = document.getElementById('call-user-search-input');
  if (!modal) return;
  modal.classList.remove('hidden');
  if (input) {
    input.value = '';
    input.focus();
  }
  searchCallUsers('');
}

function closeNewCallModal() {
  document.getElementById('new-call-modal')?.classList.add('hidden');
}

async function searchCallUsers(query = '') {
  const results = document.getElementById('call-user-search-results');
  if (!results) return;
  const current = getCurrentUser();
  const q = query.trim().toLowerCase();

  try {
    const raw = await apiRequest(`/users${q ? `?q=${encodeURIComponent(q)}` : ''}`);
    const list = (Array.isArray(raw) ? raw : (raw?.users || [])).filter((u) => u.id !== current?.id);
    if (!list.length) {
      results.innerHTML = '<p class="empty">No users found.</p>';
      return;
    }

    results.innerHTML = list.map((u) => `
      <div class="dm-user-item" style="cursor:default;">
        <div class="avatar dm-row-avatar">${avatarLetter(u.name)}</div>
        <div class="dm-user-info">
          <strong class="dm-user-name">${escapeHtml(u.name)}</strong>
          <span class="dm-user-handle">@${escapeHtml(u.username.replace(/^@/, ''))}</span>
        </div>
        <div class="feature-card-actions">
          <button type="button" class="icon-action-pill start-call-btn" data-user-id="${escapeHtml(u.id)}" data-user-name="${escapeHtml(u.name)}" data-user-username="${escapeHtml(u.username)}" data-call-type="audio" title="Audio call" aria-label="Audio call">✆</button>
          <button type="button" class="icon-action-pill start-call-btn" data-user-id="${escapeHtml(u.id)}" data-user-name="${escapeHtml(u.name)}" data-user-username="${escapeHtml(u.username)}" data-call-type="video" title="Video call" aria-label="Video call">🎥</button>
        </div>
      </div>
    `).join('');
  } catch (error) {
    results.innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`;
  }
}

async function startCall(partner, type = 'audio') {
  if (!partner || !partner.id) {
    showToast('Select a user to call.');
    return;
  }
  closeNewCallModal();

  try {
    const call = await apiRequest('/calls', {
      method: 'POST',
      body: JSON.stringify({ recipientId: partner.id, type }),
    });
    activeCallSession = call;
    activeCallSeconds = 0;

    document.getElementById('active-call-type-label').textContent = type === 'video' ? 'Video Call' : 'Audio Call';
    document.getElementById('active-call-avatar').textContent = avatarLetter(partner.name);
    document.getElementById('active-call-name').textContent = partner.name || 'User';
    document.getElementById('active-call-handle').textContent = `@${(partner.username || 'user').replace(/^@/, '')}`;
    document.getElementById('active-call-timer').textContent = 'Ringing…';

    const muteBtn = document.getElementById('call-mute-btn');
    const camBtn = document.getElementById('call-camera-btn');
    if (muteBtn) {
      muteBtn.classList.remove('active-toggle');
      muteBtn.textContent = 'Mute';
    }
    if (camBtn) {
      camBtn.classList.toggle('hidden', type !== 'video');
      camBtn.classList.remove('active-toggle');
      camBtn.textContent = 'Camera On';
    }

    document.getElementById('active-call-modal')?.classList.remove('hidden');

    if (activeCallTimerInterval) clearInterval(activeCallTimerInterval);
    activeCallTimerInterval = setInterval(() => {
      activeCallSeconds += 1;
      const timerEl = document.getElementById('active-call-timer');
      if (timerEl) {
        timerEl.textContent = activeCallSeconds < 2 ? 'Connected' : formatCallDuration(activeCallSeconds);
      }
    }, 1000);
  } catch (error) {
    showToast(error.message);
  }
}

async function endActiveCall() {
  if (activeCallTimerInterval) {
    clearInterval(activeCallTimerInterval);
    activeCallTimerInterval = null;
  }
  document.getElementById('active-call-modal')?.classList.add('hidden');

  if (activeCallSession) {
    const callId = activeCallSession.id;
    const duration = activeCallSeconds;
    activeCallSession = null;
    try {
      await apiRequest(`/calls/${encodeURIComponent(callId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'completed', durationSeconds: duration }),
      });
      showToast(`Call ended (${formatCallDuration(duration)})`);
      if (!document.getElementById('calls-view')?.classList.contains('hidden')) {
        loadCalls(activeCallFilter);
      }
    } catch {}
  }
}

// ==========================================================================
// 4. History
// ==========================================================================
const HISTORY_ICONS = {
  profile: '◎',
  search: '⌕',
  community: '⌘',
  list: '▤',
  post: '✎',
};

async function loadHistory(filter = activeHistoryFilter) {
  activeHistoryFilter = filter;
  const listEl = document.getElementById('history-list');
  if (!listEl) return;
  listEl.innerHTML = '<p class="loading">Loading history...</p>';

  try {
    const items = await apiRequest(`/history?type=${encodeURIComponent(filter)}`);
    if (!items.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <span>◷</span>
          <h3>No history yet</h3>
          <p>Profiles, searches, communities, and lists you open will appear here.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = items.map((item) => `
      <div class="feature-card">
        <button type="button" class="feature-card-main history-jump-btn" data-history-type="${escapeHtml(item.type)}" data-history-target="${escapeHtml(item.targetId || '')}" style="border:0;background:transparent;color:inherit;text-align:left;padding:0;">
          <div class="feature-icon-tile" aria-hidden="true">${HISTORY_ICONS[item.type] || '◷'}</div>
          <div class="feature-card-copy">
            <div class="feature-card-title">
              <strong>${escapeHtml(item.title)}</strong>
              <span class="feature-badge">${escapeHtml(item.type)}</span>
            </div>
            <small>${item.subtitle ? `${escapeHtml(item.subtitle)} · ` : ''}${timeAgo(item.visitedAt)}</small>
          </div>
        </button>
        <div class="feature-card-actions">
          <button type="button" class="icon-action-pill danger delete-history-btn" data-history-id="${escapeHtml(item.id)}" title="Remove from history" aria-label="Remove from history">×</button>
        </div>
      </div>
    `).join('');
  } catch (error) {
    listEl.innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`;
  }
}

// ==========================================================================
// Event Listeners & Delegation
// ==========================================================================
document.getElementById('open-create-list-btn')?.addEventListener('click', () => {
  document.getElementById('list-name-input').value = '';
  document.getElementById('list-desc-input').value = '';
  document.getElementById('list-private-input').checked = false;
  document.getElementById('create-list-error').textContent = '';
  document.getElementById('create-list-modal')?.classList.remove('hidden');
  document.getElementById('list-name-input').focus();
});
document.getElementById('close-create-list-btn')?.addEventListener('click', () => document.getElementById('create-list-modal')?.classList.add('hidden'));
document.getElementById('create-list-modal')?.addEventListener('click', (e) => {
  if (e.target.id === 'create-list-modal') e.currentTarget.classList.add('hidden');
});
document.getElementById('create-list-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = document.getElementById('list-name-input').value.trim();
  const description = document.getElementById('list-desc-input').value.trim();
  const isPrivate = document.getElementById('list-private-input').checked;
  const errEl = document.getElementById('create-list-error');
  if (!name) { errEl.textContent = 'List name is required.'; return; }
  try {
    const created = await apiRequest('/lists', { method: 'POST', body: JSON.stringify({ name, description, isPrivate }) });
    document.getElementById('create-list-modal')?.classList.add('hidden');
    showToast('List created');
    openListDetail(created.id);
  } catch (err) {
    errEl.textContent = err.message;
  }
});

document.getElementById('list-back-btn')?.addEventListener('click', loadLists);
document.getElementById('list-add-member-btn')?.addEventListener('click', () => {
  handleToggleListMember(document.getElementById('list-add-member-input')?.value);
});

document.getElementById('open-create-community-btn')?.addEventListener('click', () => {
  document.getElementById('community-name-input').value = '';
  document.getElementById('community-topic-input').value = '';
  document.getElementById('community-desc-input').value = '';
  document.getElementById('create-community-error').textContent = '';
  document.getElementById('create-community-modal')?.classList.remove('hidden');
  document.getElementById('community-name-input').focus();
});
document.getElementById('close-create-community-btn')?.addEventListener('click', () => document.getElementById('create-community-modal')?.classList.add('hidden'));
document.getElementById('create-community-modal')?.addEventListener('click', (e) => {
  if (e.target.id === 'create-community-modal') e.currentTarget.classList.add('hidden');
});
document.getElementById('create-community-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = document.getElementById('community-name-input').value.trim();
  const topic = document.getElementById('community-topic-input').value.trim() || 'General';
  const description = document.getElementById('community-desc-input').value.trim();
  const errEl = document.getElementById('create-community-error');
  if (name.length < 2) { errEl.textContent = 'Community name must be at least 2 characters.'; return; }
  try {
    const created = await apiRequest('/communities', { method: 'POST', body: JSON.stringify({ name, topic, description }) });
    document.getElementById('create-community-modal')?.classList.add('hidden');
    showToast('Community created');
    openCommunityDetail(created.id);
  } catch (err) {
    errEl.textContent = err.message;
  }
});

document.getElementById('community-back-btn')?.addEventListener('click', () => loadCommunities(document.getElementById('community-search-input')?.value || ''));
document.getElementById('community-search-input')?.addEventListener('input', (e) => {
  clearTimeout(communitySearchTimer);
  communitySearchTimer = setTimeout(() => loadCommunities(e.target.value), 250);
});
document.getElementById('community-post-input')?.addEventListener('input', (e) => {
  const remaining = 280 - e.target.value.length;
  document.getElementById('community-char-count').textContent = remaining;
  document.getElementById('community-post-btn').disabled = !e.target.value.trim() || remaining < 0;
});
document.getElementById('community-post-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!activeCommunityId) return;
  const input = document.getElementById('community-post-input');
  const btn = document.getElementById('community-post-btn');
  const content = input.value.trim();
  if (!content) return;
  btn.disabled = true;
  try {
    await apiRequest(`/communities/${encodeURIComponent(activeCommunityId)}/posts`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    });
    input.value = '';
    document.getElementById('community-char-count').textContent = '280';
    showToast('Posted to community');
    openCommunityDetail(activeCommunityId);
  } catch (err) {
    showToast(err.message);
  } finally {
    btn.disabled = !input.value.trim();
  }
});

// Calls listeners
document.getElementById('open-new-call-btn')?.addEventListener('click', openNewCallModal);
document.getElementById('close-new-call-btn')?.addEventListener('click', closeNewCallModal);
document.getElementById('new-call-modal')?.addEventListener('click', (e) => {
  if (e.target.id === 'new-call-modal') closeNewCallModal();
});
document.getElementById('call-user-search-input')?.addEventListener('input', (e) => {
  clearTimeout(callUserSearchTimer);
  callUserSearchTimer = setTimeout(() => searchCallUsers(e.target.value), 200);
});
document.getElementById('call-mute-btn')?.addEventListener('click', (e) => {
  const muted = e.currentTarget.classList.toggle('active-toggle');
  e.currentTarget.textContent = muted ? 'Muted' : 'Mute';
});
document.getElementById('call-camera-btn')?.addEventListener('click', (e) => {
  const off = e.currentTarget.classList.toggle('active-toggle');
  e.currentTarget.textContent = off ? 'Camera Off' : 'Camera On';
});
document.getElementById('call-end-btn')?.addEventListener('click', endActiveCall);
document.getElementById('dm-audio-call-btn')?.addEventListener('click', () => {
  if (activeDMUser) startCall(activeDMUser, 'audio');
});
document.getElementById('dm-video-call-btn')?.addEventListener('click', () => {
  if (activeDMUser) startCall(activeDMUser, 'video');
});

document.querySelectorAll('[data-call-filter]').forEach((tab) => {
  tab.addEventListener('click', () => {
    tab.parentElement.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    tab.classList.add('active');
    loadCalls(tab.dataset.callFilter);
  });
});

// History listeners
document.querySelectorAll('[data-history-filter]').forEach((tab) => {
  tab.addEventListener('click', () => {
    tab.parentElement.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    tab.classList.add('active');
    loadHistory(tab.dataset.historyFilter);
  });
});
document.getElementById('clear-history-btn')?.addEventListener('click', async () => {
  try {
    await apiRequest('/history', { method: 'DELETE' });
    showToast('History cleared');
    loadHistory(activeHistoryFilter);
  } catch (err) {
    showToast(err.message);
  }
});

// Delegated interactions for Lists, Communities, Calls, and History cards
document.addEventListener('click', async (event) => {
  const followListBtn = event.target.closest('.list-follow-btn');
  if (followListBtn) {
    event.stopPropagation();
    try {
      const updated = await apiRequest(`/lists/${encodeURIComponent(followListBtn.dataset.listId)}/follow`, { method: 'POST' });
      showToast(updated.isFollowing ? 'Following list' : 'Unfollowed list');
      if (activeListId) openListDetail(activeListId);
      else loadLists();
    } catch (err) { showToast(err.message); }
    return;
  }

  const pinListBtn = event.target.closest('.list-pin-btn');
  if (pinListBtn) {
    event.stopPropagation();
    try {
      const updated = await apiRequest(`/lists/${encodeURIComponent(pinListBtn.dataset.listId)}/pin`, { method: 'POST' });
      showToast(updated.isPinned ? 'List pinned' : 'List unpinned');
      if (activeListId) openListDetail(activeListId);
      else loadLists();
    } catch (err) { showToast(err.message); }
    return;
  }

  const deleteListBtn = event.target.closest('#delete-list-btn');
  if (deleteListBtn) {
    if (!window.confirm('Delete this list?')) return;
    try {
      await apiRequest(`/lists/${encodeURIComponent(deleteListBtn.dataset.listId)}`, { method: 'DELETE' });
      showToast('List deleted');
      loadLists();
    } catch (err) { showToast(err.message); }
    return;
  }

  const removeMemberBtn = event.target.closest('.remove-list-member-btn');
  if (removeMemberBtn) {
    handleToggleListMember(removeMemberBtn.dataset.username);
    return;
  }

  const openListCard = event.target.closest('[data-open-list]');
  if (openListCard) {
    openListDetail(openListCard.dataset.openList);
    return;
  }

  const joinCommBtn = event.target.closest('.community-join-btn');
  if (joinCommBtn) {
    event.stopPropagation();
    try {
      const updated = await apiRequest(`/communities/${encodeURIComponent(joinCommBtn.dataset.communityId)}/join`, { method: 'POST' });
      showToast(updated.isJoined ? `Joined ${updated.name}` : `Left ${updated.name}`);
      if (activeCommunityId) openCommunityDetail(activeCommunityId);
      else loadCommunities(document.getElementById('community-search-input')?.value || '');
    } catch (err) { showToast(err.message); }
    return;
  }

  const openCommCard = event.target.closest('[data-open-community]');
  if (openCommCard) {
    openCommunityDetail(openCommCard.dataset.openCommunity);
    return;
  }

  const startCallBtn = event.target.closest('.start-call-btn');
  if (startCallBtn) {
    startCall({
      id: startCallBtn.dataset.userId,
      name: startCallBtn.dataset.userName,
      username: startCallBtn.dataset.userUsername,
    }, startCallBtn.dataset.callType || 'audio');
    return;
  }

  const deleteCallBtn = event.target.closest('.delete-call-btn');
  if (deleteCallBtn) {
    try {
      await apiRequest(`/calls/${encodeURIComponent(deleteCallBtn.dataset.callId)}`, { method: 'DELETE' });
      loadCalls(activeCallFilter);
    } catch (err) { showToast(err.message); }
    return;
  }

  const deleteHistoryBtn = event.target.closest('.delete-history-btn');
  if (deleteHistoryBtn) {
    try {
      await apiRequest(`/history/${encodeURIComponent(deleteHistoryBtn.dataset.historyId)}`, { method: 'DELETE' });
      loadHistory(activeHistoryFilter);
    } catch (err) { showToast(err.message); }
    return;
  }

  const historyJump = event.target.closest('.history-jump-btn');
  if (historyJump) {
    const type = historyJump.dataset.historyType;
    const target = historyJump.dataset.historyTarget;
    if (type === 'profile' && target) {
      activeProfileUsername = target;
      activateView('profile');
    } else if (type === 'search' && target) {
      const exploreInput = document.getElementById('explore-search');
      if (exploreInput) exploreInput.value = target;
      activateView('explore');
    } else if (type === 'community' && target) {
      await activateView('communities');
      openCommunityDetail(target);
    } else if (type === 'list' && target) {
      await activateView('lists');
      openListDetail(target);
    }
  }
});
