import React, { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, FileText, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { authAPI } from '../../api/auth';
import { Button } from '../../components/common/Button';
import { sanitizeReturnPath } from '../../utils/redirect';
import './AcceptTerms.css';

export default function AcceptTerms() {
  const { user, loading: authLoading, acceptLegalAgreements, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [legalMeta, setLegalMeta] = useState(null);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [docsError, setDocsError] = useState('');

  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acknowledgePrivacy, setAcknowledgePrivacy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const destination = sanitizeReturnPath(location.state?.from, '/marketplace');

  const fetchLegalDocs = async (signal) => {
    setLoadingDocs(true);
    setDocsError('');
    try {
      const data = await authAPI.getLegalCurrent({ includeSections: false, signal });
      setLegalMeta(data);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setDocsError(err?.detail || 'Unable to load current Terms of Service and Privacy Policy versions.');
    } finally {
      setLoadingDocs(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    authAPI
      .getLegalCurrent({ includeSections: false, signal: controller.signal })
      .then((data) => {
        if (!active) return;
        setLegalMeta(data);
        setDocsError('');
      })
      .catch((err) => {
        if (!active || err?.name === 'AbortError') return;
        setDocsError(err?.detail || 'Unable to load current Terms of Service and Privacy Policy versions.');
      })
      .finally(() => {
        if (active) setLoadingDocs(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  if (authLoading) {
    return (
      <div className="container" style={{ padding: '4rem 1rem' }}>
        <div className="skeleton" style={{ height: '240px', maxWidth: '640px', margin: '0 auto' }} />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!user.agreement_status?.requires_acceptance) {
    return <Navigate to={destination} replace />;
  }

  const termsVer = legalMeta?.terms_version || user.agreement_status?.current_terms_version || '1.0';
  const privacyVer =
    legalMeta?.privacy_policy_version || user.agreement_status?.current_privacy_policy_version || '1.0';
  const termsEffective = legalMeta?.terms?.effective_date || '2026-12-09';
  const privacyEffective = legalMeta?.privacy_policy?.effective_date || '2026-12-09';

  const canSubmit = acceptTerms && acknowledgePrivacy && !loadingDocs && !docsError && !submitting;

  const handleContinue = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setSubmitError('');

    try {
      await acceptLegalAgreements({
        accept_terms: true,
        acknowledge_privacy: true,
        terms_version: termsVer,
        privacy_policy_version: privacyVer,
      });
      navigate(destination, { replace: true });
    } catch (err) {
      if (err?.terms_version || err?.privacy_policy_version) {
        setSubmitError(
          err.terms_version ||
            err.privacy_policy_version ||
            'Document versions changed. Refreshing current versions...'
        );
        await fetchLegalDocs();
        setAcceptTerms(false);
        setAcknowledgePrivacy(false);
      } else {
        setSubmitError(err?.detail || err?.error || 'Could not record your agreement. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  return (
    <div className="accept-terms-page">
      <div className="accept-terms-card">
        <div className="accept-terms-header">
          <div className="accept-terms-badge" aria-hidden="true">
            <ShieldCheck size={22} />
          </div>
          <h1 className="accept-terms-title">Review Updated Legal Agreements</h1>
          <p className="accept-terms-subtitle">
            Please review and accept our current Terms of Service and acknowledge our Privacy Policy to continue using
            account-based CUmarketplace features.
          </p>
        </div>

        {legalMeta?.is_draft && (
          <div className="accept-terms-draft-note" role="note">
            <FileText size={16} aria-hidden="true" />
            <span>Draft Status Notice: These documents are currently reviewable pre-launch drafts.</span>
          </div>
        )}

        {docsError && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-4)' }}>
            <AlertCircle size={16} aria-hidden="true" />
            <span>{docsError}</span>
          </div>
        )}

        {submitError && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-4)' }}>
            <AlertCircle size={16} aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        <div className="accept-terms-versions">
          <div className="accept-terms-doc-card">
            <div>
              <div className="accept-terms-doc-name">Terms of Service</div>
              <div className="accept-terms-doc-meta">
                Version {termsVer} · Effective {termsEffective}
              </div>
            </div>
            <Link to="/terms" target="_blank" rel="noopener noreferrer" className="accept-terms-doc-link">
              Read Terms
            </Link>
          </div>
          <div className="accept-terms-doc-card">
            <div>
              <div className="accept-terms-doc-name">Privacy Policy</div>
              <div className="accept-terms-doc-meta">
                Version {privacyVer} · Effective {privacyEffective}
              </div>
            </div>
            <Link to="/privacy-policy" target="_blank" rel="noopener noreferrer" className="accept-terms-doc-link">
              Read Policy
            </Link>
          </div>
        </div>

        <form onSubmit={handleContinue} className="accept-terms-form">
          <fieldset className="legal-consent-fieldset">
            <legend className="legal-consent-legend">Required confirmations</legend>

            <div className="legal-checkbox-row">
              <input
                id="accept-terms-checkbox"
                name="accept_terms"
                type="checkbox"
                checked={acceptTerms}
                onChange={(e) => setAcceptTerms(e.target.checked)}
                required
              />
              <label htmlFor="accept-terms-checkbox" className="legal-checkbox-label">
                I agree to the{' '}
                <Link to="/terms" target="_blank" rel="noopener noreferrer" className="legal-inline-link">
                  Terms of Service
                </Link>{' '}
                (v{termsVer}).
              </label>
            </div>

            <div className="legal-checkbox-row">
              <input
                id="acknowledge-privacy-checkbox"
                name="acknowledge_privacy"
                type="checkbox"
                checked={acknowledgePrivacy}
                onChange={(e) => setAcknowledgePrivacy(e.target.checked)}
                required
              />
              <label htmlFor="acknowledge-privacy-checkbox" className="legal-checkbox-label">
                I acknowledge that I have read the{' '}
                <Link to="/privacy-policy" target="_blank" rel="noopener noreferrer" className="legal-inline-link">
                  Privacy Policy
                </Link>{' '}
                (v{privacyVer}).
              </label>
            </div>
          </fieldset>

          <p className="accept-terms-info-note">
            Acceptance is recorded only in PostgreSQL with a server timestamp. If you prefer not to accept right now,
            you may log out and continue browsing public listings as a guest or contact support regarding your account.
          </p>

          <div className="accept-terms-actions">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={!canSubmit}
              className="accept-terms-continue-btn"
            >
              <CheckCircle2 size={17} aria-hidden="true" />
              <span>{submitting ? 'Saving...' : 'Accept & Continue'}</span>
            </Button>
            <Button type="button" variant="outline" size="lg" onClick={handleLogout} disabled={submitting}>
              <LogOut size={16} aria-hidden="true" />
              <span>Log out</span>
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
