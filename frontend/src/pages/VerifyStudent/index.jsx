import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import {
  ShieldCheck,
  GraduationCap,
  Mail,
  KeyRound,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { authAPI } from '../../api/auth';
import { sanitizeReturnPath } from '../../utils/redirect';
import './VerifyStudent.css';

const formatCountdown = (seconds) => {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
};

export default function VerifyStudent() {
  const { user, setUser, refreshUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const returnPath = useMemo(() => {
    const queryNext = searchParams.get('next');
    const stateFrom = location.state?.from;
    return sanitizeReturnPath(queryNext || stateFrom, '/marketplace');
  }, [searchParams, location.state]);

  const [step, setStep] = useState(1);
  const [universities, setUniversities] = useState([]);
  const [selectedUniId, setSelectedUniId] = useState('');
  const [universityEmail, setUniversityEmail] = useState('');
  const [otp, setOtp] = useState('');

  const [initialLoading, setInitialLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const [resendSecondsLeft, setResendSecondsLeft] = useState(0);
  const [expirySecondsLeft, setExpirySecondsLeft] = useState(0);
  const [justVerified, setJustVerified] = useState(false);

  // Hydrate universities & active verification status on mount (never using localStorage for OTPs)
  useEffect(() => {
    let isMounted = true;

    const loadInitial = async () => {
      try {
        setInitialLoading(true);
        const [uniList, statusData] = await Promise.all([
          authAPI.getUniversities(),
          authAPI.getStudentStatus(),
        ]);
        if (!isMounted) return;

        const list = Array.isArray(uniList) ? uniList : [];
        setUniversities(list);

        if (statusData?.is_student_verified) {
          if (!user?.is_student_verified) {
            await refreshUser();
          }
          return;
        }

        if (statusData?.active_challenge) {
          const ch = statusData.active_challenge;
          setSelectedUniId(String(ch.university_id));
          setUniversityEmail(ch.university_email || '');
          setStep(3);

          const nowMs = Date.now();
          if (ch.resend_available_at) {
            const resendDiff = Math.ceil((new Date(ch.resend_available_at).getTime() - nowMs) / 1000);
            setResendSecondsLeft(Math.max(0, resendDiff));
          }
          if (ch.expires_at) {
            const expDiff = Math.ceil((new Date(ch.expires_at).getTime() - nowMs) / 1000);
            setExpirySecondsLeft(Math.max(0, expDiff));
          }
        } else if (list.length > 0) {
          setSelectedUniId(String(list[0].id));
        }
      } catch (err) {
        if (isMounted) {
          setError(err?.detail || err?.error || 'Unable to load university verification options.');
        }
      } finally {
        if (isMounted) setInitialLoading(false);
      }
    };

    loadInitial();
    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Countdown tick for resend cooldown and OTP expiration
  useEffect(() => {
    if (resendSecondsLeft <= 0 && expirySecondsLeft <= 0) return undefined;
    const timer = setInterval(() => {
      setResendSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
      setExpirySecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendSecondsLeft, expirySecondsLeft]);

  const selectedUniversity = useMemo(
    () => universities.find((u) => String(u.id) === String(selectedUniId)) || null,
    [universities, selectedUniId]
  );

  const handleContinueFromUniversity = (e) => {
    e.preventDefault();
    setError('');
    if (!selectedUniversity) {
      setError('Please select your university to continue.');
      return;
    }
    setStep(2);
  };

  const validateClientUniversityEmail = (emailStr) => {
    const cleaned = emailStr.trim().toLowerCase();
    if (!cleaned || !cleaned.includes('@')) {
      return 'Please enter a valid university email address.';
    }
    const parts = cleaned.split('@');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      return 'Please enter a valid university email address.';
    }
    const domain = parts[1];
    const allowed = selectedUniversity?.allowed_domains || [];
    if (allowed.length > 0 && !allowed.includes(domain)) {
      return `Please enter your official ${selectedUniversity.name} email (${allowed.map((d) => `@${d}`).join(', ')}).`;
    }
    return '';
  };

  const handleSendOtp = async (e) => {
    if (e) e.preventDefault();
    setError('');
    setInfoMsg('');

    const emailErr = validateClientUniversityEmail(universityEmail);
    if (emailErr) {
      setError(emailErr);
      return;
    }

    try {
      setSubmitting(true);
      const res = await authAPI.sendStudentOtp({
        university_id: Number(selectedUniId),
        university_email: universityEmail.trim().toLowerCase(),
      });
      setUniversityEmail(universityEmail.trim().toLowerCase());
      setResendSecondsLeft(res?.resend_after ?? 60);
      setExpirySecondsLeft(res?.expires_in ?? 300);
      setOtp('');
      setStep(3);
      setInfoMsg(`A 6-digit verification code has been sent to ${universityEmail.trim().toLowerCase()}.`);
    } catch (err) {
      if (err?.status === 429 && err?.retry_after && err?.code === 'resend_cooldown') {
        setResendSecondsLeft(err.retry_after);
      }
      setError(err?.error || err?.detail || 'Failed to send verification code.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');

    const cleanedOtp = otp.replace(/\D/g, '');
    if (cleanedOtp.length !== 6) {
      setError('Please enter the full 6-digit numeric verification code.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await authAPI.verifyStudentOtp({
        university_email: universityEmail.trim().toLowerCase(),
        otp: cleanedOtp,
      });
      if (res?.user) {
        setUser(res.user);
      } else {
        await refreshUser();
      }
      setJustVerified(true);
      setOtp('');
    } catch (err) {
      setError(err?.error || err?.detail || 'Verification failed. Please check the code and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (initialLoading) {
    return (
      <div className="verify-student-page">
        <div className="verify-student-shell">
          <div className="verify-student-card" style={{ padding: '3rem 2rem', textAlign: 'center' }}>
            <p style={{ color: 'var(--color-text-muted)' }}>Loading university verification...</p>
          </div>
        </div>
      </div>
    );
  }

  // Verified state (either previously verified or just completed)
  if (user?.is_student_verified || justVerified) {
    return (
      <div className="verify-student-page">
        <div className="verify-student-shell">
          <div className="verify-student-card">
            <div className="verify-student-header">
              <div className="verify-student-kicker">
                <ShieldCheck size={14} aria-hidden="true" />
                <span>Campus Status Confirmed</span>
              </div>
              <h1 className="verify-student-title">University Email Verified</h1>
              <p className="verify-student-subtitle">
                You now have full student marketplace access to post listings, submit campus requests, and message peers.
              </p>
            </div>

            <div className="verify-student-body">
              <div className="verify-alert verify-alert-success" role="status">
                <CheckCircle2 size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  {justVerified
                    ? 'Your university email has been verified successfully.'
                    : 'Your account is already verified as a campus student.'}
                </span>
              </div>

              <div className="verify-verified-summary">
                <div className="verify-summary-row">
                  <span className="verify-summary-label">University</span>
                  <span className="verify-summary-val">
                    {user?.university?.name || selectedUniversity?.name || 'Chandigarh University'}
                  </span>
                </div>
                <div className="verify-summary-row">
                  <span className="verify-summary-label">Verified Email</span>
                  <span className="verify-summary-val">{user?.university_email || universityEmail}</span>
                </div>
                {user?.student_verified_at && (
                  <div className="verify-summary-row">
                    <span className="verify-summary-label">Verified On</span>
                    <span className="verify-summary-val">
                      {new Date(user.student_verified_at).toLocaleDateString([], {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                className="verify-btn-primary"
                onClick={() => navigate(returnPath, { replace: true })}
              >
                <span>Continue to Marketplace</span>
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="verify-student-page">
      <div className="verify-student-shell">
        <div className="verify-student-card">
          <div className="verify-student-header">
            <div className="verify-student-kicker">
              <GraduationCap size={14} aria-hidden="true" />
              <span>Student Verification</span>
            </div>
            <h1 className="verify-student-title">Verify Your University Email</h1>
            <p className="verify-student-subtitle">
              Keep CUmarketplace trusted and student-exclusive. Verify your official campus inbox once to sell, post requests, and chat.
            </p>
          </div>

          <div className="verify-student-steps" aria-label="Verification progress">
            <div className={`verify-step-pill ${step === 1 ? 'active' : step > 1 ? 'done' : ''}`}>
              <span className="verify-step-num">1</span>
              <span>University</span>
            </div>
            <div className={`verify-step-pill ${step === 2 ? 'active' : step > 2 ? 'done' : ''}`}>
              <span className="verify-step-num">2</span>
              <span>Campus Email</span>
            </div>
            <div className={`verify-step-pill ${step === 3 ? 'active' : ''}`}>
              <span className="verify-step-num">3</span>
              <span>6-Digit Code</span>
            </div>
          </div>

          <div className="verify-student-body">
            {error && (
              <div className="verify-alert verify-alert-error" role="alert">
                <AlertCircle size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{error}</span>
              </div>
            )}

            {infoMsg && (
              <div className="verify-alert verify-alert-info" role="status">
                <Mail size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{infoMsg}</span>
              </div>
            )}

            {step === 1 && (
              <form onSubmit={handleContinueFromUniversity}>
                <div className="verify-form-group">
                  <label htmlFor="university-select" className="verify-label">
                    Select Your University
                  </label>
                  <p className="verify-hint">
                    Choose the institution whose official student email inbox you have access to.
                  </p>
                  <select
                    id="university-select"
                    className="verify-select"
                    value={selectedUniId}
                    onChange={(e) => setSelectedUniId(e.target.value)}
                    required
                  >
                    {universities.map((uni) => (
                      <option key={uni.id} value={uni.id}>
                        {uni.name} ({uni.city}, {uni.state})
                      </option>
                    ))}
                  </select>
                </div>

                {selectedUniversity && (
                  <div className="verify-uni-card">
                    <div className="verify-uni-name">{selectedUniversity.name}</div>
                    <div className="verify-uni-meta">
                      {selectedUniversity.city}, {selectedUniversity.state}
                    </div>
                    {(selectedUniversity.allowed_domains || []).map((domain) => (
                      <span key={domain} className="verify-domain-badge">
                        @{domain}
                      </span>
                    ))}
                  </div>
                )}

                <button type="submit" className="verify-btn-primary" disabled={!selectedUniversity}>
                  <span>Continue</span>
                  <ArrowRight size={17} aria-hidden="true" />
                </button>
              </form>
            )}

            {step === 2 && (
              <form onSubmit={handleSendOtp}>
                <div className="verify-form-group">
                  <label htmlFor="university-email-input" className="verify-label">
                    Official University Email Address
                  </label>
                  <p className="verify-hint">
                    Enter your {selectedUniversity?.name || 'university'} email ending in{' '}
                    <strong>
                      {(selectedUniversity?.allowed_domains || ['cuchd.in']).map((d) => `@${d}`).join(', ')}
                    </strong>
                    . Your private login email stays unchanged.
                  </p>
                  <input
                    id="university-email-input"
                    type="email"
                    autoComplete="email"
                    className="verify-input"
                    placeholder={`e.g. 22bcs1234@${selectedUniversity?.allowed_domains?.[0] || 'cuchd.in'}`}
                    value={universityEmail}
                    onChange={(e) => setUniversityEmail(e.target.value)}
                    required
                  />
                </div>

                <button type="submit" className="verify-btn-primary" disabled={submitting}>
                  <Mail size={17} aria-hidden="true" />
                  <span>{submitting ? 'Sending Code...' : 'Send Verification Code'}</span>
                </button>

                <div className="verify-actions-row">
                  <button
                    type="button"
                    className="verify-btn-secondary"
                    onClick={() => {
                      setError('');
                      setStep(1);
                    }}
                  >
                    <ArrowLeft size={15} aria-hidden="true" />
                    <span>Change University</span>
                  </button>
                </div>
              </form>
            )}

            {step === 3 && (
              <form onSubmit={handleVerifyOtp}>
                <div className="verify-form-group">
                  <label htmlFor="student-otp-input" className="verify-label">
                    Enter 6-Digit Verification Code
                  </label>
                  <p id="otp-hint" className="verify-hint">
                    Check your inbox at <strong>{universityEmail}</strong> (including Junk/Spam in Outlook). Enter the 6-digit code below.
                  </p>
                  <input
                    id="student-otp-input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="\d{6}"
                    maxLength={6}
                    aria-describedby="otp-hint"
                    className="verify-input verify-otp-input"
                    placeholder="••••••"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    required
                  />

                  <div className="verify-timer-row">
                    <span>
                      {expirySecondsLeft > 0
                        ? `Code expires in ${formatCountdown(expirySecondsLeft)}`
                        : 'Code may have expired — request a new one if needed.'}
                    </span>
                    <span>
                      {resendSecondsLeft > 0
                        ? `Resend available in ${resendSecondsLeft}s`
                        : 'Ready to resend'}
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  className="verify-btn-primary"
                  disabled={submitting || otp.length !== 6}
                >
                  <KeyRound size={17} aria-hidden="true" />
                  <span>{submitting ? 'Verifying...' : 'Verify University Email'}</span>
                </button>

                <div className="verify-actions-row">
                  <button
                    type="button"
                    className="verify-btn-secondary"
                    onClick={() => {
                      setError('');
                      setInfoMsg('');
                      setStep(2);
                    }}
                  >
                    <ArrowLeft size={15} aria-hidden="true" />
                    <span>Change Email</span>
                  </button>

                  <button
                    type="button"
                    className="verify-btn-secondary"
                    disabled={submitting || resendSecondsLeft > 0}
                    onClick={() => handleSendOtp()}
                  >
                    <RefreshCw size={14} aria-hidden="true" />
                    <span>
                      {resendSecondsLeft > 0 ? `Resend (${resendSecondsLeft}s)` : 'Resend Code'}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
