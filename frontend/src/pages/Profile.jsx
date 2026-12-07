import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useWishlist } from '../context/useWishlist';
import { Link, useNavigate } from 'react-router-dom';
import { authAPI } from '../api/auth';
import { Button } from '../components/common/Button';
import { AlertCircle, CheckCircle2, LogOut, Edit3, ShieldCheck, GraduationCap, LayoutDashboard, Heart, Store } from 'lucide-react';
import './Auth.css';

const Profile = () => {
  const { user, setUser, refreshUser, logout } = useAuth();
  const { count: wishlistCount } = useWishlist();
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
          ? 'Mobile number updated! Direct phone sharing on existing listings has been disabled until you re-enable it.'
          : 'Mobile number updated successfully!'
      );
      setIsEditingMobile(false);
    } catch (err) {
      if (err.mobile_number) {
        setError(err.mobile_number.join(' '));
      } else {
        setError(err.error || err.detail || 'Failed to update mobile number.');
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
      setSuccess(
        'Mobile number removed. Direct phone sharing has been disabled on your listings.'
      );
      setIsEditingMobile(true);
    } catch (err) {
      setError(err?.mobile_number?.join(' ') || err.error || err.detail || 'Failed to remove mobile number.');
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
      <div className="profile-card">
        <div className="profile-header">
          <div className="profile-identity">
            <div className="profile-avatar" aria-hidden="true">
              {initial}
            </div>
            <div>
              <h1 className="profile-title">{user.username}</h1>
              <p className="profile-sub">Student Account · ID #{user.id}</p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
            {hasPublicSellerProfile && (
              <Link to={`/seller/${user.id}`}>
                <Button variant="outline" size="sm" type="button">
                  <Store size={15} aria-hidden="true" />
                  <span>View Public Profile</span>
                </Button>
              </Link>
            )}
            <Link to="/my-listings">
              <Button variant="primary" size="sm" type="button">
                <LayoutDashboard size={15} aria-hidden="true" />
                <span>My Listings</span>
              </Button>
            </Link>
            <Link to="/wishlist">
              <Button variant="outline" size="sm" type="button">
                <Heart size={15} aria-hidden="true" />
                <span>Wishlist{wishlistCount > 0 ? ` (${wishlistCount})` : ''}</span>
              </Button>
            </Link>
            <Button variant="outline" size="sm" onClick={handleLogout}>
              <LogOut size={15} aria-hidden="true" />
              <span>Log out</span>
            </Button>
          </div>
        </div>

        <div className="profile-body">
          {error && (
            <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-4)' }}>
              <AlertCircle size={16} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="alert alert-success" role="status" style={{ marginBottom: 'var(--space-4)' }}>
              <CheckCircle2 size={16} aria-hidden="true" />
              <span>{success}</span>
            </div>
          )}

          <div className="profile-grid">
            <div className="profile-field">
              <div className="profile-label">Username</div>
              <div className="profile-value">{user.username}</div>
            </div>

            <div className="profile-field">
              <div className="profile-label">Email</div>
              <div className="profile-value">{user.email}</div>
            </div>

            <div className="profile-field profile-field-full">
              <label htmlFor="profile-mobile" className="profile-label" style={{ display: 'block' }}>
                Mobile Number
              </label>

              {isEditingMobile ? (
                <div className="profile-mobile-edit-row">
                  <input
                    id="profile-mobile"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="Enter your 10-digit mobile number"
                    className="field-control"
                  />
                  <Button variant="primary" size="sm" onClick={handleSaveMobile} disabled={isSaving}>
                    {isSaving ? 'Saving...' : 'Save'}
                  </Button>
                  {user.mobile_number && (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleRemoveMobile}
                        disabled={isSaving}
                      >
                        Remove
                      </Button>
                      <Button
                        variant="outline"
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
                <div className="profile-mobile-row">
                  <span className="profile-value">{user.mobile_number}</span>
                  <Button variant="outline" size="sm" onClick={() => setIsEditingMobile(true)}>
                    <Edit3 size={14} aria-hidden="true" />
                    <span>Edit</span>
                  </Button>
                </div>
              )}
              <p className="profile-sub" style={{ marginTop: 'var(--space-2)' }}>
                Phone numbers are hidden by default and only shared on listings where you explicitly enable direct phone contact. Changing or removing your number disables sharing on existing listings until you consent again. Mobile numbers are not separately verified.
              </p>
            </div>

            <div className="profile-field">
              <div className="profile-label">Member Since</div>
              <div className="profile-value">
                {new Date(user.date_joined).toLocaleDateString([], {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                })}
              </div>
            </div>

            <div className="profile-field">
              <div className="profile-label">Student User ID</div>
              <div className="profile-value">#{user.id}</div>
            </div>

            <div className="profile-field profile-field-full">
              <div className="profile-verification-banner">
                <div>
                  <div className="profile-label">Campus Verification Status</div>
                  {user.is_student_verified ? (
                    <span className="profile-verify-badge verified">
                      <ShieldCheck size={14} aria-hidden="true" />
                      <span>University Email Verified</span>
                    </span>
                  ) : (
                    <span className="profile-verify-badge pending">
                      <GraduationCap size={14} aria-hidden="true" />
                      <span>Verification Required</span>
                    </span>
                  )}
                </div>

                {!user.is_student_verified && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => navigate('/verify-student?next=/profile')}
                  >
                    <GraduationCap size={15} aria-hidden="true" />
                    <span>Verify University Email</span>
                  </Button>
                )}
              </div>
              {!hasPublicSellerProfile && (
                <p className="profile-sub" style={{ marginTop: 'var(--space-2)' }}>
                  Verify your university email (or publish an active listing) to activate your public seller profile.
                </p>
              )}
            </div>

            <div className="profile-field">
              <div className="profile-label">University</div>
              <div className="profile-value">
                {user.university?.name || 'Not verified yet'}
              </div>
            </div>

            <div className="profile-field">
              <div className="profile-label">Verified University Email</div>
              <div className="profile-value">
                {user.university_email || 'Not verified yet'}
              </div>
            </div>

            {user.is_student_verified && user.student_verified_at && (
              <div className="profile-field profile-field-full">
                <div className="profile-label">Verified On</div>
                <div className="profile-value">
                  {new Date(user.student_verified_at).toLocaleDateString([], {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Profile;
