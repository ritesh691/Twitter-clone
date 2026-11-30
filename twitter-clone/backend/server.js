require('dotenv').config({ path: require('path').join(__dirname, '.env') });

const express = require('express');
const cors = require('cors');
const path = require('path');
const connectDB = require('./utils/database');

const authRoutes = require('./routes/auth');
const tweetRoutes = require('./routes/tweets');
const userRoutes = require('./routes/users');
const messageRoutes = require('./routes/messages');
const uploadRoutes = require('./routes/upload');
const listRoutes = require('./routes/lists');
const communityRoutes = require('./routes/communities');
const callRoutes = require('./routes/calls');
const historyRoutes = require('./routes/history');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ limit: '100mb', extended: true }));

// Serve the frontend as static files
app.use(express.static(path.join(__dirname, '../frontend')));

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/tweets', tweetRoutes);
app.use('/api/users', userRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/lists', listRoutes);
app.use('/api/communities', communityRoutes);
app.use('/api/calls', callRoutes);
app.use('/api/history', historyRoutes);

// Any other GET request falls back to the frontend's index.html
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

function startServer(port) {
  const server = app.listen(port, () => {
    console.log(`✅ Server running at http://localhost:${port}`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.warn(`⚠️ Port ${port} is in use, trying port ${port + 1}...`);
      startServer(port + 1);
    } else {
      console.error('Server error:', err);
    }
  });
}

// Connect to MongoDB Atlas, then start the Express server
connectDB()
  .then(() => {
    startServer(Number(PORT));
  })
  .catch((error) => {
    console.error('❌ Failed to start: MongoDB connection required.');
    console.error('   Fix the issue above and restart the server.');
    process.exit(1);
  });
