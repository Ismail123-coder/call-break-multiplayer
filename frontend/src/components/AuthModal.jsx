import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  KeyRound,
  Loader2,
  MailCheck,
  ShieldCheck,
  X,
} from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { AvatarPicker } from './AvatarPicker.jsx';
import { CountryPicker } from './CountryPicker.jsx';

export function AuthModal({ initialMode = 'login', onClose, onAuthenticated }) {
  const { setUser, dbConnected } = useAuth();

  // modes: 'login' | 'signup' | 'forgot' | 'verify_login' | 'verify_signup' | 'reset_password'
  const [mode, setMode] = useState(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [username, setUsername] = useState('');
  const [avatar, setAvatar] = useState('😎');
  const [countryCode, setCountryCode] = useState('IN');
  const [otp, setOtp] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError(null);
    setSuccess(null);
    setOtp('');
  };

  const handleSignup = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const data = await apiRequest('/api/auth/signup', {
        method: 'POST',
        body: { username, email, password, avatar, countryCode },
      });
      setResendCooldown(data.resendAfterSeconds || 60);
      setSuccess(data.message || 'Verification code sent to your email.');
      setMode('verify_signup');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifySignup = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const data = await apiRequest('/api/auth/verify-signup', {
        method: 'POST',
        body: { email, code: otp.trim() },
      });
      setUser(data.user);
      setSuccess('Account verified and signed in for 15 days!');
      onAuthenticated?.(data.user);
      setTimeout(() => onClose(), 550);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const data = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      setResendCooldown(data.resendAfterSeconds || 60);
      setSuccess(data.message || 'One-time code sent to your email.');
      setMode('verify_login');
    } catch (err) {
      setError(err.message);
      if (err.code === 'EMAIL_NOT_VERIFIED') {
        setMode('verify_signup');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyLogin = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const data = await apiRequest('/api/auth/verify-login', {
        method: 'POST',
        body: { email, code: otp.trim() },
      });
      setUser(data.user);
      setSuccess('Signed in! Your session stays active for 15 days.');
      onAuthenticated?.(data.user);
      setTimeout(() => onClose(), 550);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const data = await apiRequest('/api/auth/forgot-password', {
        method: 'POST',
        body: { email },
      });
      setResendCooldown(data.resendAfterSeconds || 60);
      setSuccess(data.message || 'Reset code sent if the email is registered.');
      setMode('reset_password');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const data = await apiRequest('/api/auth/reset-password', {
        method: 'POST',
        body: { email, code: otp.trim(), newPassword },
      });
      setSuccess(data.message || 'Password reset! Please log in.');
      setPassword('');
      setNewPassword('');
      setOtp('');
      setMode('login');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    const purpose =
      mode === 'verify_signup'
        ? 'signup_verify'
        : mode === 'verify_login'
          ? 'login_otp'
          : 'password_reset';
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const data = await apiRequest('/api/auth/resend-otp', {
        method: 'POST',
        body: { email, purpose },
      });
      setResendCooldown(data.resendAfterSeconds || 60);
      setSuccess(data.message || 'New code sent.');
    } catch (err) {
      setError(err.message);
      if (err.data?.retryAfterSeconds) {
        setResendCooldown(err.data.retryAfterSeconds);
      }
    } finally {
      setBusy(false);
    }
  };

  const titles = {
    login: 'Sign In to Call Break Royal',
    signup: 'Create Player Account',
    forgot: 'Reset Your Password',
    verify_login: 'Enter Login Code (OTP)',
    verify_signup: 'Verify Your Email',
    reset_password: 'Set New Password',
  };

  const isOtpStep =
    mode === 'verify_login' || mode === 'verify_signup' || mode === 'reset_password';

  return (
    <div className="cb-modal-backdrop" onClick={onClose}>
      <div className="cb-modal cb-modal--sm" onClick={(e) => e.stopPropagation()}>
        <div className="cb-modal-header">
          <div className="cb-modal-title-wrap">
            {isOtpStep ? (
              <MailCheck size={20} className="cb-gold" />
            ) : mode === 'forgot' ? (
              <KeyRound size={20} className="cb-gold" />
            ) : (
              <ShieldCheck size={20} className="cb-gold" />
            )}
            <h2>{titles[mode]}</h2>
          </div>
          <button type="button" className="cb-icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {!dbConnected && (
          <div className="cb-alert cb-alert--warn">
            MongoDB is not connected yet. Add <code>MONGO_URL</code> and SMTP settings in{' '}
            <code>.env</code> to enable accounts.
          </div>
        )}

        {error && <div className="cb-alert cb-alert--error">{error}</div>}
        {success && <div className="cb-alert cb-alert--success">{success}</div>}

        {(mode === 'login' || mode === 'signup') && (
          <div className="cb-tab-row">
            <button
              type="button"
              className={`cb-tab-btn ${mode === 'login' ? 'cb-tab-btn--active' : ''}`}
              onClick={() => switchMode('login')}
            >
              Sign In
            </button>
            <button
              type="button"
              className={`cb-tab-btn ${mode === 'signup' ? 'cb-tab-btn--active' : ''}`}
              onClick={() => switchMode('signup')}
            >
              Sign Up
            </button>
          </div>
        )}

        {mode === 'login' && (
          <form className="cb-form-stack" onSubmit={handleLogin}>
            <div>
              <label className="cb-label" htmlFor="auth-login-email">Email</label>
              <input
                id="auth-login-email"
                type="email"
                className="cb-input"
                placeholder="you@example.com"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <label className="cb-label" htmlFor="auth-login-password">Password</label>
              <input
                id="auth-login-password"
                type="password"
                className="cb-input"
                placeholder="Enter your password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div className="cb-form-note">
              After password check, we send a 6-digit OTP to your registered email.
            </div>
            <button type="submit" className="cb-btn cb-btn--primary cb-btn--lg" disabled={busy}>
              {busy ? <Loader2 size={16} className="cb-spin" /> : null}
              <span>Send Login Code</span>
            </button>
            <button
              type="button"
              className="cb-link-btn cb-link-center"
              onClick={() => switchMode('forgot')}
            >
              Forgot your password?
            </button>
          </form>
        )}

        {mode === 'signup' && (
          <form className="cb-form-stack" onSubmit={handleSignup}>
            <div>
              <label className="cb-label" htmlFor="auth-signup-username">Username</label>
              <input
                id="auth-signup-username"
                type="text"
                className="cb-input"
                placeholder="2–18 characters"
                minLength={2}
                maxLength={18}
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>
            <div>
              <label className="cb-label" htmlFor="auth-signup-email">Email</label>
              <input
                id="auth-signup-email"
                type="email"
                className="cb-input"
                placeholder="you@example.com"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <label className="cb-label" htmlFor="auth-signup-password">Password</label>
              <input
                id="auth-signup-password"
                type="password"
                className="cb-input"
                placeholder="At least 8 characters"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div>
              <label className="cb-label" htmlFor="signup-country-picker">Country</label>
              <CountryPicker
                id="signup-country-picker"
                value={countryCode}
                onChange={setCountryCode}
              />
            </div>
            <div>
              <span className="cb-label">Choose Avatar</span>
              <AvatarPicker value={avatar} onChange={setAvatar} />
            </div>
            <button type="submit" className="cb-btn cb-btn--primary cb-btn--lg" disabled={busy}>
              {busy ? <Loader2 size={16} className="cb-spin" /> : null}
              <span>Create Account & Send Code</span>
            </button>
          </form>
        )}

        {mode === 'forgot' && (
          <form className="cb-form-stack" onSubmit={handleForgot}>
            <p className="cb-form-note">
              Enter your account email and we will send a 6-digit password reset code.
            </p>
            <div>
              <label className="cb-label" htmlFor="auth-forgot-email">Email</label>
              <input
                id="auth-forgot-email"
                type="email"
                className="cb-input"
                placeholder="you@example.com"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <button type="submit" className="cb-btn cb-btn--gold cb-btn--lg" disabled={busy}>
              {busy ? <Loader2 size={16} className="cb-spin" /> : null}
              <span>Send Reset Code</span>
            </button>
            <button
              type="button"
              className="cb-link-btn cb-link-center"
              onClick={() => switchMode('login')}
            >
              <ArrowLeft size={14} /> Back to Sign In
            </button>
          </form>
        )}

        {(mode === 'verify_signup' || mode === 'verify_login') && (
          <form
            className="cb-form-stack"
            onSubmit={mode === 'verify_signup' ? handleVerifySignup : handleVerifyLogin}
          >
            <p className="cb-form-note">
              Enter the 6-digit code sent to <strong>{email}</strong>. Expires in 5 minutes (max 5 attempts).
            </p>
            <div>
              <label className="cb-label" htmlFor="auth-otp-input">6-Digit Code</label>
              <input
                id="auth-otp-input"
                type="text"
                inputMode="numeric"
                maxLength={6}
                className="cb-input cb-input--code"
                placeholder="000000"
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            </div>
            <button
              type="submit"
              className="cb-btn cb-btn--primary cb-btn--lg"
              disabled={busy || otp.length !== 6}
            >
              {busy ? <Loader2 size={16} className="cb-spin" /> : null}
              <span>{mode === 'verify_signup' ? 'Verify & Activate' : 'Verify & Sign In'}</span>
            </button>
            <div className="cb-otp-footer">
              <button
                type="button"
                className="cb-link-btn"
                disabled={busy || resendCooldown > 0}
                onClick={handleResend}
              >
                {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend code'}
              </button>
              <button
                type="button"
                className="cb-link-btn"
                onClick={() => switchMode(mode === 'verify_signup' ? 'signup' : 'login')}
              >
                Change email
              </button>
            </div>
          </form>
        )}

        {mode === 'reset_password' && (
          <form className="cb-form-stack" onSubmit={handleResetPassword}>
            <p className="cb-form-note">
              Enter the 6-digit code sent to <strong>{email}</strong> and choose a new password.
              All existing sessions will be signed out.
            </p>
            <div>
              <label className="cb-label" htmlFor="auth-reset-otp">6-Digit Code</label>
              <input
                id="auth-reset-otp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                className="cb-input cb-input--code"
                placeholder="000000"
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            </div>
            <div>
              <label className="cb-label" htmlFor="auth-reset-newpw">New Password</label>
              <input
                id="auth-reset-newpw"
                type="password"
                className="cb-input"
                placeholder="At least 8 characters"
                minLength={8}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
            <button
              type="submit"
              className="cb-btn cb-btn--gold cb-btn--lg"
              disabled={busy || otp.length !== 6}
            >
              {busy ? <Loader2 size={16} className="cb-spin" /> : null}
              <span>Reset Password</span>
            </button>
            <div className="cb-otp-footer">
              <button
                type="button"
                className="cb-link-btn"
                disabled={busy || resendCooldown > 0}
                onClick={handleResend}
              >
                {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend code'}
              </button>
              <button type="button" className="cb-link-btn" onClick={() => switchMode('login')}>
                Back to Sign In
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
