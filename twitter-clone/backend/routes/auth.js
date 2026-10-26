const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { readDB, writeDB } = require('../utils/db');
const { SECRET, authMiddleware } = require('../middleware/auth');

const router = express.Router();

function normalizeUsername(value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase();
}

function sendAuthError(res, operation, error, context = {}) {
  console.error(`[auth:${operation}]`, { ...context, error: error.stack || error.message });
  const response = { error: 'Authentication request failed' };
  if (process.env.NODE_ENV !== 'production') {
    response.details = error.message;
  }
  return res.status(500).json(response);
}

// POST /api/auth/register
router.post('/register', (req, res) => {
  const { username, password, name, email } = req.body;

  console.log('[auth:register] request', {
    username,
    email,
    hasPassword: Boolean(password),
    passwordLength: typeof password === 'string' ? password.length : 0,
  });

  try {
    if (typeof username !== 'string' || typeof password !== 'string' || typeof name !== 'string' || !username.trim() || !password || !name.trim()) {
      console.warn('[auth:register] rejected: missing required field');
      return res.status(400).json({ error: 'username, password, and name are required' });
    }

    if (!/^@?[a-zA-Z0-9_.]{2,30}$/.test(username.trim())) {
      console.warn('[auth:register] rejected: invalid username format', { username });
      return res.status(400).json({ error: 'Username must be 2–30 characters using letters, numbers, underscores, dots, or @' });
    }

    if (password.length < 6) {
      console.warn('[auth:register] rejected: password too short');
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    if (typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email.trim())) {
      console.warn('[auth:register] rejected: invalid email', { email });
      return res.status(400).json({ error: 'A valid email is required' });
    }

    const db = readDB();
    const normalizedUsername = normalizeUsername(username);
    const exists = db.users.find(
      (u) => normalizeUsername(u.username) === normalizedUsername
    );

    if (exists) {
      console.warn('[auth:register] rejected: duplicate username', { username });
      return res.status(409).json({ error: 'Username already taken' });
    }

    if (db.users.some((u) => u.email && u.email.toLowerCase() === email.trim().toLowerCase())) {
      console.warn('[auth:register] rejected: duplicate email', { email });
      return res.status(409).json({ error: 'Email already registered' });
    }

    const hashedPassword = bcrypt.hashSync(password, 10);
    const newUser = {
      id: Date.now().toString(),
      username: username.trim().replace(/^@/, ''),
      name: name.trim(),
      email: email.trim().toLowerCase(),
      password: hashedPassword,
      bio: '',
      followers: [],
      following: [],
      bookmarks: [],
      createdAt: new Date().toISOString(),
    };

    db.users.push(newUser);
    writeDB(db);

    const token = jwt.sign({ id: newUser.id, username: newUser.username }, SECRET, {
      expiresIn: '7d',
    });

    res.status(201).json({
      token,
      user: { id: newUser.id, username: newUser.username, name: newUser.name, email: newUser.email, bio: newUser.bio },
    });
  } catch (error) {
    sendAuthError(res, 'register', error, { username, email });
  }
});

// POST /api/auth/login
router.post('/login', (req, res) => {
  const { username, email, password } = req.body;
  const identifier = (username || email || '').trim().toLowerCase();
  const normalizedUsername = normalizeUsername(identifier);

  try {
    if (!identifier || !password) {
      console.warn('[auth:login] rejected: missing identifier or password');
      return res.status(400).json({ error: 'Username/email and password are required' });
    }

    const db = readDB();
    const user = db.users.find(
      (u) => normalizeUsername(u.username) === normalizedUsername || (u.email && u.email.toLowerCase() === identifier)
    );

    if (!user || !bcrypt.compareSync(password, user.password)) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    const token = jwt.sign({ id: user.id, username: user.username }, SECRET, {
      expiresIn: '7d',
    });

    res.json({
      token,
      user: { id: user.id, username: user.username, name: user.name, email: user.email || '', bio: user.bio },
    });
  } catch (error) {
    sendAuthError(res, 'login', error, { identifier });
  }
});

// POST /api/auth/forgot-password
router.post('/forgot-password', (req, res) => {
  const { username, email, newPassword } = req.body;
  const identifier = (username || email || '').trim().toLowerCase();
  const normalizedUsername = normalizeUsername(identifier);

  try {
    if (!identifier) {
      return res.status(400).json({ error: 'Username or email is required' });
    }

    if (typeof newPassword !== 'string' || newPassword.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const db = readDB();
    const user = db.users.find(
      (u) => normalizeUsername(u.username) === normalizedUsername || (u.email && u.email.toLowerCase() === identifier)
    );

    if (!user) {
      return res.status(404).json({ error: 'No account found with that username or email' });
    }

    user.password = bcrypt.hashSync(newPassword, 10);
    writeDB(db);

    res.json({
      success: true,
      message: 'Password reset successfully. You can now sign in with your new password.',
    });
  } catch (error) {
    sendAuthError(res, 'forgot-password', error, { identifier });
  }
});

router.get('/me', authMiddleware, (req, res) => {
  const db = readDB();
  const user = db.users.find((item) => item.id === req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json({
    id: user.id,
    username: user.username,
    name: user.name,
    email: user.email || '',
    bio: user.bio || '',
  });
});

module.exports = router;
