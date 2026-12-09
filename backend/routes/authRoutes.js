import express from 'express';
import {
  register,
  login,
  getMe,
  resetPassword,
  updateProfile,
  changePassword,
} from '../controllers/authController.js';
import {
  googleLogin,
  confirmGoogleLink,
  linkGoogleAccount,
  unlinkGoogleAccount,
  setLocalPassword,
} from '../controllers/googleAuthController.js';
import protect from '../middleware/authMiddleware.js';
import {
  accountSecurityIpLimiter,
  accountSecurityUserLimiter,
  googleAuthIpLimiter,
  linkConfirmIpLimiter,
  loginAccountLimiter,
  loginIpLimiter,
  passwordResetIpLimiter,
  registerIpLimiter,
} from '../middleware/rateLimiter.js';

const router = express.Router();

router.post('/register', registerIpLimiter, register);
router.post('/login', loginIpLimiter, loginAccountLimiter, login);
router.post('/reset-password', passwordResetIpLimiter, resetPassword);
router.get('/me', protect, getMe);
router.put(
  '/profile',
  accountSecurityIpLimiter,
  protect,
  accountSecurityUserLimiter,
  updateProfile
);
router.post(
  '/change-password',
  accountSecurityIpLimiter,
  protect,
  accountSecurityUserLimiter,
  changePassword
);

router.post('/google', googleAuthIpLimiter, googleLogin);
router.post('/google/link-confirm', linkConfirmIpLimiter, confirmGoogleLink);
router.post(
  '/google/link',
  accountSecurityIpLimiter,
  protect,
  accountSecurityUserLimiter,
  linkGoogleAccount
);
router.delete(
  '/google/link',
  accountSecurityIpLimiter,
  protect,
  accountSecurityUserLimiter,
  unlinkGoogleAccount
);
router.post(
  '/set-password',
  accountSecurityIpLimiter,
  protect,
  accountSecurityUserLimiter,
  setLocalPassword
);

export default router;
