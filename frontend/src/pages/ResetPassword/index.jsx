import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { KeyRound, ShieldCheck, Eye, EyeOff, CircleAlert, ArrowLeft } from 'lucide-react';
import { authAPI } from '../../api/auth';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/common/Button';
import '../Auth.css';
import '../ForgotPassword/ForgotPassword.css';
import './ResetPassword.css';

function extractRecoveryCredentials() {
  if (typeof window === 'undefined') return { uid: '', token: '' };
  const rawHash = window.location.hash ? window.location.hash.replace(/^#/, '') : '';
  const hashParams = new URLSearchParams(rawHash);
  let uid = hashParams.get('uid') || '';
  let token = hashParams.get('token') || '';

  if ((!uid || !token) && window.location.search) {
    const queryParams = new URLSearchParams(window.location.search);
    uid = uid || queryParams.get('uid') || '';
    token = token || queryParams.get('token') || '';
  }

  return { uid: uid.trim(), token: token.trim() };
}

export default function ResetPassword() {
  const { clearLocalSession } = useAuth();

  // Keep reset credentials solely in temporary component memory & scrub browser URL immediately
  const [credentials, setCredentials] = useState(() => extractRecoveryCredentials());
  const [statusState, setStatusState] = useState(() =>
    credentials.uid && credentials.token ? 'validating' : 'invalid'
  ); // 'validating' | 'ready' | 'invalid' | 'success'
  const [validationError, setValidationError] = useState(
    credentials.uid && credentials.token ? '' : 'This password reset link is invalid or has expired.'
  );

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const submitLockRef = useRef(false);

  // Enforce no-referrer policy while on the recovery page
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'referrer';
    meta.content = 'no-referrer';
    meta.setAttribute('data-recovery-meta', 'true');
    document.head.appendChild(meta);
    return () => {
      meta.remove();
    };
  }, []);

  // Remove URL fragment/query credentials from browser address bar & history cleanly on mount
  useEffect(() => {
    if (typeof window !== 'undefined' && (window.location.hash || window.location.search)) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);

  // Validate token on open (read-only backend check; does not consume token)
  useEffect(() => {
    if (!credentials.uid || !credentials.token) {
      return undefined;
    }

    const controller = new AbortController();
    let cancelled = false;

    authAPI
      .validatePasswordResetToken(credentials.uid, credentials.token, { signal: controller.signal })
      .then(() => {
        if (!cancelled) {
          setStatusState('ready');
          setValidationError('');
        }
      })
      .catch((err) => {
        if (cancelled || err?.name === 'AbortError') return;
        setStatusState('invalid');
        setValidationError(err?.detail || 'This password reset link is invalid or has expired.');
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [credentials.uid, credentials.token]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting || submitLockRef.current) return;

    setSubmitError('');
    setFieldErrors({});

    if (!newPassword || !confirmPassword) {
      setSubmitError('Please enter and confirm your new password.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setFieldErrors({ confirm_password: "Password fields didn't match." });
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);

    try {
      await authAPI.confirmPasswordReset({
        uid: credentials.uid,
        token: credentials.token,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });

      // Clear temporary reset credentials, password state, and any stale client auth state
      setCredentials({ uid: '', token: '' });
      setNewPassword('');
      setConfirmPassword('');
      clearLocalSession();
      setStatusState('success');
    } catch (err) {
      if (err?.code === 'invalid_or_expired_token') {
        setStatusState('invalid');
        setValidationError(err?.detail || 'This password reset link is invalid or has expired.');
        return;
      }

      const nextFields = {};
      if (err?.new_password) {
        nextFields.new_password = Array.isArray(err.new_password)
          ? err.new_password.join(' ')
          : String(err.new_password);
      }
      if (err?.confirm_password) {
        nextFields.confirm_password = Array.isArray(err.confirm_password)
          ? err.confirm_password.join(' ')
          : String(err.confirm_password);
      }
      if (Object.keys(nextFields).length > 0) {
        setFieldErrors(nextFields);
      } else {
        setSubmitError(err?.detail || err?.error || 'Unable to reset password. Please try again.');
      }
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  return (
    <div className="auth-page recovery-page">
      <div className="auth-card recovery-card">
        <div className="auth-header">
          <div className="recovery-brand-badge" aria-hidden="true">
            {statusState === 'success' ? <ShieldCheck size={20} /> : <KeyRound size={20} />}
          </div>
          <h1 className="auth-title">Reset Password</h1>
          <p className="auth-subtitle">
            {statusState === 'success'
              ? 'Your account security has been updated'
              : 'Choose a strong new password for your CUmarketplace account'}
          </p>
        </div>

        {statusState === 'validating' ? (
          <div className="reset-loading-box" aria-busy="true" aria-label="Validating password reset link">
            <div className="skeleton" style={{ height: '16px', width: '75%', margin: '0 auto' }} />
            <div className="skeleton" style={{ height: '42px', width: '100%', marginTop: '18px' }} />
            <div className="skeleton" style={{ height: '42px', width: '100%', marginTop: '12px' }} />
          </div>
        ) : statusState === 'invalid' ? (
          <div className="reset-invalid-box" role="alert">
            <div className="alert alert-error" style={{ marginBottom: 'var(--space-4)' }}>
              <CircleAlert size={16} aria-hidden="true" />
              <span>{validationError || 'This password reset link is invalid or has expired.'}</span>
            </div>
            <p className="reset-invalid-desc">
              For security, reset links expire after 15 minutes and become invalid once used.
            </p>
            <Link to="/forgot-password" className="reset-action-link">
              <Button variant="primary" size="lg" className="recovery-submit-btn" type="button">
                Request New Link
              </Button>
            </Link>
          </div>
        ) : statusState === 'success' ? (
          <div className="recovery-success-box" role="status" aria-live="polite">
            <p className="recovery-success-main">
              Your password has been reset successfully.
            </p>
            <p className="reset-success-sub">
              All previous sessions have been signed out for your security. Please log in again with your new password.
            </p>
            <Link to="/login" className="reset-action-link">
              <Button variant="primary" size="lg" className="recovery-submit-btn" type="button">
                Log in
              </Button>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="auth-form">
            {submitError && (
              <div className="alert alert-error" role="alert">
                <CircleAlert size={16} aria-hidden="true" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="field-group">
              <label htmlFor="rp-new-password" className="field-label">
                New Password
              </label>
              <div className="auth-password-wrap">
                <input
                  id="rp-new-password"
                  name="new_password"
                  type={showNewPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    if (fieldErrors.new_password) setFieldErrors((prev) => ({ ...prev, new_password: null }));
                  }}
                  className="field-control auth-password-input"
                  aria-invalid={fieldErrors.new_password ? 'true' : undefined}
                  aria-describedby={fieldErrors.new_password ? 'err-new-pw' : 'pw-guidance'}
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  className="auth-password-toggle"
                  aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showNewPassword}
                >
                  {showNewPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
              {fieldErrors.new_password && (
                <p id="err-new-pw" className="field-error">
                  {fieldErrors.new_password}
                </p>
              )}
              <p id="pw-guidance" className="reset-pw-guidance">
                Use at least 8 characters and avoid common, entirely numeric, or account-similar passwords.
              </p>
            </div>

            <div className="field-group">
              <label htmlFor="rp-confirm-password" className="field-label">
                Confirm New Password
              </label>
              <div className="auth-password-wrap">
                <input
                  id="rp-confirm-password"
                  name="confirm_password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (fieldErrors.confirm_password) {
                      setFieldErrors((prev) => ({ ...prev, confirm_password: null }));
                    }
                  }}
                  className="field-control auth-password-input"
                  aria-invalid={fieldErrors.confirm_password ? 'true' : undefined}
                  aria-describedby={fieldErrors.confirm_password ? 'err-confirm-pw' : undefined}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  className="auth-password-toggle"
                  aria-label={showConfirmPassword ? 'Hide password confirmation' : 'Show password confirmation'}
                  aria-pressed={showConfirmPassword}
                >
                  {showConfirmPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
              {fieldErrors.confirm_password && (
                <p id="err-confirm-pw" className="field-error">
                  {fieldErrors.confirm_password}
                </p>
              )}
            </div>

            <Button type="submit" variant="primary" size="lg" disabled={submitting} className="recovery-submit-btn">
              {submitting ? 'Resetting Password...' : 'Reset Password'}
            </Button>
          </form>
        )}

        <div className="auth-footer">
          <Link to="/login" className="recovery-back-link">
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Back to Login</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
