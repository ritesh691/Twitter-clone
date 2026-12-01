/**
 * backend/utils/cloudinary.js
 *
 * Configures and exports the Cloudinary v2 SDK instance.
 * Credentials are read exclusively from environment variables — never hardcoded.
 *
 * Required env vars (set in backend/.env or Render dashboard):
 *   CLOUDINARY_CLOUD_NAME
 *   CLOUDINARY_API_KEY
 *   CLOUDINARY_API_SECRET
 */

const { v2: cloudinary } = require('cloudinary');

const CLOUD_NAME  = process.env.CLOUDINARY_CLOUD_NAME;
const API_KEY     = process.env.CLOUDINARY_API_KEY;
const API_SECRET  = process.env.CLOUDINARY_API_SECRET;

// Guard: fail loudly at startup if any credential is missing
if (!CLOUD_NAME || !API_KEY || !API_SECRET) {
  // Only hard-fail in production. In development without Cloudinary configured,
  // the upload route will return a 503 instead of crashing the whole server.
  if (process.env.NODE_ENV === 'production') {
    console.error(
      '❌ FATAL: Cloudinary credentials missing in production.\n' +
      '   Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET in environment variables.'
    );
    process.exit(1);
  } else {
    console.warn(
      '⚠️  Cloudinary credentials not set. Upload route will return 503 until configured.\n' +
      '   Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET in backend/.env'
    );
  }
}

cloudinary.config({
  cloud_name: CLOUD_NAME,
  api_key:    API_KEY,
  api_secret: API_SECRET,
  secure:     true,   // always return https:// URLs
});

/** Returns true if Cloudinary is configured (all 3 credentials present). */
function isConfigured() {
  return Boolean(CLOUD_NAME && API_KEY && API_SECRET);
}

module.exports = { cloudinary, isConfigured };
