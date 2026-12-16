require('dotenv').config({ path: require('path').join(__dirname, '.env') });

const express = require('express');
const cors    = require('cors');
const path    = require('path');
const connectDB = require('./utils/database');

// ── Route imports ─────────────────────────────────────────────────────────────
const authRoutes      = require('./routes/auth');
const tweetRoutes     = require('./routes/tweets');
const userRoutes      = require('./routes/users');
const messageRoutes   = require('./routes/messages');
const uploadRoutes    = require('./routes/upload');
const listRoutes      = require('./routes/lists');
const communityRoutes = require('./routes/communities');
const callRoutes      = require('./routes/calls');
const historyRoutes   = require('./routes/history');

// ── Environment & early validation ────────────────────────────────────────────
const NODE_ENV  = process.env.NODE_ENV || 'development';
const IS_PROD   = NODE_ENV === 'production';
const PORT      = process.env.PORT || 3000;
const FRONTEND_URL = process.env.FRONTEND_URL;

const ALLOWED_FRONTEND_ORIGINS = new Set([
  'http://localhost:3000',
  'http://localhost:5500',
  'http://127.0.0.1:5500',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'https://localhost',
  'https://twitter-clone-weld-beta.vercel.app',
]);

if (FRONTEND_URL) {
  try {
    const frontendOrigin = new URL(FRONTEND_URL);
    if (!['http:', 'https:'].includes(frontendOrigin.protocol)) {
      throw new Error('Unsupported frontend URL protocol');
    }
    ALLOWED_FRONTEND_ORIGINS.add(frontendOrigin.origin);
  } catch {
    console.warn('[cors] FRONTEND_URL is invalid and will be ignored');
  }
}

// ── CORS ─────────────────────────────────────────────────────────────────────
const corsOptions = {
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (ALLOWED_FRONTEND_ORIGINS.has(origin)) return callback(null, true);
    return callback(null, false);
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
};

// ── Express app ───────────────────────────────────────────────────────────────
const app = express();

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));          // preflight for all routes

app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ limit: '100mb', extended: true }));

// Serve the frontend as static files
// In production (Vercel hosts frontend separately) this still works for
// self-hosted / Render-only deployment.
app.use(express.static(path.join(__dirname, '../frontend')));

// ── API routes ────────────────────────────────────────────────────────────────
app.use('/api/auth',        authRoutes);
app.use('/api/tweets',      tweetRoutes);
app.use('/api/users',       userRoutes);
app.use('/api/messages',    messageRoutes);
app.use('/api/upload',      uploadRoutes);
app.use('/api/lists',       listRoutes);
app.use('/api/communities', communityRoutes);
app.use('/api/calls',       callRoutes);
app.use('/api/history',     historyRoutes);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// Health-check endpoint (Render & monitoring services use this)
app.get('/health', (_req, res) => res.json({ status: 'ok', env: NODE_ENV }));

app.get('/post/:id', (_req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/post.html'));
});

// SPA fallback — serve index.html for any unmatched GET
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

// ── Server startup ────────────────────────────────────────────────────────────
function startServer(port) {
  // Bind to 0.0.0.0 so Render (and other PaaS) can route traffic in
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`✅ Server running at http://0.0.0.0:${port}  (env: ${NODE_ENV})`);
    if (IS_PROD) console.log(`   CORS allowed origins: ${Array.from(ALLOWED_FRONTEND_ORIGINS).join(', ')}`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`❌ Port ${port} is already in use. Stop the process using port ${port}, then restart this server.`);
      process.exit(1);
    } else {
      console.error('Server error:', err.message);
      process.exit(1);
    }
  });

  // Graceful shutdown
  process.on('SIGTERM', () => {
    console.log('SIGTERM received — closing server gracefully...');
    server.close(() => process.exit(0));
  });
  process.on('SIGINT', () => {
    console.log('SIGINT received — closing server gracefully...');
    server.close(() => process.exit(0));
  });
}

// Connect to MongoDB Atlas, then start the Express server
if (require.main === module) {
  connectDB()
    .then(() => startServer(Number(PORT)))
    .catch(() => {
      console.error('❌ Failed to start: MongoDB connection required.');
      console.error('   Fix the issue above and restart the server.');
      process.exit(1);
    });
}

module.exports = app;
