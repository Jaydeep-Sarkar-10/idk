import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { Link, useNavigate } from 'react-router-dom';
import { authAPI } from '../api/auth';
import { Button } from '../components/common/Button';
import { AlertCircle, CheckCircle2, BadgeCheck, X, ArrowLeft } from 'lucide-react';
import './Auth.css';

const formatDate = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
};

const Profile = () => {
  const { user, setUser, refreshUser, logout } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    refreshUser();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [isEditingMobile, setIsEditingMobile] = useState(!user?.mobile_number);
  const [mobileNumber, setMobileNumber] = useState(user?.mobile_number || '');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const handleSaveMobile = async () => {
    setError('');
    setSuccess('');

    if (!mobileNumber) {
      setError('Mobile number is required.');
      return;
    }

    if (!/^\d+$/.test(mobileNumber)) {
      setError('Mobile number must contain only digits.');
      return;
    }

    const previousMobile = user?.mobile_number || '';
    setIsSaving(true);
    try {
      const token = localStorage.getItem('access_token');
      const updatedUser = await authAPI.updateMe(token, { mobile_number: mobileNumber });
      setUser(updatedUser);
      setSuccess(
        previousMobile && previousMobile !== updatedUser.mobile_number
          ? 'Phone number updated. Sharing on existing listings is disabled until you re-enable it.'
          : 'Phone number saved.'
      );
      setIsEditingMobile(false);
    } catch (err) {
      if (err.mobile_number) {
        setError(err.mobile_number.join(' '));
      } else {
        setError(err.error || err.detail || 'Failed to update phone number.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveMobile = async () => {
    setError('');
    setSuccess('');
    setIsSaving(true);
    try {
      const token = localStorage.getItem('access_token');
      const updatedUser = await authAPI.updateMe(token, { mobile_number: null });
      setUser(updatedUser);
      setMobileNumber('');
      setSuccess('Phone number removed.');
      setIsEditingMobile(true);
    } catch (err) {
      setError(err?.mobile_number?.join(' ') || err.error || err.detail || 'Failed to remove phone number.');
    } finally {
      setIsSaving(false);
    }
  };

  if (!user) return null;

  const initial = user.username?.charAt(0).toUpperCase() || 'U';
  const hasPublicSellerProfile =
    typeof user.has_public_seller_profile === 'boolean'
      ? user.has_public_seller_profile
      : Boolean(user.is_student_verified && user.university);

  return (
    <div className="container profile-page">
      <Link to="/" className="profile-back-link">
        <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />
        <span>Home</span>
      </Link>

      <header className="profile-header">
        <div className="profile-identity">
          <div className="profile-avatar" aria-hidden="true">
            {initial}
          </div>
          <div className="profile-identity-copy">
            <h1 className="profile-title">{user.username}</h1>
            <p className="profile-sub">
              {user.is_student_verified ? (
                <span className="profile-verified-inline">
                  <BadgeCheck size={14} aria-hidden="true" />
                  <span>Verified student</span>
                </span>
              ) : (
                <span>Unverified account</span>
              )}
              {user.university?.name && <span>· {user.university.name}</span>}
              <span>· Joined {formatDate(user.date_joined)}</span>
            </p>
          </div>
        </div>

        <div className="profile-header-actions">
          {hasPublicSellerProfile && (
            <Link to={`/seller/${user.id}`} className="profile-text-action">
              Public profile
            </Link>
          )}
          <Button variant="outline" size="sm" onClick={handleLogout}>
            Log out
          </Button>
        </div>
      </header>

      {error && (
        <div className="alert alert-error profile-alert" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span style={{ flex: 1 }}>{error}</span>
          <button type="button" className="profile-dismiss" onClick={() => setError('')} aria-label="Dismiss">
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      {success && (
        <div className="alert alert-success profile-alert" role="status">
          <CheckCircle2 size={16} aria-hidden="true" />
          <span style={{ flex: 1 }}>{success}</span>
          <button type="button" className="profile-dismiss" onClick={() => setSuccess('')} aria-label="Dismiss">
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      <section className="profile-section" aria-labelledby="profile-contact-heading">
        <h2 id="profile-contact-heading" className="profile-section-heading">Contact</h2>
        <dl className="profile-rows">
          <div className="profile-row">
            <dt className="profile-row-label">
              <label htmlFor="profile-mobile">Phone number</label>
            </dt>
            <dd className="profile-row-value">
              {isEditingMobile ? (
                <div className="profile-mobile-edit-row">
                  <input
                    id="profile-mobile"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="field-control profile-mobile-input"
                  />
                  <Button variant="primary" size="sm" onClick={handleSaveMobile} disabled={isSaving}>
                    {isSaving ? 'Saving…' : 'Save'}
                  </Button>
                  {user.mobile_number && (
                    <>
                      <Button variant="outline" size="sm" onClick={handleRemoveMobile} disabled={isSaving}>
                        Remove
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setIsEditingMobile(false);
                          setMobileNumber(user.mobile_number);
                          setError('');
                          setSuccess('');
                        }}
                      >
                        Cancel
                      </Button>
                    </>
                  )}
                </div>
              ) : (
                <div className="profile-inline-value">
                  <span className="profile-tabular">{user.mobile_number}</span>
                  <button
                    type="button"
                    className="profile-inline-btn"
                    onClick={() => setIsEditingMobile(true)}
                  >
                    Edit
                  </button>
                </div>
              )}
              <p className="profile-row-note">
                Hidden by default; only shared on listings where you enable direct phone contact.
              </p>
            </dd>
          </div>
        </dl>
      </section>

      <section className="profile-section" aria-labelledby="profile-account-heading">
        <h2 id="profile-account-heading" className="profile-section-heading">Account</h2>
        <dl className="profile-rows">
          <div className="profile-row">
            <dt className="profile-row-label">Username</dt>
            <dd className="profile-row-value">{user.username}</dd>
          </div>

          <div className="profile-row">
            <dt className="profile-row-label">Email</dt>
            <dd className="profile-row-value">{user.email}</dd>
          </div>

          {!user.is_student_verified && (
            <div className="profile-row">
              <dt className="profile-row-label">Verification</dt>
              <dd className="profile-row-value">
                <div className="profile-inline-value">
                  <span className="profile-muted">Not verified yet</span>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => navigate('/verify-student?next=/profile')}
                  >
                    Verify university email
                  </Button>
                </div>
              </dd>
            </div>
          )}
        </dl>
      </section>
    </div>
  );
};

export default Profile;
