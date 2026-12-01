import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  User,
  Calendar,
  IndianRupee,
  MessageSquare,
  AlertCircle,
  CheckCircle2,
  Edit3,
  Trash2,
  XCircle,
  RotateCcw,
} from 'lucide-react';
import { Button } from '../../components/common/Button';
import { useAuth } from '../../context/AuthContext';
import { requestsAPI } from '../../api/requests';
import { chatAPI } from '../../api/chat';
import RequestFormModal from './RequestFormModal';
import { formatBudgetRange, formatRequestDate } from './utils';
import './Requests.css';

export default function RequestDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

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
    try {
      setActionBusy(true);
      setError('');
      const updated = await requestsAPI.updateRequest(requestItem.id, { status: newStatus });
      setRequestItem(updated);
    } catch (err) {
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
        <p>Loading request details...</p>
      </div>
    );
  }

  if (!requestItem) {
    return (
      <div className="container request-details-page">
        <div className="requests-state-box">
          <h2>Request Unavailable</h2>
          <p style={{ color: 'var(--color-text-muted)', margin: '0.5rem 0 1.25rem' }}>
            {error || 'This request could not be found.'}
          </p>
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
        <ArrowLeft size={16} />
        Back to Campus Requests
      </Link>

      <div className="request-details-card">
        <div className="request-card-top" style={{ marginBottom: '1rem' }}>
          <span className="request-category-pill">{requestItem.category}</span>
          <span className={`request-status-pill ${requestItem.status.toLowerCase()}`}>
            {requestItem.status}
          </span>
        </div>

        <h1 style={{ fontSize: 'var(--font-size-3xl)', fontWeight: 800, marginBottom: '1rem' }}>
          {requestItem.title}
        </h1>

        <div className="request-budget-box" style={{ fontSize: 'var(--font-size-base)', marginBottom: '1.5rem' }}>
          <IndianRupee size={16} />
          <span>Budget: {formatBudgetRange(requestItem.min_budget, requestItem.max_budget)}</span>
        </div>

        <div
          style={{
            display: 'flex',
            gap: '1.5rem',
            flexWrap: 'wrap',
            padding: '1rem 0',
            borderTop: '1px solid var(--color-border)',
            borderBottom: '1px solid var(--color-border)',
            marginBottom: '1.5rem',
            fontSize: 'var(--font-size-sm)',
          }}
        >
          <span className="request-meta-item">
            <User size={16} />
            Requested by <strong>{requestItem.requester_username}</strong>
          </span>
          <span className="request-meta-item">
            <Calendar size={16} />
            Posted on {formatRequestDate(requestItem.created_at)}
          </span>
        </div>

        <div style={{ marginBottom: '2rem' }}>
          <h3 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 700, marginBottom: '0.5rem' }}>
            Request Details
          </h3>
          <p style={{ color: 'var(--color-text-muted)', whiteSpace: 'pre-wrap', lineHeight: 1.65 }}>
            {requestItem.description}
          </p>
        </div>

        {error && (
          <div
            style={{
              background: '#fee2e2',
              color: '#b91c1c',
              padding: '0.75rem 1rem',
              borderRadius: 'var(--radius-md)',
              marginBottom: '1rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontSize: 'var(--font-size-sm)',
            }}
          >
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        <div className="request-card-actions">
          {isOwner ? (
            <div className="request-owner-actions">
              <Button
                variant="outline"
                onClick={() => setShowEditModal(true)}
                disabled={actionBusy}
              >
                <Edit3 size={15} style={{ marginRight: '6px' }} />
                Edit Request
              </Button>
              {requestItem.status === 'OPEN' ? (
                <>
                  <Button
                    variant="primary"
                    onClick={() => handleStatusUpdate('FULFILLED')}
                    disabled={actionBusy}
                  >
                    <CheckCircle2 size={15} style={{ marginRight: '6px' }} />
                    Mark Fulfilled
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => handleStatusUpdate('CLOSED')}
                    disabled={actionBusy}
                  >
                    <XCircle size={15} style={{ marginRight: '6px' }} />
                    Close Request
                  </Button>
                </>
              ) : (
                <Button
                  variant="outline"
                  onClick={() => handleStatusUpdate('OPEN')}
                  disabled={actionBusy}
                >
                  <RotateCcw size={15} style={{ marginRight: '6px' }} />
                  Reopen Request
                </Button>
              )}
              <Button
                variant="outline"
                onClick={handleDelete}
                disabled={actionBusy}
                style={{ color: '#b91c1c', borderColor: '#fecaca', marginLeft: 'auto' }}
              >
                <Trash2 size={15} style={{ marginRight: '6px' }} />
                Delete
              </Button>
            </div>
          ) : (
            <Button
              variant="primary"
              onClick={handleContactStudent}
              disabled={actionBusy || requestItem.status !== 'OPEN'}
              style={{ padding: '12px 24px', fontSize: 'var(--font-size-base)' }}
            >
              <MessageSquare size={18} style={{ marginRight: '8px' }} />
              {actionBusy ? 'Connecting...' : 'Contact Student'}
            </Button>
          )}
        </div>
      </div>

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
