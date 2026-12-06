import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  User,
  Calendar,
  MessageSquare,
  AlertCircle,
  CheckCircle2,
  Edit3,
  Trash2,
  XCircle,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { Button } from '../../components/common/Button';
import { Badge } from '../../components/common/Badge';
import { useAuth } from '../../context/AuthContext';
import { requestsAPI } from '../../api/requests';
import { chatAPI } from '../../api/chat';
import RequestFormModal from './RequestFormModal';
import { formatBudgetRange, formatRequestDate } from './utils';
import './Requests.css';

export default function RequestDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, refreshUser } = useAuth();

  const [requestItem, setRequestItem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const loadRequest = async () => {
      try {
        setLoading(true);
        setError('');
        const data = await requestsAPI.getRequest(id);
        if (isMounted) {
          setRequestItem(data);
        }
      } catch (err) {
        if (isMounted) {
          setError(err?.detail || err?.error || 'Request not found or no longer available.');
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };
    loadRequest();
    return () => {
      isMounted = false;
    };
  }, [id]);

  const handleContactStudent = async () => {
    if (!requestItem) return;
    setError('');
    if (!user) {
      navigate('/login', { state: { from: `/requests/${id}` } });
      return;
    }
    if (!user.is_student_verified) {
      navigate(`/verify-student?next=${encodeURIComponent(`/requests/${id}`)}`, {
        state: { from: `/requests/${id}` },
      });
      return;
    }
    if (user.id === requestItem.user_id) {
      setError('You cannot contact yourself on your own request.');
      return;
    }

    try {
      setActionBusy(true);
      const conversation = await chatAPI.createOrGetConversation({
        other_user_id: requestItem.user_id,
        request_id: requestItem.id,
      });
      navigate(`/chat?conv=${conversation.id}`);
    } catch (err) {
      if (err?.code === 'student_verification_required') {
        await refreshUser();
        navigate(`/verify-student?next=${encodeURIComponent(`/requests/${id}`)}`, {
          state: { from: `/requests/${id}` },
        });
        return;
      }
      const msg =
        err?.other_user_id?.[0] ||
        err?.request_id?.[0] ||
        err?.error ||
        err?.detail ||
        'Failed to initiate chat with requester.';
      setError(msg);
    } finally {
      setActionBusy(false);
    }
  };

  const handleStatusUpdate = async (newStatus) => {
    if (!requestItem) return;
    if (user && !user.is_student_verified) {
      navigate(`/verify-student?next=${encodeURIComponent(`/requests/${id}`)}`, {
        state: { from: `/requests/${id}` },
      });
      return;
    }
    try {
      setActionBusy(true);
      setError('');
      const updated = await requestsAPI.updateRequest(requestItem.id, { status: newStatus });
      setRequestItem(updated);
    } catch (err) {
      if (err?.code === 'student_verification_required') {
        await refreshUser();
        navigate(`/verify-student?next=${encodeURIComponent(`/requests/${id}`)}`, {
          state: { from: `/requests/${id}` },
        });
        return;
      }
      setError(err?.detail || err?.error || 'Failed to update status.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!requestItem) return;
    if (!window.confirm('Are you sure you want to delete this request?')) return;
    try {
      setActionBusy(true);
      await requestsAPI.deleteRequest(requestItem.id);
      navigate('/requests');
    } catch (err) {
      setError(err?.detail || err?.error || 'Failed to delete request.');
      setActionBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="container request-details-page">
        <div className="skeleton" style={{ height: '24px', width: '180px', marginBottom: 'var(--space-5)' }} />
        <div className="request-details-card">
          <div className="skeleton" style={{ height: '32px', width: '70%', marginBottom: 'var(--space-4)' }} />
          <div className="skeleton" style={{ height: '22px', width: '40%', marginBottom: 'var(--space-6)' }} />
          <div className="skeleton" style={{ height: '120px', width: '100%' }} />
        </div>
      </div>
    );
  }

  if (!requestItem) {
    return (
      <div className="container request-details-page">
        <div className="empty-state">
          <div className="empty-state-icon">
            <ShieldAlert size={24} aria-hidden="true" />
          </div>
          <h1 className="empty-state-title">Request Unavailable</h1>
          <p className="empty-state-desc">{error || 'This request could not be found.'}</p>
          <Link to="/requests">
            <Button variant="primary">Back to Campus Requests</Button>
          </Link>
        </div>
      </div>
    );
  }

  const isOwner = Boolean(user && requestItem.user_id === user.id);

  return (
    <div className="container request-details-page">
      <Link to="/requests" className="request-details-back">
        <ArrowLeft size={16} aria-hidden="true" />
        <span>Back to Campus Requests</span>
      </Link>

      <article className="request-details-card">
        <div className="request-card-badges" style={{ marginBottom: 'var(--space-4)' }}>
          <span className="request-category-pill">{requestItem.category}</span>
          <Badge type={requestItem.status.toLowerCase()}>{requestItem.status}</Badge>
        </div>

        <h1 className="request-details-title">{requestItem.title}</h1>

        <div className="request-budget-row request-details-budget">
          <span className="request-budget-label">Target Budget</span>
          <strong className="request-budget-value">
            {formatBudgetRange(requestItem.min_budget, requestItem.max_budget)}
          </strong>
        </div>

        <div className="request-details-meta-bar">
          <span className="request-meta-item">
            <User size={15} aria-hidden="true" />
            <span>
              Requested by <strong>{requestItem.requester_username}</strong>
            </span>
          </span>
          <span className="request-meta-item">
            <Calendar size={15} aria-hidden="true" />
            <span>Posted {formatRequestDate(requestItem.created_at)}</span>
          </span>
        </div>

        <div className="request-details-desc-block">
          <h2 className="request-details-section-heading">Request Details</h2>
          <p className="request-details-desc-text">{requestItem.description}</p>
        </div>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-5)' }}>
            <AlertCircle size={16} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="request-details-actions">
          {isOwner ? (
            <div className="request-owner-actions">
              <Button
                variant="outline"
                onClick={() => setShowEditModal(true)}
                disabled={actionBusy}
              >
                <Edit3 size={15} aria-hidden="true" />
                <span>Edit Request</span>
              </Button>
              {requestItem.status === 'OPEN' ? (
                <>
                  <Button
                    variant="secondary"
                    onClick={() => handleStatusUpdate('FULFILLED')}
                    disabled={actionBusy}
                  >
                    <CheckCircle2 size={15} aria-hidden="true" />
                    <span>Mark Fulfilled</span>
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => handleStatusUpdate('CLOSED')}
                    disabled={actionBusy}
                  >
                    <XCircle size={15} aria-hidden="true" />
                    <span>Close Request</span>
                  </Button>
                </>
              ) : (
                <Button
                  variant="outline"
                  onClick={() => handleStatusUpdate('OPEN')}
                  disabled={actionBusy}
                >
                  <RotateCcw size={15} aria-hidden="true" />
                  <span>Reopen Request</span>
                </Button>
              )}
              <Button
                variant="danger"
                onClick={handleDelete}
                disabled={actionBusy}
                style={{ marginLeft: 'auto' }}
              >
                <Trash2 size={15} aria-hidden="true" />
                <span>Delete</span>
              </Button>
            </div>
          ) : (
            <Button
              variant="primary"
              size="lg"
              onClick={handleContactStudent}
              disabled={actionBusy || requestItem.status !== 'OPEN'}
            >
              <MessageSquare size={18} aria-hidden="true" />
              <span>{actionBusy ? 'Connecting...' : 'Contact Student'}</span>
            </Button>
          )}
        </div>
      </article>

      {showEditModal && (
        <RequestFormModal
          initialRequest={requestItem}
          onClose={() => setShowEditModal(false)}
          onSaved={(updated) => {
            setRequestItem(updated);
            setShowEditModal(false);
          }}
        />
      )}
    </div>
  );
}
