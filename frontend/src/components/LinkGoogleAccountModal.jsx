import { useEffect, useRef, useState } from 'react';
import { X, Link2, Lock, AlertCircle, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { parseAuthApiError } from '../utils/authHelpers';

export default function LinkGoogleAccountModal({
  isOpen,
  challengeData,
  onCancel,
  onSuccess,
}) {
  const { confirmGoogleLink } = useAuth();
  const passwordInputRef = useRef(null);

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;
    const timer = setTimeout(() => {
      passwordInputRef.current?.focus();
    }, 40);
    return () => clearTimeout(timer);
  }, [isOpen, challengeData?.email]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) {
        onCancel?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, submitting, onCancel]);

  if (!isOpen || !challengeData?.pendingLinkToken) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    if (!password) {
      setError('Please enter your existing FinTrack password to link Google Sign-In.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await confirmGoogleLink(challengeData.pendingLinkToken, password);
      setPassword('');
      onSuccess?.(data);
    } catch (err) {
      const parsed = parseAuthApiError(
        err,
        'Unable to verify your password and link Google Sign-In. Please try again.'
      );
      setError(parsed.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="link-google-modal-title"
    >
      <div
        className="fixed inset-0 glass-dialog-backdrop transition-opacity"
        onClick={() => !submitting && onCancel?.()}
      />

      <div className="relative w-full max-w-md glass-dialog rounded-3xl overflow-hidden z-10 animate-scale-in my-auto flex flex-col max-h-[calc(100dvh-1.5rem)] sm:max-h-[92vh]">
        <div className="px-5 sm:px-6 py-4 glass-modal-header flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#FFF4EA] border border-[#F2A65A]/40 flex items-center justify-center text-[#E87935] shrink-0">
              <Link2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="link-google-modal-title"
                className="font-bold text-sm sm:text-base text-[#1F2933] tracking-tight truncate"
              >
                Verify &amp; Link Google Account
              </h3>
              <p className="text-[11px] font-medium text-[#525E6B] truncate">
                Confirm ownership of your existing FinTrack account
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={() => !submitting && onCancel?.()}
            aria-label="Cancel account linking"
            className="w-8 h-8 rounded-xl glass-btn-secondary flex items-center justify-center text-[#525E6B] hover:text-[#1F2933] cursor-pointer disabled:opacity-50 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col min-h-0 flex-1">
          <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
            <div className="p-3.5 rounded-2xl glass-secondary space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#1F2933]">
                <ShieldCheck className="w-4 h-4 text-[#E87935] shrink-0" />
                <span>Existing account found</span>
              </div>
              <p className="text-xs text-[#525E6B] leading-relaxed">
                An account already exists for{' '}
                <span className="font-bold text-[#1F2933] break-all">
                  {challengeData.email || 'your email address'}
                </span>
                . For your security, FinTrack never merges accounts automatically. Enter your existing FinTrack password to verify and link Google Sign-In.
              </p>
            </div>

            {error && (
              <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-[#D94E5A] text-xs font-semibold rounded-xl flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="link-confirm-password"
                className="block text-xs font-bold text-[#5C6672] mb-1.5"
              >
                Existing FinTrack Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#7B8490] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  ref={passwordInputRef}
                  id="link-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                  placeholder="Enter your existing password"
                  className="w-full pl-10 pr-10 py-2.5 text-xs glass-input rounded-xl text-[#263238] placeholder:text-[#7B8490]/70 font-medium"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7B8490] hover:text-[#263238] p-1 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          <div className="px-4 sm:px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] glass-modal-footer flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 shrink-0">
            <button
              type="button"
              disabled={submitting}
              onClick={() => !submitting && onCancel?.()}
              className="w-full sm:w-auto py-2.5 px-4 glass-btn-secondary text-xs font-bold rounded-xl text-[#525E6B] hover:text-[#1F2933] cursor-pointer disabled:opacity-50"
            >
              Cancel &amp; Use Normal Login
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto py-2.5 px-5 glass-btn-primary text-xs font-bold rounded-xl cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Verifying & Linking...' : 'Confirm & Link Account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
