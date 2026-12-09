import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  User as UserIcon,
  KeyRound,
  ShieldCheck,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Lock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { parseAuthApiError, validateLocalPasswordRules } from '../utils/authHelpers';

function formatLastLogin(value) {
  if (!value) return 'Not available';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not available';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export default function SettingsPage() {
  const { user, updateProfile, changePassword, setLocalPassword } = useAuth();
  const outletContext = useOutletContext() || {};
  const onOpenSecurity = outletContext.onOpenSecurity;

  // Profile state
  const [name, setName] = useState(user?.name || '');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');

  // Change password state (when hasPassword === true)
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');

  // Set local password state (when hasPassword === false)
  const [setupPassword, setSetupPassword] = useState('');
  const [confirmSetupPassword, setConfirmSetupPassword] = useState('');
  const [showSetupPassword, setShowSetupPassword] = useState(false);

  useEffect(() => {
    setName(user?.name || '');
  }, [user?.name]);

  const hasPassword = Boolean(user?.hasPassword);
  const isGoogleLinked = Boolean(user?.googleLinked);

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    if (profileSaving) return;

    setProfileError('');
    setProfileSuccess('');

    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setProfileError('Display name must be at least 2 characters.');
      return;
    }
    if (trimmed.length > 80) {
      setProfileError('Display name must not exceed 80 characters.');
      return;
    }

    setProfileSaving(true);
    try {
      const res = await updateProfile({ name: trimmed });
      setName(res.user?.name || trimmed);
      setProfileSuccess(res.message || 'Profile updated successfully.');
    } catch (err) {
      setProfileError(parseAuthApiError(err, 'Failed to update profile.').message);
    } finally {
      setProfileSaving(false);
    }
  };

  const clearChangePasswordFields = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
  };

  const handleChangePasswordSubmit = async (e) => {
    e.preventDefault();
    if (passwordSaving) return;

    setPasswordError('');
    setPasswordSuccess('');

    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordError('Current password, new password, and confirmation are required.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }
    const ruleError = validateLocalPasswordRules(newPassword);
    if (ruleError) {
      setPasswordError(ruleError);
      return;
    }

    setPasswordSaving(true);
    try {
      const res = await changePassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      setPasswordSuccess(res.message || 'Password changed successfully.');
    } catch (err) {
      setPasswordError(parseAuthApiError(err, 'Failed to change password.').message);
    } finally {
      clearChangePasswordFields();
      setPasswordSaving(false);
    }
  };

  const clearSetupPasswordFields = () => {
    setSetupPassword('');
    setConfirmSetupPassword('');
  };

  const handleSetPasswordSubmit = async (e) => {
    e.preventDefault();
    if (passwordSaving) return;

    setPasswordError('');
    setPasswordSuccess('');

    if (!setupPassword || !confirmSetupPassword) {
      setPasswordError('New password and confirmation are required.');
      return;
    }
    if (setupPassword !== confirmSetupPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }
    const ruleError = validateLocalPasswordRules(setupPassword);
    if (ruleError) {
      setPasswordError(ruleError);
      return;
    }

    setPasswordSaving(true);
    try {
      const res = await setLocalPassword({ newPassword: setupPassword });
      setPasswordSuccess(res.message || 'Local password set successfully.');
    } catch (err) {
      setPasswordError(parseAuthApiError(err, 'Failed to set local password.').message);
    } finally {
      clearSetupPasswordFields();
      setPasswordSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Profile Information */}
      <section
        aria-labelledby="settings-profile-heading"
        className="glass-panel rounded-2xl p-4 sm:p-6"
      >
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-[#E87935]/10 border border-[#E87935]/20 flex items-center justify-center shrink-0">
            <UserIcon className="w-5 h-5 text-[#E87935]" />
          </div>
          <div>
            <h2 id="settings-profile-heading" className="text-base font-bold text-[#263238]">
              Profile Information
            </h2>
            <p className="text-xs text-[#5C6672]">
              Manage your display name and review your account details.
            </p>
          </div>
        </div>

        <form onSubmit={handleProfileSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="settings-display-name"
                className="block text-xs font-semibold text-[#263238] mb-1.5"
              >
                Display Name
              </label>
              <input
                id="settings-display-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={profileSaving}
                maxLength={80}
                autoComplete="name"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white/80 border border-[#263238]/15 text-sm text-[#263238] placeholder-[#7B8490] focus:outline-none focus:ring-2 focus:ring-[#E87935]/40 focus:border-[#E87935] transition disabled:opacity-60"
                placeholder="Your display name"
              />
            </div>

            <div>
              <label
                htmlFor="settings-email"
                className="block text-xs font-semibold text-[#263238] mb-1.5"
              >
                Email Address
              </label>
              <input
                id="settings-email"
                type="email"
                value={user?.email || ''}
                readOnly
                disabled
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F7F5F1]/80 border border-[#263238]/10 text-sm text-[#5C6672] cursor-not-allowed"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="rounded-xl bg-white/50 border border-[#263238]/10 px-3.5 py-2.5">
              <span className="text-[#7B8490] block">Account Role</span>
              <span className="font-semibold text-[#263238] capitalize">
                {user?.role || 'user'}
              </span>
            </div>
            <div className="rounded-xl bg-white/50 border border-[#263238]/10 px-3.5 py-2.5">
              <span className="text-[#7B8490] block">Account Status</span>
              <span className="font-semibold text-[#263238] capitalize">
                {user?.status || 'active'}
              </span>
            </div>
          </div>

          {profileError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{profileError}</span>
            </div>
          )}

          {profileSuccess && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{profileSuccess}</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={profileSaving}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#E87935] hover:bg-[#d96a26] text-white text-xs font-bold transition shadow-sm focus:outline-none focus:ring-2 focus:ring-[#E87935]/50 disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer"
            >
              {profileSaving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{profileSaving ? 'Saving...' : 'Save Profile'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Password & Authentication */}
      <section
        aria-labelledby="settings-password-heading"
        className="glass-panel rounded-2xl p-4 sm:p-6"
      >
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-[#263238]/5 border border-[#263238]/10 flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5 text-[#263238]" />
          </div>
          <div>
            <h2 id="settings-password-heading" className="text-base font-bold text-[#263238]">
              {hasPassword ? 'Change Password' : 'Set Local Password'}
            </h2>
            <p className="text-xs text-[#5C6672]">
              {hasPassword
                ? 'Update your password. Changing your password will sign out other active sessions.'
                : 'Your account currently uses Google Sign-In. Set a local password to enable email/password login.'}
            </p>
          </div>
        </div>

        {hasPassword ? (
          <form onSubmit={handleChangePasswordSubmit} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="settings-current-password"
                className="block text-xs font-semibold text-[#263238] mb-1.5"
              >
                Current Password
              </label>
              <div className="relative">
                <input
                  id="settings-current-password"
                  type={showCurrentPassword ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  disabled={passwordSaving}
                  autoComplete="current-password"
                  className="w-full min-h-[44px] px-3.5 py-2.5 pr-11 rounded-xl bg-white/80 border border-[#263238]/15 text-sm text-[#263238] focus:outline-none focus:ring-2 focus:ring-[#E87935]/40 focus:border-[#E87935] transition disabled:opacity-60"
                  placeholder="Enter current password"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPassword((prev) => !prev)}
                  aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-[#7B8490] hover:text-[#263238] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#E87935]/40"
                >
                  {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="settings-new-password"
                  className="block text-xs font-semibold text-[#263238] mb-1.5"
                >
                  New Password
                </label>
                <div className="relative">
                  <input
                    id="settings-new-password"
                    type={showNewPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    disabled={passwordSaving}
                    autoComplete="new-password"
                    className="w-full min-h-[44px] px-3.5 py-2.5 pr-11 rounded-xl bg-white/80 border border-[#263238]/15 text-sm text-[#263238] focus:outline-none focus:ring-2 focus:ring-[#E87935]/40 focus:border-[#E87935] transition disabled:opacity-60"
                    placeholder="At least 8 chars, upper, lower, number"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-[#7B8490] hover:text-[#263238] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#E87935]/40"
                  >
                    {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="settings-confirm-password"
                  className="block text-xs font-semibold text-[#263238] mb-1.5"
                >
                  Confirm New Password
                </label>
                <input
                  id="settings-confirm-password"
                  type={showNewPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={passwordSaving}
                  autoComplete="new-password"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white/80 border border-[#263238]/15 text-sm text-[#263238] focus:outline-none focus:ring-2 focus:ring-[#E87935]/40 focus:border-[#E87935] transition disabled:opacity-60"
                  placeholder="Re-enter new password"
                />
              </div>
            </div>

            {passwordError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{passwordError}</span>
              </div>
            )}

            {passwordSuccess && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{passwordSuccess}</span>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={passwordSaving}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#263238] hover:bg-[#1a2327] text-white text-xs font-bold transition shadow-sm focus:outline-none focus:ring-2 focus:ring-[#263238]/40 disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer"
              >
                {passwordSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{passwordSaving ? 'Updating...' : 'Update Password'}</span>
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSetPasswordSubmit} className="space-y-4" noValidate>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="settings-setup-password"
                  className="block text-xs font-semibold text-[#263238] mb-1.5"
                >
                  New Local Password
                </label>
                <div className="relative">
                  <input
                    id="settings-setup-password"
                    type={showSetupPassword ? 'text' : 'password'}
                    value={setupPassword}
                    onChange={(e) => setSetupPassword(e.target.value)}
                    disabled={passwordSaving}
                    autoComplete="new-password"
                    className="w-full min-h-[44px] px-3.5 py-2.5 pr-11 rounded-xl bg-white/80 border border-[#263238]/15 text-sm text-[#263238] focus:outline-none focus:ring-2 focus:ring-[#E87935]/40 focus:border-[#E87935] transition disabled:opacity-60"
                    placeholder="At least 8 chars, upper, lower, number"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSetupPassword((prev) => !prev)}
                    aria-label={showSetupPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-[#7B8490] hover:text-[#263238] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#E87935]/40"
                  >
                    {showSetupPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="settings-confirm-setup-password"
                  className="block text-xs font-semibold text-[#263238] mb-1.5"
                >
                  Confirm Local Password
                </label>
                <input
                  id="settings-confirm-setup-password"
                  type={showSetupPassword ? 'text' : 'password'}
                  value={confirmSetupPassword}
                  onChange={(e) => setConfirmSetupPassword(e.target.value)}
                  disabled={passwordSaving}
                  autoComplete="new-password"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white/80 border border-[#263238]/15 text-sm text-[#263238] focus:outline-none focus:ring-2 focus:ring-[#E87935]/40 focus:border-[#E87935] transition disabled:opacity-60"
                  placeholder="Re-enter local password"
                />
              </div>
            </div>

            {passwordError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{passwordError}</span>
              </div>
            )}

            {passwordSuccess && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{passwordSuccess}</span>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={passwordSaving}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#263238] hover:bg-[#1a2327] text-white text-xs font-bold transition shadow-sm focus:outline-none focus:ring-2 focus:ring-[#263238]/40 disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer"
              >
                {passwordSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                <Lock className="w-4 h-4" />
                <span>{passwordSaving ? 'Setting Password...' : 'Set Local Password'}</span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Account Security */}
      <section
        aria-labelledby="settings-security-heading"
        className="glass-panel rounded-2xl p-4 sm:p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-emerald-700" />
            </div>
            <div>
              <h2 id="settings-security-heading" className="text-base font-bold text-[#263238]">
                Account Security &amp; Connected Sign-In
              </h2>
              <p className="text-xs text-[#5C6672] mt-0.5">
                {isGoogleLinked
                  ? `Google account linked${user?.googleEmail ? ` (${user.googleEmail})` : ''}.`
                  : 'Google account is not linked.'}
              </p>
              <p className="text-xs text-[#7B8490] mt-1">
                Last login: <span className="font-medium text-[#263238]">{formatLastLogin(user?.lastLoginAt)}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenSecurity?.()}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/80 hover:bg-white border border-[#263238]/15 text-xs font-bold text-[#263238] transition shadow-sm focus:outline-none focus:ring-2 focus:ring-[#E87935]/40 shrink-0 cursor-pointer"
          >
            Manage Google &amp; Security
          </button>
        </div>
      </section>
    </div>
  );
}
