import React, { useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { LockKeyhole, Mail, MailCheck, ArrowLeft, CircleAlert } from 'lucide-react';
import { authAPI } from '../../api/auth';
import { Button } from '../../components/common/Button';
import '../Auth.css';
import './ForgotPassword.css';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const submitLockRef = useRef(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading || submitLockRef.current) return;

    const trimmed = email.trim();
    if (!trimmed) {
      setError('Please enter your registered email address.');
      return;
    }

    submitLockRef.current = true;
    setLoading(true);
    setError('');

    try {
      await authAPI.requestPasswordReset(trimmed);
      setSubmitted(true);
    } catch (err) {
      const msg =
        err?.email?.[0] ||
        err?.detail ||
        err?.error ||
        'Unable to process your request right now. Please try again.';
      setError(Array.isArray(msg) ? msg[0] : String(msg));
    } finally {
      setLoading(false);
      submitLockRef.current = false;
    }
  };

  return (
    <div className="auth-page recovery-page">
      <div className="auth-card recovery-card">
        <div className="auth-header">
          <div className="recovery-brand-badge" aria-hidden="true">
            {submitted ? <MailCheck size={20} /> : <LockKeyhole size={20} />}
          </div>
          <h1 className="auth-title">Forgot Password</h1>
          <p className="auth-subtitle">
            {submitted
              ? 'Password recovery instructions'
              : 'Enter the email address registered on your CUmarketplace account'}
          </p>
        </div>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-4)' }}>
            <CircleAlert size={16} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {submitted ? (
          <div className="recovery-success-box" role="status" aria-live="polite">
            <p className="recovery-success-main">
              Check your inbox. If an eligible account exists with this email address, you&apos;ll receive a password reset link.
            </p>
            <ul className="recovery-tips-list">
              <li>Please check your spam or junk folder if you do not see the email within a minute.</li>
              <li>The reset link expires after 15 minutes and can only be used once.</li>
            </ul>
            <p className="recovery-google-note">
              If you originally signed up with Google, you can also continue using Google Sign-In.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="auth-form">
            <div className="field-group">
              <label htmlFor="fp-email" className="field-label">
                Registered Email Address
              </label>
              <div className="recovery-input-wrap">
                <Mail size={16} className="recovery-input-icon" aria-hidden="true" />
                <input
                  id="fp-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError('');
                  }}
                  className="field-control recovery-input-with-icon"
                  placeholder="you@example.com"
                />
              </div>
            </div>

            <Button type="submit" variant="primary" size="lg" disabled={loading} className="recovery-submit-btn">
              {loading ? 'Sending Reset Link...' : 'Send Reset Link'}
            </Button>

            <p className="recovery-google-note">
              If you originally signed up with Google, you can also continue using Google Sign-In.
            </p>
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
