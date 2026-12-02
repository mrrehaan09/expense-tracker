/**
 * Email Service Abstraction
 * Handles email dispatch for password resets, alerts, and notifications.
 * Decoupled from transport mechanism (SMTP, API provider, or registered transport).
 */

let registeredTransport = null;

/**
 * Allows plugging in a real SMTP/API mail transport (e.g., nodemailer) or a test stub.
 */
export const registerEmailTransport = (transportFn) => {
  registeredTransport = typeof transportFn === 'function' ? transportFn : null;
};

export const isEmailConfigured = () => {
  return Boolean(
    process.env.SMTP_HOST &&
    process.env.SMTP_USER &&
    process.env.SMTP_PASS
  );
};

export const sendPasswordResetEmail = async ({ to, name, token }) => {
  const frontendUrl =
    process.env.FRONTEND_URL ||
    process.env.CLIENT_URL ||
    'http://localhost:5173';

  const resetLink = `${frontendUrl.replace(/\/$/, '')}/reset-password?token=${encodeURIComponent(token)}`;

  // If SMTP credentials are not configured, fail honestly and never pretend delivery succeeded
  if (!isEmailConfigured()) {
    console.warn(
      `[emailService] SMTP provider not configured. Password reset email was NOT sent to ${to}. Configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and EMAIL_FROM.`
    );
    return {
      success: false,
      reason: 'EMAIL_SERVICE_NOT_CONFIGURED',
      error: 'Email delivery is not configured on this server (missing SMTP environment variables).',
    };
  }

  // If credentials exist but no transport driver is wired, do not pretend delivery succeeded
  if (!registeredTransport) {
    console.warn(
      `[emailService] SMTP credentials detected, but no SMTP transport driver is registered. Email was NOT sent to ${to}.`
    );
    return {
      success: false,
      reason: 'EMAIL_TRANSPORT_NOT_REGISTERED',
      error: 'SMTP transport driver (e.g., nodemailer) is not installed or registered.',
    };
  }

  try {
    const safeName = name ? String(name).trim() : 'User';
    await registeredTransport({
      from: process.env.EMAIL_FROM || process.env.SMTP_USER,
      to,
      subject: 'FinTrack Password Reset Request',
      text: `Hello ${safeName},\n\nA password reset was requested for your FinTrack account. Use the link below within 15 minutes to set a new password:\n\n${resetLink}\n\nIf you did not request this reset, you can safely ignore this message.`,
    });

    return {
      success: true,
      recipient: to,
    };
  } catch (err) {
    console.error('[emailService] Failed to dispatch email:', err.message);
    return {
      success: false,
      reason: 'DISPATCH_ERROR',
      error: 'Failed to deliver email through SMTP transport.',
    };
  }
};
