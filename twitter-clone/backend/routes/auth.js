const express  = require('express');
const bcrypt   = require('bcryptjs');
const jwt      = require('jsonwebtoken');
const User     = require('../models/User');
const { SECRET, authMiddleware } = require('../middleware/auth');

const router = express.Router();

function normalizeUsername(value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase();
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function safeErrorMessage(error, sensitiveValues = []) {
  let message = error && error.message ? String(error.message) : 'Unknown error';
  const secrets = [...sensitiveValues, process.env.JWT_SECRET]
    .filter((value) => typeof value === 'string' && value.length > 0)
    .sort((a, b) => b.length - a.length);

  for (const secret of secrets) {
    message = message.split(secret).join('[REDACTED]');
  }

  return message
    .replace(/mongodb(?:\+srv)?:\/\/[^\s"'<>]+/gi, '[REDACTED_MONGODB_URI]')
    .replace(/([?&](?:password|passwd|pwd)=)[^&\s]+/gi, '$1[REDACTED]');
}

function sendAuthError(res, operation, error, sensitiveValues = []) {
  console.error(`[auth:${operation}]`, {
    name: error.name || 'Error',
    code: error.code,
    message: safeErrorMessage(error, sensitiveValues),
  });
  const databaseUnavailable = [
    'MongoServerSelectionError',
    'MongooseServerSelectionError',
    'MongoNetworkError',
    'MongoNetworkTimeoutError',
  ].includes(error.name) ||
    ['ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNRESET'].includes(error.code) ||
    (error.name === 'MongooseError' && /buffering timed out|server selection|network/i.test(error.message || ''));
  const message = operation === 'register'
    ? 'Unable to create your account right now. Please try again later.'
    : 'Authentication request failed';
  const unavailableMessage = operation === 'register'
    ? message
    : 'Sign-in is temporarily unavailable. Please try again shortly.';
  return res.status(databaseUnavailable ? 503 : 500).json({
    error: databaseUnavailable ? unavailableMessage : message,
  });
}

// POST /api/auth/register
router.post('/register', async (req, res) => {
  const { username, password, name, email } = req.body;

  try {
    if (typeof username !== 'string' || typeof password !== 'string' || typeof name !== 'string' ||
        !username.trim() || !password || !name.trim()) {
      return res.status(400).json({ error: 'username, password, and name are required' });
    }

    if (!/^@?[a-zA-Z0-9_.]{2,30}$/.test(username.trim())) {
      return res.status(400).json({ error: 'Username must be 2–30 characters using letters, numbers, underscores, dots, or @' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    if (typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email.trim())) {
      return res.status(400).json({ error: 'A valid email is required' });
    }

    const normalizedUsername = normalizeUsername(username);

    // Check duplicate username (case-insensitive)
    const existing = await User.findOne({
      $or: [
        { username: { $regex: new RegExp(`^${escapeRegex(normalizedUsername)}$`, 'i') } },
        { email: email.trim().toLowerCase() },
      ],
    }).lean();

    if (existing) {
      const field = normalizeUsername(existing.username) === normalizedUsername ? 'username' : 'email';
      return res.status(409).json({ error: field === 'username' ? 'Username already taken' : 'Email already registered' });
    }

    const hashedPassword = bcrypt.hashSync(password, 10);
    const id = Date.now().toString();

    const newUser = new User({
      _id: id,
      username: username.trim().replace(/^@/, ''),
      name: name.trim(),
      email: email.trim().toLowerCase(),
      password: hashedPassword,
      bio: '',
      followers: [],
      following: [],
      bookmarks: [],
      createdAt: new Date(),
    });

    await newUser.save();

    const token = jwt.sign({ id, username: newUser.username }, SECRET, { expiresIn: '7d' });

    res.status(201).json({
      token,
      user: { id, username: newUser.username, name: newUser.name, email: newUser.email, bio: newUser.bio, avatarUrl: newUser.avatarUrl || '' },
    });
  } catch (error) {
    if (error.code === 11000) {
      const field = error.keyPattern && error.keyPattern.email
        ? 'email'
        : error.keyPattern && error.keyPattern.username
          ? 'username'
          : null;
      console.warn('[auth:register] duplicate key rejected', { field });
      return res.status(409).json({
        error: field === 'email'
          ? 'Email already registered'
          : field === 'username'
            ? 'Username already taken'
            : 'An account with those details already exists',
      });
    }

    if (error.name === 'ValidationError') {
      const fields = Object.keys(error.errors || {});
      console.warn('[auth:register] schema validation failed', { fields });
      return res.status(400).json({
        error: 'Registration data did not pass validation',
        details: fields.join(', '),
      });
    }

    sendAuthError(res, 'register', error, [username, email, name, password]);
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { username, email, password } = req.body || {};
  const rawIdentifier = typeof username === 'string' && username.trim() ? username : email;
  const identifier = typeof rawIdentifier === 'string' ? rawIdentifier.trim().toLowerCase() : '';
  const normalizedUsername = normalizeUsername(identifier);

  try {
    if (!identifier || typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Username/email and password are required' });
    }

    const user = await User.findOne({
      $or: [
        { username: { $regex: new RegExp(`^${escapeRegex(normalizedUsername)}$`, 'i') } },
        { email: identifier },
      ],
    }).lean();

    if (!user || !await bcrypt.compare(password, user.password)) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    const token = jwt.sign({ id: String(user._id), username: user.username }, SECRET, { expiresIn: '7d' });

    res.json({
      token,
      user: {
        id: String(user._id),
        username: user.username,
        name: user.name,
        email: user.email || '',
        bio: user.bio || '',
        avatarUrl: user.avatarUrl || '',
      },
    });
  } catch (error) {
    sendAuthError(res, 'login', error, [identifier, password]);
  }
});

// POST /api/auth/forgot-password
router.post(['/change-password', '/forgot-password'], async (req, res) => {
  const { username, email, currentPassword, newPassword } = req.body || {};
  const input = username || email;
  const identifier = typeof input === 'string' ? input.trim().toLowerCase() : '';
  const normalizedUsername = normalizeUsername(identifier);

  try {
    if (!identifier) return res.status(400).json({ error: 'Username or email is required' });
    if (typeof currentPassword !== 'string' || !currentPassword) {
      return res.status(400).json({ error: 'Current password is required' });
    }
    if (typeof newPassword !== 'string' || newPassword.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const user = await User.findOne({
      $or: [
        { username: { $regex: new RegExp(`^${escapeRegex(normalizedUsername)}$`, 'i') } },
        { email: identifier },
      ],
    });

    if (!user || !await bcrypt.compare(currentPassword, user.password)) {
      return res.status(401).json({ error: 'Incorrect username, email, or current password' });
    }
    const updated = await User.updateOne(
      { _id: user._id, password: user.password },
      { $set: { password: await bcrypt.hash(newPassword, 10) } },
    );
    if (!updated.matchedCount) {
      return res.status(409).json({ error: 'Password changed during this request. Please try again.' });
    }

    res.json({ success: true, message: 'Password changed successfully. You can now sign in with your new password.' });
  } catch (error) {
    sendAuthError(res, 'forgot-password', error, [identifier, currentPassword, newPassword]);
  }
});

// GET /api/auth/me
router.get('/me', authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).lean();
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({
      id: String(user._id),
      username: user.username,
      name: user.name,
      email: user.email || '',
      bio: user.bio || '',
      avatarUrl: user.avatarUrl || '',
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

module.exports = router;
