import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { authAPI } from '../api/auth';
import { Button } from '../components/common/Button';
import { AlertCircle, CheckCircle2, LogOut, Edit3 } from 'lucide-react';
import './Auth.css';

const Profile = () => {
  const { user, setUser, logout } = useAuth();
  const navigate = useNavigate();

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

    setIsSaving(true);
    try {
      const token = localStorage.getItem('access_token');
      const updatedUser = await authAPI.updateMe(token, { mobile_number: mobileNumber });
      setUser(updatedUser);
      setSuccess('Mobile number updated successfully!');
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

  if (!user) return null;

  const initial = user.username?.charAt(0).toUpperCase() || 'U';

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

          <Button variant="outline" size="sm" onClick={handleLogout}>
            <LogOut size={15} aria-hidden="true" />
            <span>Log out</span>
          </Button>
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
          </div>
        </div>
      </div>
    </div>
  );
};

export default Profile;
