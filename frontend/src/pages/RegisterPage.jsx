import { useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Mail, Lock, User, AlertCircle, ArrowRight, Eye, EyeOff } from 'lucide-react';
import BrandLogo from '../components/BrandLogo';
import Footer from '../components/Footer';
import GoogleSignInButton from '../components/GoogleSignInButton';
import LinkGoogleAccountModal from '../components/LinkGoogleAccountModal';
import { getPostAuthRoute, parseAuthApiError } from '../utils/authHelpers';

export default function RegisterPage() {
  const { register, loginWithGoogle } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [pendingLinkChallenge, setPendingLinkChallenge] = useState(null);

  const handleChange = (e) =>
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const isBusy = loading || googleLoading;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isBusy) return;
    setError('');

    if (!form.name.trim() || !form.email.trim() || !form.password) {
      return setError('Please complete all required fields.');
    }
    if (form.name.trim().length < 2) {
      return setError('Name must be at least 2 characters.');
    }
    if (form.password.length < 6) {
      return setError('Password must be at least 6 characters.');
    }
    if (form.password !== form.confirm) {
      return setError('Passwords do not match. Please recheck.');
    }

    setLoading(true);
    try {
      const data = await register(form.name.trim(), form.email.trim(), form.password);
      navigate(getPostAuthRoute(data?.user));
    } catch (err) {
      const parsed = parseAuthApiError(err, 'Registration failed. Please try again.');
      setError(parsed.message);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleCredential = useCallback(
    async (credential) => {
      if (isBusy) return;
      setError('');
      setGoogleLoading(true);
      try {
        const result = await loginWithGoogle(credential);
        if (result.requiresLinkConfirmation) {
          setPendingLinkChallenge({
            pendingLinkToken: result.pendingLinkToken,
            email: result.email,
            expiresInSeconds: result.expiresInSeconds,
            message: result.message,
          });
          return;
        }
        if (result.authenticated) {
          navigate(getPostAuthRoute(result.user));
        }
      } catch (err) {
        const parsed = parseAuthApiError(
          err,
          'Google Sign-In failed. Please verify your account or try again.'
        );
        setError(parsed.message);
      } finally {
        setGoogleLoading(false);
      }
    },
    [isBusy, loginWithGoogle, navigate]
  );

  return (
    <div className="min-h-screen liquid-canvas text-[#263238] flex flex-col relative overflow-hidden">
      <div className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[560px] h-[300px] bg-[#F2A65A]/20 rounded-full blur-3xl" />

      <div className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-8 relative z-10">
        <div className="w-full max-w-md animate-fade-in-up">
          {/* Brand Header */}
          <div className="mb-6">
            <BrandLogo
              variant="auth"
              badge="PRO"
              subtitle="Create your account · Smart Daily Expense Tracker"
            />
          </div>

          {/* Elevated Liquid Glass Auth Card */}
          <div className="glass-elevated py-7 px-6 sm:px-8 rounded-3xl space-y-5">
            <div>
              <h2 className="text-base font-bold text-[#263238]">Create new account</h2>
              <p className="text-xs text-[#7B8490] mt-0.5">
                Start tracking your expenses in ₹ INR
              </p>
            </div>

            {error && (
              <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-[#D94E5A] text-xs font-semibold rounded-xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="register-name"
                  className="block text-xs font-bold text-[#5C6672] mb-1.5"
                >
                  Full Name *
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#7B8490] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="register-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    value={form.name}
                    onChange={handleChange}
                    disabled={isBusy}
                    placeholder="Rahul Sharma"
                    className="w-full pl-10 pr-3.5 py-2.5 text-xs glass-input rounded-xl text-[#263238] placeholder:text-[#7B8490]/70 font-medium"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="register-email"
                  className="block text-xs font-bold text-[#5C6672] mb-1.5"
                >
                  Email Address *
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#7B8490] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="register-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={form.email}
                    onChange={handleChange}
                    disabled={isBusy}
                    placeholder="name@example.com"
                    className="w-full pl-10 pr-3.5 py-2.5 text-xs glass-input rounded-xl text-[#263238] placeholder:text-[#7B8490]/70 font-medium"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="register-password"
                  className="block text-xs font-bold text-[#5C6672] mb-1.5"
                >
                  Password *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#7B8490] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="register-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={form.password}
                    onChange={handleChange}
                    disabled={isBusy}
                    placeholder="At least 6 characters"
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

              <div>
                <label
                  htmlFor="register-confirm"
                  className="block text-xs font-bold text-[#5C6672] mb-1.5"
                >
                  Confirm Password *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#7B8490] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="register-confirm"
                    name="confirm"
                    type={showConfirm ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={form.confirm}
                    onChange={handleChange}
                    disabled={isBusy}
                    placeholder="Re-enter password"
                    className="w-full pl-10 pr-10 py-2.5 text-xs glass-input rounded-xl text-[#263238] placeholder:text-[#7B8490]/70 font-medium"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((prev) => !prev)}
                    aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7B8490] hover:text-[#263238] p-1 cursor-pointer"
                  >
                    {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isBusy}
                className="w-full mt-2 py-2.5 px-4 glass-btn-primary text-xs font-bold rounded-xl flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <span>{loading ? 'Creating Account...' : 'Create Account'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>

            <GoogleSignInButton
              onCredential={handleGoogleCredential}
              onError={(msg) => setError(msg)}
              disabled={loading}
              loading={googleLoading}
              text="signup_with"
              dividerLabel="or sign up with Google"
            />

            <div className="pt-4 border-t border-[#263238]/[0.09] text-center text-xs text-[#7B8490]">
              Already have an account?{' '}
              <Link
                to="/login"
                className="font-bold text-[#C85D1A] hover:text-[#E87935] hover:underline transition"
              >
                Sign In
              </Link>
            </div>
          </div>
        </div>
      </div>

      {Boolean(pendingLinkChallenge) && (
        <LinkGoogleAccountModal
          isOpen
          challengeData={pendingLinkChallenge}
          onCancel={() => {
            setPendingLinkChallenge(null);
            setError('');
          }}
          onSuccess={(data) => {
            setPendingLinkChallenge(null);
            navigate(getPostAuthRoute(data?.user));
          }}
        />
      )}

      <Footer compact />
    </div>
  );
}
