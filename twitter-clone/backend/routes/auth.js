const express  = require('express');
const bcrypt   = require('bcryptjs');
const jwt      = require('jsonwebtoken');
const User     = require('../models/User');
const { SECRET, authMiddleware } = require('../middleware/auth');

const router = express.Router();

function normalizeUsername(value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase();
}

function sendAuthError(res, operation, error, context = {}) {
  console.error(`[auth:${operation}]`, { ...context, error: error.stack || error.message });
  const response = { error: 'Authentication request failed' };
  if (process.env.NODE_ENV !== 'production') response.details = error.message;
  return res.status(500).json(response);
}

// POST /api/auth/register
router.post('/register', async (req, res) => {
  const { username, password, name, email } = req.body;

  console.log('[auth:register] request', { username, email, hasPassword: Boolean(password) });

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
        { username: { $regex: new RegExp(`^${normalizedUsername}$`, 'i') } },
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
      user: { id, username: newUser.username, name: newUser.name, email: newUser.email, bio: newUser.bio },
    });
  } catch (error) {
    sendAuthError(res, 'register', error, { username, email });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { username, email, password } = req.body;
  const identifier = (username || email || '').trim().toLowerCase();
  const normalizedUsername = normalizeUsername(identifier);

  try {
    if (!identifier || !password) {
      return res.status(400).json({ error: 'Username/email and password are required' });
    }

    const user = await User.findOne({
      $or: [
        { username: { $regex: new RegExp(`^${normalizedUsername}$`, 'i') } },
        { email: identifier },
      ],
    }).lean();

    if (!user || !bcrypt.compareSync(password, user.password)) {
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
      },
    });
  } catch (error) {
    sendAuthError(res, 'login', error, { identifier });
  }
});

// POST /api/auth/forgot-password
router.post('/forgot-password', async (req, res) => {
  const { username, email, newPassword } = req.body;
  const identifier = (username || email || '').trim().toLowerCase();
  const normalizedUsername = normalizeUsername(identifier);

  try {
    if (!identifier) return res.status(400).json({ error: 'Username or email is required' });
    if (typeof newPassword !== 'string' || newPassword.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const user = await User.findOne({
      $or: [
        { username: { $regex: new RegExp(`^${normalizedUsername}$`, 'i') } },
        { email: identifier },
      ],
    });

    if (!user) return res.status(404).json({ error: 'No account found with that username or email' });

    user.password = bcrypt.hashSync(newPassword, 10);
    await user.save();

    res.json({ success: true, message: 'Password reset successfully. You can now sign in with your new password.' });
  } catch (error) {
    sendAuthError(res, 'forgot-password', error, { identifier });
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
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

module.exports = router;
