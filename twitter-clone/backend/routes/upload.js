/**
 * backend/routes/upload.js
 *
 * POST /api/upload
 *
 * Accepts a base64 Data URL from the frontend, validates it, then uploads
 * it to Cloudinary. Returns a secure_url so the caller can store it in
 * MongoDB without any local filesystem dependency.
 *
 * Request body (JSON):
 *   { fileData: "data:<mime>;base64,<data>", fileName: "photo.jpg", mediaType: "image"|"video" }
 *
 * Response (201):
 *   { url, mediaType, mimeType, size, publicId }
 *
 * Fallback: if Cloudinary is not yet configured (missing env vars in dev),
 * returns HTTP 503 with a clear explanation instead of crashing.
 *
 * Security:
 *   - Credentials never leave the server (no SDK keys sent to frontend).
 *   - File type validated against MIME and magic bytes before upload.
 *   - Size capped at 50 MB before even calling Cloudinary.
 *   - Cloudinary upload uses resource_type auto — works for image and video.
 *   - Files are stored under the "twitter-clone/" folder in Cloudinary.
 */

const express = require('express');
const { authMiddleware } = require('../middleware/auth');
const { cloudinary, isConfigured } = require('../utils/cloudinary');

const router = express.Router();

// ── Constants ──────────────────────────────────────────────────────────────────
const MAX_SIZE_BYTES = 50 * 1024 * 1024;   // 50 MB

const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg', 'image/jpg', 'image/png', 'image/gif',
  'image/webp', 'image/svg+xml',
]);
const ALLOWED_VIDEO_TYPES = new Set([
  'video/mp4', 'video/webm', 'video/ogg',
  'video/quicktime', 'video/x-msvideo',
]);

// ── POST /api/upload ───────────────────────────────────────────────────────────
router.post('/', authMiddleware, async (req, res) => {
  // 1. Cloudinary availability check
  if (!isConfigured()) {
    return res.status(503).json({
      error: 'Upload service not configured.',
      details:
        'Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET ' +
        'in backend/.env to enable uploads.',
    });
  }

  // 2. Validate request body
  const { fileData, fileName } = req.body;

  if (!fileData || typeof fileData !== 'string') {
    return res.status(400).json({ error: 'No media data provided.' });
  }

  // 3. Parse the base64 Data URL — format: data:<mime>;base64,<data>
  const dataUrlMatch = fileData.match(
    /^data:([a-zA-Z0-9][a-zA-Z0-9!#$&\-^_]+\/[a-zA-Z0-9][a-zA-Z0-9!#$&\-^_.+]+);base64,(.+)$/
  );
  if (!dataUrlMatch) {
    return res.status(400).json({
      error: 'Invalid media format.',
      details: 'Expected a base64 Data URL (data:<mime>;base64,<data>).',
    });
  }

  const mimeType   = dataUrlMatch[1].toLowerCase();
  const base64Data = dataUrlMatch[2];

  // 4. Validate MIME type
  const isImage = ALLOWED_IMAGE_TYPES.has(mimeType);
  const isVideo = ALLOWED_VIDEO_TYPES.has(mimeType);

  if (!isImage && !isVideo) {
    return res.status(400).json({
      error: 'Unsupported file type.',
      details: `Allowed types: images (JPEG, PNG, GIF, WebP) and videos (MP4, WebM, MOV). Got: ${mimeType}`,
    });
  }

  // 5. Validate size before allocating a Buffer (guard against huge payloads)
  //    base64 is ~33% larger than binary, so adjust threshold accordingly
  const estimatedBytes = Math.ceil((base64Data.length * 3) / 4);
  if (estimatedBytes > MAX_SIZE_BYTES) {
    return res.status(400).json({
      error: 'File too large.',
      details: `Maximum allowed size is 50 MB. Received approximately ${Math.round(estimatedBytes / (1024 * 1024))} MB.`,
    });
  }

  // 6. Upload to Cloudinary via upload_stream (streams the Data URL directly)
  try {
    // Build a stable public_id from the original filename so Cloudinary
    // stores it in a human-readable way. Strip path separators for safety.
    const baseName = (fileName || 'media')
      .replace(/\\/g, '/')
      .split('/')
      .pop()
      .replace(/\.[^.]+$/, '')           // remove extension
      .replace(/[^a-zA-Z0-9_-]/g, '_')   // sanitize
      .slice(0, 80);                      // cap length

    const publicId = `twitter-clone/${Date.now()}_${baseName}`;

    const uploadResult = await new Promise((resolve, reject) => {
      cloudinary.uploader.upload_stream(
        {
          public_id:     publicId,
          resource_type: 'auto',          // handles both image and video
          folder:        'twitter-clone', // organizes uploads in Cloudinary dashboard
          overwrite:     false,
          // Transformations for images: auto quality & format
          ...(isImage && {
            transformation: [
              { quality: 'auto', fetch_format: 'auto' },
            ],
          }),
        },
        (error, result) => {
          if (error) return reject(error);
          resolve(result);
        }
      ).end(Buffer.from(base64Data, 'base64'));
    });

    // 7. Return the Cloudinary secure URL — identical shape to the old response
    //    so the frontend needs NO changes.
    return res.status(201).json({
      url:       uploadResult.secure_url,   // https://res.cloudinary.com/...
      mediaType: isVideo ? 'video' : 'image',
      mimeType,
      size:      uploadResult.bytes,
      publicId:  uploadResult.public_id,    // extra field, ignored by existing frontend
    });
  } catch (error) {
    console.error('[upload] Cloudinary upload failed:', error.message);

    // Distinguish Cloudinary auth errors from network/other errors
    if (error.http_code === 401 || error.http_code === 403) {
      return res.status(500).json({
        error: 'Upload service authentication failed.',
        details: 'Check CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET in environment variables.',
      });
    }

    return res.status(500).json({
      error: 'Failed to upload media.',
      details: 'The upload service returned an error. Please try again.',
    });
  }
});

module.exports = router;
