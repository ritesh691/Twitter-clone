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
const PORT      = process.env.PORT || 3000;
const NODE_ENV  = process.env.NODE_ENV || 'development';
const IS_PROD   = NODE_ENV === 'production';

const ALLOWED_FRONTEND_ORIGINS = new Set([
  'http://localhost:3000',
  'https://twitter-clone-weld-beta.vercel.app',
]);

const configuredFrontendUrl = process.env.FRONTEND_URL;
if (configuredFrontendUrl && !ALLOWED_FRONTEND_ORIGINS.has(configuredFrontendUrl)) {
  console.warn('[cors] FRONTEND_URL is outside the allowlist and will not be used', {
    configuredOrigin: configuredFrontendUrl,
  });
}

// ── CORS ─────────────────────────────────────────────────────────────────────
const corsOptions = {
  origin: (origin, callback) => {
    if (origin && ALLOWED_FRONTEND_ORIGINS.has(origin)) return callback(null, true);
    if (origin) console.warn('[cors] origin rejected', { origin });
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

// Health-check endpoint (Render & monitoring services use this)
app.get('/health', (_req, res) => res.json({ status: 'ok', env: NODE_ENV }));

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
      // Only retry in development; in production a port conflict is a real error
      if (!IS_PROD) {
        console.warn(`⚠️  Port ${port} is in use, trying port ${port + 1}...`);
        startServer(port + 1);
      } else {
        console.error(`❌ Port ${port} is already in use. Check your Render configuration.`);
        process.exit(1);
      }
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
connectDB()
  .then(() => startServer(Number(PORT)))
  .catch(() => {
    console.error('❌ Failed to start: MongoDB connection required.');
    console.error('   Fix the issue above and restart the server.');
    process.exit(1);
  });
