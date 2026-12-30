import React, { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { authAPI } from '../api/auth';
import { Eye, EyeOff, AlertCircle } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import { Button } from '../components/common/Button';
import { sanitizeReturnPath } from '../utils/redirect';
import './Auth.css';

const Login = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, googleLogin } = useAuth();
  const [formData, setFormData] = useState({
    identifier: '',
    password: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // In-memory-only pending Google signup agreement state (never stored in localStorage/sessionStorage)
  const [pendingGoogle, setPendingGoogle] = useState(null);
  const [googleAcceptTerms, setGoogleAcceptTerms] = useState(false);
  const [googleAckPrivacy, setGoogleAckPrivacy] = useState(false);

  const destination = sanitizeReturnPath(location.state?.from, '/');

  const navigateAfterAuth = (loggedInUser) => {
    if (loggedInUser?.agreement_status?.requires_acceptance) {
      navigate('/accept-terms', { state: { from: destination }, replace: true });
      return;
    }
    navigate(destination, { replace: true });
  };

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const loggedInUser = await login(formData);
      navigateAfterAuth(loggedInUser);
    } catch (err) {
      if (err && err.error) {
        setError(err.error);
      } else if (err && err.detail) {
        setError(err.detail);
      } else {
        setError('Login failed. Please check your credentials.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);

    try {
      const result = await signInWithPopup(auth, googleProvider);
      const idToken = await result.user.getIdToken();
      try {
        const loggedInUser = await googleLogin(idToken);
        navigateAfterAuth(loggedInUser);
      } catch (backendErr) {
        if (backendErr?.code === 'legal_agreement_required') {
          let termsVersion = backendErr.terms_version || '1.0';
          let privacyVersion = backendErr.privacy_policy_version || '1.0';
          try {
            const current = await authAPI.getLegalCurrent({ includeSections: false });
            termsVersion = current.terms_version || termsVersion;
            privacyVersion = current.privacy_policy_version || privacyVersion;
          } catch {
            // Keep backend-supplied current versions from 428 response
          }
          setPendingGoogle({
            idToken,
            termsVersion,
            privacyVersion,
          });
          setGoogleAcceptTerms(false);
          setGoogleAckPrivacy(false);
          return;
        }
        throw backendErr;
      }
    } catch (err) {
      if (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') {
        // User dismissed popup intentionally
      } else if (err && err.error) {
        setError(err.error);
      } else if (err && err.detail) {
        setError(err.detail);
      } else {
        setError('Google login failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteGoogleSignup = async (e) => {
    e.preventDefault();
    if (!pendingGoogle || !googleAcceptTerms || !googleAckPrivacy || loading) return;

    setLoading(true);
    setError(null);
    try {
      const freshToken = auth.currentUser
        ? await auth.currentUser.getIdToken(true)
        : pendingGoogle.idToken;
      const signedInUser = await googleLogin(freshToken, {
        accept_terms: true,
        acknowledge_privacy: true,
        terms_version: pendingGoogle.termsVersion,
        privacy_policy_version: pendingGoogle.privacyVersion,
      });
      setPendingGoogle(null);
      navigateAfterAuth(signedInUser);
    } catch (err) {
      if (err?.code === 'legal_agreement_required') {
        setPendingGoogle({
          ...pendingGoogle,
          termsVersion: err.terms_version || pendingGoogle.termsVersion,
          privacyVersion: err.privacy_policy_version || pendingGoogle.privacyVersion,
        });
        setGoogleAcceptTerms(false);
        setGoogleAckPrivacy(false);
        setError(err.detail || 'Document versions updated. Please review and accept again.');
      } else {
        setError(err?.error || err?.detail || 'Could not complete Google registration. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-header">
          <div className="auth-brand-dot" aria-hidden="true">
            S
          </div>
          <h1 className="auth-title">
            {pendingGoogle ? 'Complete your account' : 'Welcome back'}
          </h1>
          <p className="auth-subtitle">
            {pendingGoogle
              ? 'Accept our legal terms to finish creating your Google-linked student account'
              : 'Log in to your CUmarketplace student account'}
          </p>
        </div>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-4)' }}>
            <AlertCircle size={16} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {pendingGoogle ? (
          <form onSubmit={handleCompleteGoogleSignup} className="legal-pending-panel">
            <div className="legal-pending-banner">
              Your Google account is not yet registered on CUmarketplace. Please review and confirm our Terms of Service
              and Privacy Policy before creating your account.
            </div>

            <fieldset className="legal-consent-fieldset">
              <legend className="legal-consent-legend">Required agreements</legend>

              <div className="legal-checkbox-row">
                <input
                  id="google-accept-terms"
                  name="accept_terms"
                  type="checkbox"
                  checked={googleAcceptTerms}
                  onChange={(e) => setGoogleAcceptTerms(e.target.checked)}
                  required
                />
                <label htmlFor="google-accept-terms" className="legal-checkbox-label">
                  I agree to the{' '}
                  <Link to="/terms" target="_blank" rel="noopener noreferrer" className="legal-inline-link">
                    Terms of Service
                  </Link>{' '}
                  <span className="legal-version-meta">(v{pendingGoogle.termsVersion})</span>.
                </label>
              </div>

              <div className="legal-checkbox-row">
                <input
                  id="google-acknowledge-privacy"
                  name="acknowledge_privacy"
                  type="checkbox"
                  checked={googleAckPrivacy}
                  onChange={(e) => setGoogleAckPrivacy(e.target.checked)}
                  required
                />
                <label htmlFor="google-acknowledge-privacy" className="legal-checkbox-label">
                  I acknowledge that I have read the{' '}
                  <Link to="/privacy-policy" target="_blank" rel="noopener noreferrer" className="legal-inline-link">
                    Privacy Policy
                  </Link>{' '}
                  <span className="legal-version-meta">(v{pendingGoogle.privacyVersion})</span>.
                </label>
              </div>
            </fieldset>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={loading || !googleAcceptTerms || !googleAckPrivacy}
              className="auth-submit-btn"
            >
              {loading ? 'Creating account...' : 'Accept & Create Account'}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="md"
              disabled={loading}
              onClick={() => {
                setPendingGoogle(null);
                setError(null);
              }}
            >
              Back to Login
            </Button>
          </form>
        ) : (
          <>
            <form onSubmit={handleSubmit} className="auth-form">
              <div className="field-group">
                <label htmlFor="identifier" className="field-label">
                  Email or Mobile number
                </label>
                <input
                  id="identifier"
                  name="identifier"
                  type="text"
                  autoComplete="username"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  value={formData.identifier}
                  onChange={handleChange}
                  className="field-control"
                  placeholder="student@university.edu or 9876543210"
                />
              </div>

              <div className="field-group">
                <div className="field-label-row">
                  <label htmlFor="password" className="field-label">
                    Password
                  </label>
                  <Link to="/forgot-password" className="auth-forgot-link">
                    Forgot password?
                  </Link>
                </div>
                <div className="auth-password-wrap">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={formData.password}
                    onChange={handleChange}
                    className="field-control auth-password-input"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="auth-password-toggle"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                  </button>
                </div>
              </div>

              <Button type="submit" variant="primary" size="lg" disabled={loading} className="auth-submit-btn">
                {loading ? 'Logging in...' : 'Log in'}
              </Button>
            </form>

            <div className="auth-divider">or</div>

            <button
              type="button"
              className="auth-btn-google"
              onClick={handleGoogleLogin}
              disabled={loading}
            >
              <img src="https://www.svgrepo.com/show/475656/google-color.svg" alt="" aria-hidden="true" />
              <span>{loading ? 'Please wait...' : 'Continue with Google'}</span>
            </button>

            <div className="auth-footer">
              Don&apos;t have an account?{' '}
              <Link to="/signup" className="auth-link">
                Sign up
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default Login;
