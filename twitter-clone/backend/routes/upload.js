const express = require('express');
const fs = require('fs');
const path = require('path');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();
const UPLOAD_DIR = path.join(__dirname, '../../frontend/uploads');

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

router.post('/', authMiddleware, (req, res) => {
  const { fileName, fileData } = req.body;
  if (!fileData || typeof fileData !== 'string') {
    return res.status(400).json({ error: 'No media data provided' });
  }

  const matches = fileData.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,(.+)$/);
  if (!matches || matches.length !== 3) {
    return res.status(400).json({ error: 'Invalid media format. Expected base64 data URL.' });
  }

  const mimeType = matches[1];
  const base64Data = matches[2];
  const buffer = Buffer.from(base64Data, 'base64');

  if (buffer.length > 50 * 1024 * 1024) {
    return res.status(400).json({ error: 'File size exceeds 50MB limit' });
  }

  const isVideo = mimeType.startsWith('video/');
  const isImage = mimeType.startsWith('image/');
  if (!isVideo && !isImage) {
    return res.status(400).json({ error: 'Only video and image uploads are supported' });
  }

  const ext = path.extname(fileName || '') || (isVideo ? '.mp4' : '.png');
  const cleanName = path.basename(fileName || 'media', ext).replace(/[^a-zA-Z0-9_-]/g, '_');
  const uniqueFileName = `${Date.now()}_${cleanName}${ext}`;
  const filePath = path.join(UPLOAD_DIR, uniqueFileName);

  fs.writeFile(filePath, buffer, (err) => {
    if (err) {
      console.error('File write error:', err);
      return res.status(500).json({ error: 'Failed to save media file' });
    }
    res.status(201).json({
      url: `/uploads/${uniqueFileName}`,
      mediaType: isVideo ? 'video' : 'image',
      mimeType,
      size: buffer.length,
    });
  });
});

module.exports = router;
