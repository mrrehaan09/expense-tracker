import { useEffect, useRef, useState } from 'react';
import {
  X,
  ShieldCheck,
  KeyRound,
  Link2,
  Unlink,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import GoogleSignInButton from './GoogleSignInButton';
import { parseAuthApiError, validateLocalPasswordRules } from '../utils/authHelpers';

export default function AccountSecurityModal({ isOpen, onClose }) {
  const {
    user,
    refreshUser,
    linkGoogleAccount,
    unlinkGoogleAccount,
    setLocalPassword,
  } = useAuth();

  const closeBtnRef = useRef(null);
  const linkPasswordRef = useRef('');

  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [submittingAction, setSubmittingAction] = useState('');

  // Link Google state
  const [linkPassword, setLinkPassword] = useState('');
  const [showLinkPassword, setShowLinkPassword] = useState(false);

  // Unlink Google state
  const [showUnlinkConfirm, setShowUnlinkConfirm] = useState(false);
  const [unlinkPassword, setUnlinkPassword] = useState('');
  const [showUnlinkPassword, setShowUnlinkPassword] = useState(false);

  // Set local password state (for Google-only accounts)
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  const isBusy = Boolean(submittingAction);
  const isSuperAdmin = user?.role === 'superadmin';
  const hasPassword = Boolean(user?.hasPassword);
  const isGoogleLinked = Boolean(user?.googleLinked);

  useEffect(() => {
    linkPasswordRef.current = linkPassword;
  }, [linkPassword]);

  useEffect(() => {
    if (!isOpen) return undefined;
    closeBtnRef.current?.focus();
    refreshUser().catch(() => {});

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !submittingAction) {
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, refreshUser, submittingAction]);

  if (!isOpen || !user) return null;

  const clearFeedback = () => {
    setError('');
    setSuccessMessage('');
  };

  const handleLinkGoogleCredential = async (credential) => {
    if (isBusy || isSuperAdmin) return;
    clearFeedback();

    const currentPwd = linkPasswordRef.current;
    if (hasPassword && !currentPwd) {
      setError('Please enter your current FinTrack password before linking Google Sign-In.');
      return;
    }

    setSubmittingAction('link');
    try {
      await linkGoogleAccount({
        credential,
        password: hasPassword ? currentPwd : undefined,
      });
      setLinkPassword('');
      setSuccessMessage('Google account linked successfully.');
    } catch (err) {
      const parsed = parseAuthApiError(err, 'Unable to link Google account. Please try again.');
      setError(parsed.message);
    } finally {
      setSubmittingAction('');
    }
  };

  const handleUnlinkSubmit = async (e) => {
    e.preventDefault();
    if (isBusy || isSuperAdmin) return;
    clearFeedback();

    if (!hasPassword) {
      setError(
        'Set a local password first before unlinking Google Sign-In so you do not lose access.'
      );
      return;
    }
    if (!unlinkPassword) {
      setError('Please enter your current FinTrack password to unlink Google Sign-In.');
      return;
    }

    setSubmittingAction('unlink');
    try {
      await unlinkGoogleAccount({ password: unlinkPassword });
      setUnlinkPassword('');
      setShowUnlinkConfirm(false);
      setSuccessMessage(
        'Google account unlinked. Previous sessions were signed out for your security.'
      );
    } catch (err) {
      const parsed = parseAuthApiError(err, 'Unable to unlink Google account.');
      setError(parsed.message);
    } finally {
      setSubmittingAction('');
    }
  };

  const handleSetPasswordSubmit = async (e) => {
    e.preventDefault();
    if (isBusy) return;
    clearFeedback();

    const validationError = validateLocalPasswordRules(newPassword, confirmNewPassword);
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmittingAction('set-password');
    try {
      await setLocalPassword({ newPassword });
      setNewPassword('');
      setConfirmNewPassword('');
      setSuccessMessage('Local password created successfully. Email/Password login is now active.');
    } catch (err) {
      const parsed = parseAuthApiError(err, 'Unable to set local password. Please try again.');
      setError(parsed.message);
    } finally {
      setSubmittingAction('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-security-modal-title"
    >
      <div
        className="fixed inset-0 glass-dialog-backdrop transition-opacity"
        onClick={() => !isBusy && onClose?.()}
      />

      <div className="relative w-full max-w-lg glass-dialog rounded-3xl overflow-hidden z-10 animate-scale-in my-auto flex flex-col max-h-[calc(100dvh-1.5rem)] sm:max-h-[92vh]">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 glass-modal-header flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#FFF4EA] border border-[#F2A65A]/40 flex items-center justify-center text-[#E87935] shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="account-security-modal-title"
                className="font-bold text-sm sm:text-base text-[#1F2933] tracking-tight truncate"
              >
                Account &amp; Sign-In Security
              </h3>
              <p className="text-[11px] font-medium text-[#525E6B] truncate">
                Manage Google Sign-In linking and password protection
              </p>
            </div>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            disabled={isBusy}
            onClick={() => !isBusy && onClose?.()}
            aria-label="Close security settings"
            className="w-8 h-8 rounded-xl glass-btn-secondary flex items-center justify-center text-[#525E6B] hover:text-[#1F2933] cursor-pointer disabled:opacity-50 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
          {error && (
            <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-[#D94E5A] text-xs font-semibold rounded-xl flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {successMessage && (
            <div className="p-3 bg-[#ECFDF5] border border-[#A7F3D0] text-[#188652] text-xs font-semibold rounded-xl flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* Account Summary */}
          <div className="p-3.5 rounded-2xl glass-secondary space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#1F2933] truncate">{user.name}</p>
                <p className="text-[11px] text-[#525E6B] truncate">{user.email}</p>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/80 border border-[#263238]/10 text-[#525E6B] shrink-0">
                {user.role === 'superadmin' ? 'Super Admin' : 'Standard User'}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                  hasPassword
                    ? 'bg-[#ECFDF5] text-[#188652] border-[#A7F3D0]'
                    : 'bg-white/60 text-[#6E7A87] border-[#263238]/10'
                }`}
              >
                {hasPassword ? 'Local Password Enabled' : 'No Local Password'}
              </span>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                  isGoogleLinked
                    ? 'bg-[#FFF4EA] text-[#C85D1A] border-[#F2A65A]/45'
                    : 'bg-white/60 text-[#6E7A87] border-[#263238]/10'
                }`}
              >
                {isGoogleLinked ? 'Google Linked' : 'Google Not Linked'}
              </span>
            </div>
          </div>

          {isSuperAdmin ? (
            <div className="p-4 rounded-2xl bg-[#FFF4EA]/85 border border-[#F2A65A]/45 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#C85D1A]">
                <Lock className="w-4 h-4 shrink-0" />
                <span>Super Administrator Policy</span>
              </div>
              <p className="text-xs text-[#7B4B27] leading-relaxed">
                Google Sign-In and third-party account linking are disabled for Super Administrator accounts to enforce strict privilege isolation.
              </p>
            </div>
          ) : (
            <>
              {/* Google Sign-In Section */}
              <section className="p-4 rounded-2xl glass-secondary space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-[#E87935]" />
                    <h4 className="text-xs font-bold text-[#1F2933]">Google Sign-In</h4>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      isGoogleLinked
                        ? 'bg-[#ECFDF5] text-[#188652]'
                        : 'bg-[#F3F4F6] text-[#5C6672]'
                    }`}
                  >
                    {isGoogleLinked ? 'Connected' : 'Not Connected'}
                  </span>
                </div>

                {isGoogleLinked ? (
                  <div className="space-y-3">
                    <div className="p-3 rounded-xl bg-white/75 border border-[#263238]/10 text-xs">
                      <p className="text-[11px] text-[#7B8490] font-medium">Linked Google Email</p>
                      <p className="font-bold text-[#1F2933] break-all mt-0.5">
                        {user.googleEmail || user.email}
                      </p>
                    </div>

                    {!hasPassword ? (
                      <div className="p-3 rounded-xl bg-[#FFF4EA] border border-[#F2A65A]/45 text-[11px] font-medium text-[#9A420F]">
                        You currently sign in with Google only. Set a local password below before unlinking Google so you never lose access to your account.
                      </div>
                    ) : showUnlinkConfirm ? (
                      <form onSubmit={handleUnlinkSubmit} className="space-y-2.5 pt-1">
                        <p className="text-[11px] text-[#525E6B]">
                          Enter your current password to unlink Google Sign-In. Active sessions on other devices will be revoked.
                        </p>
                        <div className="relative">
                          <Lock className="w-3.5 h-3.5 text-[#7B8490] absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            id="security-unlink-password"
                            type={showUnlinkPassword ? 'text' : 'password'}
                            value={unlinkPassword}
                            onChange={(e) => setUnlinkPassword(e.target.value)}
                            disabled={isBusy}
                            placeholder="Current password"
                            className="w-full pl-9 pr-9 py-2 text-xs glass-input rounded-xl text-[#263238]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowUnlinkPassword((prev) => !prev)}
                            aria-label={showUnlinkPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7B8490] hover:text-[#263238] p-1 cursor-pointer"
                          >
                            {showUnlinkPassword ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="submit"
                            disabled={isBusy}
                            className="py-2 px-3.5 text-xs font-bold rounded-xl text-white bg-[#D94E5A] hover:bg-[#C43E4B] disabled:opacity-50 cursor-pointer"
                          >
                            {submittingAction === 'unlink'
                              ? 'Unlinking...'
                              : 'Confirm Unlink Google'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setShowUnlinkConfirm(false);
                              setUnlinkPassword('');
                              clearFeedback();
                            }}
                            className="py-2 px-3.5 text-xs font-semibold rounded-xl glass-btn-secondary text-[#525E6B] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          clearFeedback();
                          setShowUnlinkConfirm(true);
                        }}
                        className="inline-flex items-center gap-2 py-2 px-3.5 rounded-xl text-xs font-semibold text-[#D94E5A] bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Unlink className="w-3.5 h-3.5" />
                        <span>Unlink Google Account</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs text-[#525E6B]">
                      Link your Google account for one-tap sign-in while keeping your primary FinTrack email and ledger intact.
                    </p>

                    {hasPassword && (
                      <div>
                        <label
                          htmlFor="security-link-password"
                          className="block text-[11px] font-bold text-[#5C6672] mb-1.5"
                        >
                          Confirm Current Password to Link Google
                        </label>
                        <div className="relative">
                          <Lock className="w-3.5 h-3.5 text-[#7B8490] absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            id="security-link-password"
                            type={showLinkPassword ? 'text' : 'password'}
                            value={linkPassword}
                            onChange={(e) => setLinkPassword(e.target.value)}
                            disabled={isBusy}
                            placeholder="Enter current password first"
                            className="w-full pl-9 pr-9 py-2 text-xs glass-input rounded-xl text-[#263238]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowLinkPassword((prev) => !prev)}
                            aria-label={showLinkPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7B8490] hover:text-[#263238] p-1 cursor-pointer"
                          >
                            {showLinkPassword ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                        {!linkPassword && (
                          <p className="text-[11px] text-[#7B8490] mt-1">
                            Enter your password above to enable the Google linking button.
                          </p>
                        )}
                      </div>
                    )}

                    <GoogleSignInButton
                      onCredential={handleLinkGoogleCredential}
                      onError={(msg) => setError(msg)}
                      disabled={isBusy || (hasPassword && !linkPassword)}
                      loading={submittingAction === 'link'}
                      text="continue_with"
                      showDivider={false}
                      unavailableLabel="Google Linking unavailable"
                    />
                  </div>
                )}
              </section>

              {/* Local Password Setup Section for Google-only Accounts */}
              {!hasPassword && (
                <section className="p-4 rounded-2xl glass-secondary space-y-3">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[#E87935]" />
                    <h4 className="text-xs font-bold text-[#1F2933]">Set Local Password</h4>
                  </div>
                  <p className="text-xs text-[#525E6B]">
                    Add a backup email/password sign-in method (at least 8 characters with uppercase, lowercase, and a number).
                  </p>

                  <form onSubmit={handleSetPasswordSubmit} className="space-y-3">
                    <div className="relative">
                      <Lock className="w-3.5 h-3.5 text-[#7B8490] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="security-new-password"
                        type={showNewPassword ? 'text' : 'password'}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        disabled={isBusy}
                        placeholder="New strong password"
                        className="w-full pl-9 pr-9 py-2 text-xs glass-input rounded-xl text-[#263238]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword((prev) => !prev)}
                        aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7B8490] hover:text-[#263238] p-1 cursor-pointer"
                      >
                        {showNewPassword ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    <div className="relative">
                      <Lock className="w-3.5 h-3.5 text-[#7B8490] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="security-confirm-new-password"
                        type={showNewPassword ? 'text' : 'password'}
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                        disabled={isBusy}
                        placeholder="Confirm new password"
                        className="w-full pl-9 pr-3 py-2 text-xs glass-input rounded-xl text-[#263238]"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={isBusy}
                      className="py-2 px-4 glass-btn-primary text-xs font-bold rounded-xl cursor-pointer disabled:opacity-50"
                    >
                      {submittingAction === 'set-password'
                        ? 'Saving Password...'
                        : 'Set Local Password'}
                    </button>
                  </form>
                </section>
              )}
            </>
          )}
        </div>

        {/* Safe-area Footer */}
        <div className="px-4 sm:px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] glass-modal-footer flex justify-end shrink-0">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => !isBusy && onClose?.()}
            className="py-2 px-4 glass-btn-secondary text-xs font-bold rounded-xl text-[#525E6B] hover:text-[#1F2933] cursor-pointer disabled:opacity-50"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
