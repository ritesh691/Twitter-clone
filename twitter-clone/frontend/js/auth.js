function setAuthBusy(button, busy, label) {
  button.disabled = busy;
  button.textContent = busy ? 'Please wait…' : label;
}

function validateCredentials(name, username, password, isRegister) {
  if (isRegister && name.length < 2) return 'Please enter your name.';
  if (!username) return 'Please enter your username or email.';
  if (isRegister && !/^@?[a-zA-Z0-9_.]{2,30}$/.test(username)) return 'Use 2–30 letters, numbers, underscores, dots, or an optional leading @.';
  if (password.length < 6) return 'Password must be at least 6 characters.';
  return '';
}

function showLoginMessage(message) {
  const errorEl = document.getElementById('login-error');
  errorEl.textContent = message;
  errorEl.classList.toggle('success-msg', message.startsWith('Account created'));
}

let loginRequestPending = false;

document.getElementById('show-register').addEventListener('click', (event) => {
  event.preventDefault();
  document.getElementById('register-error').textContent = '';
  document.getElementById('register-success').textContent = '';
  document.getElementById('login-form').classList.add('hidden');
  document.getElementById('forgot-password-form')?.classList.add('hidden');
  document.getElementById('register-form').classList.remove('hidden');
});

document.getElementById('show-login').addEventListener('click', (event) => {
  event.preventDefault();
  document.getElementById('register-form').classList.add('hidden');
  document.getElementById('forgot-password-form')?.classList.add('hidden');
  document.getElementById('login-form').classList.remove('hidden');
});

document.getElementById('show-forgot-password')?.addEventListener('click', (event) => {
  event.preventDefault();
  document.getElementById('login-form').classList.add('hidden');
  document.getElementById('register-form').classList.add('hidden');
  document.getElementById('forgot-password-form').classList.remove('hidden');
  document.getElementById('forgot-error').textContent = '';
  document.getElementById('forgot-success').textContent = '';
  const currentLogin = document.getElementById('login-username').value.trim();
  if (currentLogin) {
    document.getElementById('forgot-username').value = currentLogin;
  }
});

document.getElementById('show-login-from-forgot')?.addEventListener('click', (event) => {
  event.preventDefault();
  document.getElementById('forgot-password-form').classList.add('hidden');
  document.getElementById('register-form').classList.add('hidden');
  document.getElementById('login-form').classList.remove('hidden');
});

document.getElementById('forgot-password-form')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const username = document.getElementById('forgot-username').value.trim();
  const currentField = document.getElementById('change-current-password');
  const newPassword = document.getElementById('forgot-new-password').value;
  const confirmPassword = document.getElementById('forgot-confirm-password').value;
  const errorEl = document.getElementById('forgot-error');
  const successEl = document.getElementById('forgot-success');
  const button = document.getElementById('forgot-btn');

  errorEl.textContent = '';
  successEl.textContent = '';

  if (!username) {
    errorEl.textContent = 'Please enter your username or email.';
    return;
  }
  if (!currentField.value) {
    errorEl.textContent = 'Enter your current password.';
    return;
  }
  if (!newPassword || newPassword.length < 6) {
    errorEl.textContent = 'Password must be at least 6 characters.';
    return;
  }
  if (newPassword !== confirmPassword) {
    errorEl.textContent = 'Passwords do not match.';
    return;
  }

  setAuthBusy(button, true, 'Change password');
  try {
    const data = await apiRequest('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ username, currentPassword: currentField.value, newPassword }),
    });

    currentField.value = '';
    successEl.textContent = data.message || 'Password changed successfully.';
    document.getElementById('forgot-new-password').value = '';
    document.getElementById('forgot-confirm-password').value = '';

    window.setTimeout(() => {
      document.getElementById('forgot-password-form').classList.add('hidden');
      document.getElementById('login-form').classList.remove('hidden');
      document.getElementById('login-username').value = username;
      document.getElementById('login-password').value = '';
      showLoginMessage('Password changed successfully. Sign in with your new password.');
    }, 1400);
  } catch (error) {
    errorEl.textContent = error.message;
  } finally {
    setAuthBusy(button, false, 'Change password');
  }
});

