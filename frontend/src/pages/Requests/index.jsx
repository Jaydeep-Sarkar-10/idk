import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search,
  Plus,
  MessageSquare,
  User,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Edit3,
  Trash2,
  XCircle,
  RotateCcw,
  Megaphone,
  X,
} from 'lucide-react';
import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { Badge } from '../../components/common/Badge';
import { categories } from '../../data/categories';
import { useAuth } from '../../context/AuthContext';
import { requestsAPI } from '../../api/requests';
import { chatAPI } from '../../api/chat';
import RequestFormModal from './RequestFormModal';
import { formatBudgetRange, formatRequestDate } from './utils';
import './Requests.css';

const SKELETON_COUNT = 6;

export default function Requests() {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('browse');
  const [requests, setRequests] = useState([]);
  const [myRequests, setMyRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [page, setPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [minBudget, setMinBudget] = useState('');
  const [maxBudget, setMaxBudget] = useState('');

  const [showModal, setShowModal] = useState(false);
  const [editingRequest, setEditingRequest] = useState(null);
  const [busyRequestId, setBusyRequestId] = useState(null);

  const fetchOpenRequests = useCallback(
    async (targetPage = 1, append = false) => {
      try {
        if (append) {
          setLoadingMore(true);
        } else {
          setLoading(true);
        }
        setError('');
        const data = await requestsAPI.getRequests({
          category,
          search,
          min_budget: minBudget,
          max_budget: maxBudget,
          page: targetPage,
        });
        const items = Array.isArray(data) ? data : data.results || [];
        setRequests((prev) => (append ? [...prev, ...items] : items));
        setHasNextPage(Boolean(data?.next));
        setPage(targetPage);
      } catch (err) {
        setError(err?.detail || err?.error || 'Failed to load campus requests.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [category, search, minBudget, maxBudget]
  );

  const fetchMyRequests = useCallback(async () => {
    if (!user) return;
    try {
      setLoading(true);
      setError('');
      const data = await requestsAPI.getMyRequests();
      setMyRequests(Array.isArray(data) ? data : data.results || []);
    } catch (err) {
      setError(err?.detail || err?.error || 'Failed to load your requests.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (activeTab === 'browse') {
      const timer = setTimeout(() => {
        fetchOpenRequests(1, false);
      }, 200);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => {
      fetchMyRequests();
    }, 0);
    return () => clearTimeout(timer);
  }, [activeTab, fetchOpenRequests, fetchMyRequests]);

  const handleOpenPostModal = () => {
    if (!user) {
      navigate('/login', { state: { from: '/requests' } });
      return;
    }
    if (!user.is_student_verified) {
      navigate('/verify-student?next=/requests', { state: { from: '/requests' } });
      return;
    }
    setEditingRequest(null);
    setShowModal(true);
  };

  const handleTabSwitch = (tab) => {
    if (tab === 'my' && !user) {
      navigate('/login', { state: { from: '/requests' } });
      return;
    }
    setError('');
    setActiveTab(tab);
  };

  const handleRequestSaved = () => {
    const wasEditing = Boolean(editingRequest);
    setShowModal(false);
    setEditingRequest(null);
    setFeedback(wasEditing ? 'Request updated successfully.' : 'Your request has been posted.');
    if (activeTab === 'browse') {
      fetchOpenRequests(1, false);
    } else {
      fetchMyRequests();
    }
  };

  const handleContactStudent = async (reqItem) => {
    setError('');
    if (!user) {
      navigate('/login', { state: { from: '/requests' } });
      return;
    }
    if (!user.is_student_verified) {
      navigate('/verify-student?next=/requests', { state: { from: '/requests' } });
      return;
    }
    if (user.id === reqItem.user_id) {
      setError('You cannot contact yourself on your own request.');
      return;
    }

    try {
      setBusyRequestId(reqItem.id);
      const conversation = await chatAPI.createOrGetConversation({
        other_user_id: reqItem.user_id,
        request_id: reqItem.id,
      });
      navigate(`/chat?conv=${conversation.id}`);
    } catch (err) {
      if (err?.code === 'student_verification_required') {
        await refreshUser();
        navigate('/verify-student?next=/requests', { state: { from: '/requests' } });
        return;
      }
      const msg =
        err?.other_user_id?.[0] ||
        err?.request_id?.[0] ||
        err?.error ||
        err?.detail ||
        'Unable to start conversation.';
      setError(msg);
    } finally {
      setBusyRequestId(null);
    }
  };

  const handleStatusUpdate = async (reqItem, newStatus) => {
    if (user && !user.is_student_verified) {
      navigate('/verify-student?next=/requests', { state: { from: '/requests' } });
      return;
    }
    try {
      setBusyRequestId(reqItem.id);
      setError('');
      await requestsAPI.updateRequest(reqItem.id, { status: newStatus });
      setFeedback(`Request marked as ${newStatus.toLowerCase()}.`);
      if (activeTab === 'browse') {
        fetchOpenRequests(1, false);
      } else {
        fetchMyRequests();
      }
    } catch (err) {
      if (err?.code === 'student_verification_required') {
        await refreshUser();
        navigate('/verify-student?next=/requests', { state: { from: '/requests' } });
        return;
      }
      setError(err?.detail || err?.error || 'Failed to update request status.');
    } finally {
      setBusyRequestId(null);
    }
  };

  const handleDeleteRequest = async (reqItem) => {
    if (!window.confirm('Are you sure you want to delete this request?')) return;
    try {
      setBusyRequestId(reqItem.id);
      setError('');
      await requestsAPI.deleteRequest(reqItem.id);
      setFeedback('Request deleted.');
      if (activeTab === 'browse') {
        fetchOpenRequests(1, false);
      } else {
        fetchMyRequests();
      }
    } catch (err) {
      setError(err?.detail || err?.error || 'Failed to delete request.');
    } finally {
      setBusyRequestId(null);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setCategory('ALL');
    setMinBudget('');
    setMaxBudget('');
  };

  const hasFilters = Boolean(search) || category !== 'ALL' || Boolean(minBudget) || Boolean(maxBudget);
  const displayedItems = activeTab === 'browse' ? requests : myRequests;

  return (
    <div className="container requests-page">
      <section className="requests-header-card">
        <div className="requests-header-copy">
          <span className="requests-eyebrow">Student Wanted Board</span>
          <h1 className="requests-title">Campus Requests</h1>
          <p className="requests-subtitle">
            Looking for something? Post a request and let the campus community help you find it.
          </p>
        </div>
        <Button variant="primary" size="lg" className="requests-post-btn" onClick={handleOpenPostModal}>
          <Plus size={18} aria-hidden="true" />
          <span>Post a Request</span>
        </Button>
      </section>

      <div className="tabs-bar" role="tablist" aria-label="Campus requests view">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'browse'}
          className={`tab-item ${activeTab === 'browse' ? 'active' : ''}`}
          onClick={() => handleTabSwitch('browse')}
        >
          Browse Open Requests
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'my'}
          className={`tab-item ${activeTab === 'my' ? 'active' : ''}`}
          onClick={() => handleTabSwitch('my')}
        >
          My Requests
        </button>
      </div>

      {feedback && (
        <div
          className="alert alert-success"
          role="status"
          style={{ marginBottom: 'var(--space-5)', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            <CheckCircle2 size={16} aria-hidden="true" />
            <span>{feedback}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback('')}
            className="icon-btn"
            aria-label="Dismiss notification"
            style={{ width: '28px', height: '28px' }}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-5)' }}>
          <AlertCircle size={16} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {activeTab === 'browse' && (
        <search className="requests-toolbar-wrap">
          <div className="requests-toolbar">
            <div className="requests-search-wrap">
              <Search size={16} className="requests-search-icon" aria-hidden="true" />
              <input
                type="search"
                aria-label="Search requests"
                placeholder="Search requests by title or description..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="icon-btn"
                  aria-label="Clear search"
                  style={{ width: '28px', height: '28px' }}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>

            <select
              className="field-control"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Filter by category"
            >
              <option value="ALL">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>

            <input
              type="number"
              min="0"
              placeholder="Min budget (₹)"
              aria-label="Minimum budget"
              className="field-control"
              value={minBudget}
              onChange={(e) => setMinBudget(e.target.value)}
            />

            <input
              type="number"
              min="0"
              placeholder="Max budget (₹)"
              aria-label="Maximum budget"
              className="field-control"
              value={maxBudget}
              onChange={(e) => setMaxBudget(e.target.value)}
            />

            {hasFilters && (
              <Button variant="outline" onClick={resetFilters}>
                Reset
              </Button>
            )}
          </div>
        </search>
      )}

      {loading ? (
        <div className="requests-grid" aria-busy="true" aria-label="Loading campus requests">
          {Array.from({ length: SKELETON_COUNT }).map((_, idx) => (
            <div key={idx} className="request-skeleton-card">
              <div className="skeleton" style={{ height: '22px', width: '75%' }} />
              <div className="skeleton" style={{ height: '18px', width: '48%' }} />
              <div className="skeleton" style={{ height: '54px', width: '100%' }} />
              <div className="skeleton" style={{ height: '34px', width: '45%' }} />
              <div className="skeleton" style={{ height: '38px', width: '100%', marginTop: 'auto' }} />
            </div>
          ))}
        </div>
      ) : displayedItems.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Megaphone size={24} aria-hidden="true" />
          </div>
          <h2 className="empty-state-title">
            {activeTab === 'my'
              ? 'You have not posted any requests yet'
              : 'No matching campus requests found'}
          </h2>
          <p className="empty-state-desc">
            {activeTab === 'my'
              ? 'Looking for a textbook, bicycle, or hostel item? Post your first request for the campus.'
              : 'Try adjusting your search filters or be the first student to post a request.'}
          </p>
          <div className="empty-actions">
            <Button variant="primary" onClick={handleOpenPostModal}>
              Post a Request
            </Button>
            {hasFilters && activeTab === 'browse' && (
              <Button variant="outline" onClick={resetFilters}>
                Clear Filters
              </Button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="requests-grid">
            {displayedItems.map((item) => {
              const isOwner = Boolean(user && item.user_id === user.id);
              const isBusy = busyRequestId === item.id;

              return (
                <Card key={item.id} className="request-card">
                  {/* 1. Request Title */}
                  <Link to={`/requests/${item.id}`} className="request-title-link">
                    <h2 className="request-card-title">{item.title}</h2>
                  </Link>

                  {/* 2. Category and Status */}
                  <div className="request-card-badges">
                    <span className="request-category-pill" title={item.category}>
                      {item.category}
                    </span>
                    <Badge type={item.status.toLowerCase()}>{item.status}</Badge>
                  </div>

                  {/* 3. Description Preview */}
                  <p className="request-card-desc">{item.description}</p>

                  {/* 4. Budget Range */}
                  <div className="request-budget-row">
                    <span className="request-budget-label">Budget</span>
                    <strong className="request-budget-value">
                      {formatBudgetRange(item.min_budget, item.max_budget)}
                    </strong>
                  </div>

                  {/* 5. Requester Info & Date */}
                  <div className="request-card-meta">
                    <span className="request-meta-item">
                      <User size={14} aria-hidden="true" />
                      <span>{item.requester_username}</span>
                    </span>
                    <span className="request-meta-item">
                      <Calendar size={14} aria-hidden="true" />
                      <span>{formatRequestDate(item.created_at)}</span>
                    </span>
                  </div>

                  {/* 6. Actions */}
                  <div className="request-card-actions">
                    {isOwner ? (
                      <div className="request-owner-actions">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setEditingRequest(item);
                            setShowModal(true);
                          }}
                          disabled={isBusy}
                        >
                          <Edit3 size={13} aria-hidden="true" />
                          <span>Edit</span>
                        </Button>

                        {item.status === 'OPEN' ? (
                          <>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleStatusUpdate(item, 'FULFILLED')}
                              disabled={isBusy}
                            >
                              <CheckCircle2 size={13} aria-hidden="true" />
                              <span>Fulfill</span>
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleStatusUpdate(item, 'CLOSED')}
                              disabled={isBusy}
                            >
                              <XCircle size={13} aria-hidden="true" />
                              <span>Close</span>
                            </Button>
                          </>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleStatusUpdate(item, 'OPEN')}
                            disabled={isBusy}
                          >
                            <RotateCcw size={13} aria-hidden="true" />
                            <span>Reopen</span>
                          </Button>
                        )}

                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => handleDeleteRequest(item)}
                          disabled={isBusy}
                          aria-label={`Delete ${item.title}`}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                          <span>Delete</span>
                        </Button>
                      </div>
                    ) : (
                      <>
                        <Button
                          variant="primary"
                          size="sm"
                          className="request-contact-btn"
                          onClick={() => handleContactStudent(item)}
                          disabled={isBusy || item.status !== 'OPEN'}
                        >
                          <MessageSquare size={15} aria-hidden="true" />
                          <span>{isBusy ? 'Connecting...' : 'Contact Student'}</span>
                        </Button>
                        <Link to={`/requests/${item.id}`}>
                          <Button variant="outline" size="sm">
                            Details
                          </Button>
                        </Link>
                      </>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>

          {activeTab === 'browse' && hasNextPage && (
            <div className="requests-load-more">
              <Button
                variant="outline"
                onClick={() => fetchOpenRequests(page + 1, true)}
                disabled={loadingMore}
              >
                {loadingMore ? 'Loading more...' : 'Load More Requests'}
              </Button>
            </div>
          )}
        </>
      )}

      {showModal && (
        <RequestFormModal
          initialRequest={editingRequest}
          onClose={() => {
            setShowModal(false);
            setEditingRequest(null);
          }}
          onSaved={handleRequestSaved}
        />
      )}
    </div>
  );
}
