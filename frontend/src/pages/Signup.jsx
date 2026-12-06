import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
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
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    if (fieldErrors[e.target.name]) {
      setFieldErrors({ ...fieldErrors, [e.target.name]: null });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setFieldErrors({});

    try {
      await signup(formData);
      navigate('/');
    } catch (err) {
      if (err && typeof err === 'object') {
        if (err.detail) setError(err.detail);
        else setFieldErrors(err);
      } else {
        setError('Signup failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);
    setFieldErrors({});

    try {
      const result = await signInWithPopup(auth, googleProvider);
      const idToken = await result.user.getIdToken();
      await googleLogin(idToken);
      navigate('/');
    } catch (err) {
      if (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') {
        console.log('Google login cancelled by user');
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
          <p className="auth-subtitle">Join the Sasta OLX campus marketplace</p>
        </div>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-4)' }}>
            <AlertCircle size={16} aria-hidden="true" />
            <span>{error}</span>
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

          <Button type="submit" variant="primary" size="lg" disabled={loading} className="auth-submit-btn">
            {loading ? 'Signing up...' : 'Sign up'}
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
