const jwt = require('jsonwebtoken');

// JWT secret MUST be set in .env as JWT_SECRET.
// The application will refuse to start if this is missing (enforced in server.js).
const SECRET = process.env.JWT_SECRET;
if (!SECRET) {
  console.error('❌ FATAL: JWT_SECRET is not set in environment variables. Set it in backend/.env');
  process.exit(1);
}

function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'No token provided' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, SECRET);
    req.user = decoded; // { id, username }
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

module.exports = { authMiddleware, SECRET };
