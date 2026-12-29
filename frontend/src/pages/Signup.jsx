import React, { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { authAPI } from '../api/auth';
import { Eye, EyeOff, AlertCircle } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import { Button } from '../components/common/Button';
import './Auth.css';

const Signup = () => {
  const navigate = useNavigate();
  const { signup, googleLogin } = useAuth();
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    mobile_number: '',
    password: '',
    confirm_password: '',
  });
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acknowledgePrivacy, setAcknowledgePrivacy] = useState(false);
  const [legalVersions, setLegalVersions] = useState(null);
  const [legalLoadError, setLegalLoadError] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  const loadLegalMeta = async (signal) => {
    setLegalLoadError('');
    try {
      const meta = await authAPI.getLegalCurrent({ includeSections: false, signal });
      setLegalVersions({
        terms_version: meta.terms_version,
        privacy_policy_version: meta.privacy_policy_version,
        is_draft: Boolean(meta.is_draft),
      });
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setLegalLoadError(err?.detail || 'Unable to load current Terms and Privacy Policy versions.');
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    authAPI
      .getLegalCurrent({ includeSections: false, signal: controller.signal })
      .then((meta) => {
        if (!active) return;
        setLegalVersions({
          terms_version: meta.terms_version,
          privacy_policy_version: meta.privacy_policy_version,
          is_draft: Boolean(meta.is_draft),
        });
        setLegalLoadError('');
      })
      .catch((err) => {
        if (!active || err?.name === 'AbortError') return;
        setLegalLoadError(err?.detail || 'Unable to load current Terms and Privacy Policy versions.');
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    if (fieldErrors[e.target.name]) {
      setFieldErrors({ ...fieldErrors, [e.target.name]: null });
    }
  };

  const agreementsComplete =
    acceptTerms && acknowledgePrivacy && Boolean(legalVersions?.terms_version) && Boolean(legalVersions?.privacy_policy_version);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!agreementsComplete) {
      setError('Please accept the Terms of Service and acknowledge the Privacy Policy to sign up.');
      return;
    }

    setLoading(true);
    setError(null);
    setFieldErrors({});

    try {
      const createdUser = await signup({
        ...formData,
        accept_terms: acceptTerms,
        acknowledge_privacy: acknowledgePrivacy,
        terms_version: legalVersions.terms_version,
        privacy_policy_version: legalVersions.privacy_policy_version,
      });
      if (createdUser?.agreement_status?.requires_acceptance) {
        navigate('/accept-terms', { replace: true });
      } else {
        navigate('/');
      }
    } catch (err) {
      if (err && typeof err === 'object') {
        if (err.terms_version || err.privacy_policy_version) {
          setError(
            err.terms_version ||
              err.privacy_policy_version ||
              'Updated legal agreements are available. Please review and confirm.'
          );
          await loadLegalMeta();
          setAcceptTerms(false);
          setAcknowledgePrivacy(false);
        } else if (err.detail) {
          setError(err.detail);
        } else {
          setFieldErrors(err);
        }
      } else {
        setError('Signup failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (loading) return;
    if (!agreementsComplete) {
      setError('Please check both agreement boxes above before signing up with Google.');
      return;
    }

    setLoading(true);
    setError(null);
    setFieldErrors({});

    try {
      const result = await signInWithPopup(auth, googleProvider);
      const idToken = await result.user.getIdToken();
      const signedInUser = await googleLogin(idToken, {
        accept_terms: acceptTerms,
        acknowledge_privacy: acknowledgePrivacy,
        terms_version: legalVersions.terms_version,
        privacy_policy_version: legalVersions.privacy_policy_version,
      });
      if (signedInUser?.agreement_status?.requires_acceptance) {
        navigate('/accept-terms', { replace: true });
      } else {
        navigate('/');
      }
    } catch (err) {
      if (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') {
        // User closed popup intentionally
      } else if (err?.code === 'legal_agreement_required') {
        setError(err.detail || 'Please review and accept the current Terms of Service and Privacy Policy.');
        await loadLegalMeta();
        setAcceptTerms(false);
        setAcknowledgePrivacy(false);
      } else if (err && typeof err === 'object') {
        if (err.error) setError(err.error);
        else if (err.detail) setError(err.detail);
        else setError('Google login failed. Please try again.');
      } else {
        setError('Google login failed. Please try again.');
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
          <h1 className="auth-title">Create your account</h1>
          <p className="auth-subtitle">Join CUmarketplace for Chandigarh University</p>
        </div>

        {(error || legalLoadError) && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-4)' }}>
            <AlertCircle size={16} aria-hidden="true" />
            <span>{error || legalLoadError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="auth-form">
          <div className="field-group">
            <label htmlFor="username" className="field-label">
              Username
            </label>
            <input
              id="username"
              name="username"
              type="text"
              autoComplete="username"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={formData.username}
              onChange={handleChange}
              className="field-control"
              aria-invalid={fieldErrors.username ? 'true' : undefined}
              aria-describedby={fieldErrors.username ? 'err-username' : undefined}
            />
            {fieldErrors.username && (
              <p id="err-username" className="field-error">
                {fieldErrors.username}
              </p>
            )}
          </div>

          <div className="field-group">
            <label htmlFor="email" className="field-label">
              Email address
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={formData.email}
              onChange={handleChange}
              className="field-control"
              aria-invalid={fieldErrors.email ? 'true' : undefined}
              aria-describedby={fieldErrors.email ? 'err-email' : undefined}
            />
            {fieldErrors.email && (
              <p id="err-email" className="field-error">
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div className="field-group">
            <label htmlFor="mobile_number" className="field-label">
              Mobile number
            </label>
            <input
              id="mobile_number"
              name="mobile_number"
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              required
              value={formData.mobile_number}
              onChange={handleChange}
              className="field-control"
              placeholder="10-digit mobile number"
              aria-invalid={fieldErrors.mobile_number ? 'true' : undefined}
              aria-describedby={fieldErrors.mobile_number ? 'err-mobile' : undefined}
            />
            {fieldErrors.mobile_number && (
              <p id="err-mobile" className="field-error">
                {fieldErrors.mobile_number}
              </p>
            )}
          </div>

          <div className="field-group">
            <label htmlFor="password" className="field-label">
              Password
            </label>
            <div className="auth-password-wrap">
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={formData.password}
                onChange={handleChange}
                className="field-control auth-password-input"
                aria-invalid={fieldErrors.password ? 'true' : undefined}
                aria-describedby={fieldErrors.password ? 'err-password' : undefined}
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
            {fieldErrors.password && (
              <p id="err-password" className="field-error">
                {fieldErrors.password}
              </p>
            )}
          </div>

          <div className="field-group">
            <label htmlFor="confirm_password" className="field-label">
              Confirm Password
            </label>
            <input
              id="confirm_password"
              name="confirm_password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              value={formData.confirm_password}
              onChange={handleChange}
              className="field-control"
              aria-invalid={fieldErrors.confirm_password ? 'true' : undefined}
              aria-describedby={fieldErrors.confirm_password ? 'err-confirm-password' : undefined}
            />
            {fieldErrors.confirm_password && (
              <p id="err-confirm-password" className="field-error">
                {fieldErrors.confirm_password}
              </p>
            )}
          </div>

          <fieldset className="legal-consent-fieldset">
            <legend className="legal-consent-legend">Legal agreements</legend>

            <div className="legal-checkbox-row">
              <input
                id="signup-accept-terms"
                name="accept_terms"
                type="checkbox"
                checked={acceptTerms}
                onChange={(e) => {
                  setAcceptTerms(e.target.checked);
                  if (fieldErrors.accept_terms) {
                    setFieldErrors({ ...fieldErrors, accept_terms: null });
                  }
                }}
                required
                aria-invalid={fieldErrors.accept_terms ? 'true' : undefined}
                aria-describedby={fieldErrors.accept_terms ? 'err-accept-terms' : undefined}
              />
              <label htmlFor="signup-accept-terms" className="legal-checkbox-label">
                I agree to the{' '}
                <Link to="/terms" target="_blank" rel="noopener noreferrer" className="legal-inline-link">
                  Terms of Service
                </Link>
                .
                {legalVersions?.terms_version && (
                  <span className="legal-version-meta"> (v{legalVersions.terms_version})</span>
                )}
              </label>
            </div>
            {fieldErrors.accept_terms && (
              <p id="err-accept-terms" className="field-error">
                {fieldErrors.accept_terms}
              </p>
            )}

            <div className="legal-checkbox-row">
              <input
                id="signup-acknowledge-privacy"
                name="acknowledge_privacy"
                type="checkbox"
                checked={acknowledgePrivacy}
                onChange={(e) => {
                  setAcknowledgePrivacy(e.target.checked);
                  if (fieldErrors.acknowledge_privacy) {
                    setFieldErrors({ ...fieldErrors, acknowledge_privacy: null });
                  }
                }}
                required
                aria-invalid={fieldErrors.acknowledge_privacy ? 'true' : undefined}
                aria-describedby={fieldErrors.acknowledge_privacy ? 'err-acknowledge-privacy' : undefined}
              />
              <label htmlFor="signup-acknowledge-privacy" className="legal-checkbox-label">
                I acknowledge that I have read the{' '}
                <Link to="/privacy-policy" target="_blank" rel="noopener noreferrer" className="legal-inline-link">
                  Privacy Policy
                </Link>
                .
                {legalVersions?.privacy_policy_version && (
                  <span className="legal-version-meta"> (v{legalVersions.privacy_policy_version})</span>
                )}
              </label>
            </div>
            {fieldErrors.acknowledge_privacy && (
              <p id="err-acknowledge-privacy" className="field-error">
                {fieldErrors.acknowledge_privacy}
              </p>
            )}
          </fieldset>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            disabled={loading || !agreementsComplete}
            className="auth-submit-btn"
          >
            {loading ? 'Signing up...' : 'Sign up'}
          </Button>
        </form>

        <div className="auth-divider">or</div>

        <button
          type="button"
          className="auth-btn-google"
          onClick={handleGoogleLogin}
          disabled={loading || !agreementsComplete}
        >
          <img src="https://www.svgrepo.com/show/475656/google-color.svg" alt="" aria-hidden="true" />
          <span>{loading ? 'Please wait...' : 'Continue with Google'}</span>
        </button>

        <div className="auth-footer">
          Already have an account?{' '}
          <Link to="/login" className="auth-link">
            Log in
          </Link>
        </div>
      </div>
    </div>
  );
};

export default Signup;
