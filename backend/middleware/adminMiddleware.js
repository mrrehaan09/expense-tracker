/**
 * Admin Authorization Middleware
 * Enforces access permissions strictly on the backend.
 */

// Grants access to either 'admin' or 'superadmin' roles
export const requireAdmin = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Not authorized, no active session.' });
  }

  if (req.user.role === 'admin' || req.user.role === 'superadmin') {
    return next();
  }

  return res.status(403).json({
    message: 'Access denied. Administrator privileges required.',
  });
};

// Grants access strictly to 'superadmin' role
export const requireSuperAdmin = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Not authorized, no active session.' });
  }

  if (req.user.role === 'superadmin') {
    return next();
  }

  return res.status(403).json({
    message: 'Access denied. Super Administrator privileges required.',
  });
};
