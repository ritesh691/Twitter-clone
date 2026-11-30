const dns = require('dns');
dns.setServers(['8.8.8.8', '8.8.4.4']);

const mongoose = require('mongoose');

/**
 * Connect to MongoDB Atlas.
 * Reads MONGODB_URI from process.env (loaded by dotenv in server.js).
 * Returns a promise that resolves when connected or rejects on failure.
 */
async function connectDB() {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    throw new Error(
      'MONGODB_URI is not defined. Please set it in backend/.env'
    );
  }

  try {
    await mongoose.connect(uri);
    console.log('✅ Connected to MongoDB Atlas');
  } catch (error) {
    // Log the error category without exposing the full URI or credentials
    if (error.name === 'MongoServerSelectionError') {
      console.error('❌ MongoDB connection failed: Could not reach the database server.');
      console.error('   Check your network, Atlas IP whitelist (0.0.0.0/0), and cluster status.');
    } else if (error.name === 'MongoParseError') {
      console.error('❌ MongoDB connection failed: Invalid connection string format.');
      console.error('   Check your MONGODB_URI in .env — it should start with mongodb+srv://');
    } else if (error.message && error.message.includes('Authentication failed')) {
      console.error('❌ MongoDB connection failed: Authentication error.');
      console.error('   Check your database username and password in the connection string.');
    } else {
      console.error('❌ MongoDB connection failed:', error.message);
    }
    throw error;
  }
}

module.exports = connectDB;
