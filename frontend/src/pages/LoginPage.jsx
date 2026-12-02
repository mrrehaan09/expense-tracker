import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Mail, Lock, AlertCircle, ArrowRight } from 'lucide-react';
import BrandLogo from '../components/BrandLogo';
import Footer from '../components/Footer';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Surface session expiry or auth notifications
  useEffect(() => {
    const notification = sessionStorage.getItem('auth_notification');
    if (notification) {
      setError(notification);
      sessionStorage.removeItem('auth_notification');
    }
  }, []);

  const handleChange = (e) =>
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!form.email.trim() || !form.password) {
      return setError('Please enter both your email address and password.');
    }

    setLoading(true);
    try {
      await login(form.email.trim(), form.password);
      navigate('/dashboard');
    } catch (err) {
      const message =
        err.response?.data?.message ||
        (err.code === 'ERR_NETWORK' || !err.response
          ? 'Unable to connect to the server. Please check your backend URL and network connection.'
          : 'Invalid credentials. Please verify your email and password.');
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen liquid-canvas text-[#263238] flex flex-col relative overflow-hidden">
      {/* Subtle warm ambient accents */}
      <div className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[560px] h-[300px] bg-[#F2A65A]/20 rounded-full blur-3xl" />

      <div className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-8 relative z-10">
        <div className="w-full max-w-md animate-fade-in-up">
          {/* Brand Header */}
          <div className="mb-6">
            <BrandLogo
              variant="auth"
              badge="PRO"
              subtitle="Smart Daily Expense Tracker · INR Edition"
            />
          </div>

          {/* Elevated Liquid Glass Auth Card */}
          <div className="glass-elevated py-7 px-6 sm:px-8 rounded-3xl space-y-5">
            <div>
              <h2 className="text-base font-bold text-[#263238]">Sign in to your account</h2>
              <p className="text-xs text-[#7B8490] mt-0.5">
                Enter your email and password to access your dashboard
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
                  htmlFor="login-email"
                  className="block text-xs font-bold text-[#5C6672] mb-1.5"
                >
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#7B8490] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={form.email}
                    onChange={handleChange}
                    placeholder="name@example.com"
                    className="w-full pl-10 pr-3.5 py-2.5 text-xs glass-input rounded-xl text-[#263238] placeholder:text-[#7B8490]/70 font-medium"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-bold text-[#5C6672] mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#7B8490] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-password"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    value={form.password}
                    onChange={handleChange}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-3.5 py-2.5 text-xs glass-input rounded-xl text-[#263238] placeholder:text-[#7B8490]/70 font-medium"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 py-2.5 px-4 glass-btn-primary text-xs font-bold rounded-xl flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <span>{loading ? 'Signing in...' : 'Sign In'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>

            <div className="pt-4 border-t border-[#263238]/[0.09] text-center text-xs text-[#7B8490]">
              Don&apos;t have an account?{' '}
              <Link
                to="/register"
                className="font-bold text-[#C85D1A] hover:text-[#E87935] hover:underline transition"
              >
                Create one now
              </Link>
            </div>
          </div>
        </div>
      </div>

      <Footer compact />
    </div>
  );
}
