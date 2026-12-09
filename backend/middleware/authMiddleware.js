import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { SENSITIVE_AUTH_EXCLUSION } from '../utils/userAuthHelper.js';

const protect = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Not authorized, no token' });
  }

  let decoded;
  try {
    const token = authHeader.split(' ')[1];
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    return res.status(401).json({ message: 'Not authorized, token failed' });
  }

  try {
    // 1. Fetch user from MongoDB on every protected request
    const user = await User.findById(decoded.id).select(SENSITIVE_AUTH_EXCLUSION);
    if (!user) {
      return res.status(401).json({ message: 'User not found or account removed.' });
    }

    // 2. Verify account status is active (reject suspended or disabled immediately)
    if (user.status && user.status !== 'active') {
      return res.status(403).json({
        message: `Account is ${user.status}. Access denied. Please contact an administrator.`,
      });
    }

    // 3. Verify decoded tokenVersion matches database tokenVersion (session revocation)
    const tokenVersionInJwt = decoded.tokenVersion ?? 0;
    const tokenVersionInDb = user.tokenVersion ?? 0;
    if (tokenVersionInJwt !== tokenVersionInDb) {
      return res.status(401).json({
        message: 'Session has been invalidated or expired. Please log in again.',
      });
    }

    // 4. Attach verified user identity and role to req.user
    req.user = user;
    req.user.id = user._id.toString(); // Ensure seamless compatibility with controllers reading req.user.id
    next();
  } catch (err) {
    console.error('[authMiddleware error]:', err.message);
    return res.status(500).json({ message: 'Authentication verification failed.' });
  }
};

export default protect;