document.getElementById('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (loginRequestPending) return;
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value;
  const errorEl = document.getElementById('login-error');
  const button = document.getElementById('login-btn');
  errorEl.classList.remove('success-msg');
  errorEl.textContent = validateCredentials('', username, password, false);
  if (errorEl.textContent) return;
  loginRequestPending = true;
  setAuthBusy(button, true, 'Sign in');
  let controller;
  let slow;
  let timeout;
  let requestTimedOut = false;
  try {
    controller = new AbortController();
    slow = setTimeout(() => { button.textContent = 'Connecting to server…'; }, 5000);
    timeout = setTimeout(() => {
      requestTimedOut = true;
      controller.abort();
    }, 60000);
    const data = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, email: username, password }),
      signal: controller.signal,
    });
    if (requestTimedOut) throw new Error('Request timed out.');
    if (!data?.token || !data.user?.username) throw new Error('The server returned an incomplete sign-in response.');
    setToken(data.token);
    setCurrentUser(data.user);
    enterApp();
  } catch (error) {
    errorEl.textContent = requestTimedOut
      ? 'The server took too long to respond. Check your connection and tap Sign in to retry.'
      : error.message;
  } finally {
    if (slow) clearTimeout(slow);
    if (timeout) clearTimeout(timeout);
    loginRequestPending = false;
    setAuthBusy(button, false, 'Sign in');
  }
});

document.getElementById('register-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const name = document.getElementById('register-name').value.trim();
  const username = document.getElementById('register-username').value.trim();
  const email = document.getElementById('register-email').value.trim();
  const password = document.getElementById('register-password').value;
  const confirmPassword = document.getElementById('register-confirm-password').value;
  const errorEl = document.getElementById('register-error');
  const successEl = document.getElementById('register-success');
  const button = document.getElementById('register-btn');
  successEl.textContent = '';
  errorEl.textContent = validateCredentials(name, username, password, true);
  if (!errorEl.textContent && !/^\S+@\S+\.\S+$/.test(email)) errorEl.textContent = 'Please enter a valid email address.';
  if (!errorEl.textContent && password !== confirmPassword) errorEl.textContent = 'Passwords do not match.';
  if (errorEl.textContent) return;
  setAuthBusy(button, true, 'Create account');
  try {
    const data = await apiRequest('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, username, email, password }),
    });
    if (!data.token || !data.user) {
      throw new Error('Your account was created, but sign-in could not be completed. Please sign in.');
    }
    setToken(data.token);
    setCurrentUser(data.user);
    enterApp();
  } catch (error) {
    errorEl.textContent = error.message;
  } finally {
    setAuthBusy(button, false, 'Create account');
  }
});

const accountMenu = document.getElementById('account-menu-modal');
document.getElementById('logout-btn').addEventListener('click', () => {
  const user = getCurrentUser();
  document.getElementById('account-menu-user').textContent = user ? `Signed in as @${user.username.replace(/^@/, '')}` : '';
  accountMenu.classList.remove('hidden');
});
document.getElementById('close-account-menu-btn').addEventListener('click', () => accountMenu.classList.add('hidden'));
document.getElementById('cancel-account-menu-btn').addEventListener('click', () => accountMenu.classList.add('hidden'));
accountMenu.addEventListener('click', (event) => {
  if (event.target === accountMenu) accountMenu.classList.add('hidden');
});
document.getElementById('account-menu-logout-btn').addEventListener('click', () => {
  if (!window.confirm('Are you sure you want to log out?')) return;
  clearToken();
  location.reload();
});

// The desktop account chip is hidden on phone-sized screens. Keep sign-out
// available from the mobile More screen as well.
document.getElementById('more-logout-btn')?.addEventListener('click', () => {
  if (!window.confirm('Are you sure you want to log out?')) return;
  clearToken();
  location.reload();
});
