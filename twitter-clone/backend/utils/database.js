const mongoose = require('mongoose');

/**
 * Connect to MongoDB Atlas.
 * Reads MONGODB_URI from process.env (loaded by dotenv in server.js).
 * Returns a promise that resolves when connected or rejects on failure.
 */
async function connectDB() {
  const uri = process.env.MONGODB_URI?.trim();

  if (!uri) {
    console.error('❌ MongoDB connection failed: MONGODB_URI is not configured.');
    throw new Error(
      'MONGODB_URI is not defined. Please set it in backend/.env'
    );
  }

  if (!/^mongodb(?:\+srv)?:\/\//i.test(uri)) {
    console.error('❌ MongoDB connection failed: Invalid connection string scheme.');
    throw new Error('MONGODB_URI must use the mongodb:// or mongodb+srv:// scheme');
  }

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 15000,
      connectTimeoutMS: 10000,
    });
    console.log('✅ Connected to MongoDB Atlas');
  } catch (error) {
    const name = typeof error.name === 'string' ? error.name : 'Error';
    const code = typeof error.code === 'string' || typeof error.code === 'number'
      ? error.code
      : undefined;

    if (name === 'MongoServerSelectionError' || name === 'MongooseServerSelectionError') {
      console.error('❌ MongoDB connection failed: Could not reach the database server.');
      console.error('   Check your network, Atlas IP whitelist (0.0.0.0/0), and cluster status.');
    } else if (name === 'MongoParseError') {
      console.error('❌ MongoDB connection failed: Invalid connection string format.');
      console.error('   Check the URI scheme and percent-encode special characters in credentials.');
    } else if (error.message && /authentication failed/i.test(error.message)) {
      console.error('❌ MongoDB connection failed: Authentication error.');
      console.error('   Check your database username and password in the connection string.');
    } else {
      console.error('❌ MongoDB connection failed.', { name, code });
    }
    throw error;
  }
}

module.exports = connectDB;
