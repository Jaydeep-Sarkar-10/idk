import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { sanitizeReturnPath } from '../utils/redirect';

const VerifiedStudentRoute = () => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="container" style={{ padding: '4rem 1rem' }}>
        <div className="skeleton" style={{ height: '180px', maxWidth: '640px', margin: '0 auto' }} />
      </div>
    );
  }

  const targetPath = sanitizeReturnPath(`${location.pathname}${location.search}`, '/marketplace');

  if (!user) {
    return <Navigate to="/login" state={{ from: targetPath }} replace />;
  }

  if (user.agreement_status?.requires_acceptance && location.pathname !== '/accept-terms') {
    return <Navigate to="/accept-terms" state={{ from: targetPath }} replace />;
  }

  if (!user.is_student_verified) {
    return (
      <Navigate
        to={`/verify-student?next=${encodeURIComponent(targetPath)}`}
        state={{ from: targetPath }}
        replace
      />
    );
  }

  return <Outlet />;
};

export default VerifiedStudentRoute;
