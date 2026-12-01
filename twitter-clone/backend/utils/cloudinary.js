/**
 * backend/utils/cloudinary.js
 *
 * Configures and exports the Cloudinary v2 SDK instance.
 * Credentials are read exclusively from environment variables — never hardcoded.
 *
 * Optional env vars (set all three in backend/.env or the Render dashboard to enable uploads):
 *   CLOUDINARY_CLOUD_NAME
 *   CLOUDINARY_API_KEY
 *   CLOUDINARY_API_SECRET
 */

const { v2: cloudinary } = require('cloudinary');

const CLOUD_NAME  = process.env.CLOUDINARY_CLOUD_NAME;
const API_KEY     = process.env.CLOUDINARY_API_KEY;
const API_SECRET  = process.env.CLOUDINARY_API_SECRET;

/** Returns true if Cloudinary is configured (all 3 credentials present). */
function isConfigured() {
  return Boolean(CLOUD_NAME && API_KEY && API_SECRET);
}

if (!CLOUD_NAME || !API_KEY || !API_SECRET) {
  console.warn(
    '⚠️  Cloudinary credentials are not configured. Image uploads will return HTTP 503 until configured.'
  );
}

if (isConfigured()) {
  cloudinary.config({
    cloud_name: CLOUD_NAME,
    api_key:    API_KEY,
    api_secret: API_SECRET,
    secure:     true,   // always return https:// URLs
  });
}

module.exports = { cloudinary, isConfigured };
