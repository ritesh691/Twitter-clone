// Shared post links always use the public site, even inside the Android WebView.
const postOrigin = 'https://twitter-clone-weld-beta.vercel.app';
function postURL(id) {
  return postOrigin + '/post/' + encodeURIComponent(id);
}

function messageContent(text) {
  const value = String(text || '');
  const match = value.trim().match(/^https:\/\/twitter-clone-weld-beta\.vercel\.app\/(?:post\/|#tweet-)([\w-]+)$/);
  if (!match) return escapeHtml(value);
  return '<a href="' + postURL(match[1]) + '" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:underline">View shared post ↗</a>';
}

async function copyPostLink(id) {
  if (!id) return;
  const url = postURL(id);
  try {
    await navigator.clipboard.writeText(url);
    showToast('Link copied');
  } catch {
    prompt('Copy this post link', url);
  }
}

function postSheet(id) {
  if (!id || document.getElementById('post-sheet')) return;
  const url = postURL(id);
  const sheet = document.createElement('dialog');
  sheet.id = 'post-sheet';
  sheet.setAttribute('aria-labelledby', 'post-sheet-title');
  sheet.innerHTML = `
    <div class="share-panel">
      <h2 id="post-sheet-title">Share post</h2>
      <button type="button" data-chat aria-expanded="false">
        <svg viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="4"/><path d="M3 6l9 7 9-7"/></svg>
        Send in a message
      </button>
      <form hidden>
        <input name="recipient" aria-label="Username" placeholder="@username" autocomplete="off" autocapitalize="none" required>
        <button>Send</button>
      </form>
      <button type="button" data-copy>
        <svg viewBox="0 0 24 24"><path d="M9 15l6-6M8 11l-4 4a4 4 0 0 0 6 6l4-4M16 13l4-4a4 4 0 0 0-6-6l-4 4"/></svg>
        Copy link
      </button>
      <button type="button" data-share>
        <svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8 10.5l7-4M8 13.5l7 4"/></svg>
        Share via…
      </button>
      <output role="status"></output>
      <button type="button" data-close>Cancel</button>
    </div>`;

  const find = sel => sheet.querySelector(sel);
  const status = find('output');
  const form = find('form');
  const input = find('input');
  const send = find('form button');
  const chat = find('[data-chat]');
  sheet.onclose = () => sheet.remove();
  sheet.onclick = e => { if (e.target === sheet) sheet.close(); };
  find('[data-close]').onclick = () => sheet.close();
  find('[data-copy]').onclick = () => { sheet.close(); copyPostLink(id); };
  const nativeShare = window.Capacitor?.isPluginAvailable?.('Share') && window.Capacitor.Plugins?.Share;
  const more = find('[data-share]');
  if (!nativeShare && !navigator.share) more.lastChild.textContent = 'Share via WhatsApp';
  more.onclick = async () => {
    try {
      if (nativeShare) await nativeShare.share({url, dialogTitle:'Share post'});
      else if (navigator.share) await navigator.share({url});
      else window.open('https://wa.me/?text=' + encodeURIComponent(url), '_blank', 'noopener');
      sheet.close();
    } catch (err) {
      if (err.name !== 'AbortError' && !/cancel/i.test(err.message)) status.textContent = 'Sharing failed. Try Copy link.';
    }
  };
  chat.onclick = () => {
    form.hidden = !form.hidden;
    chat.setAttribute('aria-expanded', String(!form.hidden));
    status.textContent = '';
    if (!form.hidden) input.focus();
  };
  form.onsubmit = async event => {
    event.preventDefault();
    if (send.disabled) return;
    const username = input.value.trim().replace(/^@/, '');
    if (!/^[\w.]+$/.test(username) || /^\.+$/.test(username)) {
      status.textContent = 'Enter a valid username.';
      return;
    }
    send.disabled = input.disabled = true;
    try {
      status.textContent = 'Finding account…';
      const user = await apiRequest('/users/' + encodeURIComponent(username));
      if (!user.id || user.username?.toLowerCase() !== username.toLowerCase()) throw Error('Account not found.');
      status.textContent = '';
      if (!sheet.open || !confirm('Send this post to @' + user.username + '?')) return;
      status.textContent = 'Sending…';
      await apiRequest('/messages', {method:'POST', body:JSON.stringify({recipientId:user.id,content:url})});
      sheet.close();
      showToast('Sent to @' + user.username);
    } catch (err) {
      status.textContent = err.message || 'Could not send this post.';
    } finally {
      send.disabled = input.disabled = false;
    }
  };
  document.body.append(sheet);
  sheet.showModal();
}
